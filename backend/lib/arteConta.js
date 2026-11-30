// Tema "conta" (Motor 3 — Conta do dono, plano de 27/11): carrossel desenhado por código, fundo escuro, o número que dói em
// vermelho e texto branco. Nada de foto de terceiro: é 100% original. Assinatura do Pedro Destrava no rodapé (como na frase).
//  - 'conta_capa':  rótulo "A CONTA DO DONO", o número gigante em vermelho e a frase da capa embaixo.
//  - 'conta_passo': "passo N", o rótulo do item, o valor em vermelho e uma explicação curta.
//  - 'conta_texto': texto grande (lição ou chamada), com a palavra-chave **em vermelho**.
// Slide: { layout, tema_visual: 'conta', titulo, texto, dados: { valor, rotulo, passo } }
require('../fontSetup');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const A = require('./arte');
const D = require('./arteDialogo');
const { ACCOUNT } = require('./account');

const { W, H, esc, ARQ } = A;
const M_ = 96;
// #FF4D4F sobre #0B0B0C: contraste 5,9:1 (o texto vermelho é sempre grande).
const COR = { fundo: '#0B0B0C', texto: '#FFFFFF', apoio: '#B4B7BF', vermelho: '#FF4D4F', linha: '#26272C' };
let avatar = null;
const fotoPedro = () => (avatar ||= fs.readFileSync(path.join(__dirname, '..', 'assets', 'pedro-frase.jpg')));

function blocoTexto(b, x, y, cor, corHi) {
  let svg = ''; const lh = b.tam * b.entrelinha;
  b.linhas.forEach((ln, i) => {
    const base = y + i * lh + b.tam * 0.92;
    ln.forEach((w) => { svg += `<text x="${(x + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="${ARQ[b.k].familia}" font-weight="${ARQ[b.k].peso}" font-size="${b.tam}" fill="${w.hi ? corHi : cor}">${esc(w.t)}</text>`; });
  });
  return { svg, fim: y + (b.linhas.length - 1) * lh + b.tam * 1.1 };
}

async function assinatura(svg, indice, total) {
  const yA = H - 130; const r = 44;
  let s = svg;
  s += `<line x1="${M_}" y1="${H - 215}" x2="${W - M_}" y2="${H - 215}" stroke="${COR.linha}" stroke-width="2"/>`;
  s += `<text x="${M_ + 2 * r + 24}" y="${yA + 2}" font-family="${ARQ.mDisplay.familia}" font-weight="800" font-size="36" fill="${COR.texto}">Pedro Destrava</text>`;
  s += `<text x="${M_ + 2 * r + 24}" y="${yA + 44}" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="28" fill="${COR.apoio}">${esc(ACCOUNT.handle || '@pedro_destrava')}</text>`;
  if (total > 1) s += `<text x="${W - M_}" y="${yA + 24}" text-anchor="end" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="28" fill="${COR.apoio}">${indice}/${total}</text>`;
  const circ = Buffer.from(`<svg width="${2 * r}" height="${2 * r}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`);
  const foto = await sharp(fotoPedro()).resize(2 * r, 2 * r, { fit: 'cover', position: 'centre' }).composite([{ input: circ, blend: 'dest-in' }]).png().toBuffer();
  const camada = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${COR.fundo}"/>${s}</svg>`);
  return sharp(camada).composite([{ input: foto, left: M_, top: yA - r - 10 }]).png().toBuffer();
}

async function renderizar(slide, ctx = {}) {
  const d = slide.dados || {}; const layout = slide.layout || 'conta_texto';
  const larg = W - 2 * M_; const indice = ctx.indice || 1; const total = ctx.total || 1;
  const blocos = []; let svg = '';
  const yMax = H - 260;
  if (layout === 'conta_capa') {
    svg += `<text x="${M_}" y="170" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="34" letter-spacing="4" fill="${COR.apoio}">A CONTA DO DONO</text>`;
    const v = D.caber({ texto: String(d.valor || ''), k: 'mDisplay', larg, alt: 300, max: 260, min: 120, ent: 1.0 });
    const rv = blocoTexto(v, M_, 230, COR.vermelho, COR.vermelho); svg += rv.svg;
    const t = D.caber({ texto: String(slide.texto || ''), k: 'mDisplay', larg, alt: yMax - (rv.fim + 60), max: 92, min: 56, ent: 1.1 });
    svg += blocoTexto(t, M_, rv.fim + 60, COR.texto, COR.vermelho).svg;
    blocos.push({ nome: 'valor', tam: v.tam, minimo: v.minimo, cabe: v.cabe, linhas: v.linhas.length }, { nome: 'capa', tam: t.tam, minimo: t.minimo, cabe: t.cabe, linhas: t.linhas.length, ...(t.cabe ? {} : { motivo: 'A frase da capa não cabe' }) });
  } else if (layout === 'conta_passo') {
    if (d.passo) svg += `<text x="${M_}" y="170" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="34" letter-spacing="4" fill="${COR.apoio}">${esc(String(d.passo).toUpperCase())}</text>`;
    const ro = D.caber({ texto: String(d.rotulo || slide.titulo || ''), k: 'mDisplay', larg, alt: 200, max: 76, min: 52, ent: 1.08 });
    const v = D.caber({ texto: String(d.valor || ''), k: 'mDisplay', larg, alt: 240, max: 200, min: 100, ent: 1.0 });
    const t = D.caber({ texto: String(slide.texto || ''), k: 'iSemi', larg, alt: 400, max: 50, min: 36, ent: 1.3 });
    // bloco centralizado na altura útil (entre o "passo N" e a assinatura)
    const alto = ro.altura + 40 + v.altura + 50 + t.altura + 60;
    const y0 = Math.max(230, Math.round((230 + yMax - alto) / 2));
    const r1 = blocoTexto(ro, M_, y0, COR.texto, COR.vermelho); svg += r1.svg;
    const r2 = blocoTexto(v, M_, r1.fim + 40, COR.vermelho, COR.vermelho); svg += r2.svg;
    svg += blocoTexto(t, M_, r2.fim + 50, COR.apoio, COR.texto).svg;
    blocos.push({ nome: 'rotulo', tam: ro.tam, minimo: ro.minimo, cabe: ro.cabe, linhas: ro.linhas.length }, { nome: 'valor', tam: v.tam, minimo: v.minimo, cabe: v.cabe, linhas: v.linhas.length }, { nome: 'explicacao', tam: t.tam, minimo: t.minimo, cabe: t.cabe, linhas: t.linhas.length, ...(t.cabe ? {} : { motivo: 'A explicação não cabe' }) });
  } else {
    if (slide.titulo) svg += `<text x="${M_}" y="170" font-family="${ARQ.iSemi.familia}" font-weight="600" font-size="34" letter-spacing="4" fill="${COR.apoio}">${esc(String(slide.titulo).toUpperCase())}</text>`;
    const t = D.caber({ texto: String(slide.texto || ''), k: 'mDisplay', larg, alt: yMax - 230, max: 104, min: 58, ent: 1.12 });
    svg += blocoTexto(t, M_, 230, COR.texto, COR.vermelho).svg;
    blocos.push({ nome: 'texto', tam: t.tam, minimo: t.minimo, cabe: t.cabe, linhas: t.linhas.length, ...(t.cabe ? {} : { motivo: 'O texto não cabe nem no tamanho mínimo legível' }) });
  }
  const png = await assinatura(svg, indice, total);
  const m = A.resumirMetricas(blocos, layout, ['tema_conta', 'numero_vermelho', 'assinatura_pedro']);
  m.tema = 'conta';
  return { png, metrics: m };
}

module.exports = { renderizar, COR };
