// Pauta conferida (etapa 2): toda pauta precisa de pelo menos uma fonte confiável que sustente o fato central, com o
// link guardado na ficha. Sem fonte, a pauta não segue (vale em dobro para "o lado pouco conhecido de marcas").
// Fontes, em ordem: Wikipédia em português (grátis, citável, cobre carros, marcas, engenharia e lugares) e, se o servidor
// tiver chave de busca web (busca.js: Tavily/Brave), as matérias que ela achar. A conferência é a que já existe
// (research.conferirAfirmacao): a IA aponta o trecho, o código confere que o trecho está LITERALMENTE no texto lido.
const UA = 'PedroDestravaEstudio/1.0 (https://agente-bastao-iel.vercel.app; contato via app)';
const WIKI = 'https://pt.wikipedia.org/w/api.php';

async function wikipedia(consulta, { fetch: f = globalThis.fetch, max = 2 } = {}) {
  const q = new URLSearchParams({ action: 'query', list: 'search', srsearch: String(consulta || '').slice(0, 120), srlimit: String(max), format: 'json', utf8: '1' });
  const r = await f(`${WIKI}?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Wikipédia respondeu ${r.status}`);
  const titulos = ((await r.json())?.query?.search || []).map((x) => x.title).slice(0, max);
  const out = [];
  for (const t of titulos) {
    const q2 = new URLSearchParams({ action: 'query', prop: 'extracts', explaintext: '1', titles: t, format: 'json', redirects: '1' });
    const r2 = await f(`${WIKI}?${q2}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
    if (!r2.ok) continue;
    const pag = Object.values((await r2.json())?.query?.pages || {})[0];
    const texto = String(pag?.extract || '').trim();
    if (texto.length < 300) continue;
    out.push({ titulo: pag.title, url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(String(pag.title).replace(/ /g, '_'))}`, veiculo: 'Wikipédia', texto: texto.slice(0, 20000) });
  }
  return out;
}

// ── Conferência em CÓDIGO (03/12): sem gastar IA. O fato passa se uma frase da fonte tem TODOS os números do fato e
// pelo menos 60% das palavras importantes dele. A frase achada vira o trecho literal da ficha. A IA só entra se isto falhar.
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const PARADAS = new Set('a o e de do da dos das um uma que em no na nos nas por pra para com sem se ele ela isso esse essa este esta mais muito como quando ja nao foi era ser tem ter ao aos as os sua seu suas seus pelo pela pelos pelas entre sobre apos ate'.split(' '));
const chaves = (t) => normalizar(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w.length >= 4 && !PARADAS.has(w));
const numerosDe = (t) => (String(t || '').match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''));
function frasesDe(texto) {
  return String(texto || '').replace(/\n+/g, ' ').replace(/==+[^=]+==+/g, ' ').split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9"“])/).map((f) => f.trim()).filter((f) => f.split(/\s+/).length >= 6 && f.length <= 400);
}
function acharTrecho(fato, texto) {
  const nums = numerosDe(fato); const ch = [...new Set(chaves(fato))];
  if (ch.length < 2) return null;
  let melhor = null;
  for (const f of frasesDe(texto)) {
    const nf = new Set(numerosDe(f));
    if (!nums.every((n) => nf.has(n))) continue;
    const cf = new Set(chaves(f).map((w) => w.slice(0, 6)));
    const pct = ch.filter((w) => cf.has(w.slice(0, 6))).length / ch.length;
    if (pct >= 0.6 && (!melhor || pct > melhor.pct)) melhor = { trecho: f, pct };
  }
  return melhor;
}
// A frase mais concreta do artigo (para a semente sem IA): tem ano ou número e de 8 a 35 palavras.
function fraseConcreta(frases) {
  return frases.find((f) => /\b(1[89]\d\d|20[0-2]\d)\b/.test(f) && f.split(/\s+/).length >= 8 && f.split(/\s+/).length <= 35)
    || frases.find((f) => /\d/.test(f) && f.split(/\s+/).length >= 8 && f.split(/\s+/).length <= 35) || null;
}

// Confere UM texto contra o fato. Devolve a evidência integral (com trecho literal) ou null.
async function conferirNoTexto(fato, doc, { research = require('../research') } = {}) {
  const fonte = { texto: doc.texto, url: doc.url, url_final: doc.url, titulo: doc.titulo, veiculo: doc.veiculo, dominio: (() => { try { return new URL(doc.url).hostname; } catch { return null; } })(), acessada_em: new Date().toISOString() };
  const r = await research.conferirAfirmacao({ claim: { id: 'k_fato', texto: fato, natureza: 'fato' }, fonte, evidencias: [{ fonte_principal: true, url: doc.url, titulo: doc.titulo, origem: doc.veiculo, via: 'artigo' }] });
  const e = (r.evidencias || []).find((x) => x.correspondencia === 'integral' && x.trecho_encontrado && x.trecho);
  return e ? { url: doc.url, titulo: doc.titulo, veiculo: doc.veiculo, trecho: e.trecho, correspondencia: 'integral', natureza: r.claim?.natureza || 'fato', texto: doc.texto } : null;
}

// Devolve { ok, fonte?, tentativas:[{url, resultado}], motivo? }.
async function conferirPauta(pauta, { deps = {} } = {}) {
  const fato = String(pauta?.fato_central || '').trim();
  const consulta = String(pauta?.consulta || pauta?.assunto || '').trim();
  if (fato.length < 15 || !consulta) return { ok: false, tentativas: [], motivo: 'pauta sem fato central checável' };
  const tentativas = [];
  const docs = [];
  try { docs.push(...await (deps.wikipedia || wikipedia)(consulta)); } catch (e) { tentativas.push({ url: 'pt.wikipedia.org', resultado: `erro: ${String(e.message).slice(0, 80)}` }); }
  // Busca web só se o servidor tiver chave (não contrata nada novo).
  const busca = deps.busca || require('../busca');
  if (busca.provedor && busca.provedor()) {
    try {
      const res = await busca.buscar(`${consulta} ${fato.slice(0, 80)}`, { dias: 3650, max: 3 });
      for (const x of (res?.resultados || []).slice(0, 2)) {
        try { const f = await (deps.lerFonte || require('../research').lerFonte)({ url: x.url }); if (f?.texto?.length > 300) docs.push({ titulo: f.titulo || x.titulo, url: f.url_final || x.url, veiculo: f.veiculo || new URL(x.url).hostname, texto: f.texto }); } catch { /* página não abriu: segue */ }
      }
    } catch (e) { tentativas.push({ url: 'busca web', resultado: `erro: ${String(e.message).slice(0, 80)}` }); }
  }
  // 1º em código (sem IA): números + palavras do fato numa frase da fonte.
  for (const d of docs.slice(0, 4)) {
    const ach = acharTrecho(fato, d.texto);
    if (ach) { tentativas.push({ url: d.url, resultado: `sustenta (conferido em código, ${Math.round(ach.pct * 100)}% das palavras)` }); return { ok: true, fonte: { url: d.url, titulo: d.titulo, veiculo: d.veiculo, trecho: ach.trecho, fato, texto: d.texto }, tentativas }; }
  }
  // 2º pela IA (research.conferirAfirmacao), se o código não achou.
  for (const d of docs.slice(0, 4)) {
    try {
      const ok = await (deps.conferirNoTexto || conferirNoTexto)(fato, d, deps);
      tentativas.push({ url: d.url, resultado: ok ? 'sustenta' : 'não sustenta' });
      if (ok) return { ok: true, fonte: { url: ok.url, titulo: ok.titulo, veiculo: ok.veiculo, trecho: ok.trecho, fato }, tentativas };
    } catch (e) { tentativas.push({ url: d.url, resultado: `erro: ${String(e.message).slice(0, 80)}` }); }
  }
  return { ok: false, tentativas, motivo: docs.length ? 'nenhuma fonte sustenta o fato central inteiro' : 'nenhuma fonte encontrada' };
}

module.exports = { conferirPauta, conferirNoTexto, wikipedia, acharTrecho, frasesDe, fraseConcreta, normalizar };
