// Motor "Por trás da marca" (04/12/2026): o carrossel de 7 telas no padrão que o Pedro desenhou e escreveu.
// Caminho de uma marca: artigo da Wikipédia (fonte) → roteiro na estrutura do modelo, conferido em código →
// fotos do artigo e do Wikimedia Commons (licença livre, crédito na legenda) → arte (arteHistoria.js) →
// "Para aprovar". Nada é publicado aqui: o Pedro aprova, agenda ou descarta.
const M = require('../../../static/contentModel');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const Banco = require('./banco');
const R = require('./roteiro');
const F = require('./fotos');

const conta = () => ACCOUNT.ig_id;
const falha = (msg, code, status = 422) => Object.assign(new Error(msg), { code, status });
const iso = (t = Date.now()) => new Date(t).toISOString();
const UA = 'PedroDestravaEstudio/1.0 (https://agente-bastao-iel.vercel.app; contato via app)';
const FOTOS_MIN = 3; // capa + 2: o padrão do Pedro é carrossel com foto (o modelo dele tem 5 em 7 telas)

// O artigo pelo título exato (o banco guarda os títulos conferidos).
async function artigo(titulo, { fetch: f = globalThis.fetch } = {}) {
  const q = new URLSearchParams({ action: 'query', prop: 'extracts', explaintext: '1', titles: titulo, format: 'json', redirects: '1', utf8: '1' });
  const r = await f(`https://pt.wikipedia.org/w/api.php?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(`Wikipédia respondeu ${r.status}`), { status: 503 });
  const pag = Object.values((await r.json())?.query?.pages || {})[0];
  const texto = String(pag?.extract || '').trim();
  if (texto.length < 2500) throw falha(`o artigo "${titulo}" tem pouca história (${texto.length} caracteres)`, 'FONTE');
  return { titulo: pag.title, url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(String(pag.title).replace(/ /g, '_'))}`, veiculo: 'Wikipédia', texto: texto.slice(0, 60000) };
}

// Crédito das fotos na legenda: autor e licença de cada foto que exige crédito; as demais entram só como acervo.
function creditos(fotos) {
  const linhas = [...new Set(fotos.filter((x) => x.exige && x.exige !== 'nenhuma').map((x) => `${x.autor} (${x.licenca})`))];
  const base = fotos.some((x) => x.banco === 'Pexels') && !fotos.some((x) => x.banco !== 'Pexels') ? 'Pexels' : 'Wikimedia Commons';
  return linhas.length ? `Fotos: ${linhas.join('; ')}, via ${base}.` : `Fotos: ${base}.`;
}
function montarLegenda(r, fotos) {
  return [r.legenda, R.CTA, ['Fonte: Wikipédia.', creditos(fotos)].join('\n')].filter(Boolean).join('\n\n').slice(0, 2000);
}

// Escolhe e baixa as fotos das telas. Devolve Map(telaId → { dados, meta }).
async function fotosDasTelas(telas, { wiki, fundador }, { deps = {} } = {}) {
  const buscas = telas.map((t) => t.busca).filter(Boolean);
  const { candidatas: cands, erros } = await (deps.candidatas || F.candidatas)({ wiki, fundador, buscas }, { fetch: deps.fetch });
  const escolha = await (deps.casar || F.casar)(telas, cands, { pedir: deps.pedir });
  const out = new Map();
  for (const [telaId, i] of escolha) {
    const c = cands[i]; if (!c) continue;
    try { out.set(telaId, { dados: await (deps.baixar || F.baixar)(c, { fetch: deps.fetch }), meta: { ...c, banco: 'Wikimedia Commons' } }); } catch { /* não baixou: a tela fica sem foto */ }
  }
  // A capa precisa de foto. Sem nenhuma do acervo livre, tenta o Pexels (foto ilustrativa do que a marca vendia).
  if (!out.has('s1') && (deps.pexels || process.env.PEXELS_API_KEY)) {
    const capa = telas.find((t) => t.id === 's1');
    try {
      const p = await (deps.pexels || require('../fotosStudio').buscarFoto)(capa.busca || capa.foto || 'vintage shop');
      out.set('s1', { dados: p.dados, meta: { titulo: p.meta.alt || 'Foto ilustrativa', banco: 'Pexels', origem: p.meta.origem, autor: p.meta.autor, licenca: p.meta.licenca || 'Pexels License', exige: 'nenhuma', descricao: p.meta.alt || '', fonte: 'pexels' } });
    } catch { /* sem Pexels: a marca falha abaixo */ }
  }
  return { fotos: out, candidatas: cands.length, erros };
}

// Cria UM carrossel da marca e deixa em "Para aprovar". Lança com `code` (FONTE, ROTEIRO, FOTOS, ARTE) quando a marca não rende.
async function criar(m, { deps = {} } = {}) {
  const a = deps.armazem || armazem();
  if (!a?.duravel) throw Object.assign(new Error('Criar o carrossel precisa do banco de dados no servidor.'), { status: 503, code: 'SEM_BANCO' });
  const arte = deps.arte || require('../arte');
  const sharp = deps.sharp || require('sharp');
  const fonte = await (deps.artigo || artigo)(m.wiki, { fetch: deps.fetch });
  const { roteiro: r, evidencias, tentativas } = await (deps.escrever || R.escrever)({ marca: m.marca, fonte }, { pedir: deps.pedir });
  const telas = R.telasDe(r, m.marca);
  const { fotos, candidatas } = await fotosDasTelas(telas, { wiki: m.wiki, fundador: r.fundador }, { deps });
  if (!fotos.has('s1')) throw falha(`sem foto de capa com licença livre (${candidatas} candidatas)`, 'FOTOS');
  if (fotos.size < FOTOS_MIN) throw falha(`só ${fotos.size} foto(s) com licença livre (mínimo ${FOTOS_MIN}; ${candidatas} candidatas)`, 'FOTOS');

  // A arte tem de caber ANTES de criar o conteúdo: post que não aprova não ocupa o "Para aprovar".
  // Tela de texto que não cabe ao lado da foto perde a foto e vira só texto (como as telas 4 e 7 do modelo do Pedro).
  const slidesBase = telas.map((t) => ({ id: t.id, funcao: t.papel === 'capa' ? 'capa' : 'explicacao', layout: 'historia', tema_visual: 'historia', titulo: null, texto: t.texto, dados: { pos: fotos.has(t.id) ? R.POS[t.papel] : 'texto', papel: t.papel } }));
  for (const [i, s] of slidesBase.entries()) {
    let x = await arte.renderizarSlide(s, { indice: i + 1, total: slidesBase.length, imagem: fotos.get(s.id)?.dados || null });
    if (x.metrics.cabe === false && fotos.has(s.id) && s.dados.papel !== 'capa') {
      fotos.delete(s.id); s.dados.pos = 'texto';
      x = await arte.renderizarSlide(s, { indice: i + 1, total: slidesBase.length, imagem: null });
    }
    if (x.metrics.cabe === false) throw falha(`a tela ${i + 1} não cabe na arte: ${(x.metrics.problemas || [])[0] || 'texto longo'}`, 'ARTE');
  }
  if (fotos.size < FOTOS_MIN - 1) throw falha(`só ${fotos.size} foto(s) depois de ajustar as telas longas`, 'FOTOS');

  const em = iso();
  const titulo = r.capa.replace(/\*\*/g, '');
  const c = M.novoConteudo({ titulo: titulo.slice(0, 140), formato: 'carrossel', origem: { tipo: 'marca_historia', url: fonte.url } });
  c.formato_visual = 'historia';
  const dominio = 'pt.wikipedia.org';
  c.fonte_principal = { tipo: 'artigo', url: fonte.url, url_final: fonte.url, titulo: fonte.titulo, veiculo: 'Wikipédia', dominio, origem: 'Wikipédia', texto: R.recortarFonte(fonte.texto, { max: 6000 }), acessada_em: em };
  // Uma evidência (frase literal do artigo) e uma afirmação por tela de fato. Os números da tela ficam na afirmação.
  const slides = []; const fotosUsadas = [];
  const valoresDe = (txt) => [...new Map(M.extrairNumeros(txt).map((n) => [String(n.valor), { valor: n.valor, unidade: n.tipo === 'percentual' ? '%' : 'fonte' }])).values()];
  for (const s of slidesBase) {
    const papel = s.dados.papel; const ev = evidencias[papel];
    let claim_ids = [];
    if (ev) {
      const eid = `e_${s.id}`; const kid = `k_${s.id}`;
      c.evidencias.push({ id: eid, tipo: 'secundaria', autoridade: 'reportagem', correspondencia: 'integral', relacao: 'sustenta', grupo: 'g_fonte', via: 'artigo', trecho: ev.trecho, trecho_encontrado: true, origem: 'Wikipédia', titulo: fonte.titulo, url: fonte.url, dominio, fonte_principal: true, consultada_em: em });
      c.claims.push({ id: kid, texto: s.texto.replace(/\*\*/g, '').replace(/\s+/g, ' ').slice(0, 300), tipo: 'fato', natureza: 'fato', central: papel === 'capa', valores: valoresDe(s.texto), evidencias: [eid], revisao: {} });
      claim_ids = [kid];
    }
    const f = fotos.get(s.id); let imagem_id = null;
    if (f) {
      imagem_id = `mh_${c.id.slice(-10)}_${s.id}`;
      const jpg = await sharp(f.dados).rotate().resize({ width: 1440, height: 1800, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
      await a.arquivos.salvar(conta(), `img:${imagem_id}`, jpg, 'image/jpeg');
      c.imagens.push({ id: imagem_id, tipo: 'foto_acervo', origem: f.meta.origem || f.meta.banco, autor: f.meta.autor || null, licenca: f.meta.licenca || null, exige_credito: !!f.meta.exige && f.meta.exige !== 'nenhuma', descricao: `${f.meta.titulo}${f.meta.descricao ? `: ${f.meta.descricao}` : ''}`.slice(0, 240), relevancia: 'alta' });
      fotosUsadas.push(f.meta);
    }
    slides.push({ ...s, imagem_id, claim_ids });
  }
  const legenda = montarLegenda(r, fotosUsadas);
  // Os números da legenda (já conferidos contra o artigo; os do crédito das fotos são nome de autor e licença).
  if (c.claims[0]) c.claims[0].valores = [...new Map([...c.claims[0].valores, ...valoresDe(legenda)].map((v) => [String(v.valor), v])).values()];
  c.claims.forEach((k) => { const av = M.avaliarAfirmacao(k, c.evidencias); k.estado = av.estado; k.motivo_estado = av.motivo; k.exige_atribuicao = av.exige_atribuicao; });
  c.pipeline = Object.fromEntries(Object.keys(c.pipeline || {}).map((k) => [k, { estado: 'concluida' }]));
  c.auditoria_textos = Object.fromEntries([...slides.map((s) => [s.id, { slide_id: s.id, hash_texto: M.hash(M.textoParaAuditoria(s)), premissas: [], origem: 'conferido_em_codigo', gerado_em: em }]), ['legenda', { slide_id: 'legenda', hash_texto: M.hash(legenda), premissas: [], origem: 'conferido_em_codigo', gerado_em: em }]]);
  c.marca_historia = { marca: m.marca, wiki: fonte.titulo, fundador: r.fundador, tentativas_roteiro: tentativas, fotos: fotosUsadas.map((x) => ({ titulo: x.titulo, autor: x.autor, licenca: x.licenca, origem: x.origem, banco: x.banco })), licao: r.licao };
  c.ficha = { original: true, abertura: titulo, nicho: 'marcas', ideia: `A história de como a ${m.marca} começou` };
  M.registrar(c, 'sistema', 'marca_historia', `Por trás da marca · ${m.marca}: "${titulo}". Fonte: Wikipédia (${fonte.titulo}). ${fotosUsadas.length} foto(s) de acervo livre.`);
  const { versao, avisos } = await require('../formatosCarrossel').salvarCarrossel(a, c, { slides, legenda, legenda_claim_ids: c.claims.map((k) => k.id), cta: '', hashtags: [], rotulo: 'Por trás da marca', origem: 'marca_historia', deps });
  return { id: c.id, titulo, marca: m.marca, slides: versao.slides.length, fotos: fotosUsadas.length, avisos };
}

// Passo do piloto: UMA marca por rodada, até completar `mix.historia` do dia. Marca que não rende (artigo fraco, roteiro
// reprovado, sem foto) fica 14 dias fora; erro passageiro (IA sem cota, Wikipédia fora) só espera e tenta de novo.
const NAO_RENDE = new Set(['FONTE', 'ROTEIRO', 'FOTOS', 'ARTE']);
async function passo(cfg, est, r, { agora = Date.now(), dia, deps = {}, restante = () => 200000 } = {}) {
  const meta = Number(cfg.mix?.historia) || 0;
  if (!(meta > 0) || deps.semMarcas) return null;
  const feitas = (est.criados || []).filter((x) => x.dia === dia && x.linha === 'historia' && x.decidido !== 'descartado').length;
  const tent = est.marcas_dia?.dia === dia ? est.marcas_dia.n : 0;
  const parado = (motivo) => { r.marcas = { parado: motivo }; return null; };
  if (feitas >= meta) return parado(`meta do dia feita (${feitas})`);
  if (tent >= meta * 3 + 2) return parado('limite de tentativas do dia');
  if (est.marcas_espera_ate && Date.parse(est.marcas_espera_ate) > agora) return parado(`espera até ${new Date(Date.parse(est.marcas_espera_ate) - 3 * 3600000).toISOString().slice(11, 16)}`);
  if (restante() < 150000) return parado(`sem tempo (${Math.round(restante() / 1000)}s)`);
  const hist = (est.marcas_hist || []).filter((h) => agora - Date.parse(h.em) <= 200 * 86400000);
  const m = Banco.proxima(hist, { agora });
  if (!m) return parado('todas as marcas do banco já saíram nos últimos 120 dias');
  est.marcas_dia = { dia, n: tent + 1 };
  try {
    const c = await (deps.criarMarca || criar)(m, { deps: deps.marcas || {} });
    est.marcas_hist = [...hist, { marca: m.marca, em: iso(agora), conteudo_id: c.id }].slice(-400);
    (est.criados ||= []).push({ id: c.id, dia, em: iso(agora), titulo: c.titulo.slice(0, 120), estado: 'concluida', formato: 'carrossel', linha: 'historia', marca: m.marca });
    (r.novos_prontos ||= []).push(`Por trás da marca: ${c.titulo}`);
    est.marcas_espera_ate = null;
    r.marcas = { criada: m.marca, titulo: c.titulo, fotos: c.fotos };
    if (process.env.VERCEL) console.log(`[marcas] pronta: ${m.marca} — "${c.titulo}" (${c.fotos} fotos)`);
    return c;
  } catch (e) {
    const naoRende = NAO_RENDE.has(e.code);
    if (naoRende) est.marcas_hist = [...hist, { marca: m.marca, em: iso(agora), falhou: true, motivo: String(e.message).slice(0, 160) }].slice(-400);
    est.marcas_espera_ate = iso(agora + (naoRende ? 3 : 20) * 60000);
    r.marcas = { falhou: m.marca, motivo: String(e.message).slice(0, 220), passageiro: !naoRende };
    if (process.env.VERCEL) console.log(`[marcas] ${m.marca} falhou (${e.code || 'erro'}): ${String(e.message).slice(0, 300)}`);
    return null;
  }
}

module.exports = { criar, passo, artigo, fotosDasTelas, montarLegenda, creditos, FOTOS_MIN, NAO_RENDE };
