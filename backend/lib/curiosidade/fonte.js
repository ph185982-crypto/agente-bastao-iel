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
  for (const d of docs.slice(0, 4)) {
    try {
      const ok = await (deps.conferirNoTexto || conferirNoTexto)(fato, d, deps);
      tentativas.push({ url: d.url, resultado: ok ? 'sustenta' : 'não sustenta' });
      if (ok) return { ok: true, fonte: { url: ok.url, titulo: ok.titulo, veiculo: ok.veiculo, trecho: ok.trecho, fato }, tentativas };
    } catch (e) { tentativas.push({ url: d.url, resultado: `erro: ${String(e.message).slice(0, 80)}` }); }
  }
  return { ok: false, tentativas, motivo: docs.length ? 'nenhuma fonte sustenta o fato central inteiro' : 'nenhuma fonte encontrada' };
}

module.exports = { conferirPauta, conferirNoTexto, wikipedia };
