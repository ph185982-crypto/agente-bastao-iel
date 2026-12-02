// Motor de curiosidade na produção: plano do dia, peça → "Para aprovar" com o Aprovar liberado, e o passo do piloto.
// node --test backend/lib/curiosidade/producao.test.js
const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const arm = require('../armazem');
const { ACCOUNT } = require('../account');
const M = require('../../../static/contentModel');
const G = require('../../../static/qualityGates');
const Pr = require('./producao');
const Md = require('./midia');

const AGORA = Date.parse('2026-12-03T10:00:00-03:00');
const FONTE = { fato: 'No Brasil, a Kombi foi fabricada sem parar entre 2 de setembro de 1957 e 18 de dezembro de 2013.', trecho: 'foi fabricada ininterruptamente entre 2 de setembro de 1957 e 18 de dezembro de 2013', veiculo: 'Wikipédia', titulo: 'Volkswagen Kombi', url: 'https://pt.wikipedia.org/wiki/Volkswagen_Kombi', texto: 'No Brasil, foi fabricada ininterruptamente entre 2 de setembro de 1957 e 18 de dezembro de 2013. A última Kombi foi produzida às 22h do dia 18 de dezembro de 2013. A Last Edition teve apenas 1.200 unidades.' };

const PECA = {
  n: 1, linha: 'B', nicho: 'carros_motos', nicho_rotulo: 'Carros', headline: 'Todo mundo conhece a Kombi, mas pouca gente sabe disso', molde: 'cena', nota_juri: 9,
  outras_aberturas: [{ texto: 'Em 1957, a primeira Kombi saiu da fábrica', molde: 'ano', nota: 7 }],
  roteiro: { fatos: ['A Kombi foi fabricada no Brasil a partir de 1957.', 'A produção nunca parou até 2013.', 'A última saiu às 22h.'], virada: 'A Last Edition teve 1.200 unidades.', pergunta: 'Quem da sua família teve uma Kombi?' },
  legenda: 'A Kombi foi fabricada no Brasil sem parar entre 2 de setembro de 1957 e 18 de dezembro de 2013. A última saiu às 22h. '.repeat(5) + '\n\nManda para alguém que já andou numa Kombi.\n\nVídeo original: @paginax',
  fonte: FONTE, pauta: { assunto: 'Kombi' },
  origem_midia: { tipo: 'reel_de_terceiro', pagina: '@paginax', permalink: 'https://www.instagram.com/reel/X/', credito: '@paginax' },
  edicao_material: { abertura: { texto: 'Todo mundo conhece a Kombi', s: 2.5 }, corte_s: { ini: 3, fim: 30 }, contexto: 'Fabricada sem parar de 1957 a 2013.', fechamento: { texto: 'Quem teve uma Kombi?', s: 2.5 } },
  video_url: 'https://blob.test/curiosidade/v.mp4', poster_url: 'https://blob.test/curiosidade/v.jpg', duracao_s: 32,
};

test('peça pronta vira conteúdo em "Para aprovar": Reel do Blob, fonte como afirmação conferida e o Aprovar liberado', async () => {
  const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m);
  const id = await Pr.paraFila(PECA);
  const c = (await m.conteudos.obter(ACCOUNT.ig_id, id)).doc;
  assert.strictEqual(c.status, 'em_revisao'); assert.strictEqual(c.formato, 'reels'); assert.strictEqual(c.studio.estado, 'pronto');
  assert.deepStrictEqual([c.motion.engine, c.motion.estado, c.motion.url], ['blob', 'pronto', PECA.video_url]);
  assert.strictEqual(c.motion.hash, M.versaoAtiva(c).hash, 'o publicador exige o hash da versão ativa');
  assert.strictEqual(c.claims[0].estado, 'sustentada');
  assert.deepStrictEqual(G.avaliar(c, { conta: M.ACCOUNT_PIN }).bloqueios.map((b) => `${b.id}: ${b.titulo}`), [], 'nada trava o botão Aprovar');
  assert.strictEqual(c.curiosidade.pagina_origem, 'paginax'); assert.strictEqual(c.ficha.nicho, 'carros_motos');
  // o placar lê nicho, molde e página de origem
  const f = require('../placar').fichaDe(c);
  assert.deepStrictEqual([f.nicho, f.molde_abertura, f.pagina_origem], ['carros_motos', 'cena', 'paginax']);
});

test('plano do dia: 9 peças = 6 recriadas + 3 recicladas; a Linha B respeita o teto de 50% dos últimos 30 dias', () => {
  const p = Pr.planoDoDia(9, { agora: AGORA, dia: '2026-12-03' });
  assert.strictEqual(p.filter((x) => x.linha === 'A').length, 6); assert.strictEqual(p.filter((x) => x.linha === 'B').length, 3);
  assert.ok(p.every((x) => (x.linha === 'A' ? Pr.NICHOS_A : Pr.NICHOS_B).includes(x.nicho)));
  const muitoB = Array.from({ length: 10 }, () => ({ linha: 'B', em: new Date(AGORA - 86400000).toISOString() }));
  assert.strictEqual(Pr.planoDoDia(9, { agora: AGORA, historico: muitoB }).filter((x) => x.linha === 'B').length, 0, 'acima de 50%: hoje só recriado');
  assert.deepStrictEqual(Pr.planoDoDia(0), []);
});

test('passo do piloto: monta o lote do dia e, rodada a rodada, as peças chegam em "Para aprovar" (sem agendar)', { timeout: 120000 }, async () => {
  const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m);
  const img = await sharp({ create: { width: 400, height: 700, channels: 3, background: '#557' } }).jpeg().toBuffer();
  const nichos = ['carros_motos', 'nostalgia', 'engenharia_ciencia', 'marcas', 'mundo_lugares'];
  const itens = Array.from({ length: 40 }, (_, i) => ({ id: `rc_${String(i).padStart(16, '0')}`, rede: 'instagram', tipo: 'reel', video_url: `https://cdn.test/v${i}.mp4`, thumbnail: `https://cdn.test/t${i}.jpg`, legenda: `post ${i}`, conta: { handle: `pag${i}` }, vl: 40 - i, permalink: `https://www.instagram.com/reel/${i}/` }));
  const PAL = 'opala kombi brasilia chevette monza santana corcel maverick variant belina escort puma gurgel dodge galaxie caravan passat parati voyage apollo logus pointer verona tempra premio elba marea palio siena strada ipanema chevy marajo diplomata omega vectra kadett astra'.split(' ');
  let k = 0;
  const roteiro = (extra) => ({
    aberturas: ['Todo mundo conhece a Kombi da fábrica', 'Você já viu essa Kombi azul', 'Se você nasceu entre 1970 e 1980, andou de Kombi', 'Se você cresceu nos anos 80, lembra dessa Kombi', 'Em 1957, a primeira Kombi saiu da fábrica', 'Em 2013, a fábrica da Kombi parou', 'À primeira vista é só uma Kombi azul', 'À primeira vista, essa fábrica parece comum', '1.200 Kombis na última série da fábrica', '22h: a última Kombi saiu da fábrica'].map((t) => ({ texto: `${t} ${extra}` })),
    fatos: ['A Kombi foi fabricada no Brasil a partir de 2 de setembro de 1957, sem parar.', 'A produção seguiu até 18 de dezembro de 2013, sem nenhuma interrupção.', 'A última unidade saiu da fábrica brasileira às 22h daquele mesmo dia.'],
    virada: 'Para a despedida, fizeram a Last Edition com apenas 1.200 unidades numeradas.', pergunta: 'Quem da sua família teve uma Kombi e qual era a cor dela?',
    contexto: 'Fabricada sem parar no Brasil de 1957 a 2013.', fechamento: 'Qual era a cor da Kombi da sua família?',
    legenda_historia: 'A Kombi foi praticamente o carro mais antigo à venda no Brasil. Ela começou a ser fabricada aqui em 2 de setembro de 1957 e a produção seguiu sem parar até 18 de dezembro de 2013. A última unidade saiu da linha às 22h daquele dia e ficou guardada no acervo da montadora. Para a despedida, a Volkswagen fez a série Last Edition, com 1.200 unidades. Escola, feira, mudança, frete, viagem de família: quase todo brasileiro tem uma história dentro de uma Kombi, e muita gente ainda guarda foto ao lado de uma. Ela levou criança para a escola, carregou mercadoria na feira e virou casa de viagem.',
    chamada: 'Manda para alguém que já andou numa Kombi.',
  });
  const deps = {
    coletar: { listar: async () => ({ itens }) }, paginas: [],
    baixar: async () => img, put: async (p) => ({ url: `https://blob.test/${p}` }),
    midia: {
      quadros: async () => ({ duracao: 40, tem_audio: true, quadros: [{ jpg: img }, { jpg: img }] }),
      transcrever: async () => ({ texto: 'essa Kombi azul saiu da fábrica', segmentos: [], duracao: 40 }),
      ler: async ({ legenda }) => { const i = Number(String(legenda).replace(/\D/g, '')) || 0; return { provedor: 'gemini', leitura: Md.normalizarLeitura({ descricao: 'Kombi azul saindo da fábrica', nicho: nichos[i % 5], sinais: {}, marca_dagua: { tem: false }, idioma: 'pt', depende_fala: false, pauta: { assunto: `Kombi ${i}`, fato_central: FONTE.fato, consulta: 'Kombi' } }) }; },
    },
    fonte: { conferirPauta: async () => ({ ok: true, fonte: FONTE, tentativas: [] }) },
    acervo: { buscarAcervo: async () => ({ imagens: [{ dados: img, meta: { banco: 'Wikimedia Commons', titulo: 'File:Kombi.jpg', origem: 'https://commons.wikimedia.org/wiki/File:Kombi.jpg', autor: 'Fulano', licenca: 'CC BY 4.0' } }, { dados: img, meta: { banco: 'Wikimedia Commons', titulo: 'File:Kombi2.jpg', origem: 'https://commons.wikimedia.org/wiki/File:Kombi2.jpg', autor: 'Ciclano', licenca: 'Public domain' } }], erros: [] }) },
    roteiroDeps: { pedirJson: async (o) => (o.etapa === 'juri_curiosidade' ? { dados: { notas: [] } } : { dados: roteiro(`${PAL[(k += 1) * 3 % PAL.length]} ${PAL[(k * 3 + 1) % PAL.length]} ${PAL[(k * 3 + 2) % PAL.length]}`) }) },
    pedirJson: async () => ({ dados: {} }),
    render: { renderA: async () => ({ mp4: Buffer.from('a'), duracao_s: 32, poster: img }), renderB: async ({ ini, fim }) => ({ mp4: Buffer.from('b'), duracao_s: 2.5 + (fim - ini) + 2.5, poster: img }) },
  };
  const cfg = { mix: { curiosidade: 3 } }; const est = { criados: [] }; const dia = '2026-12-03';
  const r0 = { avisos: [] };
  await Pr.passo(cfg, est, r0, { agora: AGORA, dia, deps, restante: () => 200000 });
  assert.strictEqual(r0.curiosidade.vagas, 3, 'lote do dia montado');
  for (let i = 0; i < 80 && est.criados.length < 3; i++) await Pr.passo(cfg, est, { avisos: [] }, { agora: AGORA, dia, deps, restante: () => 200000 });
  assert.strictEqual(est.criados.length, 3, JSON.stringify((await m.radar.obter(ACCOUNT.ig_id, 'curiosidade_amostra', `pd_${dia}`)).doc.vagas.map((v) => [v.estado, v.motivos.at(-1)])));
  assert.ok(est.criados.every((x) => x.linha === 'curiosidade'));
  assert.strictEqual((await m.conteudos.listar(ACCOUNT.ig_id)).length, 3);
  const docs = await Promise.all(est.criados.map(async (x) => (await m.conteudos.obter(ACCOUNT.ig_id, x.id)).doc));
  for (const c of docs) {
    assert.strictEqual(c.status, 'em_revisao'); assert.ok(!c.agenda?.publicar_em, 'não agenda sozinho');
    assert.deepStrictEqual(G.avaliar(c, { conta: M.ACCOUNT_PIN }).bloqueios.map((b) => b.id), []);
  }
  // pouco tempo na rodada: não começa etapa nova
  const est2 = { criados: [] }; await Pr.passo(cfg, est2, { avisos: [] }, { agora: AGORA, dia: '2026-12-04', deps, restante: () => 60000 });
  assert.strictEqual(est2.criados.length, 0);
});
