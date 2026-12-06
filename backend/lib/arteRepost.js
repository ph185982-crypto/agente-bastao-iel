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

// Design v2 (04/12, pedido do Pedro: "o mesmo modelo, com um designer melhorado"):
// - topo mais compacto (foto 80 px, nome e @ menores) e a headline maior, com mais respiro;
// - o post original ocupa a largura quase toda num quadro de cantos arredondados; o espaço que sobra no quadro é a
//   própria imagem desfocada (sem faixas brancas). A imagem original continua INTEIRA: nada é cortado nem coberto.
const V2 = { margem: 56, rAv: 40, yPerfil: 48, fonte: { max: 76, min: 50, ent: 1.08 }, quadro: { lado: 28, base: 28, raio: 28 } };
function medirTopoV2(headline) {
  const larg = W - 2 * V2.margem;
  const b = D.caber({ texto: String(headline || '').trim(), k: 'mDisplay', larg, alt: 300, max: V2.fonte.max, min: V2.fonte.min, ent: V2.fonte.ent });
  const yTexto = V2.yPerfil + 2 * V2.rAv + 30;
  const altTexto = b.linhas.length ? (b.linhas.length - 1) * b.tam * b.entrelinha + b.tam * 1.02 : 0;
  return { b, yTexto, fim: Math.round(yTexto + altTexto + 34) };
}
async function fotoRedondaV2() {
  const r = V2.rAv; const circ = Buffer.from(`<svg width="${2 * r}" height="${2 * r}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`);
  return sharp(fotoPedro()).resize(2 * r, 2 * r, { fit: 'cover', position: 'centre' }).composite([{ input: circ, blend: 'dest-in' }]).png().toBuffer();
}
// Quadro com o post original inteiro (contain) sobre a própria imagem desfocada, cantos arredondados.
async function quadroOriginal(imagem, w, h, raio) {
  const fundo = await sharp(imagem).rotate().resize(w, h, { fit: 'cover' }).blur(28).modulate({ brightness: 0.82, saturation: 0.9 }).png().toBuffer();
  const meta = await sharp(imagem).rotate().metadata();
  const k = Math.min(w / (meta.width || w), h / (meta.height || h));
  const lw = Math.max(1, Math.round((meta.width || w) * k)); const lh = Math.max(1, Math.round((meta.height || h) * k));
  const frente = await sharp(imagem).rotate().resize(lw, lh, { fit: 'fill' }).png().toBuffer();
  const mascara = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${raio}" ry="${raio}" fill="#fff"/></svg>`);
  return sharp(fundo).composite([{ input: frente, left: Math.round((w - lw) / 2), top: Math.round((h - lh) / 2) }, { input: mascara, blend: 'dest-in' }]).png().toBuffer();
}

async function renderizar(slide, ctx, imagem) {
  const d = slide.dados || {};
  const tema = d.fundo === 'preto' ? 'preto' : 'branco'; const c = COR[tema];
  let svg = `<rect width="${W}" height="${H}" fill="${c.fundo}"/>`;
  const camadas = []; const blocos = []; const elementos = ['tema_repost', `fundo_${tema}`, 'design_v2'];
  let yImg = V2.quadro.lado;
  if (!d.continuacao) {
    const { b, yTexto, fim } = medirTopoV2(slide.texto);
    const xNome = V2.margem + 2 * V2.rAv + 20;
    svg += `<text x="${xNome}" y="${V2.yPerfil + V2.rAv - 4}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="32" fill="${c.nome}">${esc(NOME)}</text>`;
    svg += `<text x="${xNome}" y="${V2.yPerfil + V2.rAv + 32}" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="27" fill="${c.handle}">${esc(ACCOUNT.handle || '@pedro_destrava')}</text>`;
    const linhaH = b.tam * b.entrelinha;
    b.linhas.forEach((ln, i) => {
      const base = yTexto + i * linhaH + b.tam * 0.9;
      ln.forEach((w) => { svg += `<text x="${(V2.margem + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="${b.tam}" fill="${c.texto}" letter-spacing="-0.5">${esc(w.t)}</text>`; });
    });
    camadas.push({ input: await fotoRedondaV2(), left: V2.margem, top: V2.yPerfil });
    blocos.push({ nome: 'headline', tam: b.tam, minimo: b.minimo, cabe: b.cabe, linhas: b.linhas.length, ...(b.cabe ? {} : { sobra_px: b.sobra, motivo: `A headline não cabe nem no tamanho mínimo legível (${b.minimo}px)` }) });
    elementos.push('perfil_pedro', 'headline');
    yImg = fim;
  }
  if (imagem) {
    const w = W - 2 * V2.quadro.lado; const h = H - yImg - V2.quadro.base;
    camadas.push({ input: await quadroOriginal(imagem, w, h, V2.quadro.raio), left: V2.quadro.lado, top: yImg });
    elementos.push('post_original_inteiro');
  }
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svg}</svg>`);
  const png = await sharp(base).composite(camadas).png().toBuffer();
  const m = A.resumirMetricas(blocos, 'repost', elementos);
  m.tema = 'repost';
  return { png, metrics: m };
}

// Só o topo (perfil + headline), 1080 de largura, para o editor de vídeo encaixar em cima do Reel original.
// Topo do Reel (perfil + headline), mesmo design v2 da imagem: o editor de vídeo encaixa em cima do Reel original.
async function renderizarTopo(headline, fundo = 'branco') {
  const tema = fundo === 'preto' ? 'preto' : 'branco'; const c = COR[tema];
  const { b, yTexto, fim } = medirTopoV2(headline);
  const xNome = V2.margem + 2 * V2.rAv + 20;
  let svg = `<rect width="${W}" height="${fim}" fill="${c.fundo}"/>`;
  svg += `<text x="${xNome}" y="${V2.yPerfil + V2.rAv - 4}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="32" fill="${c.nome}">${esc(NOME)}</text>`;
  svg += `<text x="${xNome}" y="${V2.yPerfil + V2.rAv + 32}" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="27" fill="${c.handle}">${esc(ACCOUNT.handle || '@pedro_destrava')}</text>`;
  const linhaH = b.tam * b.entrelinha;
  b.linhas.forEach((ln, i) => { const base = yTexto + i * linhaH + b.tam * 0.9; ln.forEach((w) => { svg += `<text x="${(V2.margem + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="${b.tam}" fill="${c.texto}" letter-spacing="-0.5">${esc(w.t)}</text>`; }); });
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${fim}">${svg}</svg>`)).composite([{ input: await fotoRedondaV2(), left: V2.margem, top: V2.yPerfil }]).png().toBuffer();
  return { png, altura: fim, cabe: b.cabe, fundo: c.fundo };
}

// Chamada para seguir que aparece no FIM do Reel (06/12, Pedro: "colocar CTA para ganhar seguidores"): selo escuro com a
// foto do Pedro, "Segue @pedro_destrava" e o motivo (o mesmo da legenda). O editor põe sobre o vídeo nos últimos segundos.
async function renderizarCta(motivo = 'ver o próximo') {
  const W2 = 960; const H2 = 150; const r = 46; const xTexto = 40 + 2 * r + 26; const larg = W2 - xTexto - 40;
  const linha1 = 'Segue @pedro_destrava';
  const m = D.caber({ texto: `pra ${String(motivo || 'ver o próximo').replace(/^pra\s+/i, '').replace(/[.!]+$/, '')}`, k: 'iSemi', larg, alt: 40, max: 32, min: 22, ent: 1.1 });
  let svg = `<rect x="0" y="0" width="${W2}" height="${H2}" rx="${H2 / 2}" ry="${H2 / 2}" fill="#111214" fill-opacity="0.86"/>`;
  svg += `<text x="${xTexto}" y="64" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="40" fill="#FFFFFF">${esc(linha1)}</text>`;
  const ln = (m.linhas[0] || []).map((w) => w.t).join(' ') + (m.linhas.length > 1 ? '…' : '');
  svg += `<text x="${xTexto}" y="108" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="${m.tam}" fill="#D7D9DE">${esc(ln)}</text>`;
  const circ = Buffer.from(`<svg width="${2 * r}" height="${2 * r}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`);
  const foto = await sharp(fotoPedro()).resize(2 * r, 2 * r, { fit: 'cover' }).composite([{ input: circ, blend: 'dest-in' }]).png().toBuffer();
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W2}" height="${H2}">${svg}</svg>`)).composite([{ input: foto, left: 40, top: (H2 - 2 * r) / 2 }]).png().toBuffer();
  return { png, largura: W2, altura: H2 };
}

module.exports = { renderizarCta, renderizarTopo, renderizar, medirTopo, medirTopoV2, COR, MARGEM, R, Y_PERFIL, FONTE, NOME, V2 };
