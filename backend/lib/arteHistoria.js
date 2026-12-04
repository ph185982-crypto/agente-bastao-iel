// "Por trás da marca" no padrão que o Pedro desenhou (04/12/2026, modelo da Samsung em 7 telas):
// fundo branco, texto preto em Poppins (Regular com trechos em Bold), foto com cantos arredondados em cima ou embaixo
// do texto, e o @ centralizado no rodapé. Sem logo, sem cor de marca, sem contador de tela.
//
// Slide: { layout: 'historia', tema_visual: 'historia', funcao, texto, imagem_id?, dados: { pos } }
//  - texto: "**negrito**" marca os trechos em Bold (pode haver mais de um); "\n" quebra a linha e "\n\n" abre um respiro;
//  - dados.pos: 'capa' (manchete grande em cima, foto embaixo) | 'texto_foto' | 'foto_texto' | 'texto' (sem foto, centralizado).
//    Sem imagem, qualquer posição vira só texto.
// O texto é medido com a fonte real. Se não couber no tamanho mínimo, a arte sai cabe:false e a revisão bloqueia.
require('../fontSetup');
const path = require('path');
const sharp = require('sharp');
const opentype = require('opentype.js');
const A = require('./arte');

const { W, H, esc } = A;
const ASSETS = path.join(__dirname, '..', 'assets');
const FONTES = { r: { arquivo: 'Poppins-Regular.ttf', peso: 400 }, b: { arquivo: 'Poppins-Bold.ttf', peso: 700 } };
const _f = {};
const fonte = (k) => (_f[k] ||= opentype.loadSync(path.join(ASSETS, FONTES[k].arquivo)));
const larguraDe = (k, t, tam) => fonte(k).getAdvanceWidth(t, tam, { kerning: true });

const HANDLE = '@Pedro_Destrava';
const COR = { fundo: '#FFFFFF', texto: '#0B0B0B' };
// Medidas tiradas do modelo do Pedro (1080 × 1350).
const L = {
  x: 108, larg: 864,             // coluna da foto e da manchete
  xCorpo: 120, largCorpo: 852,   // o texto corrido entra 12 px
  topo: 108, base: 1210,         // área útil (o @ fica abaixo)
  yHandle: 1273, tamHandle: 34,
  raio: 24, respiro: 56,         // entre texto e foto
  capa: { max: 74, min: 58, ent: 1.39, linhasMax: 5 },
  corpo: { max: 54, min: 42, ent: 1.41 },
  foto: { min: 320, max: 660 },
};

// "A **Samsung já vendeu** peixe" → parágrafos → linhas lógicas → palavras { t, b, colada }.
function tokens(texto) {
  const paragrafos = String(texto || '').replace(/\r/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  let negrito = false;
  return paragrafos.map((p) => p.split('\n').map((ln) => {
    const out = []; let colaProx = false;
    ln.split(/(\*\*)/).forEach((parte) => {
      if (parte === '**') { negrito = !negrito; return; }
      if (!parte) return;
      const comecaColado = !/^\s/.test(parte) && colaProx;
      parte.split(/\s+/).filter(Boolean).forEach((t, i) => out.push({ t, b: negrito, colada: i === 0 && comecaColado && out.length > 0 }));
      colaProx = !/\s$/.test(parte);
    });
    return out;
  }).filter((x) => x.length));
}

// Quebra em linhas na largura dada. Devolve { linhas: [[{t,b,x,larg}]|null], largaDemais } (null = respiro entre parágrafos).
function quebrar(texto, tam, largMax, { respiro = 1 } = {}) {
  const esp = larguraDe('r', ' ', tam);
  const linhas = []; let largaDemais = false;
  tokens(texto).forEach((par, ip) => {
    if (ip > 0 && respiro > 0) linhas.push({ vazio: respiro });
    par.forEach((ln) => {
      let atual = []; let x = 0;
      for (const w of ln) {
        const wl = larguraDe(w.b ? 'b' : 'r', w.t, tam);
        if (wl > largMax) largaDemais = true;
        const sp = atual.length && !w.colada ? esp : 0;
        if (atual.length && x + sp + wl > largMax) { linhas.push(atual); atual = []; x = 0; }
        const sp2 = atual.length && !w.colada ? esp : 0;
        atual.push({ t: w.t, b: w.b, x: x + sp2, larg: wl }); x += sp2 + wl;
      }
      if (atual.length) linhas.push(atual);
    });
  });
  return { linhas, largaDemais };
}
const alturaDe = (linhas, tam, ent) => linhas.reduce((s, ln) => s + (Array.isArray(ln) ? tam * ent : tam * ent * ln.vazio), 0) - tam * (ent - 1);

// Escolhe o maior tamanho que cabe em `alt`. Antes de diminuir a letra, encolhe o respiro entre parágrafos.
function caber(texto, { larg, alt, max, min, ent, linhasMax = 99 }) {
  for (const respiro of [1, 0.5]) {
    for (let tam = max; tam >= min; tam -= 2) {
      if (respiro < 1 && tam === max) { /* mesmo tamanho, respiro menor */ }
      const q = quebrar(texto, tam, larg, { respiro });
      const h = alturaDe(q.linhas, tam, ent); const n = q.linhas.filter(Array.isArray).length;
      if (!q.largaDemais && h <= alt && n <= linhasMax) return { tam, ent, linhas: q.linhas, altura: h, cabe: true, minimo: min };
      if (respiro === 1 && tam < max - 4) break; // tenta o respiro menor antes de continuar a diminuir
    }
  }
  const q = quebrar(texto, min, larg, { respiro: 0.5 });
  const h = alturaDe(q.linhas, min, ent);
  return { tam: min, ent, linhas: q.linhas, altura: h, cabe: false, sobra: Math.max(0, Math.round(h - alt)), minimo: min };
}

function desenhar(b, { x, y }) {
  let out = ''; let yy = y;
  for (const ln of b.linhas) {
    if (!Array.isArray(ln)) { yy += b.tam * b.ent * ln.vazio; continue; }
    const base = yy + b.tam * 0.80; // topo da linha → linha de base (ascendente visível da Poppins)
    for (const w of ln) out += `<text x="${(x + w.x).toFixed(1)}" y="${base.toFixed(1)}" font-family="'Poppins', sans-serif" font-weight="${w.b ? 700 : 400}" font-size="${b.tam}" fill="${COR.texto}">${esc(w.t)}</text>`;
    yy += b.tam * b.ent;
  }
  return out;
}

async function fotoArredondada(imagem, w, h) {
  const meta = await sharp(imagem).rotate().metadata();
  const retrato = (meta.height || 1) > (meta.width || 1) * 1.15;
  const mascara = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${L.raio}" ry="${L.raio}" fill="#fff"/></svg>`);
  // Retrato (foto de pessoa) corta por baixo para não tirar o rosto; o resto, pelo ponto de interesse.
  return sharp(imagem).rotate().resize(w, h, { fit: 'cover', position: retrato ? 'north' : 'attention' }).composite([{ input: mascara, blend: 'dest-in' }]).png().toBuffer();
}

// Altura ideal da foto pela proporção original (paisagem não vira tira; retrato não ocupa a tela toda).
async function alturaIdeal(imagem) {
  try { const m = await sharp(imagem).rotate().metadata(); return Math.round(L.larg / Math.max(0.5, (m.width || 4) / (m.height || 3))); } catch { return 480; }
}

async function renderizar(slide, ctx, imagem) {
  const d = slide.dados || {};
  const texto = String(slide.texto || '').trim();
  let pos = ['capa', 'texto_foto', 'foto_texto', 'texto'].includes(d.pos) ? d.pos : (slide.funcao === 'capa' ? 'capa' : 'texto');
  if (!imagem && pos !== 'texto') pos = pos === 'capa' ? 'capa_texto' : 'texto';
  const ehCapa = pos === 'capa' || pos === 'capa_texto';
  const t = ehCapa ? L.capa : L.corpo;
  const x = ehCapa ? L.x : L.xCorpo; const larg = ehCapa ? L.larg : L.largCorpo;
  const area = L.base - L.topo;
  const camadas = []; const elementos = ['tema_historia', `pos_${pos}`];
  let svg = `<rect width="${W}" height="${H}" fill="${COR.fundo}"/>`;
  let b;
  if (pos === 'texto' || pos === 'capa_texto') {
    b = caber(texto, { larg, alt: area, max: ehCapa ? 88 : t.max, min: t.min, ent: t.ent });
    svg += desenhar(b, { x, y: Math.max(L.topo, L.topo + (area - b.altura) / 2 - 22) }); // o modelo centraliza um pouco acima do meio
  } else {
    // A foto fica com o que sobra do texto, dentro dos limites; o texto se centraliza no espaço dele.
    b = caber(texto, { larg, alt: area - L.respiro - L.foto.min, max: t.max, min: t.min, ent: t.ent, linhasMax: ehCapa ? t.linhasMax : 99 });
    const ideal = await alturaIdeal(imagem);
    const sobra = area - b.altura - L.respiro * (ehCapa ? 1.6 : 1.2);
    const hFoto = Math.round(Math.max(L.foto.min, Math.min(L.foto.max, sobra, Math.max(ideal, ehCapa ? 600 : 340))));
    const foto = await fotoArredondada(imagem, L.larg, hFoto);
    if (pos === 'foto_texto') {
      camadas.push({ input: foto, left: L.x, top: L.topo });
      const y0 = L.topo + hFoto; const esp = L.base - y0;
      svg += desenhar(b, { x, y: y0 + Math.max(L.respiro * 0.8, (esp - b.altura) / 2) });
    } else {
      const yFoto = L.base - hFoto;
      camadas.push({ input: foto, left: L.x, top: yFoto });
      const esp = yFoto - L.topo;
      svg += desenhar(b, { x, y: L.topo + Math.max(0, (esp - b.altura) / 2) - (ehCapa ? 0 : 6) });
    }
    elementos.push('foto_arredondada');
  }
  const wH = larguraDe('r', HANDLE, L.tamHandle);
  svg += `<text x="${((W - wH) / 2).toFixed(1)}" y="${L.yHandle}" font-family="'Poppins', sans-serif" font-weight="400" font-size="${L.tamHandle}" fill="${COR.texto}">${esc(HANDLE)}</text>`;
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${svg}</svg>`);
  const png = camadas.length ? await sharp(base).composite(camadas).png().toBuffer() : await sharp(base).png().toBuffer();
  const blocos = [{ nome: ehCapa ? 'manchete' : 'texto', tam: b.tam, minimo: b.minimo, cabe: b.cabe, linhas: b.linhas.filter(Array.isArray).length, ...(b.cabe ? {} : { sobra_px: b.sobra, motivo: `O texto não cabe nem no tamanho mínimo legível (${b.minimo}px): encurte a tela` }) }];
  const m = A.resumirMetricas(blocos, 'historia', elementos);
  m.tema = 'historia';
  return { png, metrics: m };
}

module.exports = { renderizar, quebrar, caber, tokens, L, HANDLE, COR };
