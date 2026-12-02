// Mídia da Linha A (recriado): acervo livre e banco, SEMPRE com a fonte e a licença guardadas na ficha.
// 1º Wikimedia Commons: domínio público, CC0, CC BY e CC BY-SA (licenças livres). ND (sem derivação) e NC (não
//    comercial) ficam fora. CC BY e CC BY-SA exigem crédito (autor + licença na legenda); o BY-SA também pede que a obra
//    derivada siga a mesma licença, e isso fica registrado na ficha. Foto antiga vale (nostalgia, carro antigo).
// 2º Pexels (Pexels License: uso livre, sem crédito obrigatório; registramos o autor mesmo assim).
// Imagem gerada por IA: não há gerador gratuito configurado no projeto; não é usada nesta entrega (relatado no PR).
const sharp = require('sharp');
const R = require('./regras');

const BASE = 'https://commons.wikimedia.org/w/api.php';
const UA = 'PedroDestravaEstudio/1.0 (https://agente-bastao-iel.vercel.app; contato via app)';
const LICENCA_LIVRE = /^(cc[ -]?by([ -]?sa)?(?![ -]?nd)(?![ -]?nc)([ -]?\d(\.\d)?)?( [a-z]{2,6})?|cc0( 1\.0)?|public domain|domínio público|pd(-[a-z0-9]+)?|no restrictions|attribution|attribution-sharealike)$/i;
const exigencia = (lic) => (/sa/i.test(lic) && /by/i.test(lic) ? 'crédito + compartilha igual (CC BY-SA)' : /by|attribution/i.test(lic) ? 'crédito do autor' : 'nenhuma');
const limpaHtml = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
const licencaLivre = (nome) => LICENCA_LIVRE.test(String(nome || '').trim());

// Pontua um arquivo do Commons para a consulta (pura): palavras da consulta no título, JPEG grande; logo, mapa e
// diagrama ficam fora (fundo ruim e, logo, marca registrada).
function pontuar(item, consulta) {
  const titulo = R.semAcento(item.title);
  const partes = R.semAcento(consulta).split(/\s+/).filter((p) => p.length >= 3);
  const acertos = partes.filter((p) => titulo.includes(p)).length;
  if (!acertos) return -1;
  if (/\b(logo|logotipo|wordmark|icon|icone|map|mapa|diagram|chart|grafico|flag|bandeira|coat of arms|brasao)\b/.test(titulo)) return -1;
  const ii = item.imageinfo?.[0] || {};
  if (!/\.(jpe?g|png)$/i.test(item.title) || Math.max(ii.width || 0, ii.height || 0) < 800) return -1;
  return 10 + acertos * 3 + ((ii.height || 0) >= (ii.width || 0) ? 2 : 0);
}

async function commons(consulta, { fetch: f = globalThis.fetch, max = 3, excluir = new Set() } = {}) {
  const q = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: `${consulta} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '20', prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '1080' });
  const r = await f(`${BASE}?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Commons respondeu ${r.status}`);
  const itens = Object.values((await r.json())?.query?.pages || {});
  const bons = itens.map((it) => {
    const ii = it.imageinfo?.[0] || {}; const em = ii.extmetadata || {};
    const lic = limpaHtml(em.LicenseShortName?.value || em.License?.value || '');
    return { it, ii, lic, autor: limpaHtml(em.Artist?.value || em.Credit?.value || 'autor não informado').slice(0, 120), p: licencaLivre(lic) ? pontuar(it, consulta) : -1 };
  }).filter((x) => x.p >= 0 && !excluir.has(x.it.title)).sort((a, b) => b.p - a.p);
  const out = [];
  for (const x of bons) {
    if (out.length >= max) break;
    try {
      const url = x.ii.thumburl || x.ii.url; const host = new URL(url).hostname;
      if (!['upload.wikimedia.org'].includes(host)) continue;
      const rr = await f(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (!rr.ok) continue;
      const bruto = Buffer.from(await rr.arrayBuffer());
      if (bruto.length < 20000) continue;
      const dados = await sharp(bruto, { limitInputPixels: 60e6 }).rotate().resize(1080, 1920, { fit: 'cover' }).jpeg({ quality: 86 }).toBuffer();
      out.push({ dados, meta: { banco: 'Wikimedia Commons', titulo: x.it.title, origem: x.ii.descriptionurl, autor: x.autor, licenca: x.lic, exige: exigencia(x.lic), url } });
    } catch { /* arquivo não baixou: tenta o próximo */ }
  }
  return out;
}

// Junta até `max` imagens para as consultas, sem repetir arquivo. Pexels só completa o que o Commons não deu.
async function buscarAcervo(consultas = [], { max = 5, deps = {} } = {}) {
  const imgs = []; const vistos = new Set(); const erros = [];
  for (const c of consultas.filter(Boolean)) {
    if (imgs.length >= max) break;
    try { for (const x of await (deps.commons || commons)(c, { max: Math.min(2, max - imgs.length), excluir: vistos })) { vistos.add(x.meta.titulo); imgs.push(x); } } catch (e) { erros.push(`Commons (${c}): ${String(e.message).slice(0, 60)}`); }
  }
  if (imgs.length < max && process.env.PEXELS_API_KEY) {
    const { buscarFoto } = deps.pexels ? { buscarFoto: deps.pexels } : require('../fotosStudio');
    const excluir = [];
    for (const c of consultas.filter(Boolean)) {
      if (imgs.length >= max) break;
      try {
        const p = await buscarFoto(c, { excluir });
        excluir.push(p.meta.id);
        const dados = await sharp(p.dados).resize(1080, 1920, { fit: 'cover' }).jpeg({ quality: 86 }).toBuffer();
        imgs.push({ dados, meta: { banco: 'Pexels', titulo: p.meta.alt, origem: p.meta.origem, autor: p.meta.autor, licenca: p.meta.licenca, url: p.meta.src } });
      } catch (e) { erros.push(`Pexels (${c}): ${String(e.message).slice(0, 60)}`); }
    }
  }
  return { imagens: imgs, erros };
}

module.exports = { buscarAcervo, commons, pontuar, licencaLivre, exigencia, LICENCA_LIVRE };
