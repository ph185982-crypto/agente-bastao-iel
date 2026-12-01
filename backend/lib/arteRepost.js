// Tema "repost" (decisão do Pedro, 01/12/2026): o post de outra página vai inteiro, sem outra edição. Em cima, fundo branco
// (padrão fixo; preto só quando o original é muito claro, ver repost.js fundoAuto) com a foto redonda do Pedro, o nome e o @; logo abaixo, a headline magnética em letra grande; embaixo, a imagem
// original INTEIRA (sem corte). Nas telas seguintes de um carrossel, só a imagem original sobre o mesmo fundo.
// Slide: { layout: 'repost', tema_visual: 'repost', texto: 'headline', dados: { fundo: 'preto'|'branco', continuacao?: true } }
require('../fontSetup');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const A = require('./arte');
const D = require('./arteDialogo');
const { ACCOUNT } = require('./account');

const { W, H, esc, ARQ } = A;
const MARGEM = 64;
const COR = {
  preto: { fundo: '#000000', texto: '#FFFFFF', nome: '#FFFFFF', handle: '#9A9DA6' },
  branco: { fundo: '#FFFFFF', texto: '#0F1419', nome: '#0F1419', handle: '#536471' },
};
const FONTE = { max: 74, min: 46, ent: 1.12 };
const R = 46;            // raio da foto
const Y_PERFIL = 56;     // topo da foto
let avatar = null;
const fotoPedro = () => (avatar ||= fs.readFileSync(path.join(__dirname, '..', 'assets', 'pedro-frase.jpg')));
const NOME = 'Pedro Destrava';

async function fotoRedonda() {
  const circ = Buffer.from(`<svg width="${2 * R}" height="${2 * R}"><circle cx="${R}" cy="${R}" r="${R}" fill="#fff"/></svg>`);
  return sharp(fotoPedro()).resize(2 * R, 2 * R, { fit: 'cover', position: 'centre' }).composite([{ input: circ, blend: 'dest-in' }]).png().toBuffer();
}

// Mede o topo (perfil + headline) sem desenhar: o editor de vídeo usa a mesma conta para posicionar o vídeo.
function medirTopo(headline, { larg = W - 2 * MARGEM, altMax = 330 } = {}) {
  const b = D.caber({ texto: String(headline || '').trim(), k: 'mDisplay', larg, alt: altMax, max: FONTE.max, min: FONTE.min, ent: FONTE.ent });
  const yTexto = Y_PERFIL + 2 * R + 34;
  const altTexto = b.linhas.length ? (b.linhas.length - 1) * b.tam * b.entrelinha + b.tam * 1.05 : 0;
  return { b, yTexto, fim: Math.round(yTexto + altTexto + 30) };
}

async function renderizar(slide, ctx, imagem) {
  const d = slide.dados || {};
  const tema = d.fundo === 'preto' ? 'preto' : 'branco'; const c = COR[tema];
  let svg = `<rect width="${W}" height="${H}" fill="${c.fundo}"/>`;
  const camadas = []; const blocos = []; const elementos = ['tema_repost', `fundo_${tema}`];
  let yImg = MARGEM;
  if (!d.continuacao) {
    const { b, yTexto, fim } = medirTopo(slide.texto);
    svg += `<text x="${MARGEM + 2 * R + 22}" y="${Y_PERFIL + R - 6}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="36" fill="${c.nome}">${esc(NOME)}</text>`;
    svg += `<text x="${MARGEM + 2 * R + 22}" y="${Y_PERFIL + R + 36}" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="30" fill="${c.handle}">${esc(ACCOUNT.handle || '@pedro_destrava')}</text>`;
    const linhaH = b.tam * b.entrelinha;
    b.linhas.forEach((ln, i) => {
      const base = yTexto + i * linhaH + b.tam * 0.92;
      ln.forEach((w) => { svg += `<text x="${(MARGEM + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="${b.tam}" fill="${c.texto}">${esc(w.t)}</text>`; });
    });
    camadas.push({ input: await fotoRedonda(), left: MARGEM, top: Y_PERFIL });
    blocos.push({ nome: 'headline', tam: b.tam, minimo: b.minimo, cabe: b.cabe, linhas: b.linhas.length, ...(b.cabe ? {} : { sobra_px: b.sobra, motivo: `A headline não cabe nem no tamanho mínimo legível (${b.minimo}px)` }) });
    elementos.push('perfil_pedro', 'headline');
    yImg = fim;
  }
  if (imagem) {
    const altDisp = H - yImg - (d.continuacao ? MARGEM : 24); const largDisp = W;
    const meta = await sharp(imagem).rotate().metadata();
    const esc0 = Math.min(largDisp / (meta.width || largDisp), altDisp / (meta.height || altDisp));
    const lw = Math.max(1, Math.round((meta.width || largDisp) * esc0)); const lh = Math.max(1, Math.round((meta.height || altDisp) * esc0));
    const foto = await sharp(imagem).rotate().resize(lw, lh, { fit: 'fill' }).png().toBuffer();
    camadas.push({ input: foto, left: Math.round((W - lw) / 2), top: Math.round(yImg + (altDisp - lh) / 2) });
    elementos.push('post_original_inteiro');
  }
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svg}</svg>`);
  const png = await sharp(base).composite(camadas).png().toBuffer();
  const m = A.resumirMetricas(blocos, 'repost', elementos);
  m.tema = 'repost';
  return { png, metrics: m };
}

// Só o topo (perfil + headline), 1080 de largura, para o editor de vídeo encaixar em cima do Reel original.
async function renderizarTopo(headline, fundo = 'branco') {
  const tema = fundo === 'preto' ? 'preto' : 'branco'; const c = COR[tema];
  const { b, yTexto, fim } = medirTopo(headline);
  let svg = `<rect width="${W}" height="${fim}" fill="${c.fundo}"/>`;
  svg += `<text x="${MARGEM + 2 * R + 22}" y="${Y_PERFIL + R - 6}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="36" fill="${c.nome}">${esc(NOME)}</text>`;
  svg += `<text x="${MARGEM + 2 * R + 22}" y="${Y_PERFIL + R + 36}" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="30" fill="${c.handle}">${esc(ACCOUNT.handle || '@pedro_destrava')}</text>`;
  const linhaH = b.tam * b.entrelinha;
  b.linhas.forEach((ln, i) => { const base = yTexto + i * linhaH + b.tam * 0.92; ln.forEach((w) => { svg += `<text x="${(MARGEM + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="${b.tam}" fill="${c.texto}">${esc(w.t)}</text>`; }); });
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${fim}">${svg}</svg>`)).composite([{ input: await fotoRedonda(), left: MARGEM, top: Y_PERFIL }]).png().toBuffer();
  return { png, altura: fim, cabe: b.cabe, fundo: c.fundo };
}

module.exports = { renderizarTopo, renderizar, medirTopo, COR, MARGEM, R, Y_PERFIL, FONTE, NOME };
