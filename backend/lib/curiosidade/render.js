// Montagem (etapa 4): as duas linhas saem como Reel 1080x1920, renderizado aqui no servidor com o ffmpeg do deploy
// (o mesmo do motionLocal). Nada vai para o worker do GitHub: a amostra fica inteira nesta versão do app.
// Linha A (recriado): cenas de acervo livre com o texto na tela, em ritmo de leitura (sem narração: o projeto não tem a
//   voz do Pedro configurada; a única voz é a sintética "Charon" do Gemini, que não é a dele).
// Linha B (reciclado com edição): abertura nossa → o trecho mais forte do vídeo de origem → fechamento nosso. O contexto
//   novo fica numa faixa ACIMA do vídeo (o vídeo encolhe um pouco): nada do original é coberto, cortado ou apagado,
//   inclusive marca d'água e crédito da página de origem.
require('../../fontSetup');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const arte = require('../arte');
const { ffmpeg, sondar, comPasta } = require('./midia');

const W = 1080; const H = 1920; const FAIXA = 300; // altura da faixa de contexto (Linha B)
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const FONTE = "'Poppins ExtraBold', 'Poppins', sans-serif";

function linhasSvg(texto, { tam, largura, x, y, entre = 1.12, cor = '#FFFFFF', max = 7, ancora = 'start' }) {
  const q = arte.quebrar(String(texto || '').replace(/\*\*/g, ''), 'display', tam, largura);
  const ls = q.linhas.slice(0, max).map((l) => l.map((w) => w.t).join(' '));
  return { svg: ls.map((l, i) => `<text x="${x}" y="${(y + i * tam * entre).toFixed(0)}" font-family="${FONTE}" font-size="${tam}" font-weight="800" fill="${cor}" text-anchor="${ancora}">${esc(l)}</text>`).join(''), linhas: ls.length };
}
// Tamanho de letra que cabe: começa grande e desce até caber em `maxLinhas`.
function caber(texto, { max = 92, min = 54, largura = 900, maxLinhas = 5 }) {
  for (let t = max; t >= min; t -= 4) if (arte.quebrar(String(texto || ''), 'display', t, largura).linhas.length <= maxLinhas) return t;
  return min;
}

// Quadro de texto sobre imagem (ou fundo escuro). `marca`: assinatura pequena do perfil no rodapé.
async function quadro({ texto, imagem = null, destaque = false, rotulo = null }) {
  const bg = imagem ? await sharp(imagem).resize(W, H, { fit: 'cover' }).modulate({ brightness: 0.9 }).toBuffer() : await sharp({ create: { width: W, height: H, channels: 3, background: '#0E0F12' } }).png().toBuffer();
  const tam = caber(texto, { max: destaque ? 96 : 76, min: destaque ? 60 : 50, largura: 900, maxLinhas: destaque ? 5 : 6 });
  const { svg: txt, linhas } = linhasSvg(texto, { tam, largura: 900, x: 90, y: destaque ? 760 : 1180 });
  const altura = linhas * tam * 1.12;
  const topo = (destaque ? 760 : 1180) - tam - 40;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".35"/><stop offset=".45" stop-color="#000" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <rect x="60" y="${topo.toFixed(0)}" width="${W - 120}" height="${(altura + 80).toFixed(0)}" rx="28" fill="#000" fill-opacity="${destaque ? 0.55 : 0.6}"/>
    ${rotulo ? `<text x="90" y="${(topo - 24).toFixed(0)}" font-family="${FONTE}" font-size="34" font-weight="800" fill="#FFB547">${esc(rotulo)}</text>` : ''}
    ${txt}
    <text x="${W / 2}" y="${H - 90}" font-family="${FONTE}" font-size="32" font-weight="800" fill="#FFFFFF" fill-opacity=".85" text-anchor="middle">@pedro_destrava</text></svg>`;
  return sharp(bg).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
}

// Faixa de contexto (Linha B): fundo escuro, texto branco, fica ACIMA do vídeo.
async function faixa(texto) {
  const tam = caber(texto, { max: 58, min: 40, largura: 960, maxLinhas: 3 });
  const { svg: txt, linhas } = linhasSvg(texto, { tam, largura: 960, x: 60, y: 0 });
  const y0 = Math.max(tam + 20, (FAIXA - linhas * tam * 1.12) / 2 + tam * 0.85);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${FAIXA}"><rect width="${W}" height="${FAIXA}" fill="#0E0F12"/><g transform="translate(0 ${y0.toFixed(0)})">${txt}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// Duração de cada cena pelo ritmo de leitura (~2,4 palavras por segundo, leitura no celular), entre 2,5 e 8 s.
const duracaoLeitura = (texto) => Math.max(2.5, Math.min(8, String(texto || '').split(/\s+/).filter(Boolean).length / 2.4 + 0.8));

async function segmento(png, duracao, dir, nome) {
  const arq = path.join(dir, `${nome}.png`); await fs.writeFile(arq, png);
  const frames = Math.ceil(duracao * 30);
  const out = path.join(dir, `${nome}.mp4`);
  await ffmpeg(['-y', '-loop', '1', '-i', arq, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-vf', `zoompan=z='min(zoom+0.0004,1.08)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${frames}:s=${W}x${H}:fps=30,fade=t=in:d=0.2,format=yuv420p`, '-frames:v', String(frames), '-t', (frames / 30).toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '96k', '-shortest', out], { timeout: 60000 });
  return out;
}
async function concatenar(arquivos, dir) {
  const lista = path.join(dir, 'lista.txt'); await fs.writeFile(lista, arquivos.map((a) => `file '${a}'`).join('\n'));
  const out = path.join(dir, 'final.mp4');
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', out], { timeout: 60000 });
  return out;
}

// Linha A. cenas: [{ texto, imagem(Buffer) }]; a 1ª é a abertura (headline em destaque).
async function renderA(cenas) {
  return comPasta(async (dir) => {
    const parts = []; let dur = 0; let poster = null;
    for (const [i, c] of cenas.entries()) {
      const png = await quadro({ texto: c.texto, imagem: c.imagem, destaque: i === 0, rotulo: c.rotulo || null });
      if (i === 0) poster = await sharp(png).resize(540, 960).jpeg({ quality: 82 }).toBuffer();
      const d = i === 0 ? 2.5 : duracaoLeitura(c.texto); dur += d;
      parts.push(await segmento(png, d, dir, `c${i}`));
    }
    const out = await concatenar(parts, dir);
    return { mp4: await fs.readFile(out), duracao_s: +dur.toFixed(2), poster };
  });
}

// Linha B. Abertura (cartão com a headline sobre um quadro desfocado do vídeo) + trecho [ini, fim] com a faixa de
// contexto acima + fechamento (cartão). O áudio do trecho é o original; nos cartões, silêncio.
async function renderB({ mp4, ini, fim, abertura, contexto, fechamento, quadroFundo = null }) {
  return comPasta(async (dir) => {
    const orig = path.join(dir, 'orig.mp4'); await fs.writeFile(orig, mp4);
    const info = await sondar(orig);
    const fundo = quadroFundo ? await sharp(quadroFundo).resize(W, H, { fit: 'cover' }).blur(3).modulate({ brightness: 0.85 }).jpeg().toBuffer() : null; // fundo reconhecível: o 1º quadro precisa mostrar o assunto
    const pIni = await quadro({ texto: abertura.texto, imagem: fundo, destaque: true });
    const pFim = await quadro({ texto: fechamento.texto, imagem: fundo, destaque: true });
    const pFaixa = await faixa(contexto);
    const sIni = await segmento(pIni, abertura.s, dir, 'abertura');
    const sFim = await segmento(pFim, fechamento.s, dir, 'fechamento');
    await fs.writeFile(path.join(dir, 'faixa.png'), pFaixa);
    const meio = path.join(dir, 'meio.mp4'); const t = (fim - ini).toFixed(2);
    const vh = H - FAIXA;
    // O vídeo vai inteiro (sem corte nem cobertura); o espaço que sobra (vídeo 4:3 ou 16:9) é preenchido com uma cópia
    // desfocada e escura do próprio vídeo, em vez de barras pretas.
    const filtro = `[0:v]split=2[a][b];[a]scale=${W}:${vh}:force_original_aspect_ratio=increase,crop=${W}:${vh},boxblur=24:2,eq=brightness=-0.25,setsar=1[fundo];[b]scale=${W}:${vh}:force_original_aspect_ratio=decrease,setsar=1[frente];[fundo][frente]overlay=(W-w)/2:(H-h)/2,fps=30[v];[1:v][v]vstack=inputs=2,format=yuv420p[out]`;
    const audio = info.tem_audio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2'] : [];
    const silencio = info.tem_audio ? [] : ['-f', 'lavfi', '-t', t, '-i', 'anullsrc=r=44100:cl=stereo'];
    await ffmpeg(['-y', '-ss', String(ini), '-t', t, '-i', orig, '-loop', '1', '-t', t, '-i', path.join(dir, 'faixa.png'), ...silencio, '-filter_complex', filtro, '-map', '[out]', ...(info.tem_audio ? audio : ['-map', '2:a', '-c:a', 'aac', '-b:a', '96k']), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-r', '30', '-shortest', meio], { timeout: 220000 }); // ultrafast: cabe na função da Vercel (1 vCPU, 300 s)
    // Normaliza os três pedaços para concatenar sem recodificar de novo o meio: mesmos parâmetros de áudio.
    const out = await concatenar([sIni, meio, sFim], dir);
    const final = await fs.readFile(out);
    const sf = await sondar(out);
    return { mp4: final, duracao_s: +sf.duracao.toFixed(2), poster: await sharp(pIni).resize(540, 960).jpeg({ quality: 82 }).toBuffer() };
  });
}

module.exports = { renderA, renderB, quadro, faixa, duracaoLeitura, caber, W, H, FAIXA };
