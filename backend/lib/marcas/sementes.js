// Dois carrosséis que o Pedro pediu para colocar em "Aprovar" (04/12/2026):
//  1. o modelo que ELE fez (Samsung): as 7 artes dele, inteiras, sem redesenhar nada;
//  2. a amostra da ferramenta (Lamborghini) que ele viu e aprovou no chat: roteiro fixo, conferido contra o artigo da
//     Wikipédia na hora, e fotos de acervo livre escolhidas pelo nome do arquivo.
// Roda uma vez (o piloto guarda o que já foi criado). Nada é publicado aqui: o Pedro aprova, agenda ou descarta.
const fs = require('fs');
const path = require('path');
const M = require('../../../static/contentModel');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const R = require('./roteiro');

const conta = () => ACCOUNT.ig_id;
// As 7 artes ficam em static/ (servidas como arquivo estático pela Vercel), fora da função: dentro dela o pacote
// passava do limite de 250 MB e o deploy falhava. Em produção o servidor busca pelo endereço público; local, lê do disco.
const PASTA_SAMSUNG = path.join(__dirname, '..', '..', '..', 'static');
const BASE_PUBLICA = () => String(process.env.PUBLIC_BASE_URL || 'https://agente-bastao-iel.vercel.app').replace(/\/$/, '');
async function arteSamsung(i, { fetch: f = globalThis.fetch } = {}) {
  const local = path.join(PASTA_SAMSUNG, `modelo-samsung-${i}.jpg`);
  if (fs.existsSync(local)) return fs.readFileSync(local);
  const r = await f(`${BASE_PUBLICA()}/modelo-samsung-${i}.jpg`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`arte ${i} do modelo não respondeu (${r.status})`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length < 20000 || b[0] !== 0xFF || b[1] !== 0xD8) throw new Error(`arte ${i} do modelo veio inválida`);
  return b;
}
const SAMSUNG = {
  titulo: 'A Samsung já vendeu peixe seco antes de fabricar celular.',
  legenda: `Antes dos celulares, a Samsung vendia comida. A história dela mostra que um negócio pode mudar muitas vezes até encontrar o seu caminho.\n\n${R.CTA}`,
};

async function criarSamsung({ deps = {} } = {}) {
  const a = deps.armazem || armazem();
  const c = M.novoConteudo({ titulo: SAMSUNG.titulo, formato: 'carrossel', origem: { tipo: 'marca_historia', url: null } });
  c.formato_visual = 'historia';
  const slides = [];
  // Baixa as 7 antes de gravar qualquer coisa: faltando uma, nada é criado.
  const artes = []; for (let i = 1; i <= 7; i++) artes.push(await (deps.arteSamsung || arteSamsung)(i, { fetch: deps.fetch }));
  for (let i = 1; i <= 7; i++) {
    const id = `ms_${c.id.slice(-10)}_${i}`;
    await a.arquivos.salvar(conta(), `img:${id}`, artes[i - 1], 'image/jpeg');
    c.imagens.push({ id, tipo: 'arte_enviada', origem: 'Arte e fotos do Pedro (modelo enviado em 04/12/2026)', autor: 'Pedro Destrava', exige_credito: false, descricao: `Tela ${i} do modelo da Samsung`, relevancia: 'alta' });
    slides.push({ id: `s${i}`, funcao: i === 1 ? 'capa' : 'explicacao', layout: 'foto_inteira', titulo: null, texto: '', imagem_id: id, claim_ids: [] });
  }
  c.pipeline = Object.fromEntries(Object.keys(c.pipeline || {}).map((k) => [k, { estado: 'concluida' }]));
  c.marca_historia = { marca: 'Samsung', modelo_do_pedro: true };
  c.ficha = { original: true, abertura: SAMSUNG.titulo, nicho: 'marcas', ideia: 'Modelo do Pedro: como a Samsung começou' };
  M.registrar(c, 'sistema', 'marca_historia', 'Por trás da marca · Samsung: o modelo que o Pedro fez (artes dele, inteiras).');
  const { versao } = await require('../formatosCarrossel').salvarCarrossel(a, c, { slides, legenda: SAMSUNG.legenda, cta: '', hashtags: [], rotulo: 'Por trás da marca (modelo do Pedro)', origem: 'marca_historia', deps });
  return { id: c.id, titulo: SAMSUNG.titulo, slides: versao.slides.length };
}

const LAMBORGHINI = {
  capa: 'A **Lamborghini nasceu de uma fábrica de tratores** antes de fazer supercarros.',
  capa_trechos: ['Fundada em 1963 por Ferruccio Lamborghini (1916–1993) como uma filial da sua bem-sucedida fábrica de tratores Lamborghini Trattori, que produzia tratores com motores de tanques da Segunda Guerra Mundial.'],
  capa_foto: 'o fundador entre um trator e um carro', capa_busca: 'Ferruccio Lamborghini tractor', fundador: 'Ferruccio Lamborghini',
  telas: [
    { papel: 'origem', texto: 'Pois é. **A Lamborghini foi fundada em 1963**, na Itália.\n\nE ela nasceu como filial de uma fábrica de tratores.\n\nTratores feitos com motores de tanques da Segunda Guerra Mundial.', trechos: ['Fundada em 1963 por Ferruccio Lamborghini (1916–1993) como uma filial da sua bem-sucedida fábrica de tratores Lamborghini Trattori, que produzia tratores com motores de tanques da Segunda Guerra Mundial.'], foto: 'trator Lamborghini antigo', busca: 'Lamborghini tractor' },
    { papel: 'fundador', texto: 'Quem começou tudo foi **Ferruccio Lamborghini.**\nA fábrica de tratores dele já era bem-sucedida.\nMesmo assim, ele contratou engenheiros de renome para construir os seus carros.', trechos: ['Instalou-se em Sant’Agata Bolognese e contratou uma série de engenheiros de renome para construir os seus carros, como foi o caso de Giotto Bizzarrini (responsável pela criação da Ferrari 250 GTO), Giampaolo Dallara e Paolo Stanzani.'], foto: 'Ferruccio Lamborghini', busca: 'Ferruccio Lamborghini' },
    { papel: 'virada', texto: 'Mas o caminho não foi tranquilo.\n\nA empresa passou muito tempo em dificuldades financeiras e foi vendida mais de uma vez.\n\nMesmo trocando de dono, a marca continuou lançando carros.', trechos: ['No entanto, a empresa estava há muito tempo em dificuldades financeiras e em 1981 tinha sido vendida aos irmãos Mimram, que revitalizaram a marca.'] },
    { papel: 'marco', texto: '**Em 1964, saiu o primeiro carro Lamborghini, o 350 GT.**\nEle tinha um motor V12 e fez bastante sucesso.\nEm 1966, veio o Miura, outro sucesso de vendas.', trechos: ['Em 1964, foi produzido o primeiro carro Lamborghini, o modelo 350 GT, que combinava um chassi desenhado por Dallara com um motor V12 concebido por Bizzarrini.'], foto: 'Lamborghini 350 GT', busca: 'Lamborghini 350 GT' },
    { papel: 'hoje', texto: 'A empresa que nasceu de uma fábrica de tratores acabou virando uma fabricante de esportivos de luxo.\n\nNão foi do dia pra noite. Foram décadas de modelos, crises e recomeços.', trechos: ['é uma fabricante italiana de automóveis esportivos de luxo e de alto desempenho, criada originalmente para competir com a Ferrari.'], foto: 'Lamborghini moderno', busca: 'Lamborghini Huracan' },
  ],
  licao: 'O que você já sabe fazer bem pode ser a base do seu próximo negócio.',
  fecho: 'Às vezes, o novo começa **dentro do que já funciona**.',
  legenda: 'Antes dos supercarros, a história da Lamborghini passava longe das pistas. O começo dela estava no campo, e quase ninguém lembra disso.',
};
// As mesmas fotos da amostra que o Pedro viu, achadas pelo nome/descrição do arquivo.
const FOTOS_LAMBORGHINI = [['s1', /ferruccio.*(trattore|tractor)|fotografato tra un trattore/i], ['s2', /22PS|tractor|traktor|tracteur/i], ['s3', /ferruccio|bertone/i], ['s5', /350 ?GT/i], ['s6', /hurac|aventador|revent|concept/i]];
function casarLamborghini(_telas, cands) {
  const usados = new Set(); const m = new Map();
  for (const [tela, re] of FOTOS_LAMBORGHINI) { const i = cands.findIndex((c, k) => !usados.has(k) && re.test(`${c.titulo} ${c.descricao}`)); if (i >= 0) { usados.add(i); m.set(tela, i); } }
  return m;
}
async function criarLamborghini({ deps = {} } = {}) {
  const escrever = async ({ marca, fonte }) => {
    const r = R.normalizar(LAMBORGHINI); const f = R.fiscal(r, { marca, fonteTexto: fonte.texto });
    if (f.motivos.length) throw Object.assign(new Error(`o roteiro fixo não confere mais com o artigo: ${f.motivos.slice(0, 2).join('; ')}`), { code: 'ROTEIRO', status: 422 });
    return { roteiro: r, evidencias: f.evidencias, tentativas: 0 };
  };
  return require('./index').criar({ marca: 'Lamborghini', wiki: 'Lamborghini' }, { deps: { ...deps, escrever, casar: async (t, c) => casarLamborghini(t, c) } });
}

const SEMENTES = [['samsung', 'Samsung', criarSamsung], ['lamborghini', 'Lamborghini', criarLamborghini]];
// Passo do piloto: cria o que ainda falta (até 3 tentativas cada). `est.sementes_marca`: { samsung: { id } | { tentativas } }.
async function passo(est, r, { agora = Date.now(), deps = {}, restante = () => 200000 } = {}) {
  const feito = (est.sementes_marca ||= {}); const out = [];
  for (const [chave, marca, criar] of SEMENTES) {
    const s = feito[chave] || {};
    if (s.id || (s.tentativas || 0) >= 3 || restante() < 90000) continue;
    try {
      const c = await (deps[chave] || criar)({ deps: deps.marcas || {} });
      feito[chave] = { id: c.id, em: new Date(agora).toISOString() };
      est.marcas_hist = [...(est.marcas_hist || []).filter((h) => h.marca !== marca), { marca, em: new Date(agora).toISOString(), conteudo_id: c.id }].slice(-400);
      (r.novos_prontos ||= []).push(`Por trás da marca: ${c.titulo}`);
      out.push(`${marca}: em Aprovar (${c.id})`);
    } catch (e) {
      feito[chave] = { tentativas: (s.tentativas || 0) + 1, erro: String(e.message).slice(0, 200) };
      out.push(`${marca}: falhou (${String(e.message).slice(0, 160)})`);
    }
  }
  if (out.length) { r.sementes_marca = out; if (process.env.VERCEL) console.log(`[marcas] posts pedidos pelo Pedro: ${out.join(' | ')}`); }
  return out;
}

module.exports = { passo, arteSamsung, criarSamsung, criarLamborghini, casarLamborghini, SAMSUNG, LAMBORGHINI };
