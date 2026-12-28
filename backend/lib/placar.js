// Placar real: liga cada post publicado PELA FERRAMENTA aos atributos de como ele foi feito (linha editorial, formato, quem
// escreveu, tipo de gancho, notas do júri e do painel) e mede pelo que importa para crescer: ENVIOS e SALVOS por mil
// alcançados, alcance e seguidores ganhos. Antes a ferramenta lia as métricas só quando o Pedro apertava "Atualizar",
// sobrescrevia o histórico e comparava o painel com curtidas; nada disso voltava para a produção.
//
//  - coletar(): lê os insights (uma vez por dia, pelo piloto, ou pelo botão), guarda a foto do dia, uma série curta por post
//    (a curva das primeiras duas semanas) e o placar compacto em config.meu_placar.
//  - calcular(): função pura. Poucos posts = indício, nunca "vencedor": cada grupo traz n e a amostra mínima.
//  - pesos(): o que o placar manda de volta para a produção (formato e redator), sempre com 20% de exploração para o que
//    ainda tem pouco dado. Sem dado suficiente, não decide nada (a produção segue no rodízio).
const MI = require('./meuInstagram');
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');

const TIPO_SERIE = 'metrica';
const MIN_GRUPO = 3;          // menos que isso num grupo: não entra em decisão
const MIN_CALIBRAR = 10;      // pares (nota × resultado) para dizer se júri ou painel acertam
const EXPLORACAO = 0.2;
const DIAS_SERIE = 14; const PONTOS_SERIE = 16;
const conta = () => ACCOUNT.ig_id;
const arred = (n, d = 1) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
const porMil = (parte, alcance) => (parte == null || !alcance ? null : (parte / alcance) * 1000);
const med = (xs) => MI.mediana(xs.filter((x) => x != null && Number.isFinite(x)));

// Como o conteúdo foi feito. Lido do documento na hora do placar (nada novo é gravado na produção).
function fichaDe(c) {
  if (!c) return null;
  const top = c.top || null; const v = top?.versoes?.[top?.escolha?.versao];
  const capa = v?.capas?.[top?.escolha?.capas?.[0] ?? 0];
  const mec = String(capa?.mecanismo || '');
  return {
    content_id: c.id, titulo: String(c.titulo || '').slice(0, 90),
    linha: c.video ? 'video' : top ? (['opiniao', 'historia', 'como_fazer', 'caso'].includes(top.entrada?.modo) ? top.entrada.modo : 'noticia') : 'outro',
    origem: top?.origem || c.reciclagem?.origem || c.origem?.tipo || null,
    formato: c.video ? 'reel' : top?.formato || c.formato || null,
    redator: top?.mentes?.roteiro || v?.mente || c.video?.mente || null,
    capa_de: mec.startsWith('mente:') ? mec.slice(6) : (mec ? 'juri' : null),
    gancho: mec && !mec.startsWith('mente:') ? mec.slice(0, 30) : null,
    estilo_video: c.video?.estilo || null,
    nota_juri: Number.isFinite(top?.escolha?.nota) ? top.escolha.nota : null,
    nota_painel: Number.isFinite(top?.painel?.nota) ? top.painel.nota : null,
    // Plano dos 3 motores: de qual motor e de qual tema veio a peça (o ciclo de medição julga por aqui)
    motor: c.motor?.id || null, motor_pauta: c.motor?.pauta || null, abertura: c.ficha?.abertura || null,
    // Motor de curiosidade (02/12): o placar de 48 h pesa por nicho, por molde de abertura e por página de origem.
    nicho: c.curiosidade?.nicho || c.ficha?.nicho || null,
    molde_abertura: c.curiosidade?.molde || (c.ficha?.abertura ? require('./curiosidade/regras').moldeDe(c.ficha.abertura) : null),
    pagina_origem: c.curiosidade?.pagina_origem || c.repost?.conta || null,
  };
}

function resumo(posts) {
  const ps = posts.filter((p) => p.alcance);
  const seg = ps.filter((p) => p.seguidores_ganhos != null);
  return {
    n: ps.length,
    alcance: arred(med(ps.map((p) => p.alcance)), 0),
    envios_mil: arred(med(ps.map((p) => porMil(p.compartilhamentos, p.alcance)))),
    salvos_mil: arred(med(ps.map((p) => porMil(p.salvamentos, p.alcance)))),
    seguidores: seg.length ? seg.reduce((s, p) => s + p.seguidores_ganhos, 0) : null,
  };
}

const ranks = (xs) => { const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = new Array(xs.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; };
function spearman(a, b) {
  if (a.length < 3) return null;
  const ra = ranks(a); const rb = ranks(b); const n = a.length; const ma = ra.reduce((s, x) => s + x, 0) / n; const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0; let da = 0; let db = 0; for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}
// A nota prevê o resultado? Resultado = envios + salvos por mil alcançados.
function calibrar(pares) {
  const ok = pares.filter((p) => p.nota != null && p.resultado != null);
  const r = spearman(ok.map((p) => p.nota), ok.map((p) => p.resultado));
  const n = ok.length;
  return {
    n, correlacao: r == null ? null : arred(r, 2), amostra: n >= MIN_CALIBRAR ? 'suficiente' : 'pequena',
    acerta: n >= MIN_CALIBRAR && r != null ? r >= 0.3 : null,
    leitura: n < MIN_CALIBRAR ? `Ainda poucos posts com nota e resultado (${n}); preciso de ${MIN_CALIBRAR} para dizer se a nota acerta.`
      : r >= 0.3 ? 'A nota acompanha o resultado real: quem tira nota alta costuma ser mais enviado e salvo.'
        : 'A nota NÃO acompanha o resultado real: nota alta não tem trazido mais envios nem salvos.',
  };
}

// Pura. `posts`: os posts da foto mais recente (meuInstagram.atualizar). `fichas`: Map content_id → fichaDe(doc).
function calcular(posts = [], fichas = new Map()) {
  const maduros = posts.filter((p) => p.maduro && p.alcance);
  const meus = maduros.filter((p) => !p.da_ferramenta);
  const dela = maduros.filter((p) => p.da_ferramenta).map((p) => ({ ...p, ficha: fichas.get(p.content_id) || null }));
  const base = resumo(meus);
  const grupo = (campo) => {
    const m = new Map();
    for (const p of dela) { const k = p.ficha?.[campo]; if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
    return [...m.entries()].map(([valor, ps]) => {
      const r = resumo(ps);
      return { valor, ...r, amostra: r.n >= MIN_GRUPO ? 'suficiente' : 'pequena', contra_os_seus: base.envios_mil && r.envios_mil != null ? arred(r.envios_mil / base.envios_mil, 2) : null };
    }).sort((a, b) => (b.envios_mil ?? -1) - (a.envios_mil ?? -1) || b.n - a.n);
  };
  const resultado = (p) => { const e = porMil(p.compartilhamentos, p.alcance); const s = porMil(p.salvamentos, p.alcance); return e == null && s == null ? null : (e || 0) + (s || 0); };
  const dims = { motor: grupo('motor'), linha: grupo('linha'), formato: grupo('formato'), redator: grupo('redator'), capa_de: grupo('capa_de'), gancho: grupo('gancho'), origem: grupo('origem'), estilo_video: grupo('estilo_video'), nicho: grupo('nicho'), molde_abertura: grupo('molde_abertura'), pagina_origem: grupo('pagina_origem') };
  return {
    seus: base, ferramenta: resumo(dela), sem_ficha: dela.filter((p) => !p.ficha).length,
    por: dims,
    calibracao: {
      juri: calibrar(dela.map((p) => ({ nota: p.ficha?.nota_juri ?? null, resultado: resultado(p) }))),
      painel: calibrar(dela.map((p) => ({ nota: p.ficha?.nota_painel ?? null, resultado: resultado(p) }))),
    },
    pesos: { formato: pesos(dims.formato), redator: pesos(dims.redator), nicho: pesos(dims.nicho), molde_abertura: pesos(dims.molde_abertura), pagina_origem: pesos(dims.pagina_origem) },
    regras: { min_grupo: MIN_GRUPO, min_calibrar: MIN_CALIBRAR, exploracao: EXPLORACAO, medida: 'envios e salvos por mil alcançados; só posts com mais de 48 h' },
  };
}

// Pesos para a produção: proporcional aos envios por mil dos grupos com amostra suficiente. Precisa de pelo menos 2 grupos
// medidos; senão devolve null e a produção segue no rodízio. (A exploração é aplicada em `sortear`.)
function pesos(grupos) {
  const ok = (grupos || []).filter((g) => g.n >= MIN_GRUPO && g.envios_mil != null);
  if (ok.length < 2) return null;
  const total = ok.reduce((s, g) => s + Math.max(0.05, g.envios_mil), 0);
  return Object.fromEntries(ok.map((g) => [g.valor, arred(Math.max(0.05, g.envios_mil) / total, 3)]));
}

// Escolhe uma opção: 80% pelo peso medido, 20% repartido por igual entre TODAS as opções (o que tem pouco dado continua
// sendo testado). `u` é um número em [0,1) (determinístico em quem chama). Sem pesos: null (quem chama usa o rodízio).
function sortear(opcoes, pesosDim, u) {
  if (!pesosDim || !opcoes?.length) return null;
  const medidos = opcoes.filter((o) => pesosDim[o] > 0); if (medidos.length < 2) return null;
  const soma = medidos.reduce((s, o) => s + pesosDim[o], 0);
  const p = opcoes.map((o) => (1 - EXPLORACAO) * ((pesosDim[o] || 0) / soma) + EXPLORACAO / opcoes.length);
  let acc = 0; const x = Math.min(0.999999, Math.max(0, Number(u) || 0));
  for (let i = 0; i < opcoes.length; i++) { acc += p[i]; if (x < acc) return opcoes[i]; }
  return opcoes[opcoes.length - 1];
}

// ── Coleta ──────────────────────────────────────────────────────────────────
async function fichasDosPosts(posts, a) {
  const m = new Map();
  for (const id of [...new Set(posts.filter((p) => p.da_ferramenta && p.content_id).map((p) => p.content_id))].slice(0, 80)) {
    try { const r = await a.conteudos.obter(conta(), id); if (r?.doc) m.set(id, fichaDe(r.doc)); } catch { /* conteúdo apagado: fica sem ficha */ }
  }
  return m;
}

// Série curta por post: um ponto por dia nas duas primeiras semanas (depois disso o post já deu o que tinha de dar).
async function guardarSerie(posts, a, agora) {
  if (!a?.radar) return 0; let n = 0;
  for (const p of posts) {
    if (!p.alcance || agora - Date.parse(p.publicado_em) > DIAS_SERIE * 86400000) continue;
    try {
      const atual = (await a.radar.obter(conta(), TIPO_SERIE, String(p.id)))?.doc || { id: String(p.id), content_id: p.content_id || null, da_ferramenta: !!p.da_ferramenta, tipo: p.tipo, publicado_em: p.publicado_em, pontos: [] };
      const ult = atual.pontos[atual.pontos.length - 1];
      if (ult && agora - Date.parse(ult.em) < 20 * 3600000) continue;
      atual.pontos = [...atual.pontos, { em: new Date(agora).toISOString(), idade_h: p.idade_h, alcance: p.alcance, envios: p.compartilhamentos ?? null, salvos: p.salvamentos ?? null, seguidores: p.seguidores_ganhos ?? null }].slice(-PONTOS_SERIE);
      await a.radar.salvar(conta(), TIPO_SERIE, atual.id, atual); n++;
    } catch { /* um post sem série não derruba a coleta */ }
  }
  return n;
}

// Arquivo de posts: a foto diária só cobre os últimos 90 dias e é sobrescrita. Aqui cada post maduro fica guardado (compacto) para o
// diagnóstico e o painel de crescimento enxergarem além de 90 dias com o tempo. Um documento só, no máximo 600 posts.
const ARQ_TIPO = 'arquivo_posts'; const ARQ_MAX = 600;
const compacto = (p) => ({ id: p.id, tipo: p.tipo, publicado_em: p.publicado_em, legenda: String(p.legenda || '').slice(0, 160), permalink: p.permalink || null, alcance: p.alcance ?? null, visualizacoes: p.visualizacoes ?? null, salvamentos: p.salvamentos ?? null, compartilhamentos: p.compartilhamentos ?? null, curtidas: p.curtidas ?? null, comentarios: p.comentarios ?? null, seguidores_ganhos: p.seguidores_ganhos ?? null, visitas_ao_perfil: p.visitas_ao_perfil ?? null, tempo_medio_s: p.tempo_medio_s ?? null, duracao_s: p.duracao_s ?? null, da_ferramenta: !!p.da_ferramenta, content_id: p.content_id || null });
async function arquivarPosts(posts, a) {
  if (!a?.radar) return 0;
  try {
    const atual = (await a.radar.obter(conta(), ARQ_TIPO, 'todos'))?.doc?.posts || [];
    const por = new Map(atual.map((p) => [String(p.id), p]));
    for (const p of posts.filter((x) => x.maduro && x.alcance)) por.set(String(p.id), compacto(p));   // post maduro atualiza o registro; imaturo nunca grava
    const lista = [...por.values()].sort((x, y) => Date.parse(y.publicado_em) - Date.parse(x.publicado_em)).slice(0, ARQ_MAX);
    await a.radar.salvar(conta(), ARQ_TIPO, 'todos', { posts: lista, atualizado_em: new Date().toISOString() });
    return lista.length;
  } catch { return 0; /* o arquivo é um extra: falhar aqui não derruba a coleta */ }
}
async function lerArquivo(a = armazem()) {
  try { return a?.radar ? ((await a.radar.obter(conta(), ARQ_TIPO, 'todos'))?.doc?.posts || []) : []; } catch { return []; }
}

// Desde 21/12/2026 a Meta devolve alcance 0 para TODOS os posts, até os que já tinham milhares, quando a Página do Facebook
// perde a ligação com o Instagram (no mesmo dia os Reels passaram a ser recusados, 2207085). Zero em tudo não é resultado:
// é falta de leitura. Só vale com pelo menos 5 posts maduros, para um perfil novo não cair aqui.
const semLeitura = (posts = []) => { const m = posts.filter((p) => p.maduro); return m.length >= 5 && m.every((p) => !p.alcance); };
// Volta para cada post a última leitura real guardada no arquivo; o que nunca teve leitura fica vazio (null), nunca 0.
const CAMPOS_LIDOS = ['alcance', 'visualizacoes', 'salvamentos', 'compartilhamentos', 'seguidores_ganhos', 'visitas_ao_perfil', 'tempo_medio_s'];
function comUltimaLeitura(posts, arquivo) {
  const por = new Map(arquivo.map((p) => [String(p.id), p]));
  return posts.map((p) => { const v = por.get(String(p.id)); return { ...p, interacoes: null, assistido_pct: null, ...Object.fromEntries(CAMPOS_LIDOS.map((k) => [k, v?.[k] ?? null])) }; });
}
const AVISO_SEM_LEITURA = 'O Instagram parou de mandar os números (veio zero em todos os posts). Mostro a última leitura boa. Confira no Meta Business Suite se a Página do Facebook está ativa e ligada ao Instagram.';
// Um aviso no celular quando os números param e outro quando voltam (nunca repete enquanto o estado não muda).
async function avisarLigacao(parou, a, deps) {
  try {
    const antes = (await a.config.obter(conta())).instagram_sem_leitura === true;
    if (antes === parou) return;
    await a.config.salvar(conta(), { instagram_sem_leitura: parou });
    await (deps.notificar || ((o) => require('./push').notificar(o)))({ corpo: parou ? AVISO_SEM_LEITURA : 'O Instagram voltou a mandar os números. A ligação com a Página voltou: já dá para testar um vídeo.', tag: 'instagram-ligacao', url: '/' });
  } catch { /* aviso nunca derruba a coleta */ }
}

// Lê os insights, guarda a foto, a série e o placar. Usada pelo botão "Atualizar" e pela coleta diária do piloto.
async function coletar({ agora = Date.now(), orcamentoMs = 45000, deps = {} } = {}) {
  const a = deps.armazem || armazem();
  const daFerramenta = new Map(); const duracoes = new Map();
  try { (await (deps.listarPublicacoes || (() => require('./publicador').listarPublicacoes()))()).filter((p) => p.estado === 'publicada' && p.ig_media_id).forEach((p) => daFerramenta.set(String(p.ig_media_id), p.content_id)); } catch { /* sem banco: nenhum marcado */ }
  // Reels editados aqui: a duração do vídeo deixa o painel mostrar quanto dele as pessoas assistem
  if (a?.duravel) {
    for (const [mid, cid] of daFerramenta) {
      if (!String(cid || '').startsWith('vd_')) continue;
      try { const d = (await a.conteudos.obter(conta(), cid))?.doc; const s = d?.motion?.duracao_s || d?.video?.resultado?.duracao_s; if (s) duracoes.set(mid, Number(s)); } catch { /* sem documento: sem porcentagem */ }
    }
  }
  const snapshot = await (deps.atualizar || MI.atualizar)({ daFerramenta, duracoes, agora, orcamentoMs });
  let placar = null; let pontos = 0;
  const parou = !snapshot.parcial && semLeitura(snapshot.posts);
  if (parou) { snapshot.avisos = [AVISO_SEM_LEITURA, ...(snapshot.avisos || [])]; snapshot.sem_leitura = true; }
  if (a?.duravel) {
    if (parou) snapshot.posts = comUltimaLeitura(snapshot.posts, await lerArquivo(a));
    if (!snapshot.parcial) await avisarLigacao(parou, a, deps);
    const fichas = await fichasDosPosts(snapshot.posts, a);
    placar = { ...calcular(snapshot.posts, fichas), gerado_em: snapshot.gerado_em, parcial: !!snapshot.parcial };
    // Ciclo dos 3 motores: julga as peças com 48 h+, fila de variações, pesos e o relatório de segunda (falha não derruba a coleta).
    if (!snapshot.parcial && !parou && !deps.semMotores) {
      try { await (deps.aposColeta || ((ps, o) => require('./motores').aposColeta(ps, o)))(snapshot.posts.map((p) => ({ ...p, ficha: p.content_id ? fichas.get(p.content_id) || null : null })), { agora }); } catch { /* o ciclo dos motores é um extra da coleta */ }
    }
    // Leitura parcial (tempo esgotado) não substitui um placar completo de hoje.
    await a.config.salvar(conta(), { meu_instagram: snapshot, ...(snapshot.parcial ? {} : { meu_placar: placar }) });
    if (!parou) { // leitura repetida não vira ponto novo na curva nem registro novo no arquivo
      pontos = await guardarSerie(snapshot.posts, a, agora);
      await arquivarPosts(snapshot.posts, a);
    }
  }
  return { snapshot, placar, pontos_gravados: pontos };
}

async function ler() {
  const a = armazem(); if (!a?.duravel) return null;
  return (await a.config.obter(conta())).meu_placar || null;
}

module.exports = { semLeitura, comUltimaLeitura, arquivarPosts, lerArquivo, fichaDe, calcular, calibrar, pesos, sortear, coletar, ler, spearman, guardarSerie, TIPO_SERIE, MIN_GRUPO, MIN_CALIBRAR, EXPLORACAO };
