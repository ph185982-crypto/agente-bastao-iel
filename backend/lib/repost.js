// Repost com headline (decisão do Pedro, 01/12/2026): escolhe na Reciclagem o que viralizou nas páginas de motivação e de
// curiosidade e monta o post do Pedro (topo com foto, nome, @ e headline + o post original inteiro), até "Para aprovar".
//
// CRITÉRIOS DA VARREDURA (combinados com o Pedro):
//  1. Fonte: páginas vigiadas pela Reciclagem; as da lista "repost" (motivação e curiosidade) vêm primeiro.
//  2. Viral (04/12): Reel com 1 milhão+ de visualizações e piso de curtidas e comentários; imagem e carrossel por curtidas (VIRAL).
//  3. Frescor: publicado há até 60 dias (quem já bateu 1 milhão não precisa esperar; o mais novo vem antes).
//  4. Formato: Reel com o vídeo baixável vai como vídeo; sem o link, vai como repost da capa (imagem); carrossel e imagem vão inteiros.
//  5. Idioma: português; estrangeiro só se a IA marcar que o vídeo se entende sem a fala.
//  6. Tema: fora política/eleição, trecho de TV/filme/jogo, criança, tragédia ou morte, conteúdo sexual, golpe/dinheiro fácil, aposta.
//  7. Sem repetição: o mesmo post nunca; assunto parecido não volta em 30 dias; no máximo 3 por página por dia.
//  8. Ordem: índice de viral × frescor × encaixe no tema, Reels primeiro.
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');

const VL_MIN = 3; const VL_FOLGA = 2;
const IDADE_MIN_H = 0; const IDADE_MAX_D = 60;
// Régua de viral (04/12, Pedro): "conteúdos que tiveram mais de 1 milhão de visualizações, boas curtidas, comentários".
// Reel: 1 milhão de visualizações + piso de curtidas e comentários. Imagem e carrossel não têm contagem de visualização
// na API do Instagram: valem as curtidas (40 mil é o que um post de 1 milhão de alcance costuma ter). Compartilhamentos e
// salvamentos de posts de terceiros a API não entrega, então não entram na régua.
const VIRAL = { views: 1000000, curtidas: 10000, comentarios: 50, curtidas_sem_views: 40000, comentarios_sem_views: 100 };
const compacto = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} mi` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n));
function viral(item) {
  const v = Number(item?.visualizacoes) || 0; const c = Number(item?.curtidas) || 0; const k = Number(item?.comentarios) || 0;
  if (item?.tipo === 'reel' && v > 0) {
    if (v < VIRAL.views) return { ok: false, motivo: `${compacto(v)} de visualizações (mínimo 1 milhão)` };
    // Curtidas escondidas pela página (0): vale o piso de comentários mais alto.
    if (c > 0 ? c < VIRAL.curtidas : k < VIRAL.comentarios_sem_views) return { ok: false, motivo: `1 milhão de visualizações, mas pouca curtida (${compacto(c)})` };
    if (k < VIRAL.comentarios) return { ok: false, motivo: `1 milhão de visualizações, mas pouco comentário (${k})` };
    return { ok: true, pontos: Math.min(10, v / 500000) };
  }
  if (c < VIRAL.curtidas_sem_views) return { ok: false, motivo: `${compacto(c)} curtidas (mínimo 40 mil quando não há contagem de visualizações)` };
  if (k < VIRAL.comentarios_sem_views) return { ok: false, motivo: `pouco comentário (${k})` };
  return { ok: true, pontos: Math.min(10, c / 20000) };
}
// Página de vídeo escolhida a dedo (07/12, Pedro: "não estão vindo vídeos reciclados"): a régua de 1 milhão secava a fila
// (61 Reels no radar passavam e todos já tinham sido avaliados). Nas páginas da lista de vídeo, também entra o Reel que
// teve 300 mil+ visualizações E pelo menos 3× o normal da própria página. Vem depois dos de 1 milhão (nota menor).
const VIRAL_VIDEO = { views: 300000, vezes: 3, curtidas: 3000, comentarios: 20 };
function viralRepost(item, { daVideo = paginasVideo().has(String(item?.conta?.handle || '').toLowerCase()) } = {}) {
  const vr = viral(item);
  if (vr.ok || !daVideo || item?.tipo !== 'reel') return vr;
  const v = Number(item.visualizacoes) || 0; const c = Number(item.curtidas) || 0; const k = Number(item.comentarios) || 0;
  const vezes = Number(item.vl_views ?? item.vl) || 0;
  if (v < VIRAL_VIDEO.views || vezes < VIRAL_VIDEO.vezes) return vr;
  if (c > 0 ? c < VIRAL_VIDEO.curtidas : k < VIRAL_VIDEO.comentarios * 3) return vr;
  if (k < VIRAL_VIDEO.comentarios) return vr;
  return { ok: true, pontos: Math.min(10, v / 500000), pagina_video: true };
}
const MAX_POR_PAGINA_DIA = 3; const DIAS_SEM_REPETIR = 30;
const DIA = 86400000;
const conta = () => ACCOUNT.ig_id;
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const FORA = /\b(lula|bolsonaro|haddad|moraes|stf|elei[cç][aã]o|candidat|partido|deputad|senador|petista|bolsonarista|esquerda|direita|novela|bbb|big brother|filme|serie da netflix|trailer|gol de|campeonato|brasileirao|libertadores|copa do mundo|crianca|bebe|filho de \d|morreu|morte|morto|tragedia|acidente|assassin|velorio|luto|sexo|sexual|nude|onlyfans|aposta|bet\b|cassino|tigrinho|renda extra garantida|ganhe dinheiro facil|pix gratis|piramide)\b/;
const NICHOS = /\b(motiva|supera|disciplina|foco|sucesso|mentalidade|sonho|trabalh|dinheiro|empreend|negocio|venda|curiosidade|voce sabia|sabia que|fato|ciencia|historia|mundo|segredo|como funciona|por que|descobr|incrivel|estrategia)\w*/;
// Páginas internacionais (04/12, Pedro: "pode ser internacionais"): legenda em inglês ou espanhol também é lida, sem IA.
const NICHOS_EN = /\b(car|cars|engine|motor|truck|vintage|classic|retro|old school|antique|history|historic|ancient|century|factory|invent|invention|how it'?s made|how it works|machine|mechanism|engineering|engineer|brand|founder|founded|company|business|entrepreneur|billion|million|world|country|city|island|desert|ocean|building|bridge|tower|record|biggest|largest|smallest|oldest|fastest|rare|secret|hidden|craft|handmade|restoration|restored|science|physics|nature|animal|museum|tradition|technology|airplane|aircraft|train|ship|rocket|carro|coche|fabrica|historia|antiguo|invento|empresa|negocio|mundo)s?\b/i;
const FORA_EN = /\b(trump|biden|election|democrat|republican|politic|sexy|nude|naked|onlyfans|bikini|lingerie|boobs|kid|kids|child|children|baby|toddler|dead|death|died|killed|murder|accident|crash victims|funeral|suicide|bet|betting|casino|crypto|gambling|god|jesus|church|prayer|movie|series|netflix|trailer|marvel|anime|game of|gaming|fortnite|minecraft)s?\b/i;
const ehIngles = (t) => ((' ' + String(t || '').toLowerCase() + ' ').match(/\b(the|and|this|that|with|was|for|you|are|how|what|from|they|has|have|its|it's|el|los|las|una|del|por|que)\b/g) || []).length >= 3;
const PT = /\b(que|nao|voce|para|com|uma|isso|mais|como|quando|porque|tambem|muito|ele|ela|seu|sua)\b/g;
const chaveAssunto = (t) => semAcento(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 5).slice(0, 8).sort().join(' ');
const parecido = (a, b) => { const x = new Set(a.split(' ')); const y = b.split(' '); if (x.size < 3 || y.length < 3) return false; let c = 0; for (const w of y) if (x.has(w)) c++; return c / Math.min(x.size, y.length) >= 0.6; };
const ehPortugues = (t) => (semAcento(t).match(PT) || []).length >= 3;

// Pura: o item passa nos critérios 2 a 6? Devolve { ok, motivo, nota }.
function avaliar(item, { agora = Date.now(), paginasRepost = new Set(), paginasMotivacao = new Set() } = {}) {
  if (!item || item.descartado_em) return { ok: false, motivo: 'descartado' };
  if ((item.reciclado || []).length) return { ok: false, motivo: 'já reciclado' };
  const vr = viralRepost(item);
  if (!vr.ok) return { ok: false, motivo: vr.motivo };
  const idade = agora - Date.parse(item.publicado_em || item.coletado_em || 0);
  if (idade > IDADE_MAX_D * DIA) return { ok: false, motivo: `velho (mais de ${IDADE_MAX_D} dias)` };
  const temMidia = (item.tipo === 'reel' && (item.video_url || item.thumbnail)) || (item.midias || []).length;
  if (!temMidia) return { ok: false, motivo: 'sem mídia para baixar' };
  const leg = semAcento(`${item.legenda || ''} ${item.tema || ''}`);
  if (FORA.test(leg)) return { ok: false, motivo: 'tema fora (política, TV/jogo, criança, tragédia, sexual, aposta ou golpe)' };
  const h0 = String(item.conta?.handle || '').toLowerCase();
  const daVideo = paginasVideo().has(h0);
  const daLista = paginasRepost.has(h0) || daVideo;
  // Página de motivação só entra quando a legenda é de curiosidade (carro, antiguidade, engenharia, marca, negócio, lugar):
  // frase motivacional seria barrada depois pela leitura da imagem, e cada leitura custa uma chamada de IA.
  const nichoLegenda = require('./curiosidade/regras').nichoDoTexto(leg);
  if (paginasMotivacao.has(h0) && !nichoLegenda && !(NICHOS_EN.test(String(item.legenda || '')) && !FORA_EN.test(String(item.legenda || '')))) return { ok: false, motivo: 'página de motivação sem assunto de curiosidade' };
  const nichoEn = !nichoLegenda && !ehPortugues(item.legenda || '') && NICHOS_EN.test(String(item.legenda || '')) && !FORA_EN.test(String(item.legenda || ''));
  const encaixe = daLista ? 1 : (nichoLegenda || nichoEn || NICHOS.test(leg)) ? 0.7 : 0.3;
  if (!daLista && encaixe < 0.5) return { ok: false, motivo: 'fora dos nichos (curiosidade, antiguidade, marcas, empreendedores, engenharia, lugares)' };
  const estrangeiro = !ehPortugues(item.legenda || '') && (item.conta?.idioma && item.conta.idioma !== 'pt');
  const frescor = Math.max(0.4, 1 - idade / DIA / IDADE_MAX_D);
  const nota = Math.round(vr.pontos * 10 * frescor * encaixe * (item.tipo === 'reel' ? 1.2 : 1) * (daVideo ? 1.6 : 1));
  return { ok: true, nota, estrangeiro, daLista };
}

// Fila do dia: aplica os critérios, a régua de folga, o teto por página e a não repetição de assunto.
function fila(itens, { agora = Date.now(), historico = [], porPaginaHoje = {}, paginasRepost = new Set(), paginasMotivacao = new Set(), precisa = 34 } = {}) {
  // Falhas de 04/12 sem motivo gravado foram todas de visão fora do ar (logs da rodada): o viral volta a ser candidato.
  // Falhas de 04/12 sem motivo gravado foram de visão fora do ar, e as "barrado pelo texto" sem regra 2 foram pela regra
  // antiga (só páginas da lista): todas voltam a ser candidatas.
  // Falha passageira (vídeo que não baixou, headline sem IA, limite da Meta) só segura o post por 6 h: as correções de 04/12
  // (link novo do vídeo, baixador pelo link do post) podem fazer ele passar na próxima tentativa.
  const passageira = (h) => h.falhou && /^(VIDEO|HEADLINE|DOWNLOAD|LIMITE|VISAO|SEM_IA|STUDIO|ECONN|Error)/.test(String(h.motivo || ''));
  const recentes = historico.filter((h) => agora - Date.parse(h.em) <= (passageira(h) ? 0.25 : DIAS_SEM_REPETIR) * DIA && !(h.falhou && !h.motivo && h.dia === '2026-12-04') && !(h.motivo === 'barrado pelo texto sem visao' && !(h.regra >= 2)) && !(passageira(h) && ['2026-12-04', '2026-12-05'].includes(h.dia) && !(h.regra >= 4)));
  // Sem régua de folga (04/12): abaixo de 1 milhão não entra, mesmo que falte post no dia.
  // Vídeo primeiro (04/12, Pedro: "o conteúdo que a gente precisa agora é vídeo"); dentro de cada grupo, pela nota.
  const cand = itens.map((i) => ({ i, a: avaliar(i, { agora, paginasRepost, paginasMotivacao }) })).filter((x) => x.a.ok).sort((p, q) => ((q.i.tipo === 'reel') - (p.i.tipo === 'reel')) || q.a.nota - p.a.nota);
  const out = []; const conta = { ...porPaginaHoje }; const assuntos = recentes.map((h) => h.assunto).filter(Boolean);
  for (const x of cand) {
    const h = String(x.i.conta?.handle || '').toLowerCase();
    if ((conta[h] || 0) >= MAX_POR_PAGINA_DIA) continue;
    if (recentes.some((r) => r.permalink === x.i.permalink)) continue;
    const k = chaveAssunto(`${x.i.tema || ''} ${x.i.legenda || ''}`);
    if (k && assuntos.some((s) => parecido(s, k))) continue;
    conta[h] = (conta[h] || 0) + 1; assuntos.push(k);
    out.push({ item: x.i, nota: x.a.nota, folga: false, estrangeiro: x.a.estrangeiro, assunto: k });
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

// Link novo do vídeo e da capa (04/12: os links guardados na coleta vencem em poucos dias e a fila tem posts de até 60 dias;
// o vídeo não baixava e o repost virava imagem sem avisar). Uma chamada à Meta por repost, pela página de origem.
async function renovarMidia(item, deps = {}) {
  const h = String(item.conta?.handle || '').replace(/^@/, '');
  if (!h || !item.permalink) return item;
  const meta = deps.meta || require('./meta');
  if (!deps.graph && meta.faltando && meta.faltando().filter((k) => k !== 'PUBLISH_SECRET').length) return item;
  const graph = deps.graph || meta.graph;
  const igId = deps.igId || meta.config().igId;
  // Reel: sem os filhos de carrossel (consulta mais leve na cota da Meta).
  const d = await graph('GET', igId, { fields: `business_discovery.username(${h}){media.limit(50){permalink,media_type,media_url,thumbnail_url${item.tipo === 'reel' ? '' : ',children.limit(20){media_type,media_url}'}}}` });
  const alvo = String(item.permalink).replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '');
  const m = (d?.business_discovery?.media?.data || []).find((x) => String(x.permalink || '').replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '') === alvo);
  if (!m) return { ...item, renovado: false };
  const filhos = (m.children?.data || []).map((c) => c.media_url).filter(Boolean);
  return { ...item, renovado: true, video_url: m.media_type === 'VIDEO' ? (m.media_url || item.video_url) : item.video_url, thumbnail: m.thumbnail_url || item.thumbnail, midias: m.media_type === 'CAROUSEL_ALBUM' ? (filhos.length ? filhos : item.midias) : m.media_type === 'IMAGE' && m.media_url ? [m.media_url] : item.midias };
}

// Páginas de vídeo escolhidas a dedo (reciclagem/paginasVideo.js).
let _video = null;
// Só as confirmadas valem como 'assunto garantido' (as marcadas `confirmar` só têm prioridade de leitura).
const paginasVideo = () => (_video ||= (() => { try { return new Set(require('./reciclagem/paginasVideo').PAGINAS_VIDEO.filter((p) => !p.confirmar).map((p) => p.handle.toLowerCase())); } catch { return new Set(); } })());

// Sem a IA que enxerga: só página de CURIOSIDADE da lista (motivação fica fora), legenda em português com o nicho escrito
// nela e nada sensível no texto. Devolve { ok, motivo }.
function semVisaoPermitido(item, deps = {}) {
  const Rg = require('./curiosidade/regras');
  // 04/12 (Pedro: "não veio nenhum vídeo"): qualquer página do radar vale, desde que a LEGENDA seja de curiosidade (o
  // filtro abaixo exige o nicho escrito nela). Antes só as 72 páginas de curiosidade da lista, e quase nada passava.
  const leg = String(item.legenda || '');
  // Página de vídeo escolhida a dedo: o assunto já é o certo; vale qualquer língua, só sem nada sensível na legenda.
  if (paginasVideo().has(String(item.conta?.handle || '').toLowerCase())) {
    if (FORA.test(semAcento(leg)) || FORA_EN.test(leg)) return { ok: false, motivo: 'tema fora na legenda' };
    const sens = require('./curiosidade/regras').filtrarConteudo({ legenda: leg, nicho: 'marcas' });
    if (!sens.ok) return { ok: false, motivo: `legenda: ${sens.motivos.map((m) => m.rotulo).join(', ')}` };
    return { ok: true, nicho: 'video', estrangeiro: !ehPortugues(leg) };
  }
  if (!ehPortugues(leg)) {
    // Estrangeira: só com assunto de curiosidade escrito em inglês/espanhol e nada sensível; vai marcada para conferir a fala.
    if (ehIngles(leg) && NICHOS_EN.test(leg) && !FORA_EN.test(leg) && !FORA.test(semAcento(leg))) return { ok: true, nicho: 'internacional', estrangeiro: true };
    return { ok: false, motivo: 'legenda sem português (nem inglês ou espanhol de curiosidade) para conferir pelo texto' };
  }
  if (FORA.test(semAcento(leg))) return { ok: false, motivo: 'tema fora na legenda' };
  const f = Rg.filtrarConteudo({ legenda: leg });
  if (!f.ok) return { ok: false, motivo: `legenda: ${f.motivos.map((m) => m.rotulo).join(', ')}` };
  return { ok: true, nicho: f.nicho };
}

// Monta UM repost a partir do item (headline + mídia). fundo: 'auto' (padrão) | 'branco' | 'preto'.
// Devolve { id, formato, headline, fundo } ou lança erro com o motivo.
async function montar(item, { fundo: fundoPedido = 'auto', deps = {}, moldesHoje = [], headlinesHist = [] } = {}) {
  if (!deps.semRenovar) { try { item = await renovarMidia(item, deps); } catch (e) { if (e?.meta?.tipo === 'limite') throw Object.assign(new Error('a Meta limitou as chamadas agora; tento depois'), { code: 'LIMITE', status: 429 }); /* sem renovar: usa o link guardado */ } }
  const Hd = deps.headline || require('./headlineRepost');
  const Rg = require('./curiosidade/regras');
  // 04/12 (o Pedro marcou no feed: criança, sensual, política, headline sem relação e "O que acontece quando" em tudo):
  // 1) a IA OLHA a capa antes de tudo; 2) o filtro usa o que ela viu (imagem + legenda), não só a legenda;
  // 3) a headline é escrita com a descrição da imagem e precisa citar algo dela; 4) moldes em rodízio, sem repetir em 30 dias.
  const capaUrl = item.tipo === 'reel' ? item.thumbnail : (item.midias || [])[0] || item.thumbnail;
  let capa = null; let leitura = null; let semVisao = false; let estrangeiroSemVisao = false;
  if (capaUrl && !deps.semVisao) {
    try { capa = await baixarImagem(capaUrl, deps); } catch { /* sem capa: lê só a legenda */ }
    if (capa) {
      try { leitura = (await (deps.ler || require('./curiosidade/midia').ler)({ imagens: [capa], legenda: item.legenda || '', handle: item.conta?.handle || '' })).leitura; }
      catch (e) {
        // 04/12 (Pedro: "não está tendo vídeos reciclados"): nenhuma IA que enxerga respondia e TODOS os vídeos eram barrados.
        // Sem visão, segue pelo texto, com regras mais duras: só página de curiosidade da lista, legenda em português que já
        // diz o nicho e passa no filtro de tema. O post vai marcado "confira a capa" e o Pedro aprova cada um.
        const sv = semVisaoPermitido(item, deps);
        if (!sv.ok) throw Object.assign(new Error(`não consegui ver a imagem e sem ela não dá: ${sv.motivo} (${String(e.message).replace(/^Leitura da mídia indisponível: /, '').slice(0, 200)})`), { code: 'VISAO', status: 503 });
        semVisao = true; estrangeiroSemVisao = !!sv.estrangeiro;
      }
    }
  }
  if (leitura) {
    const f = Rg.filtrarConteudo({ descricao: leitura.descricao, legenda: item.legenda || '', flags: leitura.sinais, idioma: leitura.idioma, depende_fala: leitura.depende_fala, nicho: leitura.nicho === 'fora' ? null : leitura.nicho });
    if (!f.ok || leitura.nicho === 'fora') throw Object.assign(new Error(`tema fora: ${[...new Set([...f.motivos.map((m) => m.rotulo), ...(leitura.nicho === 'fora' ? ['fora dos nichos'] : [])])].join(', ')}`), { code: 'FILTRO', status: 422 });
  }
  const h = await Hd.gerar({ ...item, descricao_midia: leitura?.descricao || null }, { deps: deps.headlineDeps || {} });
  if (!h?.headline) throw Object.assign(new Error('sem headline utilizável'), { code: 'HEADLINE', status: 422 });
  // Escolha da headline: na ordem da IA, a 1ª que respeita o rodízio de moldes, cita a imagem e não repete os 30 dias.
  const opcoes = [h.headline, ...(h.opcoes || [])].filter((x, i, a) => x && a.indexOf(x) === i).map((texto, i) => ({ texto, nota: 10 - i }));
  const esc = Rg.escolherAbertura(opcoes, { usadosHoje: moldesHoje, totalDia: 15, historico: headlinesHist, midia: leitura ? { descricao: leitura.descricao, transcricao: '' } : null, aceitaOutro: true });
  if (!esc.escolhida) throw Object.assign(new Error(`nenhuma headline passou (rodízio, imagem, repetição): ${esc.motivos.slice(0, 2).join(' | ')}`), { code: 'HEADLINE', status: 422 });
  h.headline = esc.escolhida.texto; h.molde = esc.escolhida.molde;
  if (h.depende_da_fala === true && !ehPortugues(item.legenda || '') && item.tipo === 'reel') throw Object.assign(new Error('vídeo estrangeiro que depende da fala'), { code: 'IDIOMA', status: 422 });
  const origem = { permalink: item.permalink || null, handle: item.conta?.handle || null, legenda: item.legenda || '', item_id: item.id, opcoes: h.opcoes, ...(semVisao ? { conferir_capa: true } : {}), ...(estrangeiroSemVisao ? { conferir_fala: true } : {}) };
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
  if (item.tipo === 'reel') {
    // Link do vídeo: o da Meta (renovado agora) e, se faltar ou não baixar, o baixador pelo link do post (socialkit.dev /
    // RapidAPI, o mesmo do Auto Reel). A Meta não manda o link do vídeo de parte dos Reels de outras páginas (04/12).
    const criarV = deps.criarRepostVideo || require('./videos').criarRepostVideo;
    const resolver = deps.resolverVideo || ((u) => require('./socialkit').resolverVideoInstagram(u));
    const tentar = async (url) => (await criarV({ video_url: url, headline: h.headline, legenda: h.legenda, fundo, origem, cta: h.cta || null })).id;
    const erros = [];
    if (item.video_url) { try { return { id: await tentar(item.video_url), formato: 'reel', headline: h.headline, molde: h.molde, fundo }; } catch (e) { erros.push(`link da Meta: ${String(e.message).slice(0, 100)}`); } }
    else erros.push('a Meta não mandou o link do vídeo');
    if (item.permalink) {
      try { const u = await resolver(item.permalink); if (!u) throw new Error('sem link'); return { id: await tentar(u), formato: 'reel', headline: h.headline, molde: h.molde, fundo, via: 'baixador' }; }
      catch (e) { erros.push(`baixador: ${String(e.message).slice(0, 100)}`); }
    }
    // Reel não vira imagem sem avisar (04/12): o Pedro quer vídeo reciclado. O motivo vai para o log da rodada.
    throw Object.assign(new Error(`o vídeo não baixou: ${erros.join(' | ')}`), { code: 'VIDEO', status: 422 });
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
async function passo({ n, max = 4, agora = Date.now(), restanteMs = () => 60000, deps = {}, soVideo = false } = {}) {
  const a = deps.armazem || armazem();
  if (!(n > 0)) return { criados: [], barrados: [] };
  const Coletar = deps.coletar || require('./reciclagem/coletar');
  const itens = await Coletar.listar({ dias: IDADE_MAX_D, limite: 600, pendentes: true, rede: 'instagram' });
  const todos = Array.isArray(itens) ? itens : (itens?.itens || []);
  // Só vídeo (06/12, Pedro: "o conteúdo que a gente precisa agora é vídeo"): imagem e carrossel ficam fora do repost.
  const lista = soVideo ? todos.filter((i) => i.tipo === 'reel') : todos;
  const historico = await lerHistorico(a);
  const hoje = new Date(agora - 3 * 3600000).toISOString().slice(0, 10);
  const porPaginaHoje = {}; for (const h of historico) if (h.dia === hoje && h.pagina) porPaginaHoje[h.pagina] = (porPaginaHoje[h.pagina] || 0) + 1;
  let paginasRepost = new Set(); let paginasMotivacao = new Set();
  try { const P = require('./reciclagem/paginasRepost').PAGINAS; paginasRepost = new Set(P.map((p) => p.handle.toLowerCase())); paginasMotivacao = new Set(P.filter((p) => p.nicho === 'motivacao').map((p) => p.handle.toLowerCase())); } catch { /* sem lista */ }
  const fila0 = fila(lista, { agora, historico, porPaginaHoje, paginasRepost, paginasMotivacao, precisa: Math.min(n, max * 3) });
  // Quantos posts do radar passam na régua de 1 milhão (para o log: se for sempre perto de zero, faltam páginas maiores).
  const virais = lista.filter((i) => viralRepost(i).ok).length;
  // Diagnóstico dos vídeos (o que o Pedro quer agora): quantos Reels virais há no radar e por que ficam fora da fila.
  const reelsVirais = lista.filter((i) => i.tipo === 'reel' && viralRepost(i).ok);
  const porque = {}; for (const i of reelsVirais) { const av = avaliar(i, { agora, paginasRepost, paginasMotivacao }); if (!av.ok) { const k = String(av.motivo).replace(/\d[\d.,]*/g, 'N').slice(0, 60); porque[k] = (porque[k] || 0) + 1; } }
  const naFila = new Set(fila0.map((x) => x.item.id));
  const recentesP = new Set(historico.filter((hh) => agora - Date.parse(hh.em) <= DIAS_SEM_REPETIR * DIA).map((hh) => hh.permalink));
  for (const i of reelsVirais) { if (naFila.has(i.id) || !avaliar(i, { agora, paginasRepost, paginasMotivacao }).ok) continue; const k = recentesP.has(i.permalink) ? 'já tentado (histórico)' : 'assunto repetido ou teto da página'; porque[k] = (porque[k] || 0) + 1; }
  const reels = { virais: reelsVirais.length, na_fila: fila0.filter((x) => x.item.tipo === 'reel').length, fora_da_fila: porque };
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
      if (e.code === 'LIMITE') { barrados.push({ item_id: x.item.id, motivo: String(e.message).slice(0, 200) }); break; }
      if (e.code === 'VISAO') {
        barrados.push({ item_id: x.item.id, motivo: String(e.message).slice(0, 440), visao: true });
        // Barrado pelo TEXTO (página fora da lista, legenda sem português, tema fora): decisão fixa, sai da fila para os
        // próximos virais terem vez. Só a falha da visão em si (sem decisão) deixaria o item voltar.
        if (/sem ela não dá/.test(e.message)) novos.push({ em: new Date(agora).toISOString(), dia: hoje, permalink: x.item.permalink, pagina: null, assunto: null, falhou: true, motivo: 'barrado pelo texto sem visao', regra: 2 });
        continue;
      }
      barrados.push({ item_id: x.item.id, motivo: String(e.message).slice(0, 120) });
      novos.push({ em: new Date(agora).toISOString(), dia: hoje, permalink: x.item.permalink, pagina: null, assunto: null, falhou: true, motivo: String(e.code || e.message).slice(0, 60), regra: 4 });
    }
  }
  await registrar(a, novos);
  return { criados, barrados, candidatos: fila0.length, virais, no_radar: lista.length, formatos: criados.map((c) => c.formato), reels };
}

module.exports = { _zerarPaginasVideo: () => { _video = null; }, NICHOS_EN, FORA_EN, renovarMidia, semVisaoPermitido, viral, VIRAL, viralRepost, VIRAL_VIDEO, fundoAuto, FUNDO_PADRAO, LIMIAR_CLARO, avaliar, fila, montar, passo, ehPortugues, chaveAssunto, VL_MIN, VL_FOLGA, IDADE_MIN_H, IDADE_MAX_D, MAX_POR_PAGINA_DIA, DIAS_SEM_REPETIR, FORA };
