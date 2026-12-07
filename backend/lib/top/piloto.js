// Piloto automático do carrossel "top": produz sozinho, o Pedro só aprova.
//  - Produção: de manhã cedo até a noite, pega a próxima pauta (descoberta de notícias, já triada e priorizada), cria o
//    carrossel e avança o pipeline até ter a meta do dia + reserva PRONTOS para aprovar.
//  - Aprovação: duas janelas (padrão 8h e 14h) com UM aviso cada ("N carrosséis prontos para aprovar").
//  - Publicação: aprovar AGENDA no próximo horário livre da grade; no horário, publica pelo fluxo existente.
//    Nada é publicado sem aprovação; publicação pausada ou acesso aberto seguram tudo na agenda.
// Cada chamada de `rodada` cabe no limite da função (≈45 s). Quem chama: o agendador (GitHub Actions a cada 10 min),
// a rotina diária da Vercel e o app aberto.
const crypto = require('crypto');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const T = require('./pipeline');

const conta = () => ACCOUNT.ig_id;
const PADRAO = Object.freeze({
  // Pedido do Pedro (21/11, depois da hipótese "qualidade, não quantidade" do mesmo dia): 40 peças por dia em 3 modelos.
  // "mix" diz quantas de cada; meta_dia é a soma. frase = post de 1 imagem para repostar nos stories; noticia = carrossel/
  // estático/ensaio topo de funil; marca = "Por trás da marca". A fila de aprovação segue ordenada pela prioridade estratégica.
  ativo: true, meta_dia: 4, reserva: 1, candidatos_max_dia: 90, paralelo: 3,
  // 22/11: o Pedro tirou o ensaio e o post único (manchete + foto) da fila: notícia = 0. As vagas vão para marca e Quem é ele?.
  // 30/11 (plano dos 3 motores, aprovado pelo Pedro): de 40 para 2 a 4 peças por dia. "Por trás da marca" e "Quem é ele?" saem
  // (fotos de terceiros e quase nenhum envio); frase fica em 1 (para os stories); entram os motores (backend/lib/motores):
  // conta = Conta do dono (carrossel, dia útil), acervo = Reel do tema campeão, nostalgia = Reel de nostalgia (a partir da semana 2).
  mix: { frase: 1, noticia: 0, marca: 0, revelacao: 0, conta: 1, acervo: 1, nostalgia: 1 },
  inicio_producao: '03:00', fim_producao: '23:30', // começa de madrugada (às 8h já há peças prontas) e vai até 23:30 (21/11)
  horarios: ['09:00', '11:00', '12:30', '15:00', '17:00', '18:30', '20:00', '21:30'],
  janelas_aprovacao: ['08:00', '14:00'],
  // 'auto' reparte as vagas pelo placar real (envios por mil de cada formato, com 20% de teste); sem dado suficiente, faz o rodízio dos quatro.
  roteiros_dia: 1, // roteiros de Reels aprovados pelos fiscais por dia (aba Vídeos); 0 desliga
  formato_padrao: 'auto', // 'auto' | 'estatico' (1 imagem + legenda longa) | 'ensaio' (texto corrido escuro) | 'alterna' (tweet saiu da produção em 21/11)
});
// Formatos que o piloto pode pedir ao pipeline; 'alterna' roda tweet → ensaio → estatico para o feed variar.
// 21/11: o Pedro tirou o formato "tweet" (manchete + foto de banco) da produção. Continua existindo para criar à mão.
const FORMATOS_PILOTO = ['estatico', 'ensaio', 'alterna', 'auto'];
const FORMATOS_AUTO = ['estatico', 'ensaio'];
const RODIZIO = ['ensaio', 'estatico'];
const TIPOS = ['frase', 'noticia', 'marca', 'revelacao', 'conta', 'acervo', 'nostalgia', 'repost', 'curiosidade', 'historia'];
const MOTORES_LINHA = new Set(['conta', 'acervo', 'nostalgia']);
// Tempo de cada rodada: 240 s (a função tem 300 s no plano Pro); PILOTO_ORCAMENTO_MS muda.
const ORCAMENTO_MS = () => Number(process.env.PILOTO_ORCAMENTO_MS) || 240000;
// Tipo de cada peça criada pelo piloto (as linhas próprias do Pedro contam como notícia: ocupam a vaga do feed).
const tipoDe = (x) => (MOTORES_LINHA.has(x.linha) ? x.linha : x.linha === 'historia' ? 'historia' : x.linha === 'repost' ? 'repost' : x.linha === 'curiosidade' ? 'curiosidade' : x.linha === 'frase' ? 'frase' : x.linha === 'revelacao' ? 'revelacao' : x.linha === 'marca' || x.formato === 'marca' ? 'marca' : 'noticia');
const mixDe = (cfg) => ({ ...PADRAO.mix, ...(cfg.mix || {}) });
const proximoDoRodizio = (ultimo) => RODIZIO[(RODIZIO.indexOf(ultimo) + 1) % RODIZIO.length]; // desconhecido (-1) → ensaio
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status, code: 'PILOTO' });

// Brasília é UTC−3 o ano todo (sem horário de verão desde 2019).
const OFFSET_MS = 3 * 3600000;
const diaSP = (t) => new Date(t - OFFSET_MS).toISOString().slice(0, 10);
const horaSP = (t) => new Date(t - OFFSET_MS).toISOString().slice(11, 16);
const instante = (dia, hhmm) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const proximoDia = (dia) => new Date(Date.parse(`${dia}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

function validar(patch = {}) {
  const out = {};
  if ('ativo' in patch) { if (typeof patch.ativo !== 'boolean') throw erro('ativo deve ser verdadeiro ou falso.'); out.ativo = patch.ativo; }
  const inteiro = (k, min, max) => { if (!(k in patch)) return; const n = Number(patch[k]); if (!Number.isInteger(n) || n < min || n > max) throw erro(`${k} deve ser um inteiro de ${min} a ${max}.`); out[k] = n; };
  inteiro('meta_dia', 1, 60); inteiro('reserva', 0, 5); inteiro('candidatos_max_dia', 1, 150); inteiro('roteiros_dia', 0, 15); inteiro('paralelo', 1, 4);
  if ('mix' in patch) {
    const m = patch.mix || {}; const mix = {};
    for (const k of TIPOS) { const n = Number(m[k] ?? 0); const lim = k === 'repost' ? 80 : 40; if (!Number.isInteger(n) || n < 0 || n > lim) throw erro(`mix.${k} deve ser um inteiro de 0 a ${lim}.`); mix[k] = n; }
    if (!Object.values(mix).some((n) => n > 0)) throw erro('O mix precisa de pelo menos um tipo com quantidade.');
    out.mix = mix; if (!('meta_dia' in patch)) out.meta_dia = Math.max(1, Math.min(60, Object.values(mix).reduce((x, y) => x + y, 0)));
  }
  if ('nostalgia_inicio' in patch) { if (patch.nostalgia_inicio !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(patch.nostalgia_inicio))) throw erro('nostalgia_inicio deve ser uma data AAAA-MM-DD.'); out.nostalgia_inicio = patch.nostalgia_inicio; }
  for (const k of ['inicio_producao', 'fim_producao']) if (k in patch) { if (!HORA.test(patch[k])) throw erro(`${k} deve estar no formato HH:MM.`); out[k] = patch[k]; }
  if ('formato_padrao' in patch) { if (!FORMATOS_PILOTO.includes(patch.formato_padrao)) throw erro(`formato_padrao deve ser ${FORMATOS_PILOTO.slice(0, -1).join(', ')} ou auto.`); out.formato_padrao = patch.formato_padrao; }
  for (const k of ['horarios', 'janelas_aprovacao']) if (k in patch) {
    const l = Array.isArray(patch[k]) ? [...new Set(patch[k].map(String).map((x) => x.trim()))].sort() : null;
    const max = k === 'horarios' ? 48 : 15;
    if (!l || !l.length || l.length > max || !l.every((x) => HORA.test(x))) throw erro(`${k} deve ser uma lista de horários HH:MM (até ${max}).`);
    out[k] = l;
  }
  return out;
}

// Plano dos 3 motores (30/11): aplicado UMA vez sobre a configuração guardada (o Pedro pode mudar depois em Ajustes).
// Notícia, marca e "Quem é ele?" vão a zero, frase a no máximo 1, e entram os motores; a nostalgia começa daqui a 7 dias.
const VERSAO_MOTORES = 9;
// Fábrica de 40 (01/12, decisão do Pedro): o repost com headline vira a base do volume. 34 reposts + 2 frases + os motores,
// 40 horários de 06:00 a 23:40 (um a cada ~27 min) e 3 janelas de aprovação. Aplicado uma vez; o Pedro muda em Ajustes.
const HORARIOS_40 = Array.from({ length: 40 }, (_, i) => { const m = 6 * 60 + Math.round((i * (17 * 60 + 40)) / 39); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
const TETO_DIA = 45; // a Meta aceita 50 publicações em 24 h; 5 ficam de folga para republicar e corrigir
function comPlanoDosMotores(g, agora = Date.now()) {
  if (g.motores_versao >= VERSAO_MOTORES) return null;
  let out = g;
  if (!(g.motores_versao >= 1)) {
    const mixAntes = g.mix || {};
    const mix = { ...mixAntes, noticia: 0, marca: 0, revelacao: 0, frase: Math.min(1, Number(mixAntes.frase ?? 1) || 0), conta: 1, acervo: 1, nostalgia: 1 };
    out = { ...out, mix, nostalgia_inicio: g.nostalgia_inicio || diaSP(agora + 7 * 86400000), motores_aplicado_em: new Date(agora).toISOString() };
  }
  if (!(g.motores_versao >= 2)) {
    const mix = { ...(out.mix || {}), repost: 34, frase: 2 };
    out = { ...out, mix, reserva: Math.max(Number(out.reserva) || 0, 4), horarios: HORARIOS_40, janelas_aprovacao: ['06:30', '11:30', '17:30'], teto_dia: TETO_DIA, fabrica40_aplicada_em: new Date(agora).toISOString() };
  }
  // v3 (02/12, motor de curiosidade): a revisão da fila de 02/12 mostrou que o repost do post inteiro com headline não
  // presta (legenda duplicada, headline sem relação com a imagem, tema fora). Repost e frases vão a 0 até o Pedro aprovar a
  // amostra do motor novo. O código do repost fica (backend/lib/repost.js); nada mais na configuração muda.
  if (!(g.motores_versao >= 3)) out = { ...out, mix: { ...(out.mix || {}), repost: 0, frase: 0 }, curiosidade_v3_aplicada_em: new Date(agora).toISOString() };
  // v4 (02/12, Pedro: "quero as ferramentas de reciclagem funcionando, vídeos sendo reciclados"): o motor de curiosidade
  // entra na produção com 9 Reels por dia (~6 recriados + ~3 reciclados com edição), além da Conta do dono. Sobe depois.
  if (!(g.motores_versao >= 4)) out = { ...out, mix: { ...(out.mix || {}), curiosidade: 9 }, curiosidade_v4_aplicada_em: new Date(agora).toISOString() };
  // v5 (04/12, Pedro mostrou o feed: "é esse modelo de conteúdo reciclável que eu queria, com conteúdo melhor e design
  // melhorado"): o repost com headline VOLTA (15/dia), agora com a IA olhando a capa, filtro por imagem, headline que cita
  // a imagem em rodízio de moldes, e o design novo (arteRepost v2).
  if (!(g.motores_versao >= 5)) out = { ...out, mix: { ...(out.mix || {}), repost: 15 }, repost_v5_aplicada_em: new Date(agora).toISOString() };
  // v6 (04/12, Pedro mandou o modelo dele do carrossel da Samsung: "quero que você siga esse padrão nos carrosséis por
  // trás da marca"): 2 carrosséis "Por trás da marca" por dia no padrão dele (backend/lib/marcas), a história de como a
  // marca começou. O formato antigo (mix.marca, a partir de notícia) continua desligado.
  if (!(g.motores_versao >= 6)) out = { ...out, mix: { ...(out.mix || {}), historia: 2 }, historia_v6_aplicada_em: new Date(agora).toISOString() };
  // v7 (04/12, Pedro aprovou e postou Havaianas, Samsung e Lamborghini e reclamou que "não apareceu mais nenhum post"):
  // 2 por dia era pouco e é o formato que não depende da IA que enxerga. Sobe para 8 por dia (o que ele tiver mudado para
  // mais fica).
  if (!(g.motores_versao >= 7)) out = { ...out, mix: { ...(out.mix || {}), historia: Math.max(8, Number(out.mix?.historia) || 0) }, historia_v7_aplicada_em: new Date(agora).toISOString() };
  // v8 (06/12, Pedro mostrou os Reels de curiosidade: "este modelo não funciona, tira esse de produção"): o motor de
  // curiosidade sai do mix (os que esperavam decisão são arquivados pela limpeza 2 da fila).
  if (!(g.motores_versao >= 8)) out = { ...out, mix: { ...(out.mix || {}), curiosidade: 0 }, curiosidade_v8_desligada_em: new Date(agora).toISOString() };
  // v9 (06/12, Pedro: "recicle 250 reels"): o repost passa a ser SÓ vídeo, até 60 por dia (o que ele tiver posto a mais fica).
  const mix = { ...(out.mix || {}), repost: Math.max(60, Number(out.mix?.repost) || 0) };
  const meta = Object.values(mix).reduce((x, y) => x + (Number(y) || 0), 0);
  return { ...out, mix, repost_so_video: true, meta_dia: Math.max(1, Math.min(60, meta)), motores_versao: VERSAO_MOTORES, reels_v9_aplicada_em: new Date(agora).toISOString() };
}
async function config() {
  const a = armazem(); let g = a?.duravel ? ((await a.config.obter(conta())).piloto || {}) : {};
  const migrado = a?.duravel ? comPlanoDosMotores(g) : null;
  if (migrado) { g = migrado; await a.config.salvar(conta(), { piloto: g }).catch(() => {}); }
  return { ...PADRAO, ...g, mix: { ...PADRAO.mix, ...(g.mix || {}) } };
}
async function salvarConfig(patch) {
  const a = armazem(); if (!a?.duravel) throw erro('O piloto precisa do banco de dados no servidor.', 503);
  const novo = { ...(await config()), ...validar(patch) };
  await a.config.salvar(conta(), { piloto: novo });
  return novo;
}
async function lerEstado() { const a = armazem(); return a?.duravel ? ((await a.config.obter(conta())).piloto_estado || {}) : {}; }
async function gravarEstado(e) { const a = armazem(); if (a?.duravel) await a.config.salvar(conta(), { piloto_estado: e }); }

// ── Agenda ──────────────────────────────────────────────────────────────────────
// Próximo horário livre da grade, a partir de agora + 10 min (hoje ou nos próximos dias).
// Sem limite de posts por dia: se a grade do dia já está toda ocupada, o post entra num horário extra do mesmo dia
// (de 30 em 30 min entre 08:00 e 22:30, a pelo menos 25 min de outro post) em vez de empurrar para amanhã.
function proximoHorario(cfg, ocupados, agora) {
  const livre = (t, folga) => !ocupados.some((o) => Math.abs(Date.parse(o) - t) < folga);
  let dia = diaSP(agora);
  const teto = Number(cfg.teto_dia) > 0 ? Number(cfg.teto_dia) : Infinity;
  for (let d = 0; d < 30; d++, dia = proximoDia(dia)) {
    // Teto do dia (limite da Meta: 50 por 24 h): dia com o teto ocupado passa para o seguinte.
    if (ocupados.filter((o) => diaSP(Date.parse(o)) === dia).length >= teto) continue;
    let cheia = false;
    for (const h of cfg.horarios) {
      const t = instante(dia, h);
      if (t < agora + 10 * 60000) continue;
      if (!livre(t, 60000)) { cheia = true; continue; }
      return new Date(t).toISOString();
    }
    if (cheia) {
      for (let m = 8 * 60; m <= 22 * 60 + 30; m += 30) {
        const t = instante(dia, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
        if (t >= agora + 10 * 60000 && livre(t, 25 * 60000)) return new Date(t).toISOString();
      }
    }
  }
  return null;
}

async function agendar(id, { agora = Date.now() } = {}) {
  const a = armazem(); const cfg = await config(); const est = await lerEstado();
  const agenda = (est.agenda || []).filter((x) => x.id !== id);
  const quando = proximoHorario(cfg, agenda.map((x) => x.publicar_em), agora);
  if (!quando) throw erro('Não há horário livre nos próximos 30 dias.', 409);
  const reg = await a.conteudos.obter(conta(), id); if (!reg) throw erro('Conteúdo não encontrado.', 404);
  const c = reg.doc;
  c.agenda = { publicar_em: quando, agendado_em: new Date(agora).toISOString() };
  c.studio = { ...(c.studio || {}), estado: 'agendado', job: null };
  await a.conteudos.salvar(conta(), id, c, reg.rev);
  await gravarEstado({ ...est, agenda: [...agenda, { id, publicar_em: quando }].sort((x, y) => x.publicar_em.localeCompare(y.publicar_em)) });
  await require('./relogio').agendarEm(Date.parse(quando), { agora }).catch(() => {}); // post para daqui a pouco: garante o tique no horário
  return c;
}

async function desagendar(id) {
  const a = armazem(); const est = await lerEstado();
  await gravarEstado({ ...est, agenda: (est.agenda || []).filter((x) => x.id !== id) });
  const reg = await a.conteudos.obter(conta(), id); if (!reg) return null;
  const c = reg.doc; delete c.agenda; c.studio = { ...(c.studio || {}), estado: 'pronto', job: null };
  await a.conteudos.salvar(conta(), id, c, reg.rev);
  return c;
}

// No horário: entrega para o fluxo de publicação existente (o mesmo do "Aprovar e publicar").
async function publicarAgora(id, deps = {}) {
  const P = require('../publicador');
  await P.exigirAcessoProtegido();
  if ((await P.config()).publish_paused) throw Object.assign(erro('As publicações estão pausadas.', 409), { code: 'PAUSADO' });
  const a = armazem(); const reg = await a.conteudos.obter(conta(), id); if (!reg) throw erro('Conteúdo não encontrado.', 404);
  const c = reg.doc;
  if (c.status !== 'aprovado' || !c.revisao?.aprovada_versao) throw erro('O conteúdo não está aprovado.', 409);
  c.studio = { ...(c.studio || {}), job: crypto.randomUUID(), estado: 'publicando', etapa: 'publicacao', polls: 0 };
  c.agenda = { ...(c.agenda || {}), iniciado_em: new Date().toISOString() };
  await a.conteudos.salvar(conta(), id, c, reg.rev);
  await (deps.enfileirar || ((x) => require('../../routes/studio')._internos.kick(x)))(c);
  return c;
}

// ── Pautas ──────────────────────────────────────────────────────────────────────
const LEGIVEIS = /(agenciabrasil\.ebc\.com\.br|senado\.leg\.br|camara\.leg\.br|gov\.br|bcb\.gov\.br|ibge\.gov\.br|poder360\.com\.br|cnnbrasil\.com\.br|g1\.globo\.com|infomoney\.com\.br|exame\.com|metropoles\.com)/i;
// Pauta de serviço (agenda do dia, resumo, "saiba quais") não vira tese: nem gasta uma tentativa do dia.
const DE_SERVICO = /\b(saiba (quais|o que|como)|leia a agenda|agenda d[eo]s?\b|destaques d|mais destaques|o que (abre|fecha|esperar|muda)|resumo d[aoe]|veja (os|as|o que|quais)|ao vivo|minuto a minuto|hor[oó]scopo|loterias?|mega-sena|quina\b|resultado d[ao] (jogo|sorteio)|indicadores e balan[cç]os)/i;
const deServico = (titulo) => DE_SERVICO.test(String(titulo || ''));
// Pauta que mexe com quem tem CNPJ (imposto, crédito, custo, venda, marketplace, trabalhista) sobe na fila: é o público do perfil.
const PARA_EMPREENDEDOR = /(imposto|tribut|simples nacional|\bmei\b|\bcnpj\b|empresa|empres[aá]rio|empreend|pequen[oa]s? neg[oó]cio|\bpme\b|folha|trabalhist|\bfgts\b|\binss\b|cr[eé]dito|juros|selic|financiamento|capital de giro|inadimpl|fal[eê]ncia|recupera[cç][aã]o judicial|varejo|e-?commerce|marketplace|mercado livre|shopee|amazon|frete|log[ií]stica|importa[cç][aã]o|exporta[cç][aã]o|tarifa|c[aâ]mbio|d[oó]lar|reforma tribut|nota fiscal|\bcbs\b|\bibs\b|\bicms\b|\bpix\b|consumo|vendas|faturamento|burocracia|regulament)/i;
const paraEmpreendedor = (titulo) => PARA_EMPREENDEDOR.test(String(titulo || ''));
function melhorLink(p) {
  const fs = (p.fontes || []).filter((f) => /^https?:\/\//.test(f.url || ''));
  return (fs.find((f) => LEGIVEIS.test(f.url)) || fs[0])?.url || null;
}
// Assunto repetido (21/11: "veio conteúdo repetido"): a mesma notícia chega por veículos diferentes, com id diferente, e
// virava dois posts (ex.: GTA VI na marca e no tweet). Compara as palavras do título com tudo o que o piloto criou nos
// últimos 7 dias, em qualquer formato.
const PARADAS_T = new Set('a o e de da do das dos que um uma para pra com sem no na nos nas em se por como mais mas ao aos as os sua seu suas seus diz diz que apos após entre sobre ate até ja já vai faz tem ser sao são foi era'.split(' '));
const palavrasT = (s) => [...new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((p) => p.length > 2 && !PARADAS_T.has(p)))];
// Títulos de TODO conteúdo dos últimos 7 dias (piloto, criado à mão, testes), lidos no começo de cada rodada.
let recentesRodada = [];
async function carregarRecentes(agora, deps = {}) {
  try {
    const lista = await (deps.recentes ? deps.recentes() : armazem().conteudos.listar(conta()));
    recentesRodada = (lista || []).filter((x) => Date.parse(x.atualizado_em) > agora - 7 * 86400000 && x.resumo?.formato !== 'reels' && x.resumo?.titulo)
      .map((x) => ({ titulo: x.resumo.titulo, em: x.atualizado_em, id: x.id }));
  } catch { recentesRodada = []; }
}
const nomeJaUsado = (nome) => { const n = String(nome || '').toLowerCase().trim(); return n.length >= 3 && recentesRodada.some((x) => x.titulo.toLowerCase().includes(n)); };
function assuntoRepetido(titulo, est, agora) {
  const a = palavrasT(titulo); if (a.length < 3) return null;
  for (const x of [...(est.criados || []), ...recentesRodada]) {
    if (!x.titulo || Date.parse(x.em) < agora - 7 * 86400000 || x.linha === 'frase') continue;
    const b = new Set(palavrasT(x.titulo)); const comum = a.filter((p) => b.has(p)).length;
    if (comum >= 3 && comum / Math.min(a.length, b.size) >= 0.5) return x;
  }
  return null;
}

async function proximaPauta(est, { agora, deps, restante }) {
  const usadas = new Set((est.usadas || []).map((u) => u.id));
  let fila = (est.fila || []).filter((p) => !usadas.has(p.id));
  const velha = !est.fila_em || agora - Date.parse(est.fila_em) > 2 * 3600000;
  est.fila_diag = null;
  if ((!fila.length || velha) && restante() > 32000) {
    // Fim de semana: os feeds de 2 dias trazem poucas notícias e quase todas já foram usadas. Sem pauta nova, olha 5 dias.
    const descobrir = deps.descobrir || require('../descoberta').descobrir;
    let r = await descobrir({ dias: 2 });
    if (!(r.pautas || []).some((p) => !usadas.has(p.id) && melhorLink(p) && !deServico(p.titulo))) r = await descobrir({ dias: 5 });
    const todas = r.pautas || [];
    const sem = todas.filter((p) => !melhorLink(p)).length; const servico = todas.filter((p) => deServico(p.titulo)).length; const ja = todas.filter((p) => usadas.has(p.id)).length;
    fila = todas.filter((p) => !usadas.has(p.id) && melhorLink(p) && !deServico(p.titulo) && !assuntoRepetido(p.titulo, est, agora)).map((p) => ({ id: p.id, titulo: p.titulo, url: melhorLink(p), prioridade: (p.prioridade ?? 0) + (paraEmpreendedor(p.titulo) ? 25 : 0) }))
      .sort((x, y) => (y.prioridade ?? 0) - (x.prioridade ?? 0)).slice(0, 12);
    const fs = r.feeds || []; est.fila_diag = { veio: todas.length, ja_usadas: ja, sem_link: sem, de_servico: servico, viraram_fila: fila.length, feeds_ok: fs.filter((f) => f.ok).length, feeds_total: fs.length, feeds_falhas: fs.filter((f) => !f.ok).map((f) => `${f.id}:${String(f.erro || '').slice(0, 30)}`).slice(0, 6) };
    est.fila_em = new Date(agora).toISOString();
  } else est.fila_diag = { motivo: fila.length ? 'fila ainda válida' : 'sem tempo para descobrir', restante_ms: Math.round(restante()), fila: fila.length };
  fila = fila.filter((p) => !assuntoRepetido(p.titulo, est, agora));
  est.fila = fila;
  return fila.shift() || null;
}

// Pautas de "Por trás da marca": notícias de negócio (faturamento, expansão, franquia…) em que a IA reconhece UMA marca
// conhecida do público brasileiro. Fila própria, renovada a cada 3 h.
// Três recortes (a descoberta traz até 3 acontecimentos por recorte): varejo e lojas, expansão e franquia, marketing e marca.
const PILARES_MARCAS = [
  { id: 'marcas', nome: 'Varejo e lojas de marcas conhecidas', palavras: ['lojas', 'loja', 'varejo', 'unidade', 'unidades', 'rede', 'vendas', 'faturamento', 'receita', 'lucro'] },
  { id: 'marcas_expansao', nome: 'Expansão, franquia e fundador', palavras: ['franquia', 'franquias', 'expansão', 'fundador', 'aquisição', 'investimento', 'abre', 'inaugura', 'IPO'] },
  { id: 'marcas_marketing', nome: 'Marketing e estratégia de marca', palavras: ['marca', 'marcas', 'campanha', 'estratégia', 'consumidor', 'lançamento', 'produto'] },
  { id: 'marcas_gigantes', nome: 'Gigantes e fundadores', palavras: ['fundador', 'fundadora', 'bilhão', 'bilhões', 'valor de mercado', 'IPO', 'dona da', 'dono da', 'holding', 'recorde', 'liderança'] },
  { id: 'marcas_tecnologia', nome: 'Tecnologia e plataformas', palavras: ['aplicativo', 'plataforma', 'startup', 'inteligência artificial', 'streaming', 'delivery', 'e-commerce', 'marketplace'] },
];
const SIS_MARCAS = `Para cada notícia, diga se ela conta a estratégia ou um movimento de negócio de UMA marca/empresa que o público brasileiro comum conhece (ex.: Havaianas, Cacau Show, Coco Bambu, Magalu, iFood, Natura, O Boticário, McDonald's, Nubank). Marca de nicho, órgão público, banco central, governo, pessoa ou setor inteiro não contam. Responda só JSON: {"itens":[{"i":0,"marca":"Nome da marca ou vazio","conhecida":0}]} com "conhecida" de 0 a 10 (quanto o público geral reconhece a marca).`;
// "Quem é ele?": notícias de dinheiro de UMA pessoa famosa (onde investiu, quanto rendeu, empresa que criou ou vendeu).
const PILARES_PESSOAS = [
  { id: 'pessoas_invest', nome: 'Investimentos de famosos', palavras: ['investiu', 'investimento', 'investidor', 'investidora', 'aporte', 'sócio', 'sócia', 'participação', 'startup', 'fundo'] },
  { id: 'pessoas_fortuna', nome: 'Fortuna e negócios de famosos', palavras: ['fortuna', 'bilionário', 'bilionária', 'milionário', 'patrimônio', 'empresário', 'empresária', 'vendeu', 'comprou', 'herdeiro'] },
  { id: 'pessoas_esporte', nome: 'Atletas e artistas empresários', palavras: ['jogador', 'atleta', 'cantor', 'cantora', 'ator', 'atriz', 'apresentador', 'influenciador', 'negócio', 'marca própria', 'sócio'] },
  { id: 'pessoas_fundadores', nome: 'Fundadores e investidores', palavras: ['fundador', 'fundadora', 'investidor', 'investidora', 'bilionário', 'Musk', 'Bezos', 'Zuckerberg', 'Buffett', 'Gates', 'Jobs', 'Huck'] },
];
const SIS_PESSOAS = `Para cada notícia, diga se ela conta decisões de DINHEIRO de UMA pessoa que o público brasileiro comum conhece (artista, atleta, apresentador, influenciador, empresário famoso: ex. Ashton Kutcher, Neymar, Anitta, Luciano Huck, Elon Musk, Silvio Santos): onde investiu, quanto pôs e quanto virou, empresa que criou, comprou ou vendeu, com valores. Político, governo, empresa sem rosto e notícia sem valor não contam. Responda só JSON: {"itens":[{"i":0,"marca":"Nome da pessoa ou vazio","conhecida":0}]} com "conhecida" de 0 a 10 (quanto o público geral reconhece a pessoa).`;
const FONTES_PAUTA = { marca: { pilares: () => PILARES_MARCAS, sistema: () => SIS_MARCAS }, revelacao: { pilares: () => PILARES_PESSOAS, sistema: () => SIS_PESSOAS } };
// Todas as manchetes recentes dos feeds (sem filtro de recorte): a IA separa as de marca conhecida e de famoso com dinheiro.
// O filtro por palavras dos recortes devolvia só 6 a 11 pautas e a IA reconhecia 0 ou 1.
async function manchetesAmplas(dias, deps = {}) {
  const feeds = deps.feeds || require('../feeds'); const l = await feeds.lerTodos();
  const lim = Date.now() - dias * 86400000; const vistos = new Set(); const out = [];
  for (const x of l.itens || []) {
    if (!x.url || !x.titulo || /^\s*(Áudio|Vídeo|Foto|Fotos)\s*:/i.test(x.titulo)) continue;
    if (x.publicada_em && Date.parse(x.publicada_em) < lim) continue;
    const id = `p_${crypto.createHash('sha1').update(x.url).digest('hex').slice(0, 8)}`;
    if (vistos.has(id)) continue; vistos.add(id);
    out.push({ id, titulo: x.titulo, fontes: [{ url: x.url, titulo: x.titulo, origem: x.origem }], publicada_em: x.publicada_em });
  }
  return out;
}
async function proximaMarca(est, o) { return proximaEspecial('marca', est, o); }
const DECISAO = /estrat[eé]gia|aposta|decis|muda|mudou|lan[cç]a|abre|inaugura|compra|vende|expans|investe|investiu|parceria|fatura|lucro|cresce|dobra|aquisi|franquia|pre[cç]o|campanha/i;
async function proximaEspecial(tipo, est, { agora, deps, restante }) {
  const usadas = new Set((est.usadas || []).map((u) => u.id));
  const usaNomes = (tipo === 'revelacao' || tipo === 'marca') && (!deps.descobrir || deps.proximoNome);
  // "Quem é ele?": o banco de nomes vem PRIMEIRO (a reportagem é escolhida por nome e valor; a IA nas manchetes trazia político e esporte)
  if (tipo === 'revelacao' && usaNomes) {
    const n = await (deps.proximoNome || require('./nomes').proximoNome)(tipo, est, { agora, deps, restante });
    if (n && !usadas.has(n.id) && !nomeJaUsado(n.marca) && !assuntoRepetido(n.titulo, est, agora)) return n;
  }
  const kf = tipo === 'marca' ? 'fila_marca' : `fila_${tipo}`; const ke = `${kf}_em`;
  let fila = (est[kf] || []).filter((p) => !usadas.has(p.id));
  const velha = !est[ke] || agora - Date.parse(est[ke]) > 3 * 3600000;
  if ((!fila.length || velha) && restante() > 40000) {
    est[ke] = new Date(agora).toISOString();
    // Uma busca por recorte (cada uma devolve até 14 acontecimentos): junta tudo para a IA separar as marcas/pessoas conhecidas.
    let todas = [];
    if (deps.descobrir) {
      const vistos = new Set();
      for (const pilar of FONTES_PAUTA[tipo].pilares()) {
        if (restante() < 30000) break;
        try { for (const p of (await deps.descobrir({ dias: 7, pilares: [pilar] })).pautas || []) if (!vistos.has(p.id)) { vistos.add(p.id); todas.push(p); } } catch { /* um recorte falhar não derruba os outros */ }
      }
    } else { try { todas = await manchetesAmplas(7, deps); } catch { todas = []; } }
    // "Quem é ele?" precisa de valor em dinheiro já no título (político e notícia sem número passavam pela IA)
    const cands = todas.filter((p) => !usadas.has(p.id) && melhorLink(p) && !deServico(p.titulo) && !assuntoRepetido(p.titulo, est, agora) && (tipo !== 'revelacao' || require('./nomes').TEM_VALOR.test(p.titulo)) && (tipo !== 'marca' || deps.descobrir || DECISAO.test(p.titulo) || require('./nomes').TEM_VALOR.test(p.titulo))).slice(0, 90);
    est.diag_especial = { ...(est.diag_especial || {}), [tipo]: { buscadas: todas.length, candidatas: cands.length, ja_usadas: todas.filter((p) => usadas.has(p.id)).length } };
    if (cands.length) {
      const pedir = deps.iaMarcas || ((args) => require('../llmJson').pedirJson(args));
      const itens = [];
      for (let k = 0; k < cands.length; k += 45) {   // lotes de 45 manchetes por chamada
        if (restante() < 20000) break;
        const lote = cands.slice(k, k + 45);
        try { const r1 = await pedir({ sistema: FONTES_PAUTA[tipo].sistema(), usuario: lote.map((p, i) => `${i}. ${p.titulo}`).join('\n'), maxTokens: 2200, temperatura: 0.1, etapa: `pauta_${tipo}` });
          for (const it of r1?.dados?.itens || []) itens.push({ ...it, i: Number(it.i) + k }); } catch { /* lote falhou: segue com os outros */ }
      }
      const x = { dados: { itens } };
      fila = (x?.dados?.itens || []).filter((it) => cands[it.i] && String(it.marca || '').trim().length >= 2 && Number(it.conhecida) >= 6)
        .map((it) => ({ id: cands[it.i].id, titulo: cands[it.i].titulo, url: melhorLink(cands[it.i]), marca: String(it.marca).trim().slice(0, 60), conhecida: Number(it.conhecida) }))
        .filter((p, k, l) => l.findIndex((q) => q.marca.toLowerCase() === p.marca.toLowerCase()) === k)
        .sort((a, b) => b.conhecida - a.conhecida);
      est.diag_especial[tipo].da_ia = (x?.dados?.itens || []).length; est.diag_especial[tipo].reconhecidas = fila.length;
      est.diag_especial[tipo].amostra = (x?.dados?.itens || []).slice(0, 6).map((it) => `${String(it.marca || '').slice(0, 20)}:${it.conhecida}`);
    } else fila = [];
  }
  // a mesma marca não volta na mesma semana
  const recentes = new Set((est.criados || []).filter((x) => x.marca && Date.parse(x.em) > agora - 7 * 86400000).map((x) => x.marca.toLowerCase()));
  fila = fila.filter((p) => !recentes.has(p.marca.toLowerCase()) && !nomeJaUsado(p.marca) && !assuntoRepetido(p.titulo, est, agora));
  est[kf] = fila;
  const daNoticia = fila.shift() || null;
  if (daNoticia) return daNoticia;
  // Sem pauta nas manchetes: parte de um NOME conhecido (pessoa ou marca) e busca a reportagem sob demanda.
  if (tipo === 'marca' && usaNomes) { // (teste com descobrir falso só usa o banco se injetar o seu)
    const n = await (deps.proximoNome || require('./nomes').proximoNome)(tipo, est, { agora, deps, restante });
    if (n && !usadas.has(n.id) && !nomeJaUsado(n.marca) && !assuntoRepetido(n.titulo, est, agora)) return n;
  }
  return null;
}

// Frases: lote barato (1 chamada de IA, arte por código). Cada rodada faz até 5; vão direto para a fila de aprovação.
async function passoFrases(cfg, est, r, { agora, dia, deps, restante }) {
  const meta = mixDe(cfg).frase || 0;
  const feitas = est.criados.filter((x) => x.dia === dia && x.linha === 'frase' && x.decidido !== 'descartado').length;
  const tentativas = (est.frases_dia?.dia === dia ? est.frases_dia.n : 0);
  if (feitas >= meta || tentativas >= meta * 3 || restante() < 25000) return; // descartadas liberam vaga; até 3 lotes por frase da meta
  est.frases_dia = { dia, n: tentativas + 1 };
  try {
    const f = await (deps.frases || ((n, o) => require('../frases').produzir(n, o)))(Math.min(5, meta - feitas), { agora });
    for (const c of f.criados) (r.novos_prontos ||= []).push(`Frase de ${c.autor || 'autor famoso'}`);
    for (const c of f.criados) est.criados.push({ id: c.id, dia, em: new Date(agora).toISOString(), titulo: c.frase.slice(0, 120), estado: 'concluida', formato: 'frase', linha: 'frase' });
    r.frases = { criadas: f.criados.length, barradas: f.barradas.length };
  } catch (e) { r.avisos.push(`Frases falharam: ${String(e.message).slice(0, 120)}`); }
}

// Repost com headline (01/12): até 4 por rodada (cada um = 1 chamada de IA grátis + download). Critérios em backend/lib/repost.js.
// A varredura da Reciclagem também roda daqui, a cada VARREDURA_MS: o agendamento do GitHub atrasa e pula horários.
// Sem candidato, espera a próxima varredura (em vez de gastar rodadas: antes, 68 rodadas vazias encerravam o dia).
const VARREDURA_MS = 2 * 3600000;
// Varredura da Reciclagem pelo relógio do piloto (a cada VARREDURA_MS), para quem usa os virais: repost e curiosidade.
async function varrerSePreciso(est, r, { agora, deps, restante }) {
  // Só com tempo na rodada para ler as páginas e ainda produzir depois.
  if (!deps.semVarredura && restante() > 150000) {
    try {
      const Co = deps.coletar || require('../reciclagem/coletar');
      if (Co.disponivel()) {
        const ec = await Co.lerEstado();
        const ultima = Math.max(Date.parse(ec.ultima_coleta?.em || 0) || 0, Date.parse(ec.varredura_piloto_em || 0) || 0);
        // Publicação em andamento tem prioridade na cota da Meta: com post esperando para sair, a varredura fica para depois.
        let publicando = 0; try { publicando = (await (deps.listarPublicacoes || require('../publicador').listarPublicacoes)()).filter((p) => ['iniciada', 'aguardando_processamento', 'publicando_final'].includes(p.estado)).length; } catch { publicando = 0; }
        if (publicando) { r.varredura = { adiada: `${publicando} publicação(ões) em andamento` }; return; }
        // Página de vídeo ainda nunca lida (lista nova, 06/12): varre a cada 30 min, 40 páginas por vez, até ler todas.
        let novasVideo = 0; try { const lidas = ec.lidas_em; if (lidas && typeof lidas === 'object') novasVideo = (deps.paginasVideo || require('../reciclagem/paginasVideo').PAGINAS_VIDEO).filter((p) => !lidas[p.handle]).length; } catch { novasVideo = 0; }
        const intervalo = novasVideo ? 30 * 60000 : VARREDURA_MS;
        if (agora - ultima >= intervalo) {
          await Co.salvarEstado({ varredura_piloto_em: new Date(agora).toISOString() });
          // 30 páginas por varredura (rodízio: as lidas há mais tempo primeiro), não 90: a cada 2 h, as 90 são cobertas em 6 h
          // e a cota de chamadas da Meta não estoura. A leitura para sozinha com a cota da Meta acima de 50%.
          const v = await Co.coletar({ origem: 'piloto', deps: { orcamentoMs: 35000, maxClassificar: 30, maxContas: novasVideo ? 40 : 30 } });
          r.varredura = { contas: v.instagram?.contas_lidas ?? null, novos: v.novos ?? 0, recusadas: (v.instagram?.recusadas || []).length, ...(novasVideo ? { paginas_video_por_ler: novasVideo } : {}), ...(v.instagram?.freada_em_pct != null ? { freada_cota_meta_pct: v.instagram.freada_em_pct } : {}) };
          est.reposts_espera_ate = null; // itens novos: tenta já
        }
      }
    } catch (e) { r.avisos.push(`Varredura falhou: ${String(e.message).slice(0, 120)}`); }
  }
}

async function passoReposts(cfg, est, r, { agora, dia, deps, restante }) {
  const meta = mixDe(cfg).repost || 0;
  if (!(meta > 0) || deps.semReposts) return;
  // Só conta o repost do formato novo (v5): os do formato antigo foram arquivados pela limpeza da fila e não ocupam vaga.
  const desde = Date.parse(cfg.repost_v5_aplicada_em || '') || 0;
  const feitas = est.criados.filter((x) => x.dia === dia && x.linha === 'repost' && x.decidido !== 'descartado' && (Date.parse(x.em) || 0) >= desde).length;
  const rodadas = est.reposts_dia?.dia === dia ? est.reposts_dia.n : 0;
  const falta = meta + (Number(cfg.reserva) || 0) - feitas;
  if (falta <= 0 || rodadas >= 300 || restante() < 30000) { r.reposts = { parado: falta <= 0 ? `meta do dia feita (${feitas})` : rodadas >= 300 ? 'limite de rodadas' : 'sem tempo' }; return; }
  await varrerSePreciso(est, r, { agora, deps, restante });
  if (est.reposts_espera_ate && Date.parse(est.reposts_espera_ate) > agora) { r.reposts = { parado: `espera até ${horaSP(Date.parse(est.reposts_espera_ate))}` }; return; }
  if (restante() < 30000) { r.reposts = { parado: 'sem tempo' }; return; }
  est.reposts_dia = { dia, n: rodadas + 1 };
  try {
    const p = await (deps.reposts || ((o) => require('../repost').passo(o)))({ n: falta, max: 4, agora, restanteMs: restante, soVideo: cfg.repost_so_video === true });
    for (const c of p.criados) {
      est.criados.push({ id: c.id, dia, em: new Date(agora).toISOString(), titulo: c.headline.slice(0, 120), estado: 'concluida', formato: c.formato, linha: 'repost', origem: c.pagina || null });
      (r.novos_prontos ||= []).push(`Repost: ${c.headline}`);
    }
    r.reposts = { criados: p.criados.length, ...(p.formatos?.length ? { formatos: p.formatos } : {}), barrados: p.barrados.length, candidatos: p.candidatos, virais: p.virais ?? null, no_radar: p.no_radar ?? null, ...(p.reels ? { reels: p.reels } : {}) };
    // Mostra primeiro os motivos que não são a visão (que se repete em todos e esconderia o resto).
    if (p.barrados.length) r.reposts_barrados = [...p.barrados.filter((b) => !b.visao), ...p.barrados.filter((b) => b.visao)].slice(0, 5).map((b) => String(b.motivo).slice(0, 220));
    // Uma linha por motivo no log (a linha do resumo é longa e a Vercel corta).
    if (process.env.VERCEL && p.barrados.length) console.log(`[reposts] barrados: ${p.barrados.slice(0, 12).map((b) => String(b.motivo).replace(/\s*\((openrouter|groq)[^)]*\)?/g, '').slice(0, 140)).join(' || ')}`);
    if (p.barrados.some((b) => b.visao)) r.avisos.push(`Repost parado: a IA não consegue ver as imagens (${String(p.barrados.find((b) => b.visao).motivo).slice(0, 420)}). Tento de novo em 10 min.`);
    // Nada saiu: sem candidato, espera 30 min (a próxima varredura libera antes); com candidato barrado, 10 min.
    est.reposts_espera_ate = p.criados.length ? null : new Date(agora + (p.candidatos ? 10 : 30) * 60000).toISOString();
    if (!p.criados.length && !p.candidatos) r.avisos.push(`Repost: nenhum viral novo nas páginas vigiadas agora (1 milhão+, ou 300 mil+ e 3× o normal nas páginas de vídeo; ${p.virais ?? 0} de ${p.no_radar ?? 0} no radar passam na régua); tento de novo depois da próxima varredura.`);
  } catch (e) { est.reposts_espera_ate = new Date(agora + 10 * 60000).toISOString(); r.avisos.push(`Reposts falharam: ${String(e.message).slice(0, 120)}`); }
}

async function passoRoteiros(cfg, est, r, { agora, dia, hora, deps, restante }) {
  const metaRoteiros = Number.isInteger(cfg.roteiros_dia) ? cfg.roteiros_dia : PADRAO.roteiros_dia;
  if (!(metaRoteiros > 0 && hora >= '05:00' && hora <= '22:30' && restante() > 16000 && !deps.semRoteiros)) return;
  try {
    const rt = await (deps.roteiros || require('../roteiros').avancar)(est, { agora, dia, meta: metaRoteiros, orcamentoMs: restante() - 4000 });
    if (rt.salvos?.length || rt.descartados?.length || rt.fases?.length) r.roteiros = { salvos: rt.salvos?.length || 0, descartados: rt.descartados?.length || 0, fases: rt.fases?.length || 0 };
    if (rt.erro) r.avisos.push(`Roteiros: ${rt.erro}`);
  } catch (e) { r.avisos.push(`Roteiros falharam: ${String(e.message).slice(0, 120)}`); }
}

// ── Rodada ──────────────────────────────────────────────────────────────────────
// Quando a próxima rodada tem o que fazer (ms): o relógio dorme até lá em vez de acordar o banco à toa.
function proximaAcao(cfg, est, { agora, dia, hora, removidos = new Set(), semPauta = false }) {
  const c = [];
  for (const x of est.agenda || []) if (!removidos.has(x.id)) { const t = Date.parse(x.publicar_em); if (t > agora) c.push(t); else c.push(agora + 10 * 60000); } // vencido e segurado: tenta de novo em 10 min
  if (!cfg.ativo) {
    const metaRt0 = Number.isInteger(cfg.roteiros_dia) ? cfg.roteiros_dia : PADRAO.roteiros_dia; const rt0 = est.roteiros;
    const pausa0 = rt0?.pausa_ate && Date.parse(rt0.pausa_ate) > agora;
    if (metaRt0 > 0 && hora >= '05:00' && hora <= '22:30' && (rt0?.dia !== dia || require('../roteiros').pendente(rt0, metaRt0))) c.push(pausa0 ? Date.parse(rt0.pausa_ate) : agora + 3 * 60000);
    return c.length ? Math.min(...c) : null;
  }
  for (const j of cfg.janelas_aprovacao || []) { const t = instante(dia, j); if (t > agora && !est.notificado?.[j]) c.push(t); }
  const folga = est.extra_dia?.dia === dia ? est.extra_dia.n : 0;
  const prontosHoje = (est.criados || []).filter((x) => x.dia === dia && x.estado === 'concluida' && x.decidido !== 'descartado').length;
  const cabeMais = prontosHoje < cfg.meta_dia + cfg.reserva + folga && (est.criados_hoje || 0) < cfg.candidatos_max_dia + folga;
  const amanha = instante(proximoDia(dia), cfg.inicio_producao);
  if (hora < cfg.inicio_producao) c.push(instante(dia, cfg.inicio_producao));
  else if (hora > cfg.fim_producao || !cabeMais) c.push(amanha);
  else if (est.ia_pausa_ate && Date.parse(est.ia_pausa_ate) > agora) c.push(Date.parse(est.ia_pausa_ate));
  else if (semPauta) c.push(Math.ceil((agora + 15 * 60000) / (30 * 60000)) * 30 * 60000); // fila de pautas vazia: olha de novo em ~30 min
  else c.push(agora + 5 * 60000);
  // Roteiros de Reels ainda faltando hoje: volta em poucos minutos (cada rodada faz 1 a 3 chamadas de IA).
  const metaRt = Number.isInteger(cfg.roteiros_dia) ? cfg.roteiros_dia : PADRAO.roteiros_dia;
  const rt = est.roteiros; const rtPausa = rt?.pausa_ate && Date.parse(rt.pausa_ate) > agora;
  if (metaRt > 0 && hora >= '05:00' && hora <= '22:30' && !rtPausa && (rt?.dia !== dia || require('../roteiros').pendente(rt, metaRt))) c.push(agora + 3 * 60000);
  return Math.min(...c);
}

async function rodada({ agora = Date.now(), orcamentoMs = ORCAMENTO_MS(), deps = {}, extra = 0 } = {}) {
  const inicio = Date.now(); const restante = () => orcamentoMs - (Date.now() - inicio);
  const a = armazem(); if (!a?.duravel) return { executou: false, motivo: 'O piloto precisa do banco de dados no servidor.' };
  const cfg = await config();
  let est = await lerEstado();
  // Uma rodada por vez (GitHub, app aberto e relógio da fila podem chegar juntos).
  if (est.rodando_ate && Date.parse(est.rodando_ate) > Date.now()) return { executou: false, motivo: 'Outra rodada está em andamento.', avancados: [], publicados: [], avisos: [] };
  await gravarEstado({ ...est, rodando_ate: new Date(Date.now() + orcamentoMs + 15000).toISOString() });
  const removidos = new Set();
  await carregarRecentes(agora, deps);
  const dia = diaSP(agora); const hora = horaSP(agora);
  if (est.dia !== dia) est = { ...est, dia, criados_hoje: 0, notificado: {} };
  // Pedido do Pedro de mais pautas hoje ("extra"): vale só para o dia atual, soma ao limite de candidatos e de prontos e ignora o horário.
  if (extra > 0) est.extra_dia = { dia, n: Math.min(6, Math.floor(extra)) };
  const folga = est.extra_dia?.dia === dia ? est.extra_dia.n : 0;
  est.criados = (est.criados || []).filter((x) => Date.parse(x.em) > agora - 3 * 86400000);
  est.usadas = (est.usadas || []).filter((x) => Date.parse(x.em) > agora - 14 * 86400000);
  const r = { em: new Date(agora).toISOString(), dia, hora, ativo: cfg.ativo, publicados: [], avisos: [], avancados: [], criado: null };

  // 0) Uma vez por dia, de madrugada: limpa o banco (prévias e fotos sem uso, revisões antigas).
  if (hora < '04:00' && est.limpeza_dia !== dia && !deps.semLimpeza) {
    est.limpeza_dia = dia;
    try { const l = await require('../manutencao').limpar({ orcamentoMs: Math.min(30000, restante() - 10000) }); r.limpeza = { apagados: l.apagados, mb: l.mb_liberados, revisoes: l.revisoes_podadas }; } catch (e) { r.avisos.push(`Limpeza do banco falhou: ${String(e.message).slice(0, 100)}`); }
  }
  // 0a) Limpeza da fila de 02/12 (uma vez): arquiva o que a ferramenta gerou antes; ficam só os posts novos.
  // Só no servidor (VERCEL) ou com a limpeza injetada (teste): nunca arquiva nada num teste ou numa máquina local.
  if ((process.env.VERCEL || deps.limpezaFila) && !deps.semLimpezaFila && (est.limpeza_fila_v || 0) < require('../limpezaFila').VERSAO) {
    try {
      const versaoLf = (est.limpeza_fila_v || 0) + 1;
      const lf = await (deps.limpezaFila || require('../limpezaFila').limpar)({ restante: () => restante() - 120000, agora, versao: versaoLf });
      est.limpeza_fila_arquivados = (est.limpeza_fila_arquivados || 0) + lf.arquivados;
      if (lf.concluido) est.limpeza_fila_v = versaoLf;
      r.limpeza_fila = { arquivados: lf.arquivados, total: est.limpeza_fila_arquivados, concluido: lf.concluido };
      // as peças antigas que o piloto acompanhava saem da conta do dia (abre espaço para as novas)
      if (lf.concluido) est.criados = (est.criados || []).filter((x) => x.linha === 'curiosidade' || x.decidido);
    } catch (e) { r.avisos.push(`Limpeza da fila: ${String(e.message).slice(0, 120)}`); }
  }
  // 0b) Painel de audiência: refaz as personas a cada 14 dias (a base e os comentários mudam) — falha não derruba a rodada.
  if (hora < '04:00' && est.painel_dia !== dia && !deps.semLimpeza && !deps.painel) {
    est.painel_dia = dia;
    try {
      const PN = require('../painel'); const doc = await PN.personasAtuais();
      if (!doc || Date.now() - Date.parse(doc.criado_em) > 14 * 86400000) {
        const llmJson = require('../llmJson');
        await PN.montar({ ia: (args) => llmJson.comConsumo(() => llmJson.comPrazo(30000, () => llmJson.pedirJson(args))).then((x) => x.resultado) });
        r.avisos.push('Painel de audiência atualizado.');
      }
    } catch (e) { r.avisos.push(`Painel não atualizou: ${String(e.message).slice(0, 100)}`); }
  }
  // 0c) De madrugada: apaga do Blob os vídeos brutos e os editados antigos (o Blob gratuito tem 1 GB).
  if (hora < '04:00' && est.faxina_video_dia !== dia && !deps.semLimpeza) {
    est.faxina_video_dia = dia;
    try { const f = await (deps.faxinaVideos || ((o) => require('../videos').faxina(o)))({ agora }); if (f.apagados) r.faxina_videos = f; } catch (e) { r.avisos.push(`Faxina de vídeos falhou: ${String(e.message).slice(0, 100)}`); }
  }
  // 0d) Uma vez por dia, a partir das 8h: alertas de operação (banco, acesso ao Instagram, relógio que ficou parado).
  if (hora >= '08:00' && est.alerta_dia !== dia && (process.env.VERCEL || process.env.K_SERVICE || deps.alertas)) {
    est.alerta_dia = dia;
    try { const al = await (deps.alertas || ((o) => require('../alertas').conferir(o)))({ agora, ultimaRodadaEm: est.ultima_rodada?.em || null }); if (al.frases?.length) r.alertas = al.frases; } catch { /* alerta nunca derruba a rodada */ }
  }
  // 0e) Uma vez por dia, a partir das 7h: lê os resultados reais dos posts (Meta) e refaz o placar que orienta a produção.
  if (hora >= '07:00' && est.metricas_dia !== dia && restante() > 40000 && (process.env.VERCEL || process.env.K_SERVICE || deps.coletarMetricas)) {
    est.metricas_dia = dia;
    try { const m = await (deps.coletarMetricas || ((o) => require('../placar').coletar(o)))({ agora, orcamentoMs: Math.min(22000, restante() - 18000) }); r.metricas = { posts: m.snapshot?.posts?.length || 0, parcial: !!m.snapshot?.parcial }; }
    catch (e) { r.avisos.push(`Leitura dos resultados falhou: ${String(e.meta?.amigavel || e.message).slice(0, 110)}`); }
  }
  // 0f) LinkedIn: um post atrasado por vez (o que já saiu no Instagram e ainda não foi ao LinkedIn).
  if (!deps.semLinkedIn && restante() > 60000) {
    try { const li = await require('../linkedin').drenarFila({ agora }); if (li.enviado || li.erro) r.linkedin = li; } catch (e) { r.avisos.push(`LinkedIn: ${String(e.message).slice(0, 100)}`); }
  }
  // 1) Agenda vencida → publica (vale mesmo com o piloto desligado: foi aprovado pelo Pedro).
  for (const item of [...(est.agenda || [])].filter((x) => Date.parse(x.publicar_em) <= agora)) {
    try { await publicarAgora(item.id, deps); removidos.add(item.id); r.publicados.push(item.id); }
    catch (e) {
      if (/não está aprovado|não encontrado/i.test(e.message)) removidos.add(item.id);
      r.avisos.push(`Publicação de ${item.id} segurada: ${e.message}`);
      // Post aprovado que não saiu: o Pedro precisa saber na hora (um aviso por post por dia).
      if (!est.aviso_falha?.[item.id] || est.aviso_falha[item.id] !== dia) {
        est.aviso_falha = { ...Object.fromEntries(Object.entries(est.aviso_falha || {}).filter(([, d]) => d === dia)), [item.id]: dia };
        await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: `Um post agendado não foi publicado: ${String(e.message).slice(0, 110)}`, tag: `piloto-falha-${item.id}` }).catch(() => {});
      }
    }
  }
  if (!cfg.ativo) {
    // Piloto desligado (sem carrossel do zero): a agenda continua e os roteiros de vídeo também (IA gratuita, independentes).
    await passoRoteiros(cfg, est, r, { agora, dia, hora, deps, restante });
    r.proxima_em = proximaAcao(cfg, est, { agora, dia, hora, removidos }); est.ultima_rodada = r; await gravarRodada(est, removidos);
    if (process.env.VERCEL) console.log(`[piloto] rodada ${hora}: piloto DESLIGADO (nada é produzido; só agenda e roteiros)`);
    return { executou: true, ...r, motivo: 'Piloto desligado: agenda conferida e roteiros de vídeo avançados.' };
  }

  // 1a) Publicação que ficou no meio (04/12: um "Postar agora" parou depois de 120 consultas à Meta e ninguém retomou;
  // o relógio chamava a rodada, mas a rodada não olhava para ela). Retoma até 2 por rodada com um trabalho novo (a fila
  // descarta chave repetida) e deixa no log em que estado a Meta está.
  if ((process.env.VERCEL || deps.retomarPublicacoes) && !deps.semRetomada) {
    try {
      const P = require('../publicador'); const a0 = armazem();
      const pend = (await (deps.listarPublicacoes || P.listarPublicacoes)()).filter((p) => ['iniciada', 'aguardando_processamento', 'publicando_final'].includes(p.estado)).slice(0, 2);
      const vistos = [];
      for (const p of pend) {
        const reg = await a0.conteudos.obter(conta(), p.content_id); const c = reg?.doc;
        const parado = c?.studio?.estado === 'publicando' && (c.studio.polls || 0) >= 120 && (!c.studio.retomada_em || agora - Date.parse(c.studio.retomada_em) > 4 * 60000);
        vistos.push(`${p.content_id}: ${p.estado}${p.aviso_temporario ? ` (${String(p.aviso_temporario).slice(0, 80)})` : ''}${parado ? ' → retomada' : ''}`);
        if (!parado) continue;
        c.studio = { ...c.studio, job: crypto.randomUUID(), polls: 100, retomada_em: new Date(agora).toISOString(), retomadas: (c.studio.retomadas || 0) + 1 };
        delete c.studio.adiar_ate;
        await a0.conteudos.salvar(conta(), c.id, c, reg.rev);
        await (deps.retomarPublicacoes || ((x) => require('../../routes/studio')._internos.kick(x)))(c);
      }
      if (vistos.length) { r.publicacoes_pendentes = vistos; if (process.env.VERCEL) console.log(`[piloto] publicações pendentes: ${vistos.join(' | ')}`); }
    } catch (e) { r.avisos.push(`Retomada de publicação: ${String(e.message).slice(0, 120)}`); }
  }

  // 1b) Motor de curiosidade PRIMEIRO (03/12): é a produção principal. Antes ele vinha por último e quase nunca sobrava
  // tempo (o loop dos carrosséis antigos, as métricas e os motores comiam a rodada). Varre a Reciclagem se precisar e
  // avança várias etapas enquanto houver tempo; peça pronta vai para "Para aprovar".
  {
    const mixC = mixDe(cfg); const horaC = horaSP(agora);
    const janelaC = (horaC >= cfg.inicio_producao && horaC <= cfg.fim_producao) || (est.extra_dia?.dia === dia && est.extra_dia.n > 0);
    const iaPausadaC = est.ia_pausa_ate && Date.parse(est.ia_pausa_ate) > agora;
    if (janelaC && !iaPausadaC && !deps.semCuriosidade && (mixC.curiosidade || 0) > 0) {
      if (!((mixC.repost || 0) > 0)) await varrerSePreciso(est, r, { agora, deps, restante });
      try { await (deps.passoCuriosidade || ((c1, e1, r1, o1) => require('../curiosidade/producao').passo(c1, e1, r1, o1)))(cfg, est, r, { agora, dia, deps: deps.curiosidade || {}, restante: () => restante() - 30000 }); } catch (e) { r.avisos.push(`Curiosidade: ${String(e.message).slice(0, 120)}`); }
    } else if (process.env.VERCEL) console.log(`[piloto] curiosidade parada: janela=${janelaC} iaPausada=${!!iaPausadaC} mix=${mixC.curiosidade || 0}`);
  }

  // 2) Avança o que está em produção. Com orçamento longo (Pro: 300 s por função), dá várias voltas na fila.
  for (let volta = 0; volta < 6 && (volta === 0 || restante() > 90000); volta++) {
  const antes = est.criados.filter((y) => y.estado === 'em_andamento' && y.via !== 'studio').length; if (!antes) break;
  for (const x of est.criados.filter((y) => y.estado === 'em_andamento' && y.via !== 'studio')) {
    if (restante() < 16000) break;
    try {
      const antes = x.estado;
      const p = await (deps.passo || T.passo)(x.id, { deps: deps.pipeline || {}, orcamentoMs: Math.min(44000, restante() - 4000) });
      x.estado = p.conteudo.top.estado; x.nota = p.conteudo.top.escolha?.nota ?? null; r.avancados.push({ id: x.id, estado: x.estado });
      if (antes !== 'concluida' && x.estado === 'concluida') (r.novos_prontos ||= []).push(String(p.conteudo.titulo || x.titulo || '').slice(0, 90));
      if (p.conteudo.top.cota_dia && p.conteudo.top.adiar_ate) est.ia_pausa_ate = p.conteudo.top.adiar_ate;
      // IA gratuita sem cota por pelo menos 1 h: avisa uma vez por dia, de dia.
      if (p.conteudo.top.cota_dia && p.conteudo.top.adiar_ate && est.aviso_cota_dia !== dia && hora >= '08:00' && hora <= '21:30' && Date.parse(p.conteudo.top.adiar_ate) - agora >= 50 * 60000) {
        est.aviso_cota_dia = dia;
        await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: `A IA gratuita ficou sem cota: a produção para até ${horaSP(Date.parse(p.conteudo.top.adiar_ate))}.`, tag: 'piloto-cota' }).catch(() => {});
      }
      // OpenAI sem créditos: avisa o Pedro uma vez por dia (o piloto fica parado até recarregar).
      if (p.conteudo.top.sem_credito && est.aviso_credito_dia !== dia) {
        est.aviso_credito_dia = dia;
        await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: 'A OpenAI ficou sem créditos: o piloto parou de escrever. Recarregue em platform.openai.com → Billing.', tag: 'piloto-credito' }).catch(() => {});
        r.avisos.push('OpenAI sem créditos: produção parada até recarregar.');
      }
    } catch (e) { if (/não encontrado/i.test(e.message)) x.estado = 'erro'; r.avisos.push(`${x.id}: ${String(e.message).slice(0, 120)}`); }
  }
  if (est.ia_pausa_ate && Date.parse(est.ia_pausa_ate) > agora) break;
  }

  // 2b) Reels dos motores em produção no Studio: acompanha, re-enfileira o que parou e aplica o filtro antes de publicar.
  try { await (deps.acompanharMotores || ((e, rr, o) => require('../motores').acompanhar(e, rr, o)))(est, r, { agora, deps: deps.motores || {} }); } catch (e) { r.avisos.push(`Motores: ${String(e.message).slice(0, 100)}`); }

  // 3) Janela de aprovação: um aviso por janela, se houver algo pronto.
  const prontos = est.criados.filter((x) => x.estado === 'concluida' && !x.decidido).length;
  for (const j of cfg.janelas_aprovacao) {
    if (hora >= j && !est.notificado?.[j] && instante(dia, j) > agora - 3 * 3600000) {
      est.notificado = { ...(est.notificado || {}), [j]: true };
      if (prontos) await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: prontos > 1 ? `${prontos} posts prontos para aprovar. Toque para ver.` : '1 post pronto para aprovar. Toque para ver.', tag: `piloto-${j}`, n: prontos }).catch(() => {});
    }
  }

  // 4) Cria o próximo, se ainda cabe hoje.
  // Descartado pelo Pedro não conta na meta: abre vaga para outro.
  const prontosHoje = est.criados.filter((x) => x.dia === dia && x.estado === 'concluida' && x.decidido !== 'descartado').length;
  const emAndamento = est.criados.filter((x) => x.estado === 'em_andamento').length;
  const paralelo = Number.isInteger(cfg.paralelo) ? cfg.paralelo : PADRAO.paralelo;
  const mix = mixDe(cfg);
  // Por tipo: prontas hoje + em produção (descartada pelo Pedro libera a vaga).
  const ocupadas = (tipo) => est.criados.filter((x) => tipoDe(x) === tipo && ((x.dia === dia && x.estado === 'concluida' && x.decidido !== 'descartado') || x.estado === 'em_andamento')).length;
  const naJanela = (hora >= cfg.inicio_producao && hora <= cfg.fim_producao) || folga > 0;
  const iaPausada = est.ia_pausa_ate && Date.parse(est.ia_pausa_ate) > agora;
  if (iaPausada) r.avisos.push(`IA gratuita sem cota até ${horaSP(Date.parse(est.ia_pausa_ate))}: nenhuma pauta nova até lá.`);
  if (naJanela && !iaPausada) await passoFrases(cfg, est, r, { agora, dia, deps, restante });
  if (naJanela && !iaPausada) await passoReposts(cfg, est, r, { agora, dia, deps, restante });
  // Os 2 carrosséis que o Pedro pediu em Aprovar (o modelo dele da Samsung e a amostra da Lamborghini): uma vez só.
  if ((process.env.VERCEL || deps.sementesMarca) && !deps.semMarcas) { try { await (deps.sementesMarca || ((e1, r1, o1) => require('../marcas/sementes').passo(e1, r1, o1)))(est, r, { agora, deps, restante }); } catch (e) { r.avisos.push(`Posts pedidos (Samsung/Lamborghini): ${String(e.message).slice(0, 120)}`); } }
  // "Por trás da marca" no padrão do Pedro (backend/lib/marcas): uma marca por rodada até a cota do dia.
  if (naJanela && !iaPausada && !deps.semMarcas && (mix.historia || 0) > 0) { try { await (deps.passoMarcas || ((c1, e1, r1, o1) => require('../marcas').passo(c1, e1, r1, o1)))(cfg, est, r, { agora, dia, deps, restante }); } catch (e) { r.avisos.push(`Por trás da marca: ${String(e.message).slice(0, 120)}`); } }
  // Os 3 motores (Conta do dono, Acervo e Nostalgia): cada um com a sua cota do dia (backend/lib/motores).
  if (naJanela && !iaPausada && !deps.semMotores) { try { await (deps.passoMotores || ((c1, e1, r1, o1) => require('../motores').passo(c1, e1, r1, o1)))(cfg, est, r, { agora, dia, deps: deps.motores || {}, restante }); } catch (e) { r.avisos.push(`Motores: ${String(e.message).slice(0, 120)}`); } }
  const querMarca = ocupadas('marca') < mix.marca; const querRevelacao = ocupadas('revelacao') < (mix.revelacao || 0); const querNoticia = (mix.noticia || 0) > 0 && ocupadas('noticia') < mix.noticia + cfg.reserva + folga;
  if (naJanela && !iaPausada && emAndamento < paralelo && (querMarca || querNoticia || querRevelacao) && prontosHoje < cfg.meta_dia + cfg.reserva + folga && (est.criados_hoje || 0) < cfg.candidatos_max_dia + folga && restante() > 12000) {
    try {
      // "Por trás da marca": vaga de marca aberta e uma pauta de marca conhecida na fila.
      // Formatos com pauta própria: "Quem é ele?" e "Por trás da marca" se revezam (o que está mais atrasado no dia vai primeiro).
      const especiais = [['revelacao', querRevelacao], ['marca', querMarca]].filter(([, q]) => q).sort((a, b) => ocupadas(a[0]) / (mix[a[0]] || 1) - ocupadas(b[0]) / (mix[b[0]] || 1));
      let pm = null; let tipoPm = null;
      for (const [tipo] of especiais) {
        pm = await proximaEspecial(tipo, est, { agora, deps, restante }).catch((e) => { r.avisos.push(`Pauta de ${tipo} falhou: ${String(e.message).slice(0, 100)}`); return null; });
        if (pm) { tipoPm = tipo; break; }
      }
      if (pm) {
        const c = await (deps.criar || T.criar)({ url: pm.url, titulo: pm.titulo, origem: 'piloto', formato: 'marca', marca: pm.marca, ...(tipoPm === 'revelacao' ? { estilo: 'revelacao' } : {}) });
        est.criados.push({ id: c.id, dia, em: new Date(agora).toISOString(), pauta_id: pm.id, titulo: pm.titulo, estado: 'em_andamento', formato: 'marca', linha: tipoPm, marca: pm.marca });
        est.usadas.push({ id: pm.id, em: new Date(agora).toISOString() });
        est.criados_hoje = (est.criados_hoje || 0) + 1; r.criado = { id: c.id, titulo: pm.titulo, linha: tipoPm, marca: pm.marca };
      }
      // Linhas próprias do Pedro: havendo história, caso ou passo a passo ainda não usado, 1 de cada 3 peças do dia sai dele.
      const doDia = est.criados.filter((x) => x.dia === dia && x.linha !== 'frase'); const proprias = doDia.filter((x) => x.linha && !['noticia', 'marca', 'revelacao'].includes(x.linha)).length;
      let historia = null;
      if (pm || !querNoticia) { /* a vaga desta rodada foi para a marca (ou notícia já está cheia) */ } else if (!deps.semHistorias && proprias * 3 <= doDia.length) { try { historia = await (deps.proximaHistoria || (() => require('../historias').proximaNaoUsada()))(); } catch { historia = null; } }
      if (historia) {
        const g = await (deps.gerarHistoria || ((id) => require('../historias').gerar(id, { origem: 'piloto', formato: 'ensaio' })))(historia.id);
        est.criados.push({ id: g.id, dia, em: new Date(agora).toISOString(), titulo: g.titulo, estado: 'em_andamento', formato: g.formato, linha: historia.tipo, historia_id: historia.id });
        est.criados_hoje = (est.criados_hoje || 0) + 1; r.criado = { id: g.id, titulo: g.titulo, linha: historia.tipo };
        if (restante() > 20000 && !deps.gerarHistoria) {
          try { const p2 = await T.passo(g.id, { deps: deps.pipeline || {}, orcamentoMs: Math.min(44000, restante() - 4000) }); const x = est.criados[est.criados.length - 1]; x.estado = p2.conteudo.top.estado; r.avancados.push({ id: g.id, estado: x.estado }); } catch (e) { r.avisos.push(`${g.id}: ${String(e.message).slice(0, 120)}`); }
        }
      }
      const pauta = historia || pm || !querNoticia ? null : await proximaPauta(est, { agora, deps, restante });
      if (historia || pm || !querNoticia) { /* a vaga desta rodada foi para a linha própria */ } else if (pauta) {
        // Formato padrão do feed: "reportagem" (o visual da marca). Dá para mudar em config.piloto (formato_padrao);
        // "alterna" faz o rodízio tweet → ensaio → estatico a cada pauta.
        const formato = FORMATOS_PILOTO.includes(cfg.formato_padrao) ? cfg.formato_padrao : 'auto'; // 'reportagem' ou 'tweet' salvo antes vira 'auto'
        const ultimoFmt = [...est.criados].reverse().find((x) => x.formato)?.formato;
        let fmt = formato === 'alterna' ? proximoDoRodizio(ultimoFmt) : formato;
        if (formato === 'auto') {
          // Placar real decide; sem dado suficiente, rodízio dos quatro formatos (é assim que o dado aparece).
          const Placar = require('../placar'); const pl = deps.placar !== undefined ? deps.placar : await Placar.ler().catch(() => null);
          fmt = Placar.sortear(FORMATOS_AUTO, pl?.pesos?.formato, (deps.sortear || Math.random)()) || FORMATOS_AUTO[(FORMATOS_AUTO.indexOf(ultimoFmt) + 1) % FORMATOS_AUTO.length];
        }
        const c = await (deps.criar || T.criar)({ url: pauta.url, titulo: pauta.titulo, origem: 'piloto', formato: fmt });
        est.criados.push({ id: c.id, dia, em: new Date(agora).toISOString(), pauta_id: pauta.id, titulo: pauta.titulo, estado: 'em_andamento', formato: fmt, linha: 'noticia' });
        est.usadas.push({ id: pauta.id, em: new Date(agora).toISOString() });
        est.criados_hoje = (est.criados_hoje || 0) + 1; r.criado = { id: c.id, titulo: pauta.titulo };
        // aproveita o resto da rodada para já avançar o carrossel recém-criado
        if (restante() > 20000 && !deps.criar) {
          try { const p2 = await T.passo(c.id, { deps: deps.pipeline || {}, orcamentoMs: Math.min(44000, restante() - 4000) }); const x = est.criados[est.criados.length - 1]; x.estado = p2.conteudo.top.estado; r.avancados.push({ id: c.id, estado: x.estado }); } catch (e) { r.avisos.push(`${c.id}: ${String(e.message).slice(0, 120)}`); }
        }
      } else { r.sem_pauta = true; r.avisos.push(`Sem pauta nova agora (${JSON.stringify(est.fila_diag || {})}).`.slice(0, 300)); }
    } catch (e) { r.avisos.push(`Criação falhou: ${String(e.message).slice(0, 160)}`); }
  }
  // 5) Roteiros de Reels: roteirista + fiscal avançam com o tempo que sobrou (IA gratuita; nada é publicado).
  if (!iaPausada) await passoRoteiros(cfg, est, r, { agora, dia, hora, deps, restante });
  // Aviso no celular a cada conteúdo novo pronto (pedido do Pedro, 21/11). De madrugada (antes das 07:00 e depois das 22:30)
  // acumula e avisa de uma vez na primeira rodada do dia.
  const novos = [...(est.aviso_novos || []), ...(r.novos_prontos || [])];
  if (novos.length && hora >= '07:00' && hora <= '22:30') {
    est.aviso_novos = [];
    const corpo = novos.length === 1 ? `Novo conteúdo pronto para publicar: ${novos[0]}` : `${novos.length} conteúdos novos prontos para publicar: ${novos.slice(0, 2).join(' · ')}${novos.length > 2 ? '…' : ''}`;
    await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: corpo.slice(0, 180), tag: `piloto-novo-${agora}`, n: novos.length }).catch(() => {});
    r.avisou_novos = novos.length;
  } else if (novos.length) est.aviso_novos = novos.slice(-40);
  r.proxima_em = proximaAcao(cfg, est, { agora, dia, hora, removidos, semPauta: !!r.sem_pauta });
  est.ultima_rodada = { ...r, avisos: r.avisos.slice(0, 6) };
  await gravarRodada(est, removidos);
  // Resumo nos logs do servidor (a produção é acompanhada de fora pelos logs da Vercel).
  if (process.env.VERCEL) console.log(`[piloto] rodada ${hora}: ${JSON.stringify({ limpeza: r.limpeza_fila || null, varredura: r.varredura || null, curiosidade: r.curiosidade || null, reposts: r.reposts || null, reposts_barrados: r.reposts_barrados || null, marcas: r.marcas || null, sementes_marca: r.sementes_marca || null, avisos: (r.avisos || []).slice(0, 4), proxima: r.proxima_em ? new Date(r.proxima_em).toISOString() : null })}`.slice(0, 1500));
  return { executou: true, ...r };
}

// Grava o fim da rodada sem apagar o que mudou enquanto ela rodava: aprovação que agendou um post, decisão do Pedro,
// carrossel registrado pelo monitor. A agenda vem do estado atual (menos o que a rodada publicou ou descartou).
async function gravarRodada(est, removidos) {
  const atual = await lerEstado();
  const deAgora = new Map((atual.criados || []).map((x) => [x.id, x]));
  const criados = est.criados.map((x) => (deAgora.get(x.id)?.decidido ? { ...x, decidido: deAgora.get(x.id).decidido } : x));
  for (const x of atual.criados || []) if (!criados.some((y) => y.id === x.id) && Date.parse(x.em) > Date.now() - 3 * 86400000) criados.push(x);
  await gravarEstado({ ...est, criados, agenda: (atual.agenda || []).filter((x) => !removidos.has(x.id)), rodando_ate: null });
}

// Carrossel criado fora do piloto (ex.: monitor de notícias em alta) entra no índice para ser avançado nas rodadas.
async function registrar(id, { titulo = '', agora = Date.now() } = {}) {
  const est = await lerEstado();
  est.criados = [...(est.criados || []).filter((x) => x.id !== id), { id, dia: diaSP(agora), em: new Date(agora).toISOString(), titulo, estado: 'em_andamento', origem: 'monitor' }];
  await gravarEstado(est);
  await require('./relogio').agendarEm(agora + 60000, { agora }).catch(() => {}); // produção nova: não espera o tique parado
}

// Atualiza o estado de um item no índice (ex.: carrossel revalidado que saiu de "Para aprovar").
async function marcarEstado(id, estado) {
  const est = await lerEstado(); const x = (est.criados || []).find((y) => y.id === id);
  if (x) { x.estado = estado; await gravarEstado(est); }
}

// Marca no índice que o Pedro decidiu (aprovou ou descartou): deixa de contar como "pronto para aprovar".
async function registrarDecisao(id, decisao) {
  const est = await lerEstado();
  const x = (est.criados || []).find((y) => y.id === id);
  if (x) { x.decidido = decisao; await gravarEstado(est); }
}

// "Gerar roteiros agora" (aba Vídeos): roda só a fábrica de roteiros, respeitando a trava da rodada.
async function avancarRoteiros({ agora = Date.now(), orcamentoMs = 45000, deps = {} } = {}) {
  const a = armazem(); if (!a?.duravel) throw erro('Os roteiros precisam do banco de dados no servidor.', 503);
  const cfg = await config(); const est = await lerEstado();
  if (est.rodando_ate && Date.parse(est.rodando_ate) > Date.now()) return { ocupado: true, motivo: 'O piloto está rodando agora; os roteiros avançam nessa rodada.' };
  const dia = diaSP(agora);
  const meta = Math.max(Number.isInteger(cfg.roteiros_dia) ? cfg.roteiros_dia : PADRAO.roteiros_dia, 1);
  await gravarEstado({ ...est, rodando_ate: new Date(Date.now() + orcamentoMs + 15000).toISOString() });
  let r;
  try { r = await (deps.avancar || require('../roteiros').avancar)(est, { agora, dia, meta, orcamentoMs }); }
  finally { const atual = await lerEstado(); await gravarEstado({ ...atual, roteiros: est.roteiros, rodando_ate: null }); }
  return { ...r, resumo: require('../roteiros').resumo(est, { dia }) };
}

async function resumoDoDia({ agora = Date.now() } = {}) {
  const cfg = await config(); const est = await lerEstado(); const dia = diaSP(agora);
  const hoje = (est.criados || []).filter((x) => x.dia === dia);
  const cont = (f) => hoje.filter(f).length;
  return {
    config: cfg, dia, hora: horaSP(agora),
    hoje: { criados: hoje.length, em_producao: cont((x) => x.estado === 'em_andamento'), prontos: cont((x) => x.estado === 'concluida' && !x.decidido), aprovados: cont((x) => x.decidido === 'aprovado'), descartados_regua: cont((x) => ['descartada', 'abaixo_da_regua', 'erro'].includes(x.estado)) },
    itens: hoje.map((x) => ({ id: x.id, titulo: x.titulo || '', estado: x.estado, nota: x.nota ?? null, decidido: x.decidido || null })),
    agenda: (est.agenda || []).slice(0, 20), proximo_horario: proximoHorario(cfg, (est.agenda || []).map((x) => x.publicar_em), agora),
    roteiros: require('../roteiros').resumo(est, { dia }),
    ultima_rodada: est.ultima_rodada || null, guardado: !!armazem()?.duravel,
    ia_paga: process.env.IA_OPENAI === '1' && process.env.OPENAI_API_KEY ? await require('../gastoIa').resumo({ agora }).catch(() => null) : null,
  };
}

module.exports = { passoReposts, VARREDURA_MS, HORARIOS_40, TETO_DIA, comPlanoDosMotores, VERSAO_MOTORES, assuntoRepetido, carregarRecentes, nomeJaUsado, ORCAMENTO_MS, tipoDe, proximaMarca, proximaEspecial, passoFrases, avancarRoteiros, proximaAcao, paraEmpreendedor, marcarEstado, deServico, rodada, registrar, agendar, desagendar, publicarAgora, config, salvarConfig, validar, resumoDoDia, registrarDecisao, proximoHorario, melhorLink, diaSP, horaSP, instante, proximoDoRodizio, PADRAO, FORMATOS_PILOTO, FORMATOS_AUTO, RODIZIO };
