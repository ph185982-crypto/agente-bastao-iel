// Posts agendados: vídeos prontos que saem num dia e hora fixos no Instagram (Reels) e no LinkedIn pessoal do Pedro.
//
// Diferente da fila do piloto (conteúdo gerado aqui, aprovado um a um), aqui o material já chega pronto e aprovado:
// MP4 no padrão Reels + calendário (calendario-postagens.json) com a legenda final de cada rede. Nada é reescrito.
//
//  - Tabela `posts_agendados`: uma linha por (vídeo, rede). Os vídeos ficam no Vercel Blob (URL pública https).
//  - Quem dispara é o cron da Vercel (/api/agendados/rodada, a cada 15 min): nem a API do Instagram nem a do LinkedIn
//    agendam post pessoal.
//  - Interruptor: POSTAGEM_ATIVA=true|false na Vercel manda em tudo; sem a variável vale o botão da tela (começa desligado).
//  - Nunca publica duas vezes: a linha só sai de "pendente" para "publicando" por uma troca condicional; a etapa final
//    (media_publish / POST /rest/posts) também é marcada antes da chamada. Se a resposta se perder, a linha NÃO é
//    repetida sozinha: confere no Instagram (busca a legenda nas mídias recentes) ou vira erro para o Pedro conferir.
//  - No máximo 1 post por rede por dia (índice único por dia de Brasília + conferência na hora de pegar a linha).
//  - Falha: até 3 tentativas, com 10 min de intervalo; depois "erro" e aviso (push e, se houver RESEND_API_KEY, e-mail).
//  - Tokens só em variável de ambiente (META_PAGE_ACCESS_TOKEN) ou cifrados no banco (LinkedIn, ver linkedin.js);
//    nunca em resposta, log ou mensagem de erro.
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');
const { textoTikTok } = require('./tiktok');

// instagram = @pedro_destrava (META_*); instagram_avanteza = @avanteza.oficial (META_AVANTEZA_*), entrou em 27/12/2026.
// tiktok = conta conectada em Perfil → Conexões (tiktok.js), entrou em 29/12/2026.
const REDES = ['instagram', 'linkedin', 'instagram_avanteza', 'tiktok'];
const NOME_REDE = { instagram: 'Instagram @pedro_destrava', linkedin: 'LinkedIn', instagram_avanteza: 'Instagram @avanteza.oficial', tiktok: 'TikTok' };
const ehInstagram = (rede) => rede === 'instagram' || rede === 'instagram_avanteza';
// Variáveis da conta @avanteza.oficial (cadastradas na Vercel pelo Pedro). O app da Meta pode ser o mesmo.
const ENV_AVANTEZA = ['META_AVANTEZA_PAGE_ACCESS_TOKEN', 'META_AVANTEZA_IG_USER_ID'];
const MAX_TENTATIVAS = 3;
const INTERVALO_TENTATIVA_MS = 10 * 60000;
const ATRASO_MAXIMO_MS = 12 * 3600000;       // passou disso do horário sem sair: não publica atrasado, vira erro
const ESPERA_FINAL_MS = 15 * 60000;          // etapa final sem resposta: espera isso antes de pedir conferência manual
const LIMITE_PROCESSAMENTO_MS = 60 * 60000;  // container/vídeo processando há mais de 1 h: falha
const FUSO = 'America/Sao_Paulo';
const OFFSET = '-03:00';                     // Brasília sem horário de verão desde 2019
const HOST_VIDEO = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[\w./%-]+\.mp4$/i;
const ARQUIVO = /^(\d{2})_(\d{4}-\d{2}-\d{2})_[\w-]+\.mp4$/;
const FORA = /fedato/i;                       // cortes do Matheus Fedato não entram nesta fila
const LIMITE_LEGENDA = { instagram: 2200, linkedin: 3000, instagram_avanteza: 2200, tiktok: 2200 };
const MAX_VIDEO_TIKTOK = 64 * 1048576;       // envio em um pedaço só

const erro = (msg, status = 400, code = 'AGENDADOS') => Object.assign(new Error(msg), { status, code });
const conta = () => ACCOUNT.ig_id;
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ── Datas ───────────────────────────────────────────────────────────────────
function paraUtc(data, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data)) || !/^\d{2}:\d{2}$/.test(String(hora))) return null;
  const d = new Date(`${data}T${hora}:00${OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}
const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', weekday: 'short' });
const emBrasilia = (d) => fmt.format(new Date(d));
const diaBrasilia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(d)); // AAAA-MM-DD

// ── Banco ───────────────────────────────────────────────────────────────────
const SCHEMA = `
  create table if not exists posts_agendados (
    id bigserial primary key,
    ordem integer not null,
    rede text not null check (rede in ('instagram', 'linkedin', 'instagram_avanteza', 'tiktok')),
    teste boolean not null default false,
    titulo text, tipo text, arquivo text not null,
    publicar_em timestamptz not null,
    video_url text, video_bytes bigint,
    legenda text not null,
    status text not null default 'pendente' check (status in ('pendente', 'publicando', 'publicado', 'erro', 'cancelado')),
    etapa text,
    tentativas integer not null default 0,
    tentar_apos timestamptz,
    container_id text,
    media_id text,
    post_urn text,
    permalink text,
    erro text,
    publicado_em timestamptz,
    criado_em timestamptz not null default now(),
    atualizado_em timestamptz not null default now(),
    unique (rede, ordem, teste)
  );
  create unique index if not exists posts_agendados_um_por_dia
    on posts_agendados (rede, ((publicar_em at time zone 'America/Sao_Paulo')::date)) where not teste and status <> 'cancelado';
  -- 27/12: tabela criada antes do status "cancelado" e do detalhe do erro. Só troca o check se ele ainda não aceita.
  alter table posts_agendados add column if not exists erro_detalhe jsonb;
  -- Selo "conteúdo de IA" (Instagram: is_ai_generated). Vem do calendário (coluna conteudo_ia).
  alter table posts_agendados add column if not exists conteudo_ia boolean not null default false;
  do $$ begin
    if exists (select 1 from pg_constraint where conname = 'posts_agendados_status_check'
               and pg_get_constraintdef(oid) not like '%cancelado%') then
      alter table posts_agendados drop constraint posts_agendados_status_check;
      alter table posts_agendados add constraint posts_agendados_status_check
        check (status in ('pendente', 'publicando', 'publicado', 'erro', 'cancelado'));
    end if;
    -- @avanteza.oficial (27/12) e TikTok (29/12) entraram como redes novas.
    if exists (select 1 from pg_constraint where conname = 'posts_agendados_rede_check'
               and pg_get_constraintdef(oid) not like '%tiktok%') then
      alter table posts_agendados drop constraint posts_agendados_rede_check;
      alter table posts_agendados add constraint posts_agendados_rede_check check (rede in ('instagram', 'linkedin', 'instagram_avanteza', 'tiktok'));
    end if;
    -- Linha cancelada não ocupa o dia (empurrar datas pode passar por cima dela).
    if exists (select 1 from pg_indexes where indexname = 'posts_agendados_um_por_dia' and indexdef not like '%cancelado%') then
      drop index posts_agendados_um_por_dia;
      create unique index posts_agendados_um_por_dia
        on posts_agendados (rede, ((publicar_em at time zone 'America/Sao_Paulo')::date)) where not teste and status <> 'cancelado';
    end if;
  end $$;
`;
const prontos = new WeakMap();
function banco(a) {
  if (!a?.duravel || typeof a.sql !== 'function') throw erro('A fila de posts precisa do banco de dados no servidor.', 503, 'SEM_BANCO');
  if (!prontos.has(a)) prontos.set(a, a.sql(SCHEMA).catch((e) => { prontos.delete(a); throw e; }));
  return { q: async (t, p) => { await prontos.get(a); return (await a.sql(t, p)).rows; } };
}

async function atualizar(db, id, campos, { seEtapa } = {}) {
  const chaves = Object.keys(campos);
  const sets = chaves.map((k, i) => `${k} = $${i + 2}`).concat('atualizado_em = now()');
  const cond = seEtapa !== undefined ? ` and etapa is not distinct from $${chaves.length + 2}` : '';
  const params = [id, ...chaves.map((k) => campos[k])].concat(seEtapa !== undefined ? [seEtapa] : []);
  return (await db.q(`update posts_agendados set ${sets.join(', ')} where id = $1${cond} returning *`, params))[0] || null;
}

// ── Configuração (interruptor da tela e avisos já dados) ────────────────────
async function lerCfg(a) { return a?.duravel ? ((await a.config.obter(conta())).agendados || {}) : {}; }
async function salvarCfg(a, patch) { const novo = { ...(await lerCfg(a)), ...patch }; await a.config.salvar(conta(), { agendados: novo }); return novo; }
function chave(env = process.env, cfg = {}) {
  const v = String(env.POSTAGEM_ATIVA || '').trim().toLowerCase();
  if (v === 'true') return { ativo: true, origem: 'variavel' };
  if (v === 'false') return { ativo: false, origem: 'variavel' };
  return { ativo: cfg.ativo === true, origem: 'tela' };
}
// Pausa de uma rede só (27/12): a chave geral liga e desliga tudo; aqui o Pedro para, por exemplo, só o Instagram.
const pausadas = (cfg = {}) => REDES.filter((r) => cfg.pausadas?.[r] === true);

// ── Texto ───────────────────────────────────────────────────────────────────
// LinkedIn (formato "little text"): caracteres reservados com barra antes; hashtag vira o modelo {hashtag|\#|tag}
// para continuar clicável. É só codificação: o texto que aparece é exatamente a legenda do calendário.
const escaparLt = (t) => String(t).replace(/[\\|{}@[\]()<>#*_~]/g, (ch) => `\\${ch}`);
function commentaryLinkedin(legenda) {
  return String(legenda || '').replace(/\r/g, '').split(/(#[\p{L}\p{N}_]+)/u)
    .map((parte, i) => (i % 2 ? `{hashtag|\\#|${escaparLt(parte.slice(1))}}` : escaparLt(parte))).join('');
}
const contarHashtags = (t) => (String(t).match(/#[\p{L}\p{N}_]+/gu) || []).length;

// ── Importação do calendário ────────────────────────────────────────────────
// `calendario`: as linhas do calendario-postagens.json. `videos`: { arquivo: { url, bytes } } dos MP4 já no Blob
// (pode vir vazio na primeira importação e completar depois). Só linha ainda "pendente" é atualizada.
function validarCalendario(calendario) {
  if (!Array.isArray(calendario) || !calendario.length) throw erro('O calendário veio vazio.');
  if (calendario.length > 60) throw erro('Calendário grande demais (máximo 60 linhas).');
  const problemas = []; const ordens = new Set(); const datas = new Set();
  const linhas = calendario.map((l, i) => {
    const n = `Linha ${i + 1}`;
    const ordem = Number(l.ordem); const arquivo = String(l.arquivo || '').trim(); const data = String(l.data || '').trim();
    const m = ARQUIVO.exec(arquivo);
    if (!Number.isInteger(ordem) || ordem < 1 || ordem > 99) problemas.push(`${n}: ordem inválida.`);
    if (!m) problemas.push(`${n}: arquivo "${arquivo}" fora do padrão NN_AAAA-MM-DD_slug.mp4.`);
    else if (m[2] !== data) problemas.push(`${n}: a data do arquivo (${m[2]}) não bate com a data da linha (${data}).`);
    else if (Number(m[1]) !== ordem) problemas.push(`${n}: o número do arquivo (${m[1]}) não bate com a ordem (${ordem}).`);
    if (FORA.test(arquivo) || FORA.test(String(l.titulo || ''))) problemas.push(`${n}: cortes do Matheus Fedato ficam fora desta fila.`);
    if (ordens.has(ordem)) problemas.push(`${n}: ordem ${ordem} repetida.`); ordens.add(ordem);
    if (datas.has(data)) problemas.push(`${n}: data ${data} repetida (é um post por dia).`); datas.add(data);
    // Cada rede é opcional por linha: sem o horário, a linha não entra naquela rede (mas precisa de pelo menos uma).
    const horaIg = String(l.horario_instagram || '').trim(); const horaLi = String(l.horario_linkedin || '').trim(); const horaTk = String(l.horario_tiktok || '').trim();
    const ig = horaIg ? paraUtc(data, horaIg) : null; const li = horaLi ? paraUtc(data, horaLi) : null; const tk = horaTk ? paraUtc(data, horaTk) : null;
    if (!paraUtc(data, '12:00') || (horaIg && !ig) || (horaLi && !li) || (horaTk && !tk)) problemas.push(`${n}: data ou horário inválido.`);
    const legIg = String(l.legenda_instagram || ''); const legLi = String(l.legenda_linkedin || '');
    // @avanteza.oficial é opcional por linha: com horário, precisa de legenda (a própria ou, se não houver, a do Instagram).
    const horaAv = String(l.horario_avanteza || l.horario_instagram_avanteza || '').trim();
    const av = horaAv ? paraUtc(data, horaAv) : null;
    if (!horaIg && !horaLi && !horaAv && !horaTk) problemas.push(`${n}: data ou horário inválido (nenhuma rede com horário).`);
    if (horaAv && !av) problemas.push(`${n}: horário do @avanteza.oficial inválido.`);
    const legAv = horaAv ? String(l.legenda_avanteza || l.legenda_instagram_avanteza || legIg) : '';
    if (legAv.length > LIMITE_LEGENDA.instagram_avanteza) problemas.push(`${n}: legenda do @avanteza.oficial com ${legAv.length} caracteres (máximo 2200).`);
    if (horaAv && contarHashtags(legAv) > 30) problemas.push(`${n}: mais de 30 hashtags no @avanteza.oficial.`);
    const legTk = horaTk ? textoTikTok(l.legenda_tiktok || legIg, Infinity) : '';
    if (legTk.length > LIMITE_LEGENDA.tiktok) problemas.push(`${n}: legenda do TikTok com ${legTk.length} caracteres (máximo ${LIMITE_LEGENDA.tiktok}).`);
    if (!legIg.trim() || (horaLi && !legLi.trim())) problemas.push(`${n}: falta legenda.`);
    if (legIg.length > LIMITE_LEGENDA.instagram) problemas.push(`${n}: legenda do Instagram com ${legIg.length} caracteres (máximo ${LIMITE_LEGENDA.instagram}).`);
    if (contarHashtags(legIg) > 30) problemas.push(`${n}: mais de 30 hashtags no Instagram.`);
    if (commentaryLinkedin(legLi).length > LIMITE_LEGENDA.linkedin) problemas.push(`${n}: legenda do LinkedIn longa demais.`);
    const ia = l.conteudo_ia === true || /^(true|sim|1)$/i.test(String(l.conteudo_ia ?? '').trim());
    return { ordem, arquivo, data, titulo: String(l.titulo || '').trim().slice(0, 200), tipo: String(l.tipo || '').trim().slice(0, 80), ig, li, legIg, legLi, av, legAv, tk, legTk, ia };
  });
  if (problemas.length) throw Object.assign(erro(`O calendário tem ${problemas.length} problema(s): ${problemas.slice(0, 5).join(' ')}`), { problemas });
  return linhas;
}

async function importar({ calendario, videos = {} }, { a = armazem() } = {}) {
  const db = banco(a);
  const linhas = validarCalendario(calendario);
  const sem = [];
  for (const [arq, v] of Object.entries(videos || {})) {
    if (!linhas.some((l) => l.arquivo === arq)) throw erro(`Vídeo ${arq} não está no calendário.`);
    if (!HOST_VIDEO.test(String(v?.url || ''))) throw erro(`URL do vídeo ${arq} fora do armazenamento da ferramenta.`);
  }
  let gravadas = 0; let mantidas = 0;
  for (const l of linhas) {
    const v = videos?.[l.arquivo] || null;
    if (!v) sem.push(l.arquivo);
    for (const rede of REDES) {
      const quando = { instagram: l.ig, linkedin: l.li, instagram_avanteza: l.av, tiktok: l.tk }[rede];
      const legenda = { instagram: l.legIg, linkedin: l.legLi, instagram_avanteza: l.legAv, tiktok: l.legTk }[rede];
      if (!quando) continue; // linha sem essa rede (ex.: calendário antigo sem @avanteza.oficial)
      const r = await db.q(`
        insert into posts_agendados (ordem, rede, teste, titulo, tipo, arquivo, publicar_em, video_url, video_bytes, legenda, conteudo_ia)
        values ($1, $2, false, $3, $4, $5, $6, $7, $8, $9, $10)
        -- Linha que já existe mantém a data: só "Empurrar datas" muda o horário (reimportar não desfaz o empurrão).
        on conflict (rede, ordem, teste) do update set titulo = excluded.titulo, tipo = excluded.tipo, arquivo = excluded.arquivo,
          legenda = excluded.legenda, conteudo_ia = excluded.conteudo_ia,
          video_url = coalesce(excluded.video_url, posts_agendados.video_url), video_bytes = coalesce(excluded.video_bytes, posts_agendados.video_bytes),
          atualizado_em = now()
        where posts_agendados.status = 'pendente'
        returning id`,
      [l.ordem, rede, l.titulo, l.tipo, l.arquivo, quando, v?.url || null, Number(v?.bytes) || null, legenda, l.ia]);
      if (r.length) gravadas++; else mantidas++;
    }
  }
  return { gravadas, mantidas, sem_video: sem };
}

// ── Leitura ─────────────────────────────────────────────────────────────────
const publica = (r) => ({
  id: Number(r.id), ordem: r.ordem, rede: r.rede, teste: r.teste, titulo: r.titulo, tipo: r.tipo, arquivo: r.arquivo,
  publicar_em: new Date(r.publicar_em).toISOString(), quando: emBrasilia(r.publicar_em), video_url: r.video_url, video_bytes: r.video_bytes ? Number(r.video_bytes) : null,
  conteudo_ia: r.conteudo_ia === true, status: r.status, etapa: r.etapa, tentativas: r.tentativas, erro: r.erro, erro_detalhe: r.erro_detalhe || null, media_id: r.media_id, post_urn: r.post_urn, permalink: r.permalink,
  publicado_em: r.publicado_em ? new Date(r.publicado_em).toISOString() : null, legenda_inicio: String(r.legenda || '').replace(/\s+/g, ' ').slice(0, 80),
});
async function listar({ a = armazem() } = {}) {
  const db = banco(a);
  return (await db.q('select * from posts_agendados order by teste desc, publicar_em, rede')).map(publica);
}
// Modo simulação: o que vai sair, quando (Brasília), e as conferências do calendário. Não chama nenhuma rede.
async function simulacao({ a = armazem() } = {}) {
  const todas = (await listar({ a })).filter((l) => !l.teste);
  const linhas = todas.filter((l) => l.status !== 'cancelado'); // cancelada não sai: fica fora da conta
  const porRedeDia = new Map(); const duplicadas = [];
  for (const l of linhas) { const k = `${l.rede}|${diaBrasilia(l.publicar_em)}`; if (porRedeDia.has(k)) duplicadas.push(k); porRedeDia.set(k, true); }
  const datas = linhas.map((l) => diaBrasilia(l.publicar_em)).sort();
  return {
    total: linhas.length,
    por_rede: Object.fromEntries(REDES.map((r) => [r, linhas.filter((l) => l.rede === r).length]).filter(([r, n]) => n || !['instagram_avanteza', 'tiktok'].includes(r))),
    primeira: datas[0] || null, ultima: datas[datas.length - 1] || null, duplicadas,
    sem_video: [...new Set(linhas.filter((l) => !l.video_url).map((l) => l.arquivo))],
    canceladas: todas.filter((l) => l.status === 'cancelado').map((l) => ({ ordem: l.ordem, rede: l.rede, quando: l.quando })),
    linhas: linhas.map((l) => ({ ordem: l.ordem, rede: l.rede, quando: l.quando, arquivo: l.arquivo, status: l.status, legenda: l.legenda_inicio, video: !!l.video_url })),
  };
}

// ── Publicação: Instagram (Graph API, Reels) ────────────────────────────────
function ctxPadrao(deps = {}) {
  const meta = deps.meta || require('./meta');
  return {
    graph: deps.graph || meta.graph, igId: deps.igId || meta.config().igId, deps,
    fetch: deps.fetch || globalThis.fetch, sleep: deps.sleep || dormir, pollMs: deps.pollMs ?? 5000,
    linkedin: deps.linkedin || require('./linkedin'), tiktok: deps.tiktok || require('./tiktok'), agora: () => (deps.agora ? deps.agora() : Date.now()),
  };
}
const idade = (r, ctx) => ctx.agora() - Date.parse(r.atualizado_em);

// Contexto da conta de Instagram da linha: @avanteza.oficial usa token e id próprios (nunca o do @pedro_destrava).
// Sem as variáveis próprias, aceita o token do Estúdio SÓ se ele for da Página ligada ao @avanteza.oficial (confere o @ na Meta).
const USUARIO_AVANTEZA = 'avanteza.oficial';
async function contaAvanteza(d = {}, env = process.env) {
  const propria = { token: env.META_AVANTEZA_PAGE_ACCESS_TOKEN || '', igId: env.META_AVANTEZA_IG_USER_ID || '', appSecret: env.META_AVANTEZA_APP_SECRET || env.META_APP_SECRET || '' };
  if (propria.token && propria.igId) return { conta: propria, origem: 'variaveis' };
  const meta = d.meta || require('./meta');
  if (!meta.config().token) return null;
  const ig = (await (d.graph || meta.graph)('GET', 'me', { fields: 'instagram_business_account{id,username}' }))?.instagram_business_account;
  if (!ig?.id || String(ig.username || '').toLowerCase() !== USUARIO_AVANTEZA) return null;
  return { conta: { igId: String(ig.id) }, origem: 'token_do_estudio' };
}
async function ctxInstagram(ctx, rede, env = process.env) {
  if (rede !== 'instagram_avanteza') return ctx;
  const d = ctx.deps || {};
  if (d.graphAvanteza) return { ...ctx, graph: d.graphAvanteza, igId: d.igIdAvanteza };
  const achada = await contaAvanteza(d, env);
  if (!achada) return { ...ctx, igId: '', faltaAvanteza: true };
  const { conta } = achada; const chamar = d.graph || (d.meta || require('./meta')).graph;
  return { ...ctx, igId: conta.igId, graph: (m, c, p, o = {}) => chamar(m, c, p, { ...o, conta }) };
}
const naEtapa = (etapa) => (e) => { if (e && typeof e === 'object' && !e.etapa) e.etapa = etapa; throw e; };
async function passoInstagram(db, r, ctx0, prazo) {
  const ctx = await ctxInstagram(ctx0, r.rede);
  if (!ctx.igId) throw erro(r.rede === 'instagram_avanteza' ? `Falta ${ENV_AVANTEZA.join(' e ')} na Vercel.` : 'Falta META_IG_USER_ID na Vercel.', 503, 'CONFIG');
  if (!r.container_id) {
    const extra = { ...(r.teste ? { trial_params: JSON.stringify({ graduation_strategy: 'MANUAL' }) } : { share_to_feed: true }), ...(r.conteudo_ia ? { is_ai_generated: true } : {}) };
    const c = await ctx.graph('POST', `${ctx.igId}/media`, { media_type: 'REELS', video_url: r.video_url, caption: r.legenda, ...extra }).catch(naEtapa('criar_container'));
    if (!c?.id) throw erro('A Meta não devolveu o container.', 502, 'META');
    r = await atualizar(db, r.id, { container_id: String(c.id), etapa: 'container' });
  }
  if (r.etapa === 'container') {
    for (;;) {
      const st = await ctx.graph('GET', r.container_id, { fields: 'status_code,status' }).catch(naEtapa('status_container'));
      if (st.status_code === 'FINISHED') break;
      if (st.status_code === 'PUBLISHED') { r = await atualizar(db, r.id, { etapa: 'publicando_final' }); return passoInstagram(db, r, ctx0, prazo); }
      if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw Object.assign(erro(`A Meta não processou o vídeo (${st.status_code}${st.status ? `: ${String(st.status).slice(0, 120)}` : ''}).`, 502, 'CONTAINER'), { etapa: 'status_container', container_status: { status_code: st.status_code, status: st.status || null } });
      if (ctx.agora() - Date.parse(r.atualizado_em) > LIMITE_PROCESSAMENTO_MS) throw erro('A Meta ficou mais de 1 h processando o vídeo.', 502, 'CONTAINER');
      if (ctx.agora() + ctx.pollMs > prazo) return { espera: 'processando na Meta' };
      await ctx.sleep(ctx.pollMs);
    }
    // Marca ANTES de publicar: se a resposta se perder, a próxima rodada confere em vez de publicar de novo.
    const marcado = await atualizar(db, r.id, { etapa: 'publicando_final' }, { seEtapa: 'container' });
    if (!marcado) return { espera: 'outra rodada está publicando' };
    let pub;
    try { pub = await ctx.graph('POST', `${ctx.igId}/media_publish`, { creation_id: r.container_id }); }
    catch (e) {
      if (e.meta?.tipo === 'nao_pronto') { await atualizar(db, r.id, { etapa: 'container' }); return { espera: 'mídia ainda não pronta' }; }
      if (e.meta?.tipo === 'rede' || !e.meta) return { espera: 'sem resposta da Meta; confiro na próxima rodada' };
      // recusa clara da Meta: não publicou. Guarda também o status do contêiner nessa hora.
      e.etapa = 'media_publish';
      try { e.container_status = await ctx.graph('GET', r.container_id, { fields: 'status_code,status' }); } catch { /* sem leitura */ }
      throw e;
    }
    if (!pub?.id) return { espera: 'sem id do post; confiro na próxima rodada' };
    let permalink = null; try { permalink = (await ctx.graph('GET', String(pub.id), { fields: 'permalink' }))?.permalink || null; } catch { /* segue sem link */ }
    return { publicado: await atualizar(db, r.id, { status: 'publicado', etapa: null, media_id: String(pub.id), permalink, erro: null, publicado_em: new Date(ctx.agora()) }) };
  }
  if (r.etapa === 'publicando_final') {
    // Retomada: a chamada final pode ter dado certo. Procura a legenda nas mídias recentes antes de qualquer coisa.
    let lista = null; try { lista = await ctx.graph('GET', `${ctx.igId}/media`, { fields: 'id,caption,permalink,timestamp', limit: 15 }); } catch { /* tenta de novo depois */ }
    const achado = (lista?.data || []).find((m) => String(m.caption || '').trim() === String(r.legenda).trim());
    if (achado) return { publicado: await atualizar(db, r.id, { status: 'publicado', etapa: null, media_id: String(achado.id), permalink: achado.permalink || null, erro: null, publicado_em: new Date(ctx.agora()) }) };
    if (idade(r, ctx) < ESPERA_FINAL_MS) return { espera: 'conferindo se o post saiu' };
    throw Object.assign(erro('A publicação final no Instagram ficou sem resposta e o post não apareceu no perfil. Confira no Instagram antes de repetir.', 502, 'CONFERIR'), { definitivo: true });
  }
  throw erro(`Etapa desconhecida: ${r.etapa}.`, 500, 'ETAPA');
}

// ── Publicação: LinkedIn pessoal (Videos API + Posts API) ───────────────────
async function acessoLinkedin(a, ctx) {
  const L = ctx.linkedin; const cfg = await L.lerCfg(a);
  if (!cfg.token || !cfg.pessoa) throw Object.assign(erro('Conecte o LinkedIn (Perfil → Conexões ou na tela de posts agendados).', 409, 'NAO_CONECTADO'), { definitivo: false });
  if (Date.parse(cfg.expira_em) <= ctx.agora()) throw erro('O acesso ao LinkedIn venceu. Conecte de novo.', 401, 'TOKEN_VENCIDO');
  const token = L.decifrar(cfg.token); if (!token) throw erro('Não consegui ler o acesso ao LinkedIn. Conecte de novo.', 401, 'TOKEN_VENCIDO');
  return { api: L.cliente(token, ctx.fetch), pessoa: cfg.pessoa };
}
const API_LI = 'https://api.linkedin.com/rest';

async function passoLinkedin(db, a, r, ctx, prazo) {
  const { api, pessoa } = await acessoLinkedin(a, ctx);
  if (!r.container_id) {
    const resp = await ctx.fetch(r.video_url, { signal: AbortSignal.timeout(60000) });
    if (!resp.ok) throw erro(`Não consegui baixar o vídeo do armazenamento (${resp.status}).`, 502, 'VIDEO');
    const bytes = Buffer.from(await resp.arrayBuffer());
    if (!bytes.length) throw erro('O vídeo veio vazio do armazenamento.', 502, 'VIDEO');
    const { d } = await api.json('POST', `${API_LI}/videos?action=initializeUpload`, { initializeUploadRequest: { owner: pessoa, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } });
    const v = d.value || {};
    if (!v.video || !Array.isArray(v.uploadInstructions) || !v.uploadInstructions.length) throw erro('O LinkedIn não devolveu as instruções de envio do vídeo.', 502, 'UPLOAD');
    const etags = [];
    for (const ins of v.uploadInstructions) {
      const parte = bytes.subarray(Number(ins.firstByte), Number(ins.lastByte) + 1);
      const up = await ctx.fetch(ins.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: parte });
      if (!up.ok) throw erro(`Envio do vídeo ao LinkedIn falhou (${up.status}).`, 502, 'UPLOAD');
      etags.push(up.headers.get('etag'));
    }
    if (etags.some((e) => !e)) throw erro('O LinkedIn não confirmou uma das partes do vídeo.', 502, 'UPLOAD');
    await api.json('POST', `${API_LI}/videos?action=finalizeUpload`, { finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken || '', uploadedPartIds: etags } });
    r = await atualizar(db, r.id, { container_id: v.video, etapa: 'video' });
  }
  if (r.etapa === 'video') {
    for (;;) {
      const { d } = await api.json('GET', `${API_LI}/videos/${encodeURIComponent(r.container_id)}`);
      if (d.status === 'AVAILABLE') break;
      if (d.status === 'PROCESSING_FAILED') throw erro(`O LinkedIn não processou o vídeo${d.processingFailureReason ? ` (${String(d.processingFailureReason).slice(0, 120)})` : ''}.`, 502, 'VIDEO');
      if (ctx.agora() - Date.parse(r.atualizado_em) > LIMITE_PROCESSAMENTO_MS) throw erro('O LinkedIn ficou mais de 1 h processando o vídeo.', 502, 'VIDEO');
      if (ctx.agora() + ctx.pollMs > prazo) return { espera: 'processando no LinkedIn' };
      await ctx.sleep(ctx.pollMs);
    }
    const marcado = await atualizar(db, r.id, { etapa: 'post_final' }, { seEtapa: 'video' });
    if (!marcado) return { espera: 'outra rodada está publicando' };
    let resp;
    try {
      resp = await api.json('POST', `${API_LI}/posts`, {
        author: pessoa, commentary: commentaryLinkedin(r.legenda), visibility: r.teste ? 'CONNECTIONS' : 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        content: { media: { title: String(r.titulo || r.arquivo).slice(0, 200), id: r.container_id } },
        lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
      });
    } catch (e) {
      if (['API', 'TOKEN_VENCIDO'].includes(e.code)) throw e;  // o LinkedIn respondeu e recusou: não publicou
      return { espera: 'sem resposta do LinkedIn; peço conferência se não houver retorno' };
    }
    const urn = resp.cabecalhos?.get?.('x-restli-id') || resp.cabecalhos?.get?.('x-linkedin-id') || null;
    return { publicado: await atualizar(db, r.id, { status: 'publicado', etapa: null, post_urn: urn, permalink: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null, erro: null, publicado_em: new Date(ctx.agora()) }) };
  }
  if (r.etapa === 'post_final') {
    if (idade(r, ctx) < ESPERA_FINAL_MS) return { espera: 'conferindo se o post saiu' };
    throw Object.assign(erro('A publicação no LinkedIn ficou sem resposta. Confira no seu perfil antes de repetir.', 502, 'CONFERIR'), { definitivo: true });
  }
  throw erro(`Etapa desconhecida: ${r.etapa}.`, 500, 'ETAPA');
}

// ── Publicação: TikTok (Content Posting API, envio do arquivo) ──────────────
// O publish_id nasce ANTES do envio e fica gravado: se algo cair no meio, a rodada seguinte pergunta o status dele em vez
// de publicar outra vez. Só sai público: se o TikTok só liberar "Somente eu" (app sem auditoria), a linha vira erro com o
// motivo, porque um post privado gastaria o vídeo sem ninguém ver.
async function passoTiktok(db, a, r, ctx, prazo) {
  const T = ctx.tiktok; const { token } = await T.tokenAtual({ fetch: ctx.fetch, agora: ctx.agora(), a });
  if (!r.container_id) {
    const info = await T.chamar(ctx.fetch, token, '/v2/post/publish/creator_info/query/', {}).catch(naEtapa('creator_info'));
    const privacidade = r.teste ? 'SELF_ONLY' : 'PUBLIC_TO_EVERYONE';
    if (!(info.privacy_level_options || []).includes(privacidade)) throw Object.assign(erro(`O TikTok não liberou post ${r.teste ? 'privado' : 'público'} para esta conta. ${r.teste ? '' : 'Confira se a conta é pública e se o app do TikTok já passou pela auditoria.'}`.trim(), 409, 'PRIVACIDADE'), { definitivo: true, etapa: 'creator_info' });
    const resp = await ctx.fetch(r.video_url, { signal: AbortSignal.timeout(60000) });
    if (!resp.ok) throw erro(`Não consegui baixar o vídeo do armazenamento (${resp.status}).`, 502, 'VIDEO');
    const bytes = Buffer.from(await resp.arrayBuffer());
    if (!bytes.length) throw erro('O vídeo veio vazio do armazenamento.', 502, 'VIDEO');
    if (bytes.length > MAX_VIDEO_TIKTOK) throw Object.assign(erro('Vídeo grande demais para o TikTok (máximo 64 MB).', 413, 'VIDEO_GRANDE'), { definitivo: true });
    let pub;
    try {
      pub = await T.chamar(ctx.fetch, token, '/v2/post/publish/video/init/', {
        // brand_organic_toggle: o vídeo divulga a própria empresa do Pedro (regra de conteúdo comercial do TikTok).
        // O TikTok não aceita conteúdo comercial em post privado, então o teste vai sem essa marca.
        post_info: { title: r.legenda, privacy_level: privacidade, disable_comment: info.comment_disabled === true, disable_duet: info.duet_disabled === true, disable_stitch: info.stitch_disabled === true,
          brand_content_toggle: false, brand_organic_toggle: !r.teste, is_aigc: r.conteudo_ia === true },
        source_info: { source: 'FILE_UPLOAD', video_size: bytes.length, chunk_size: bytes.length, total_chunk_count: 1 },
      });
    } catch (e) { if (e.code === 'unaudited_client_can_only_post_to_private_accounts') e.definitivo = true; e.etapa = 'video_init'; throw e; }
    if (!pub.publish_id || !pub.upload_url) throw erro('O TikTok não devolveu o endereço de envio do vídeo.', 502, 'UPLOAD');
    r = await atualizar(db, r.id, { container_id: String(pub.publish_id), etapa: 'tiktok_envio' });
    let up;
    try { up = await ctx.fetch(pub.upload_url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length), 'Content-Range': `bytes 0-${bytes.length - 1}/${bytes.length}` }, body: bytes }); }
    catch { return { espera: 'sem resposta do envio ao TikTok; confiro o status na próxima rodada' }; }
    // O arquivo não entrou inteiro: esse publish_id não vira post, então dá para tentar de novo com outro.
    if (!up.ok && up.status < 500) throw Object.assign(erro(`Envio do vídeo ao TikTok falhou (${up.status}).`, 502, 'UPLOAD'), { etapa: 'envio' });
  }
  if (r.etapa === 'tiktok_envio') {
    for (;;) {
      const st = await T.chamar(ctx.fetch, token, '/v2/post/publish/status/fetch/', { publish_id: r.container_id }).catch(() => null); // sem leitura agora: pergunta de novo
      if (st?.status === 'PUBLISH_COMPLETE') {
        const post = (st.publicaly_available_post_id || [])[0];
        return { publicado: await atualizar(db, r.id, { status: 'publicado', etapa: null, media_id: String(post || r.container_id), permalink: null, erro: null, publicado_em: new Date(ctx.agora()) }) };
      }
      if (st?.status === 'FAILED') throw Object.assign(erro(`O TikTok recusou o vídeo${st.fail_reason ? ` (${String(st.fail_reason).slice(0, 120)})` : ''}.`, 502, 'TIKTOK'), { etapa: 'status' });
      if (ctx.agora() - Date.parse(r.atualizado_em) > LIMITE_PROCESSAMENTO_MS) throw Object.assign(erro('O TikTok ficou mais de 1 h sem confirmar o post. Confira no TikTok antes de repetir.', 502, 'CONFERIR'), { definitivo: true });
      if (ctx.agora() + ctx.pollMs > prazo) return { espera: 'processando no TikTok' };
      await ctx.sleep(ctx.pollMs);
    }
  }
  throw erro(`Etapa desconhecida: ${r.etapa}.`, 500, 'ETAPA');
}

// ── Avisos ──────────────────────────────────────────────────────────────────
async function avisar(texto, deps = {}) {
  const env = deps.env || process.env;
  const feitos = [];
  try { await (deps.notificar || ((o) => require('./push').notificar(o)))({ corpo: texto, tag: 'agendados', url: '/agendados' }); feitos.push('push'); } catch { /* sem push */ }
  if (env.RESEND_API_KEY) {
    try {
      const r = await (deps.fetch || globalThis.fetch)('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.ALERTA_EMAIL_DE || 'Estúdio Pedro Destrava <alertas@avanteza.com.br>', to: [env.ALERTA_EMAIL_PARA || 'pedro@avanteza.com.br'], subject: 'Posts agendados: atenção', text: `${texto}\n\nFila: ${String(env.PUBLIC_BASE_URL || 'https://agente-bastao-iel.vercel.app').replace(/\/$/, '')}/agendados` }),
        signal: AbortSignal.timeout(15000),
      });
      if (r.ok) feitos.push('email');
    } catch { /* sem e-mail */ }
  }
  return feitos;
}

const mensagem = (e) => String(e?.meta?.amigavel ? `${e.meta.amigavel}${e.meta.mensagem_original ? ` (${e.meta.mensagem_original})` : ''}` : e?.message || 'Falha desconhecida.').replace(/access_token=[^&\s"]+/gi, 'access_token=***').slice(0, 400);

// Tudo o que a Meta devolveu (sem token), para achar a causa de um "Fatal": code, subcode, fbtrace_id, etapa e status do
// contêiner. Vai para a coluna erro_detalhe e para o log da Vercel.
function detalheErro(e, r) {
  const m = e?.meta || {};
  const d = { etapa: e?.etapa || r.etapa || null, container_id: r.container_id || null, code: m.code ?? null, error_subcode: m.subcode ?? null,
    fbtrace_id: m.fbtrace_id ?? null, tipo: m.tipo ?? null, mensagem: m.mensagem_original ?? e?.message ?? null,
    container_status: e?.container_status ?? null, http: e?.response?.status ?? null, em: new Date().toISOString() };
  return JSON.parse(JSON.stringify(d).replace(/access_token=[^&\s"]+/gi, 'access_token=***'));
}

async function falhar(db, r, e, ctx, deps) {
  const msg = mensagem(e);
  const detalhe = detalheErro(e, r);
  console.error('[agendados] falha', r.rede, String(r.ordem).padStart(2, '0'), JSON.stringify(detalhe));
  const ultima = r.teste || e.definitivo === true || r.tentativas >= MAX_TENTATIVAS;
  if (!ultima) {
    return atualizar(db, r.id, { status: 'pendente', etapa: null, container_id: null, erro: msg, erro_detalhe: JSON.stringify(detalhe), tentar_apos: new Date(ctx.agora() + INTERVALO_TENTATIVA_MS) });
  }
  const final = await atualizar(db, r.id, { status: 'erro', etapa: null, erro: msg, erro_detalhe: JSON.stringify(detalhe) });
  if (!r.teste) await avisar(`${NOME_REDE[r.rede] || r.rede}: o post ${String(r.ordem).padStart(2, '0')} (${r.titulo || r.arquivo}) não saiu depois de ${r.tentativas} tentativa(s). Motivo: ${msg}`, deps);
  return final;
}

async function processar(db, a, r, ctx, prazo, deps) {
  try {
    const res = ehInstagram(r.rede) ? await passoInstagram(db, r, ctx, prazo) : r.rede === 'tiktok' ? await passoTiktok(db, a, r, ctx, prazo) : await passoLinkedin(db, a, r, ctx, prazo);
    return res.publicado ? { id: Number(r.id), rede: r.rede, ordem: r.ordem, resultado: 'publicado', permalink: res.publicado.permalink } : { id: Number(r.id), rede: r.rede, ordem: r.ordem, resultado: 'aguardando', motivo: res.espera };
  } catch (e) {
    const f = await falhar(db, r, e, ctx, deps);
    return { id: Number(r.id), rede: r.rede, ordem: r.ordem, resultado: f?.status === 'erro' ? 'erro' : 'nova_tentativa', motivo: mensagem(e) };
  }
}

// Pega a próxima linha da rede, numa troca condicional (duas rodadas ao mesmo tempo nunca pegam a mesma) e só se a
// rede ainda não publicou nada hoje (dia de Brasília) nem tem post em andamento.
async function reivindicar(db, rede, agora) {
  const rows = await db.q(`
    update posts_agendados set status = 'publicando', etapa = null, tentativas = tentativas + 1, tentar_apos = null, atualizado_em = now()
    where id = (
      select id from posts_agendados
      where rede = $1 and not teste and status = 'pendente' and video_url is not null
        and publicar_em <= $2 and publicar_em > $2::timestamptz - $3::interval
        and (tentar_apos is null or tentar_apos <= $2)
      order by publicar_em limit 1 for update skip locked)
    and not exists (
      select 1 from posts_agendados p where p.rede = $1 and not p.teste and (p.status = 'publicando'
        or (p.status = 'publicado' and (p.publicado_em at time zone '${FUSO}')::date = ($2::timestamptz at time zone '${FUSO}')::date)))
    and status = 'pendente'
    returning *`, [rede, new Date(agora), `${ATRASO_MAXIMO_MS / 1000} seconds`]);
  return rows[0] || null;
}

// Uma rodada do cron: retoma o que está no meio, depois publica o que chegou a hora (uma linha por rede).
async function rodada({ deps = {} } = {}) {
  const a = deps.armazem || armazem();
  if (!a?.duravel) return { pulado: 'sem banco' };
  const db = banco(a); const ctx = ctxPadrao(deps);
  const inicio = ctx.agora(); const prazo = inicio + (deps.orcamentoMs ?? 200000);
  const cfg = await lerCfg(a); const k = chave(deps.env || process.env, cfg);
  const pausa = pausadas(cfg);
  const out = { ativo: k.ativo, origem: k.origem, pausadas: pausa, resultados: [] };

  // 1) Em andamento: testes sempre (são pedidos na hora pelo Pedro); os oficiais só com a chave ligada.
  const emCurso = await db.q(`select * from posts_agendados where status = 'publicando' ${k.ativo ? '' : 'and teste'} order by publicar_em`);
  for (const r of emCurso) {
    if (!r.etapa && idade(r, ctx) < 10 * 60000) continue;   // outra rodada acabou de pegar e ainda está criando
    out.resultados.push(await processar(db, a, r, ctx, prazo, deps));
  }
  if (!k.ativo) return out;

  // 2) Horário que passou faz tempo (ferramenta pausada/fora do ar): não publica atrasado, avisa.
  const vencidas = await db.q(`update posts_agendados set status = 'erro', erro = $2, atualizado_em = now()
    where not teste and status = 'pendente' and publicar_em <= $1::timestamptz - $3::interval and not (rede = any($4::text[])) returning *`,
  [new Date(inicio), 'O horário passou sem publicar (fila pausada ou fora do ar). Use "Empurrar datas" para reprogramar.', `${ATRASO_MAXIMO_MS / 1000} seconds`, pausa]);
  if (vencidas.length) await avisar(`${vencidas.length} post(s) agendado(s) passaram do horário sem sair. Abra a fila e use "Empurrar datas".`, deps);

  // 3) O que chegou a hora.
  for (const rede of REDES) {
    if (pausa.includes(rede)) continue;
    if (ctx.agora() > prazo - 30000) break;
    const r = await reivindicar(db, rede, ctx.agora());
    if (r) out.resultados.push(await processar(db, a, r, ctx, prazo, deps));
  }

  // 4) LinkedIn: aviso 7 dias antes de o acesso vencer (uma vez por dia).
  try {
    const est = await ctx.linkedin.estado({ agora: ctx.agora() });
    const hoje = diaBrasilia(ctx.agora());
    const temPendente = (await db.q("select 1 from posts_agendados where rede = 'linkedin' and not teste and status = 'pendente' limit 1")).length > 0;
    if (temPendente && (est.venceu || (est.conectado && est.dias_para_vencer != null && est.dias_para_vencer <= 7)) && cfg.aviso_linkedin_dia !== hoje) {
      await avisar(est.venceu ? 'O acesso ao LinkedIn venceu: os posts agendados não saem até você conectar de novo.' : `O acesso ao LinkedIn vence em ${est.dias_para_vencer} dia(s). Conecte de novo para os posts agendados continuarem saindo.`, deps);
      await salvarCfg(a, { aviso_linkedin_dia: hoje });
    }
  } catch { /* aviso nunca derruba a rodada */ }
  return out;
}

// ── Ações da tela ───────────────────────────────────────────────────────────
async function definirAtivo(ativo, { a = armazem(), env = process.env } = {}) {
  await salvarCfg(a, { ativo: !!ativo, ativo_mudou_em: new Date().toISOString() });
  return chave(env, await lerCfg(a));
}

// Empurra igualmente todas as linhas que ainda não saíram (pendentes e erros), mantendo a ordem. Em duas etapas na
// mesma transação, para o índice de "um por dia" não acusar choque no meio da troca.
async function empurrar(dias, { a = armazem() } = {}) {
  const n = Number(dias);
  if (!Number.isInteger(n) || n < 1 || n > 60) throw erro('Diga quantos dias empurrar (1 a 60).');
  const db = banco(a);
  // DO: as duas trocas rodam juntas (falhou uma, nada muda) e na mesma conexão.
  await db.q(`do $$ begin
    update posts_agendados set publicar_em = publicar_em + interval '10000 days'
      where not teste and status in ('pendente', 'erro') and media_id is null and post_urn is null;
    update posts_agendados set publicar_em = publicar_em - interval '${10000 - n} days', status = 'pendente', etapa = null, container_id = null,
      tentativas = 0, tentar_apos = null, erro = null, atualizado_em = now()
      where not teste and publicar_em > now() + interval '5000 days';
  end $$;`);
  return simulacao({ a });
}

// Cancelar linhas que ainda não saíram de uma rede (27/12: o Instagram das ordens 05 a 18 já foi programado direto no
// app e sairia repetido). Não apaga: a linha fica "cancelado" e nenhuma rodada, empurrão ou importação a reativa.
async function cancelar({ rede, ordens, motivo } = {}, { a = armazem() } = {}) {
  if (!REDES.includes(rede)) throw erro('Rede inválida.');
  const lista = [...new Set((Array.isArray(ordens) ? ordens : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 99);
  if (!lista.length) throw erro('Diga quais ordens cancelar.');
  const db = banco(a);
  const feitos = await db.q(`update posts_agendados set status = 'cancelado', etapa = null, tentar_apos = null,
      erro = $3, atualizado_em = now()
    where rede = $1 and not teste and ordem = any($2::int[]) and status in ('pendente', 'erro') and media_id is null and post_urn is null
    returning *`, [rede, lista, String(motivo || 'Cancelado pelo Pedro na tela.').slice(0, 300)]);
  const todas = await db.q('select ordem, status from posts_agendados where rede = $1 and not teste and ordem = any($2::int[])', [rede, lista]);
  const canceladas = feitos.map((r) => r.ordem).sort((x, y) => x - y);
  return {
    rede, canceladas,
    nao_mexidas: todas.filter((r) => !canceladas.includes(r.ordem)).map((r) => ({ ordem: r.ordem, status: r.status })).sort((x, y) => x.ordem - y.ordem),
    nao_existem: lista.filter((n) => !todas.some((r) => r.ordem === n)),
  };
}

async function pausarRede(rede, pausada, { a = armazem() } = {}) {
  if (!REDES.includes(rede)) throw erro('Rede inválida.');
  const cfg = await lerCfg(a);
  const novo = await salvarCfg(a, { pausadas: { ...(cfg.pausadas || {}), [rede]: !!pausada } });
  return { pausadas: pausadas(novo) };
}

// Repetir uma linha em erro (depois de o Pedro conferir que o post não saiu).
async function repetir(id, { a = armazem() } = {}) {
  const db = banco(a);
  const r = (await db.q(`update posts_agendados set status = 'pendente', etapa = null, container_id = null, tentativas = 0, tentar_apos = null, erro = null, atualizado_em = now()
    where id = $1 and status = 'erro' and media_id is null and post_urn is null returning *`, [Number(id)]))[0];
  if (!r) throw erro('Só dá para repetir um post em erro que não chegou a sair.', 409, 'ESTADO');
  return publica(r);
}

// Teste com o post 01: Instagram como Trial Reel (só não seguidores veem; graduação manual) e LinkedIn só para conexões.
async function testar(rede, { deps = {} } = {}) {
  if (!REDES.includes(rede)) throw erro('Rede inválida.');
  const a = deps.armazem || armazem(); const db = banco(a); const ctx = ctxPadrao(deps);
  const base = (await db.q('select * from posts_agendados where rede = $1 and not teste order by ordem limit 1', [rede]))[0];
  if (!base) throw erro('Importe o calendário primeiro.', 409, 'VAZIO');
  if (!base.video_url) throw erro(`O vídeo ${base.arquivo} ainda não foi enviado.`, 409, 'SEM_VIDEO');
  const atual = (await db.q('select * from posts_agendados where rede = $1 and teste and ordem = $2', [rede, base.ordem]))[0];
  if (atual?.status === 'publicando') return processar(db, a, atual, ctx, ctx.agora() + (deps.orcamentoMs ?? 200000), deps);
  if (atual?.status === 'publicado') throw erro(rede === 'linkedin' ? 'O teste já saiu. Apague o teste antes de testar de novo.' : rede === 'tiktok' ? 'O teste já saiu no TikTok (só você vê).' : 'O teste já saiu no Instagram (Trial Reel).', 409, 'JA_TESTADO');
  const r = (await db.q(`insert into posts_agendados (ordem, rede, teste, titulo, tipo, arquivo, publicar_em, video_url, video_bytes, legenda, status, tentativas)
    values ($1, $2, true, $3, $4, $5, now(), $6, $7, $8, 'publicando', 1)
    on conflict (rede, ordem, teste) do update set status = 'publicando', etapa = null, container_id = null, erro = null, tentativas = posts_agendados.tentativas + 1,
      video_url = excluded.video_url, legenda = excluded.legenda, atualizado_em = now()
    where posts_agendados.status = 'erro'
    returning *`, [base.ordem, rede, base.titulo, base.tipo, base.arquivo, base.video_url, base.video_bytes, base.legenda]))[0];
  if (!r) throw erro('Já existe um teste em andamento.', 409, 'EM_ANDAMENTO');
  return processar(db, a, r, ctx, ctx.agora() + (deps.orcamentoMs ?? 200000), deps);
}

// Diagnóstico do Instagram SEM publicar: cria o contêiner com os mesmos parâmetros da fila e acompanha o processamento.
// Nunca chama media_publish (um contêiner não publicado expira sozinho em 24 h). Devolve tudo o que a Meta respondeu.
async function diagnosticarInstagram(ordem, { deps = {}, rede = 'instagram' } = {}) {
  if (!ehInstagram(rede)) throw erro('Rede inválida.');
  const a = deps.armazem || armazem(); const db = banco(a); const ctx = await ctxInstagram(ctxPadrao(deps), rede);
  if (!ctx.igId) throw erro(`Falta configurar a conta ${NOME_REDE[rede]} na Vercel.`, 503, 'CONFIG');
  const r = (await db.q('select * from posts_agendados where rede = $2 and not teste and ordem = $1', [Number(ordem), rede]))[0];
  if (!r) throw erro('Ordem não encontrada no Instagram.', 404, 'VAZIO');
  if (!r.video_url) throw erro(`O vídeo ${r.arquivo} ainda não foi enviado.`, 409, 'SEM_VIDEO');
  const out = { ordem: r.ordem, arquivo: r.arquivo, legenda_caracteres: String(r.legenda).length, hashtags: contarHashtags(r.legenda), passos: [] };
  const passo = (nome, f) => f().then((x) => { out.passos.push({ passo: nome, ok: true, resposta: x }); return x; }, (e) => { out.passos.push({ passo: nome, ok: false, ...detalheErro(e, r) }); return null; });
  await passo('conta', () => ctx.graph('GET', ctx.igId, { fields: 'id,username' }));
  await passo('limite', () => ctx.graph('GET', `${ctx.igId}/content_publishing_limit`, { fields: 'config,quota_usage' }));
  const c = await passo('criar_container', () => ctx.graph('POST', `${ctx.igId}/media`, { media_type: 'REELS', video_url: r.video_url, caption: r.legenda, share_to_feed: true, ...(r.conteudo_ia ? { is_ai_generated: true } : {}) }));
  if (!c?.id) return out;
  const fim = ctx.agora() + (deps.orcamentoMs ?? 180000);
  for (;;) {
    const st = await passo('status_container', () => ctx.graph('GET', String(c.id), { fields: 'status_code,status' }));
    if (!st || ['FINISHED', 'ERROR', 'EXPIRED', 'PUBLISHED'].includes(st.status_code) || ctx.agora() + ctx.pollMs > fim) break;
    out.passos.pop(); await ctx.sleep(ctx.pollMs);
  }
  out.container_id = String(c.id);
  return out;
}

async function apagarTesteLinkedin({ deps = {} } = {}) {
  const a = deps.armazem || armazem(); const db = banco(a); const ctx = ctxPadrao(deps);
  const r = (await db.q("select * from posts_agendados where rede = 'linkedin' and teste and status = 'publicado' order by id desc limit 1"))[0];
  if (!r?.post_urn) throw erro('Não há teste publicado no LinkedIn para apagar.', 404, 'SEM_TESTE');
  const { api } = await acessoLinkedin(a, ctx);
  await api.json('DELETE', `${API_LI}/posts/${encodeURIComponent(r.post_urn)}`, undefined, { 'X-RestLi-Method': 'DELETE' });
  await db.q('delete from posts_agendados where id = $1', [r.id]);
  return { apagado: r.post_urn };
}

async function painel({ a = armazem(), env = process.env, deps = {} } = {}) {
  const cfg = await lerCfg(a);
  const linhas = await listar({ a });
  let linkedin = null; try { linkedin = await (deps.linkedin || require('./linkedin')).estado(); } catch { /* sem leitura */ }
  // TikTok: só o estado (nenhum segredo). Diz se dá para publicar e, se não, o que falta.
  let tiktok = null;
  try { const t = await (deps.tiktok || require('./tiktok')).estado(); tiktok = { configurado: t.configurado, conectado: t.conectado, venceu: t.venceu, nome: t.nome, ultima_privacidade: t.privacidade, faltando: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'].filter((k) => !env[k]) }; } catch { /* sem leitura */ }
  const meta = deps.meta || require('./meta');
  let avz = null; try { avz = await contaAvanteza(deps, env); } catch { /* sem leitura agora */ }
  return {
    chave: chave(env, cfg), pausadas: pausadas(cfg), linkedin, tiktok,
    instagram: { configurado: !!(meta.config().token && meta.config().igId), faltando: ['META_PAGE_ACCESS_TOKEN', 'META_IG_USER_ID'].filter((k) => !env[k]) },
    instagram_avanteza: { configurado: !!avz, origem: avz?.origem || null, faltando: avz ? [] : ENV_AVANTEZA.filter((k) => !env[k]) },
    redes: REDES.map((r) => ({ id: r, nome: NOME_REDE[r] })),
    email_alerta: !!env.RESEND_API_KEY, linhas,
  };
}

module.exports = {
  importar, validarCalendario, listar, simulacao, rodada, testar, apagarTesteLinkedin, empurrar, repetir, definirAtivo, painel, avisar,
  cancelar, pausarRede, pausadas, detalheErro, diagnosticarInstagram, REDES, NOME_REDE,
  chave, paraUtc, emBrasilia, diaBrasilia, commentaryLinkedin, reivindicar, banco, HOST_VIDEO, ARQUIVO, MAX_TENTATIVAS, SCHEMA,
};
