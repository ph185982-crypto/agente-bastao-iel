// Modo AMOSTRA do motor de curiosidade (Fase 1, 02/12/2026): gera 15 peças para o Pedro avaliar ANTES de o motor entrar
// na produção. Não mexe na configuração do piloto, não cria conteúdo na fila "Para aprovar", não agenda e não publica:
// tudo fica num lote próprio (armazém do Radar, tipo `curiosidade_amostra`) e os vídeos no Blob, em curiosidade/amostra/.
//
// Plano do lote (o que o Pedro pediu):
//   3 A carros/motos · 2 A nostalgia · 2 A engenharia · 2 A marcas · 5 B (um de cada nicho quando possível) · 1 Conta do dono
// Cada vaga anda em etapas (uma por chamada de `passo`, para caber no tempo da função):
//   candidato (lê a mídia: quadros, transcrição e visão; filtra) → fonte → roteiro (+ fiscal) → corte (B) / acervo (A) → render → pronta
const crypto = require('crypto');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const R = require('./regras');

const TIPO = 'curiosidade_amostra';
const conta = () => ACCOUNT.ig_id;
const iso = (t = Date.now()) => new Date(t).toISOString();
const PLANO = [
  ...Array(3).fill({ linha: 'A', nicho: 'carros_motos' }),
  ...Array(2).fill({ linha: 'A', nicho: 'nostalgia' }),
  ...Array(2).fill({ linha: 'A', nicho: 'engenharia_ciencia' }),
  ...Array(2).fill({ linha: 'A', nicho: 'marcas' }),
  { linha: 'B', nicho: 'carros_motos' }, { linha: 'B', nicho: 'nostalgia' }, { linha: 'B', nicho: 'engenharia_ciencia' }, { linha: 'B', nicho: 'marcas' }, { linha: 'B', nicho: 'mundo_lugares' },
  { linha: 'conta', nicho: null },
];
const TOTAL = PLANO.length; // 15
const MAX_LEITURAS = 70;     // teto de leituras de mídia por lote (cada uma: download + visão grátis + transcrição grátis)
const MAX_TENTATIVAS_VAGA = 6;
const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || '';

// destino: 'amostra' (só a aba Amostra) | 'fila' (produção: cada peça pronta vira conteúdo em "Para aprovar").
function novoLote(agora = Date.now(), { plano = PLANO, destino = 'amostra', id = null } = {}) {
  return {
    id: id || `am_${new Date(agora).toISOString().slice(0, 10).replace(/-/g, '')}_${crypto.randomBytes(3).toString('hex')}`,
    criado_em: iso(agora), estado: 'gerando', etapa_atual: null, destino,
    vagas: plano.map((p, i) => ({ n: i + 1, ...p, estado: 'pendente', tentativas: 0, motivos: [], trabalho: null, peca: null })),
    fila: null, leituras: {}, usados: [], moldes_usados: [], headlines: [],
    relatorio: { radar: { itens: 0, paginas_ativas: 0, paginas_inativas_motivacao: 0, lidos: 0, por_nicho: {} }, filtros: {}, fonte: { ok: 0, sem_fonte: 0 }, fiscais: { aprovados_1a: 0, aprovados_reescrita: 0, reprovados: 0, tentativas: 0 }, custo: { chamadas_texto: 0, chamadas_visao: 0, transcricao_s: 0, voz: 0, imagens_ia: 0, provedores: {}, pago_usd: 0 }, por_peca: {} },
    log: [],
  };
}
const conta1 = (obj, k, n = 1) => { obj[k] = (obj[k] || 0) + n; };
// Vai para o lote (tela) e para os logs do servidor (Vercel), para acompanhar a produção de fora.
const log = (l, msg) => { l.log = [...(l.log || []).slice(-79), { em: iso(), msg: String(msg).slice(0, 240) }]; if (l.destino === 'fila') console.log(`[curiosidade ${l.id}] ${String(msg).slice(0, 300)}`); };

// ── Persistência ───────────────────────────────────────────────────────────────────────────────────────────────────
function db() { const a = armazem(); if (!a?.duravel || !a.radar) throw Object.assign(new Error('A amostra precisa do banco de dados no servidor.'), { status: 503, code: 'SEM_BANCO' }); return a; }
async function salvar(l) { await db().radar.salvar(conta(), TIPO, l.id, l); if (l.destino !== 'fila') await db().radar.salvar(conta(), TIPO, 'atual', { id: l.id, em: iso() }); return l; }
async function obter(id) { const r = await db().radar.obter(conta(), TIPO, id); return r?.doc || null; }
async function atual() { const p = await db().radar.obter(conta(), TIPO, 'atual'); return p?.doc?.id ? obter(p.doc.id) : null; }

async function subir(caminho, dados, contentType, deps = {}) {
  if (deps.put) return deps.put(caminho, dados, { contentType });
  if (!blobToken()) throw Object.assign(new Error('Sem armazenamento de vídeo (BLOB_READ_WRITE_TOKEN).'), { status: 503, code: 'SEM_BLOB' });
  return require('@vercel/blob').put(caminho, dados, { access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType, token: blobToken() });
}
async function baixar(url, { maxBytes = 60 * 1024 * 1024, tipos = [/^video\//, /^image\//, /octet-stream/] } = {}, deps = {}) {
  if (deps.baixar) return deps.baixar(url);
  const r = await require('../safeFetch').safeFetch(url, { binario: true, maxBytes, timeoutMs: 90000, tipos, accept: '*/*' });
  if (r.status !== 200 || !Buffer.isBuffer(r.corpo) || r.corpo.length < 2000) throw new Error(`mídia indisponível (HTTP ${r.status})`);
  return r.corpo;
}

// ── Radar: a fila de candidatos (uma vez por lote) ─────────────────────────────────────────────────────────────────
async function montarFila(l, deps = {}) {
  const Coletar = deps.coletar || require('../reciclagem/coletar');
  const r = await Coletar.listar({ dias: 30, limite: 300, rede: 'instagram' });
  const itens = Array.isArray(r) ? r : (r?.itens || []);
  let PAG = []; try { PAG = (deps.paginas || require('../reciclagem/paginasRepost').PAGINAS); } catch { /* sem lista */ }
  const pag = new Map(PAG.map((p) => [String(p.handle).toLowerCase(), p]));
  const ativas = PAG.filter(R.paginaAtivaParaCuriosidade).length;
  l.relatorio.radar.paginas_ativas = ativas; l.relatorio.radar.paginas_inativas_motivacao = PAG.length - ativas;
  const fila = [];
  for (const it of itens) {
    const h = String(it.conta?.handle || '').toLowerCase(); const p = pag.get(h);
    if (p && !R.paginaAtivaParaCuriosidade(p)) { conta1(l.relatorio.filtros, 'pagina de motivacao (inativa)'); continue; }
    if (it.descartado_em) continue;
    const midia = it.tipo === 'reel' ? (it.thumbnail || null) : (it.midias || [])[0] || it.thumbnail || null;
    if (!midia && !it.video_url) { conta1(l.relatorio.filtros, 'sem mídia'); continue; }
    fila.push({ id: it.id, tipo: it.tipo, video_url: it.video_url || null, imagem_url: midia, legenda: String(it.legenda || '').slice(0, 1500), handle: it.conta?.handle || null, nicho_pagina: p?.nicho || null, vl: it.vl ?? null, permalink: it.permalink || null, publicado_em: it.publicado_em || null });
  }
  fila.sort((a, b) => (b.vl || 0) - (a.vl || 0));
  l.fila = fila; l.relatorio.radar.itens = itens.length;
  log(l, `Radar: ${itens.length} itens na Reciclagem, ${fila.length} candidatos depois das páginas inativas e sem mídia.`);
}

// Lê a mídia de um candidato (quadros + transcrição + visão) e guarda a leitura (sem os arquivos). Conta o custo.
// leve = true (Linha A): só a capa e a legenda (não baixa o vídeo). A Linha B relê completo quando precisar.
async function lerCandidato(l, c, deps = {}, { leve = false } = {}) {
  const Md = deps.midia || require('./midia');
  let imagens = []; let transcricao = null; let info = null; let original_url = null;
  if (leve && c.imagem_url) {
    imagens = [await baixar(c.imagem_url, { maxBytes: 15 * 1024 * 1024, tipos: [/^image\//, /octet-stream/] }, deps)];
  } else if (c.video_url) {
    const mp4 = await baixar(c.video_url, {}, deps);
    const q = await Md.quadros(mp4); info = { duracao: q.duracao, tem_audio: q.tem_audio };
    imagens = q.quadros.map((x) => x.jpg);
    try { transcricao = q.tem_audio ? await Md.transcrever(mp4) : null; } catch (e) { log(l, `Transcrição falhou (${c.id}): ${String(e.message).slice(0, 80)}`); }
    if (transcricao) l.relatorio.custo.transcricao_s += Math.round(transcricao.duracao || q.duracao || 0);
    const up = await subir(`curiosidade/amostra/${l.id}/orig_${c.id}.mp4`, mp4, 'video/mp4', deps); original_url = up.url;
  } else if (c.imagem_url) imagens = [await baixar(c.imagem_url, { maxBytes: 15 * 1024 * 1024, tipos: [/^image\//, /octet-stream/] }, deps)];
  const r = await Md.ler({ imagens, legenda: c.legenda, transcricao: transcricao?.texto || '', handle: c.handle });
  l.relatorio.custo.chamadas_visao += 1; conta1(l.relatorio.custo.provedores, `visão:${r.provedor}`);
  l.relatorio.radar.lidos += 1; conta1(l.relatorio.radar.por_nicho, r.leitura.nicho);
  const leitura = { ...r.leitura, transcricao: transcricao?.texto || '', segmentos: transcricao?.segmentos || [], info, original_url, quadro_url: null, leve: !!(leve && c.imagem_url) };
  if (imagens[1] || imagens[0]) { const up = await subir(`curiosidade/amostra/${l.id}/quadro_${c.id}.jpg`, imagens[1] || imagens[0], 'image/jpeg', deps); leitura.quadro_url = up.url; }
  // Filtro por conteúdo (imagem + transcrição + legenda) e, para vídeo, marca d'água e duração mínima.
  const f = R.filtrarConteudo({ descricao: leitura.descricao, transcricao: leitura.transcricao, legenda: c.legenda, flags: leitura.sinais, idioma: leitura.idioma, depende_fala: leitura.depende_fala, nicho: leitura.nicho === 'fora' ? null : leitura.nicho });
  const motivos = f.motivos.map((m) => m.rotulo);
  if (leitura.nicho === 'fora' && !motivos.includes(R.ROTULO_SENSIVEL.nicho)) motivos.push(R.ROTULO_SENSIVEL.nicho);
  leitura.nicho_final = leitura.nicho !== 'fora' ? leitura.nicho : f.nicho;
  leitura.apto_b = !leitura.leve && !!c.video_url && !require('./midia').descartaPorMarca(leitura.marca_dagua) && (info?.duracao || 0) >= R.DURACAO.original_min_s;
  if (c.video_url && require('./midia').descartaPorMarca(leitura.marca_dagua)) conta1(l.relatorio.filtros, `marca d'água de ${leitura.marca_dagua.de_quem === 'outra_rede' ? 'outra rede' : 'outra conta'} (só Linha B)`);
  if (c.video_url && (info?.duracao || 0) < R.DURACAO.original_min_s) conta1(l.relatorio.filtros, 'vídeo com menos de 8 s (só Linha B)');
  for (const m of motivos) conta1(l.relatorio.filtros, m);
  leitura.motivos = motivos; leitura.ok = !motivos.length;
  l.leituras[c.id] = leitura;
  return leitura;
}

// Próximo candidato para a vaga: primeiro os já lidos que servem; senão lê o próximo da fila.
// Leitura que FALHOU (download, visão ou cota) não é descarte: volta a ser tentada depois de 2 h e não conta no teto.
const falhaLeitura = (x) => !!x && x.ok === false && (x.erro_leitura || /^leitura falhou/.test(String(x.motivos?.[0] || '')));
const podeReler = (x, agora = Date.now()) => falhaLeitura(x) && agora - Date.parse(x.falhou_em || 0) > 2 * 3600000;
const lidasValidas = (l) => Object.values(l.leituras || {}).filter((x) => !falhaLeitura(x)).length;
async function tentarLer(l, c, deps, opts) {
  try { await lerCandidato(l, c, deps, opts); return true; } catch (e) {
    const msg = String(e.message).slice(0, 160);
    l.leituras[c.id] = { ok: false, erro_leitura: true, falhou_em: iso(), motivos: [`leitura falhou: ${msg}`], nicho_final: null };
    conta1(l.relatorio.filtros, 'leitura da mídia falhou (tenta de novo depois)'); log(l, `Leitura falhou (${c.id}, @${c.handle || '?'}): ${msg}`);
    // Sem IA com visão ou sem cota: para de ler por 30 min (não queima a fila inteira).
    if (e.code === 'VISAO' || e.status === 429 || /cota|quota|rate|visão indispon|Leitura da mídia indispon/i.test(msg)) l.pausa_leitura_ate = iso(Date.now() + 30 * 60000);
    return false;
  }
}
async function proximoCandidato(l, vaga, deps = {}) {
  const serve = (c) => { const x = l.leituras[c.id]; return x && x.ok && x.nicho_final === vaga.nicho && !l.usados.includes(c.id) && (vaga.linha !== 'B' || x.apto_b); };
  const pronto = (l.fila || []).find(serve);
  if (pronto) return pronto;
  if (l.pausa_leitura_ate && Date.parse(l.pausa_leitura_ate) > Date.now()) return null;
  if (lidasValidas(l) >= MAX_LEITURAS) return null;
  // Linha B: o que já foi lido "leve" (capa) no nicho certo é relido completo (vídeo, quadros, fala) antes dos não lidos.
  const releitura = vaga.linha === 'B' ? (l.fila || []).find((c) => { const x = l.leituras[c.id]; return x?.leve && x.ok && x.nicho_final === vaga.nicho && c.video_url && !l.usados.includes(c.id); }) : null;
  if (releitura) { await tentarLer(l, releitura, deps); return serve(releitura) ? releitura : 'lendo'; }
  const naoLido = (l.fila || []).find((c) => (!l.leituras[c.id] || podeReler(l.leituras[c.id])) && !l.usados.includes(c.id) && (vaga.linha !== 'B' || c.video_url));
  if (!naoLido) return null;
  await tentarLer(l, naoLido, deps, { leve: vaga.linha === 'A' });
  return serve(naoLido) ? naoLido : 'lendo';
}

// Pauta semente (Linha A sem viral do nicho), 03/12: a IA só propõe o ASSUNTO; o motor abre o artigo da Wikipédia e o
// fato central é uma FRASE REAL do artigo (escolhida pela IA, conferida literalmente em código; sem IA, a frase mais
// concreta: com ano ou número). Antes a IA escrevia o fato e a conferência reprovava quase tudo ("sem fonte").
async function pautaSemente(l, vaga, deps = {}) {
  const pedir = deps.pedirJson || require('../llmJson').pedirJson;
  const F = deps.fonte || require('./fonte');
  const ja = [...(l.vagas || []).map((v) => v.trabalho?.pauta?.assunto), ...(l.sementes_tentadas || [])].filter(Boolean);
  const { dados } = await pedir({ pago: 'nunca', etapa: 'pauta_semente', temperatura: 0.9, maxTokens: 500,
    sistema: 'Você sugere UM assunto de curiosidade que tenha artigo próprio na Wikipédia em português, para Reels de um perfil brasileiro (público: homens de 25 a 44 anos, que gostam de carros antigos, nostalgia dos anos 80/90, engenharia e marcas). PRIORIDADE para o que o brasileiro reconhece: carros e motos fabricados ou vendidos no Brasil (Fusca, Kombi, Opala, Chevette, Gol, Uno, Brasília, Gurgel, CG 125), marcas brasileiras ou populares no Brasil, objetos e programas dos anos 80/90 no Brasil, obras e lugares do Brasil. Nada de política, religião, saúde ou morte. Responda APENAS JSON: {"assunto":"","titulo_wikipedia":"","gancho":"","tipo":"","por_que_enviado":"","consultas_imagem":["",""]}',
    usuario: `NICHO: ${R.NICHOS[vaga.nicho]?.rotulo}. Evite: ${ja.slice(-20).join('; ') || 'nada'}. "titulo_wikipedia": o título exato do artigo na Wikipédia em português. "consultas_imagem": 2 buscas curtas (podem ser em inglês) para achar FOTOS reais do assunto no Wikimedia Commons.` });
  l.relatorio.custo.chamadas_texto += 1;
  const c = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const pauta = { assunto: c(dados?.assunto, 120), gancho: c(dados?.gancho, 160), tipo: c(dados?.tipo, 30), por_que_enviado: c(dados?.por_que_enviado, 200), consulta: c(dados?.titulo_wikipedia || dados?.assunto, 80), consultas_imagem: (Array.isArray(dados?.consultas_imagem) ? dados.consultas_imagem : []).map((x) => c(x, 60)).filter(Boolean).slice(0, 3) };
  l.sementes_tentadas = [...(l.sementes_tentadas || []), pauta.assunto].slice(-40);
  const docs = await (deps.wikipedia || F.wikipedia)(pauta.consulta, { max: 1 }).catch(() => []);
  const doc = docs[0];
  if (!doc) return { pauta, fonte: null };
  const frases = F.frasesDe(doc.texto);
  let fato = null;
  try {
    const r = await pedir({ pago: 'nunca', etapa: 'fato_semente', temperatura: 0.2, maxTokens: 300,
      sistema: 'Escolha, no texto da Wikipédia, a FRASE mais curiosa e concreta (com ano, número, recorde ou detalhe inesperado) para um Reel de curiosidade. COPIE a frase exatamente como está no texto. Responda APENAS JSON: {"frase":""}',
      usuario: require('../llmJson').dado('WIKIPEDIA', frases.slice(0, 60).join('\n'), 9000).bloco });
    l.relatorio.custo.chamadas_texto += 1;
    const f = c(r?.dados?.frase, 400);
    if (f && F.normalizar(doc.texto).includes(F.normalizar(f))) fato = f;
  } catch { /* sem IA: escolhe em código */ }
  fato ||= F.fraseConcreta(frases);
  if (!fato) return { pauta, fonte: null };
  pauta.fato_central = fato;
  return { pauta, fonte: { url: doc.url, titulo: doc.titulo, veiculo: doc.veiculo, trecho: fato, fato, texto: doc.texto } };
}

// Escolhe o trecho mais forte (Linha B) a partir da transcrição; sem fala, o começo do vídeo.
async function escolherCorte(leitura, roteiro, deps = {}) {
  const dur = leitura.info?.duracao || 0; const segs = leitura.segmentos || [];
  let ini = 0; let fim = Math.min(dur, 40);
  if (segs.length >= 3) {
    try {
      const pedir = deps.pedirJson || require('../llmJson').pedirJson;
      const { dados } = await pedir({ pago: 'nunca', etapa: 'corte_curiosidade', temperatura: 0.1, maxTokens: 300,
        sistema: 'Você escolhe o TRECHO mais forte de um vídeo (entre 15 e 40 segundos) para um Reel de curiosidade: começa no momento que prende e termina numa frase completa. Responda APENAS JSON: {"ini":0,"fim":0,"motivo":""}',
        usuario: `FATO DO REEL: ${roteiro.fatos.join(' ')}\nDURAÇÃO: ${dur.toFixed(1)} s\nFALAS (segundos):\n${segs.map((s) => `[${s.ini}-${s.fim}] ${s.texto}`).join('\n').slice(0, 5000)}` });
      if (Number.isFinite(Number(dados?.ini)) && Number.isFinite(Number(dados?.fim))) { ini = Number(dados.ini); fim = Number(dados.fim); }
    } catch { /* fica o começo */ }
  }
  return R.planejarCorte({ original_s: dur, ini, fim, abertura_s: 2.5, fechamento_s: 2.5 });
}

// ── Uma etapa de uma vaga ──────────────────────────────────────────────────────────────────────────────────────────
async function etapaVaga(l, vaga, deps = {}) {
  const t = (vaga.trabalho ||= { etapa: 'candidato' });
  const falhar = (motivo, { tentarOutro = true } = {}) => {
    vaga.motivos.push(motivo); vaga.tentativas += 1; log(l, `Vaga ${vaga.n} (${vaga.linha} ${vaga.nicho || 'conta'}): ${motivo}`);
    if (t.candidato?.id) l.usados.push(t.candidato.id);
    if (!tentarOutro || vaga.tentativas >= MAX_TENTATIVAS_VAGA) { vaga.estado = 'falhou'; vaga.trabalho = null; return; }
    vaga.trabalho = { etapa: 'candidato' };
  };
  vaga.estado = 'em_andamento';

  if (vaga.linha === 'conta') return etapaConta(l, vaga, deps);

  if (t.etapa === 'candidato') {
    const c = await proximoCandidato(l, vaga, deps);
    if (c === 'lendo') return; // leu um que não serviu para esta vaga: a próxima chamada continua
    if (!c) {
      if (vaga.linha === 'A' && (t.sementes || 0) < 4) { t.sementes = (t.sementes || 0) + 1; const sm = await pautaSemente(l, vaga, deps); t.pauta = sm.pauta; t.origem = 'semente'; if (!sm.fonte) { log(l, `Vaga ${vaga.n}: semente "${sm.pauta.assunto}" sem artigo na Wikipédia; tenta outra.`); return; } t.fonte = sm.fonte; t.etapa = 'acervo'; l.relatorio.fonte.ok += 1; log(l, `Vaga ${vaga.n}: sem viral do nicho; semente "${t.pauta.assunto}" com fato da Wikipédia: "${sm.fonte.fato.slice(0, 120)}".`); return; }
      return falhar(vaga.linha === 'B' ? 'nenhum Reel viral do nicho passou nos filtros (marca d\'água, duração, tema, idioma)' : 'sem viral e sem pauta semente com fonte', { tentarOutro: false });
    }
    const leit = l.leituras[c.id];
    t.candidato = c; t.pauta = leit.pauta; t.origem = 'viral'; t.etapa = 'fonte'; l.usados.push(c.id);
    return;
  }
  if (t.etapa === 'fonte') {
    const F = deps.fonte || require('./fonte');
    const r = await F.conferirPauta(t.pauta, { deps: deps.fonteDeps || {} });
    l.relatorio.custo.chamadas_texto += Math.min(4, r.tentativas.length);
    if (!r.ok) { l.relatorio.fonte.sem_fonte += 1; conta1(l.relatorio.filtros, 'pauta sem fonte confiável'); if (t.origem === 'semente') { t.semente_tentada = false; } return falhar(`sem fonte: ${r.motivo}`); }
    l.relatorio.fonte.ok += 1; t.fonte = r.fonte; t.fonte_tentativas = r.tentativas;
    t.etapa = vaga.linha === 'A' ? 'acervo' : 'roteiro';
    return;
  }
  if (t.etapa === 'acervo') {
    const A = deps.acervo || require('./acervo');
    const consultas = [...(t.pauta.consultas_imagem || []), t.pauta.consulta, t.pauta.assunto].filter(Boolean);
    const r = await A.buscarAcervo(consultas, { max: 5, deps: deps.acervoDeps || {} });
    if (r.imagens.length < 2) return falhar(`acervo livre insuficiente (${r.imagens.length} imagem): ${r.erros.slice(0, 2).join('; ')}`);
    // Descreve as imagens (a headline precisa citar o que aparece nelas).
    const Md = deps.midia || require('./midia');
    let descricao = r.imagens.map((x) => x.meta.titulo).join('; ');
    try { const lt = await Md.ler({ imagens: r.imagens.slice(0, 3).map((x) => x.dados), legenda: `${t.pauta.assunto}. ${t.fonte.fato}`, handle: 'acervo' }); descricao = `${lt.leitura.descricao} (${descricao})`; l.relatorio.custo.chamadas_visao += 1; } catch { /* fica o título dos arquivos */ }
    t.acervo = []; t.midia = { descricao, transcricao: '' };
    for (const [i, im] of r.imagens.entries()) { const up = await subir(`curiosidade/amostra/${l.id}/v${vaga.n}_img${i}.jpg`, im.dados, 'image/jpeg', deps); t.acervo.push({ url: up.url, ...im.meta }); }
    t.etapa = 'roteiro';
    return;
  }
  if (t.etapa === 'roteiro') {
    const Ro = deps.roteiro || require('./roteiro');
    const leit = t.candidato ? l.leituras[t.candidato.id] : null;
    const midia = t.midia || { descricao: leit?.descricao || '', transcricao: leit?.transcricao || '' };
    const r = await Ro.escrever({ linha: vaga.linha, nicho: vaga.nicho, pauta: t.pauta, fonte: t.fonte, midia }, { usadosHoje: l.moldes_usados, totalDia: TOTAL, historico: [...l.headlines, ...(deps.historicoHeadlines || [])], deps: deps.roteiroDeps || {} });
    l.relatorio.fiscais.tentativas += r.fiscal.tentativas; l.relatorio.custo.chamadas_texto += r.fiscal.tentativas + (r.ok ? 1 : 0);
    if (!r.ok) { l.relatorio.fiscais.reprovados += 1; conta1(l.relatorio.filtros, 'fiscal reprovou 3 vezes'); return falhar(r.motivo); }
    if (r.fiscal.aprovado_na === 1) l.relatorio.fiscais.aprovados_1a += 1; else l.relatorio.fiscais.aprovados_reescrita += 1;
    t.roteiro = r.roteiro; t.abertura = r.abertura; t.outras = r.outras; t.fiscal = r.fiscal; t.midia = midia;
    l.moldes_usados.push(r.abertura.molde); l.headlines.push({ headline: r.abertura.texto, em: iso() });
    t.etapa = vaga.linha === 'B' ? 'corte' : 'render';
    return;
  }
  if (t.etapa === 'corte') {
    const leit = l.leituras[t.candidato.id];
    const c = await escolherCorte(leit, t.roteiro, deps); l.relatorio.custo.chamadas_texto += (leit.segmentos || []).length >= 3 ? 1 : 0;
    if (!c.ok) { conta1(l.relatorio.filtros, 'trecho útil abaixo de 15 s'); return falhar(`corte: ${c.motivo}`); }
    t.corte = c;
    t.edicao_material = { abertura: { texto: t.abertura.texto, s: 2.5 }, corte_s: { ini: c.ini, fim: c.fim }, contexto: t.roteiro.contexto, fechamento: { texto: t.roteiro.fechamento, s: 2.5 } };
    const em = R.edicaoMaterialCompleta(t.edicao_material, { headline: t.abertura.texto });
    if (!em.ok) return falhar(`edição material incompleta: ${em.faltas.join(', ')}`);
    t.etapa = 'render';
    return;
  }
  if (t.etapa === 'render') {
    const Rd = deps.render || require('./render');
    let r;
    if (vaga.linha === 'A') {
      const imgs = await Promise.all(t.acervo.map((a) => baixar(a.url, { tipos: [/^image\//, /octet-stream/] }, deps)));
      const textos = [t.abertura.texto, ...t.roteiro.fatos, t.roteiro.virada, t.roteiro.pergunta];
      r = await Rd.renderA(textos.map((texto, i) => ({ texto, imagem: imgs[i % imgs.length], rotulo: i === textos.length - 1 ? 'MANDA PRA ALGUÉM' : null })));
    } else {
      const leit = l.leituras[t.candidato.id];
      const mp4 = await baixar(leit.original_url, {}, deps);
      const fundo = leit.quadro_url ? await baixar(leit.quadro_url, { tipos: [/^image\//, /octet-stream/] }, deps).catch(() => null) : null;
      r = await Rd.renderB({ mp4, ini: t.corte.ini, fim: t.corte.fim, abertura: t.edicao_material.abertura, contexto: t.edicao_material.contexto, fechamento: t.edicao_material.fechamento, quadroFundo: fundo });
    }
    if (!(r.duracao_s >= R.DURACAO.final_min_s && r.duracao_s <= R.DURACAO.final_max_s + 1)) return falhar(`vídeo final com ${r.duracao_s} s (fora de 15 a 60 s)`);
    const up = await subir(`curiosidade/amostra/${l.id}/peca_${vaga.n}.mp4`, r.mp4, 'video/mp4', deps);
    const pp = await subir(`curiosidade/amostra/${l.id}/peca_${vaga.n}.jpg`, r.poster, 'image/jpeg', deps);
    vaga.peca = fichaDe(l, vaga, t, { video_url: up.url, poster_url: pp.url, duracao_s: r.duracao_s });
    // Produção: a peça vira conteúdo de verdade em "Para aprovar" (aprovar → agenda → publica como Reel).
    if (l.destino === 'fila') { const cid = await (deps.paraFila || require('./producao').paraFila)(vaga.peca, { deps }); vaga.peca.conteudo_id = cid; vaga.peca.status = 'para_aprovar'; }
    vaga.estado = 'pronta'; vaga.trabalho = null;
    log(l, `Vaga ${vaga.n} pronta: "${vaga.peca.headline}" (${r.duracao_s} s).`);
  }
}

function fichaDe(l, vaga, t, video) {
  const credito = vaga.linha === 'B' ? t.candidato?.handle : null;
  const legenda = R.montarLegenda({ historia: t.roteiro.legenda_historia, chamada: t.roteiro.chamada, credito });
  return {
    n: vaga.n, linha: vaga.linha, nicho: vaga.nicho, nicho_rotulo: R.NICHOS[vaga.nicho]?.rotulo || null, criada_em: iso(),
    headline: t.abertura.texto, molde: t.abertura.molde, nota_juri: t.abertura.nota, outras_aberturas: (t.outras || []).map((o) => ({ texto: o.texto, molde: o.molde, nota: o.nota, barrada: o.barrada || null })),
    roteiro: { fatos: t.roteiro.fatos, virada: t.roteiro.virada, pergunta: t.roteiro.pergunta },
    legenda, legenda_check: R.validarLegenda(legenda),
    fonte: { url: t.fonte.url, titulo: t.fonte.titulo, veiculo: t.fonte.veiculo, trecho: t.fonte.trecho, fato: t.fonte.fato },
    pauta: { ...t.pauta, origem: t.origem },
    origem_midia: vaga.linha === 'B'
      ? { tipo: 'reel_de_terceiro', pagina: t.candidato?.handle ? `@${t.candidato.handle}` : null, permalink: t.candidato?.permalink || null, credito: credito ? `@${credito}` : null, marca_dagua: l.leituras[t.candidato.id]?.marca_dagua || null }
      : { tipo: 'acervo_livre', imagens: (t.acervo || []).map((a) => ({ banco: a.banco, titulo: a.titulo, origem: a.origem, autor: a.autor, licenca: a.licenca })) },
    edicao_material: t.edicao_material || null,
    fiscal: t.fiscal,
    descricao_midia: t.midia?.descricao || null,
    ...video,
    status: 'amostra', agendada: false, publicada: false,
  };
}

// Conta do dono: a peça "como já existe" (motores/conta.js), só que guardada na amostra (sem ir para a fila).
async function etapaConta(l, vaga, deps = {}) {
  const C = deps.conta || require('../motores/conta');
  const ids = Object.keys(C.PAUTAS); const pauta = ids[Math.floor(Math.random() * ids.length)];
  const peca = C.montar(pauta, { variante: Math.floor(Math.random() * 3) });
  const arte = deps.arte || require('../arte'); const sharp = require('sharp');
  const telas = [];
  for (const [i, s] of peca.slides.entries()) {
    const r = await arte.renderizarSlide(s, { indice: i + 1, total: peca.slides.length });
    const jpg = await sharp(r.png).flatten({ background: '#18191D' }).jpeg({ quality: 86 }).toBuffer();
    const up = await subir(`curiosidade/amostra/${l.id}/conta_${i + 1}.jpg`, jpg, 'image/jpeg', deps); telas.push(up.url);
  }
  vaga.peca = { n: vaga.n, linha: 'conta', nicho: null, nicho_rotulo: 'Conta do dono', criada_em: iso(), headline: peca.capa.escolhida.replace(/\*\*/g, ''), molde: R.moldeDe(peca.capa.escolhida), outras_aberturas: peca.capa.notas.slice(1, 10).map((x) => ({ texto: x.t.replace(/\*\*/g, ''), nota: x.nota })), legenda: peca.legenda, telas, fonte: { url: null, titulo: 'Conta de exemplo calculada em código', veiculo: 'Pedro Destrava', trecho: 'Valores de exemplo; avisado na legenda.' }, origem_midia: { tipo: 'arte_propria' }, status: 'amostra', agendada: false, publicada: false };
  vaga.estado = 'pronta'; vaga.trabalho = null;
  log(l, `Vaga ${vaga.n} (Conta do dono) pronta: ${peca.tema}.`);
}

// ── API ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function iniciar({ deps = {}, agora = Date.now() } = {}) {
  db();
  const l = novoLote(agora);
  await montarFila(l, deps);
  return salvar(l);
}

// Avança UMA etapa (da 1ª vaga não terminada). O app chama em sequência até `estado: 'concluido'`.
async function passo(id, { deps = {} } = {}) {
  const l = id ? await obter(id) : await atual();
  if (!l) throw Object.assign(new Error('Nenhuma amostra em andamento.'), { status: 404 });
  if (l.estado !== 'gerando') return l;
  if (l.ocupado_ate && Date.parse(l.ocupado_ate) > Date.now()) return { ...l, ocupado: true };
  l.ocupado_ate = iso(Date.now() + 280000); await salvar(l);
  const vaga = l.vagas.find((v) => ['pendente', 'em_andamento'].includes(v.estado));
  try {
    if (!vaga) { l.estado = 'concluido'; l.concluido_em = iso(); l.relatorio.resumo = resumo(l); }
    else {
      l.etapa_atual = `vaga ${vaga.n}: ${vaga.trabalho?.etapa || (vaga.linha === 'conta' ? 'conta' : 'candidato')}`;
      const llmJson = require('../llmJson');
      const { consumo } = await llmJson.comConsumo(() => etapaVaga(l, vaga, deps));
      for (const ch of consumo.chamadas || []) conta1(l.relatorio.custo.provedores, `texto:${ch.provider || 'falhou'}`);
      if (!l.vagas.some((v) => ['pendente', 'em_andamento'].includes(v.estado))) { l.estado = 'concluido'; l.concluido_em = iso(); l.relatorio.resumo = resumo(l); }
    }
  } catch (e) {
    const temp = e.status === 429 || /cota|quota|rate/i.test(String(e.message));
    log(l, `Erro na ${l.etapa_atual}: ${String(e.message).slice(0, 160)}${temp ? ' (cota da IA: tenta de novo depois)' : ''}`);
    if (vaga && !temp) { vaga.tentativas += 1; vaga.motivos.push(String(e.message).slice(0, 160)); if (vaga.tentativas >= MAX_TENTATIVAS_VAGA) vaga.estado = 'falhou'; else vaga.trabalho = { etapa: 'candidato' }; }
    if (temp) l.pausa_ate = iso(Date.now() + 5 * 60000);
  }
  l.ocupado_ate = null;
  return salvar(l);
}

function resumo(l) {
  const r = l.relatorio; const prontas = l.vagas.filter((v) => v.estado === 'pronta');
  const f = r.fiscais; const julgados = f.aprovados_1a + f.aprovados_reescrita + f.reprovados;
  return {
    pecas: prontas.length, falhas: l.vagas.filter((v) => v.estado === 'falhou').map((v) => ({ n: v.n, linha: v.linha, nicho: v.nicho, motivo: v.motivos.at(-1) })),
    pautas_no_radar: r.radar.itens, lidas: r.radar.lidos, caidas_por_filtro: r.filtros,
    fiscais: { taxa_1a_tentativa: julgados ? +(f.aprovados_1a / julgados).toFixed(2) : null, taxa_apos_reescrita: julgados ? +((f.aprovados_1a + f.aprovados_reescrita) / julgados).toFixed(2) : null, ...f },
    custo_por_peca: prontas.length ? { chamadas_texto: +(r.custo.chamadas_texto / prontas.length).toFixed(1), chamadas_visao: +(r.custo.chamadas_visao / prontas.length).toFixed(1), transcricao_min: +((r.custo.transcricao_s / 60) / prontas.length).toFixed(2), voz: 0, imagens_ia: 0, gasto_pago_usd: 0 } : null,
    moldes: l.moldes_usados.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {}),
    o_que_acontece_quando: prontas.filter((v) => /^o que acontece quando/i.test(R.semAcento(v.peca?.headline))).length,
  };
}

module.exports = { iniciar, passo, atual, obter, novoLote, montarFila, proximoCandidato, etapaVaga, fichaDe, resumo, escolherCorte, PLANO, TOTAL, TIPO, MAX_LEITURAS };
