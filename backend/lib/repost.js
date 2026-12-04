// Repost com headline (decisão do Pedro, 01/12/2026): escolhe na Reciclagem o que viralizou nas páginas de motivação e de
// curiosidade e monta o post do Pedro (topo com foto, nome, @ e headline + o post original inteiro), até "Para aprovar".
//
// CRITÉRIOS DA VARREDURA (combinados com o Pedro):
//  1. Fonte: páginas vigiadas pela Reciclagem; as da lista "repost" (motivação e curiosidade) vêm primeiro.
//  2. Viral: índice ≥ 3× o normal da própria página; se faltar item para a grade, ≥ 2× (VL_FOLGA).
//  3. Frescor: publicado há 3 a 10 dias (maduro para medir e ainda quente).
//  4. Formato: Reel com o vídeo baixável vai como vídeo; sem o link, vai como repost da capa (imagem); carrossel e imagem vão inteiros.
//  5. Idioma: português; estrangeiro só se a IA marcar que o vídeo se entende sem a fala.
//  6. Tema: fora política/eleição, trecho de TV/filme/jogo, criança, tragédia ou morte, conteúdo sexual, golpe/dinheiro fácil, aposta.
//  7. Sem repetição: o mesmo post nunca; assunto parecido não volta em 30 dias; no máximo 3 por página por dia.
//  8. Ordem: índice de viral × frescor × encaixe no tema, Reels primeiro.
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');

const VL_MIN = 3; const VL_FOLGA = 2;
const IDADE_MIN_H = 72; const IDADE_MAX_D = 10;
const MAX_POR_PAGINA_DIA = 3; const DIAS_SEM_REPETIR = 30;
const DIA = 86400000;
const conta = () => ACCOUNT.ig_id;
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const FORA = /\b(lula|bolsonaro|haddad|moraes|stf|elei[cç][aã]o|candidat|partido|deputad|senador|petista|bolsonarista|esquerda|direita|novela|bbb|big brother|filme|serie da netflix|trailer|gol de|campeonato|brasileirao|libertadores|copa do mundo|crianca|bebe|filho de \d|morreu|morte|morto|tragedia|acidente|assassin|velorio|luto|sexo|sexual|nude|onlyfans|aposta|bet\b|cassino|tigrinho|renda extra garantida|ganhe dinheiro facil|pix gratis|piramide)\b/;
const NICHOS = /\b(motiva|supera|disciplina|foco|sucesso|mentalidade|sonho|trabalh|dinheiro|empreend|negocio|venda|curiosidade|voce sabia|sabia que|fato|ciencia|historia|mundo|segredo|como funciona|por que|descobr|incrivel|estrategia)\w*/;
const PT = /\b(que|nao|voce|para|com|uma|isso|mais|como|quando|porque|tambem|muito|ele|ela|seu|sua)\b/g;
const chaveAssunto = (t) => semAcento(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 5).slice(0, 8).sort().join(' ');
const parecido = (a, b) => { const x = new Set(a.split(' ')); const y = b.split(' '); if (x.size < 3 || y.length < 3) return false; let c = 0; for (const w of y) if (x.has(w)) c++; return c / Math.min(x.size, y.length) >= 0.6; };
const ehPortugues = (t) => (semAcento(t).match(PT) || []).length >= 3;

// Pura: o item passa nos critérios 2 a 6? Devolve { ok, motivo, nota }.
function avaliar(item, { agora = Date.now(), vlMin = VL_MIN, paginasRepost = new Set() } = {}) {
  if (!item || item.descartado_em) return { ok: false, motivo: 'descartado' };
  if ((item.reciclado || []).length) return { ok: false, motivo: 'já reciclado' };
  const vl = Number(item.vl ?? item.vl_views ?? 0);
  if (!(vl >= vlMin)) return { ok: false, motivo: `índice ${vl} abaixo de ${vlMin}` };
  const idade = agora - Date.parse(item.publicado_em || item.coletado_em || 0);
  if (!(idade >= IDADE_MIN_H * 3600000)) return { ok: false, motivo: 'ainda não maduro (menos de 3 dias)' };
  if (idade > IDADE_MAX_D * DIA) return { ok: false, motivo: 'velho (mais de 10 dias)' };
  const temMidia = (item.tipo === 'reel' && (item.video_url || item.thumbnail)) || (item.midias || []).length;
  if (!temMidia) return { ok: false, motivo: 'sem mídia para baixar' };
  const leg = semAcento(`${item.legenda || ''} ${item.tema || ''}`);
  if (FORA.test(leg)) return { ok: false, motivo: 'tema fora (política, TV/jogo, criança, tragédia, sexual, aposta ou golpe)' };
  const daLista = paginasRepost.has(String(item.conta?.handle || '').toLowerCase());
  const encaixe = daLista ? 1 : NICHOS.test(leg) ? 0.7 : 0.3;
  if (!daLista && encaixe < 0.5) return { ok: false, motivo: 'fora dos nichos (motivação, curiosidade, trabalho, dinheiro)' };
  const estrangeiro = !ehPortugues(item.legenda || '') && (item.conta?.idioma && item.conta.idioma !== 'pt');
  const frescor = Math.max(0.3, 1 - (idade / DIA - 3) / 10);
  const nota = Math.round(Math.min(10, vl) * 10 * frescor * encaixe * (item.tipo === 'reel' ? 1.2 : 1));
  return { ok: true, nota, estrangeiro, daLista };
}

// Fila do dia: aplica os critérios, a régua de folga, o teto por página e a não repetição de assunto.
function fila(itens, { agora = Date.now(), historico = [], porPaginaHoje = {}, paginasRepost = new Set(), precisa = 34 } = {}) {
  // Falhas de 04/12 sem motivo gravado foram todas de visão fora do ar (logs da rodada): o viral volta a ser candidato.
  const recentes = historico.filter((h) => agora - Date.parse(h.em) <= DIAS_SEM_REPETIR * DIA && !(h.falhou && !h.motivo && h.dia === '2026-12-04'));
  const montar = (vlMin) => itens.map((i) => ({ i, a: avaliar(i, { agora, vlMin, paginasRepost }) })).filter((x) => x.a.ok).sort((p, q) => q.a.nota - p.a.nota);
  let cand = montar(VL_MIN);
  if (cand.length < precisa) { const ids = new Set(cand.map((x) => x.i.id)); cand = [...cand, ...montar(VL_FOLGA).filter((x) => !ids.has(x.i.id)).map((x) => ({ ...x, folga: true }))]; }
  const out = []; const conta = { ...porPaginaHoje }; const assuntos = recentes.map((h) => h.assunto).filter(Boolean);
  for (const x of cand) {
    const h = String(x.i.conta?.handle || '').toLowerCase();
    if ((conta[h] || 0) >= MAX_POR_PAGINA_DIA) continue;
    if (recentes.some((r) => r.permalink === x.i.permalink)) continue;
    const k = chaveAssunto(`${x.i.tema || ''} ${x.i.legenda || ''}`);
    if (k && assuntos.some((s) => parecido(s, k))) continue;
    conta[h] = (conta[h] || 0) + 1; assuntos.push(k);
    out.push({ item: x.i, nota: x.a.nota, folga: !!x.folga, estrangeiro: x.a.estrangeiro, assunto: k });
    if (out.length >= precisa) break;
  }
  return out;
}

async function baixarImagem(url, deps = {}) {
  if (deps.baixarImagem) return deps.baixarImagem(url);
  const r = await require('./safeFetch').safeFetch(url, { binario: true, maxBytes: 15 * 1024 * 1024, timeoutMs: 30000, tipos: [/^image\//, /octet-stream/], accept: 'image/*' });
  if (r.status !== 200 || !Buffer.isBuffer(r.corpo) || r.corpo.length < 1000) throw Object.assign(new Error(`imagem indisponível (HTTP ${r.status})`), { code: 'DOWNLOAD', status: 422 });
  return r.corpo;
}

// Fundo do topo (decisão do Pedro, 01/12): BRANCO fixo, para o feed ter um visual só (o seguidor reconhece o post em meio
// segundo). Exceção: original quase todo branco (brilho médio ≥ LIMIAR_CLARO) usa preto, senão topo e post viram um bloco.
const FUNDO_PADRAO = 'branco';
const LIMIAR_CLARO = 235;
async function fundoAuto(buf) {
  try {
    const st = await require('sharp')(buf).rotate().resize(64, 64, { fit: 'fill' }).removeAlpha().stats();
    const [r, g, b] = st.channels.map((c) => c.mean);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b >= LIMIAR_CLARO ? 'preto' : FUNDO_PADRAO;
  } catch { return FUNDO_PADRAO; }
}

// Monta UM repost a partir do item (headline + mídia). fundo: 'auto' (padrão) | 'branco' | 'preto'.
// Devolve { id, formato, headline, fundo } ou lança erro com o motivo.
async function montar(item, { fundo: fundoPedido = 'auto', deps = {}, moldesHoje = [], headlinesHist = [] } = {}) {
  const Hd = deps.headline || require('./headlineRepost');
  const Rg = require('./curiosidade/regras');
  // 04/12 (o Pedro marcou no feed: criança, sensual, política, headline sem relação e "O que acontece quando" em tudo):
  // 1) a IA OLHA a capa antes de tudo; 2) o filtro usa o que ela viu (imagem + legenda), não só a legenda;
  // 3) a headline é escrita com a descrição da imagem e precisa citar algo dela; 4) moldes em rodízio, sem repetir em 30 dias.
  const capaUrl = item.tipo === 'reel' ? item.thumbnail : (item.midias || [])[0] || item.thumbnail;
  let capa = null; let leitura = null;
  if (capaUrl && !deps.semVisao) {
    try { capa = await baixarImagem(capaUrl, deps); } catch { /* sem capa: lê só a legenda */ }
    if (capa) { try { leitura = (await (deps.ler || require('./curiosidade/midia').ler)({ imagens: [capa], legenda: item.legenda || '', handle: item.conta?.handle || '' })).leitura; } catch (e) { throw Object.assign(new Error(`não consegui ver a imagem: ${String(e.message).replace(/^Leitura da mídia indisponível: /, '').slice(0, 420)}`), { code: 'VISAO', status: 503 }); } }
  }
  if (leitura) {
    const f = Rg.filtrarConteudo({ descricao: leitura.descricao, legenda: item.legenda || '', flags: leitura.sinais, idioma: leitura.idioma, depende_fala: leitura.depende_fala, nicho: leitura.nicho === 'fora' ? null : leitura.nicho });
    if (!f.ok || leitura.nicho === 'fora') throw Object.assign(new Error(`tema fora: ${[...new Set([...f.motivos.map((m) => m.rotulo), ...(leitura.nicho === 'fora' ? ['fora dos nichos'] : [])])].join(', ')}`), { code: 'FILTRO', status: 422 });
  }
  const h = await Hd.gerar({ ...item, descricao_midia: leitura?.descricao || null }, { deps: deps.headlineDeps || {} });
  if (!h?.headline) throw Object.assign(new Error('sem headline utilizável'), { code: 'HEADLINE', status: 422 });
  // Escolha da headline: na ordem da IA, a 1ª que respeita o rodízio de moldes, cita a imagem e não repete os 30 dias.
  const opcoes = [h.headline, ...(h.opcoes || [])].filter((x, i, a) => x && a.indexOf(x) === i).map((texto, i) => ({ texto, nota: 10 - i }));
  const esc = Rg.escolherAbertura(opcoes, { usadosHoje: moldesHoje, totalDia: 15, historico: headlinesHist, midia: leitura ? { descricao: leitura.descricao, transcricao: '' } : null });
  if (!esc.escolhida) throw Object.assign(new Error(`nenhuma headline passou (rodízio, imagem, repetição): ${esc.motivos.slice(0, 2).join(' | ')}`), { code: 'HEADLINE', status: 422 });
  h.headline = esc.escolhida.texto; h.molde = esc.escolhida.molde;
  if (h.depende_da_fala === true && !ehPortugues(item.legenda || '') && item.tipo === 'reel') throw Object.assign(new Error('vídeo estrangeiro que depende da fala'), { code: 'IDIOMA', status: 422 });
  const origem = { permalink: item.permalink || null, handle: item.conta?.handle || null, legenda: item.legenda || '', item_id: item.id, opcoes: h.opcoes };
  // Crédito ao autor original na legenda (a arte continua só com a headline, como o Pedro decidiu).
  const handle = String(item.conta?.handle || '').replace(/^[@#]/, '');
  if (handle && /^[\w.]{2,30}$/.test(handle)) h.legenda = `${h.legenda}\n\nCréditos: @${handle}`;
  // Rede de segurança: o que os portões de aprovação barrariam não entra na fila (o piloto passa para o próximo item).
  const ap = require('./headlineRepost').textoAprovavel({ headline: h.headline, legenda: h.legenda, original: item.legenda || '' });
  if (!ap.ok) throw Object.assign(new Error(`não passaria na aprovação: ${ap.motivo}`), { code: 'PORTOES', status: 422 });
  // Decide o fundo pela 1ª imagem (ou pela capa do Reel); o buffer baixado é reaproveitado no repost de imagem.
  const urls = item.tipo === 'reel' ? [item.thumbnail].filter(Boolean) : (item.midias || []).slice(0, 10);
  const baixadas = new Map();
  let fundo = fundoPedido === 'preto' || fundoPedido === 'branco' ? fundoPedido : null;
  if (!fundo) {
    if (urls[0]) { try { const b = await baixarImagem(urls[0], deps); baixadas.set(urls[0], b); fundo = await fundoAuto(b); } catch { /* sem imagem: padrão */ } }
    fundo ||= FUNDO_PADRAO;
  }
  if (item.tipo === 'reel' && item.video_url) {
    try {
      const c = await (deps.criarRepostVideo || require('./videos').criarRepostVideo)({ video_url: item.video_url, headline: h.headline, legenda: h.legenda, fundo, origem });
      return { id: c.id, formato: 'reel', headline: h.headline, molde: h.molde, fundo };
    } catch (e) { if (!item.thumbnail) throw e; /* sem vídeo: cai para o repost da capa */ }
  }
  const imagens = [];
  for (const u of urls) { try { imagens.push(baixadas.get(u) || await baixarImagem(u, deps)); } catch { /* link vencido: segue com as outras */ } }
  if (!imagens.length) throw Object.assign(new Error('não consegui baixar a mídia (link vencido)'), { code: 'DOWNLOAD', status: 422 });
  const r = await (deps.criarRepost || require('./formatosCarrossel').criarRepost)({ imagens, headline: h.headline, legenda: h.legenda, fundo, origem });
  return { id: r.id, formato: item.tipo === 'reel' ? 'capa_do_reel' : 'imagem', headline: h.headline, molde: h.molde, fundo };
}

async function lerHistorico(a) { return a?.duravel ? ((await a.config.obter(conta())).repost_historico || []) : []; }
async function registrar(a, entradas) {
  if (!a?.duravel || !entradas.length) return;
  const ant = await lerHistorico(a);
  await a.config.salvar(conta(), { repost_historico: [...ant, ...entradas].filter((x) => Date.now() - Date.parse(x.em) <= 40 * DIA).slice(-1500) });
}

// Um passo do piloto: faz até `max` reposts nesta rodada (cada um leva uma chamada de IA e um download).
async function passo({ n, max = 4, agora = Date.now(), restanteMs = () => 60000, deps = {} } = {}) {
  const a = deps.armazem || armazem();
  if (!(n > 0)) return { criados: [], barrados: [] };
  const Coletar = deps.coletar || require('./reciclagem/coletar');
  const itens = await Coletar.listar({ dias: IDADE_MAX_D, limite: 300, pendentes: true, rede: 'instagram' });
  const lista = Array.isArray(itens) ? itens : (itens?.itens || []);
  const historico = await lerHistorico(a);
  const hoje = new Date(agora - 3 * 3600000).toISOString().slice(0, 10);
  const porPaginaHoje = {}; for (const h of historico) if (h.dia === hoje && h.pagina) porPaginaHoje[h.pagina] = (porPaginaHoje[h.pagina] || 0) + 1;
  let paginasRepost = new Set(); try { paginasRepost = new Set(require('./reciclagem/paginasRepost').PAGINAS.map((p) => p.handle.toLowerCase())); } catch { /* sem lista */ }
  const fila0 = fila(lista, { agora, historico, porPaginaHoje, paginasRepost, precisa: Math.min(n, max * 3) });
  const criados = []; const barrados = []; const novos = [];
  const moldesHoje = historico.filter((h) => h.dia === hoje && h.molde).map((h) => h.molde);
  const headlinesHist = historico.filter((h) => h.headline).map((h) => ({ headline: h.headline, em: h.em }));
  for (const x of fila0) {
    if (criados.length >= Math.min(n, max) || restanteMs() < 25000) break;
    try {
      const r = await montar(x.item, { fundo: 'auto', deps, moldesHoje, headlinesHist });
      if (r.molde) moldesHoje.push(r.molde); if (r.headline) headlinesHist.push({ headline: r.headline, em: new Date(agora).toISOString() });
      criados.push({ ...r, item_id: x.item.id, pagina: x.item.conta?.handle || null, folga: x.folga });
      novos.push({ em: new Date(agora).toISOString(), dia: hoje, permalink: x.item.permalink, pagina: String(x.item.conta?.handle || '').toLowerCase(), assunto: x.assunto, conteudo_id: r.id, headline: r.headline || null, molde: r.molde || null });
      try { await (Coletar.marcarReciclado || (async () => {}))(x.item.id, { conteudo_id: r.id, formato: 'repost' }); } catch { /* só controle */ }
    } catch (e) {
      // Visão fora do ar é passageiro: o post NÃO entra no histórico (volta a ser candidato) e a rodada para aqui
      // (os próximos dariam o mesmo erro). Antes ele virava "falhou" e o viral se perdia.
      if (e.code === 'VISAO') { barrados.push({ item_id: x.item.id, motivo: String(e.message).slice(0, 440), visao: true }); break; }
      barrados.push({ item_id: x.item.id, motivo: String(e.message).slice(0, 120) });
      novos.push({ em: new Date(agora).toISOString(), dia: hoje, permalink: x.item.permalink, pagina: null, assunto: null, falhou: true, motivo: String(e.code || e.message).slice(0, 60) });
    }
  }
  await registrar(a, novos);
  return { criados, barrados, candidatos: fila0.length };
}

module.exports = { fundoAuto, FUNDO_PADRAO, LIMIAR_CLARO, avaliar, fila, montar, passo, ehPortugues, chaveAssunto, VL_MIN, VL_FOLGA, IDADE_MIN_H, IDADE_MAX_D, MAX_POR_PAGINA_DIA, DIAS_SEM_REPETIR, FORA };
