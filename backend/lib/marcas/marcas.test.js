// "Por trás da marca" no padrão do Pedro: banco, roteiro conferido, fotos e o carrossel aprovável.
// node --test backend/lib/marcas/marcas.test.js
const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const arm = require('../armazem');
const Banco = require('./banco');
const R = require('./roteiro');
const F = require('./fotos');
const Mc = require('./index');

const FONTE = { titulo: 'Samsung', url: 'https://pt.wikipedia.org/wiki/Samsung', veiculo: 'Wikipédia', texto: `A Samsung é um conglomerado sul-coreano. ${'Texto de abertura do artigo. '.repeat(120)}\n\n== História ==\nA Samsung foi fundada por Lee Byung-chul em 1938 como uma empresa comercial em Daegu, na Coreia. A pequena empresa vendia peixe seco, mantimentos e macarrão produzidos na região. Nas três décadas seguintes o grupo se diversificou em áreas como processamento de alimentos, têxteis, seguros e comércio varejista. A Samsung entrou na indústria eletrônica em 1969, com a criação da Samsung Electronics. Em 1970 a empresa começou a produzir televisores em preto e branco para o mercado. Hoje o grupo atua em eletrônicos, semicondutores, chips de memória e tecnologia de ponta em dezenas de países.\n\n== Produtos ==\nLista de produtos.` };
const ROTEIRO = () => ({
  capa: 'A **Samsung já vendeu peixe seco** antes de fabricar celular.', capa_trechos: ['A pequena empresa vendia peixe seco, mantimentos e macarrão produzidos na região.'], capa_foto: 'a primeira loja', capa_busca: 'Korea market 1930s', fundador: 'Lee Byung-chul',
  telas: [
    { papel: 'origem', texto: '**A Samsung começou em 1938**, na Coreia.\n\nE não tinha nada de tecnologia naquela época.\n\nEra um pequeno negócio que vendia mantimentos, peixe seco e macarrão.', trechos: ['A Samsung foi fundada por Lee Byung-chul em 1938 como uma empresa comercial em Daegu, na Coreia.'], foto: 'mercado antigo', busca: 'Daegu market' },
    { papel: 'fundador', texto: 'Quem começou tudo foi Lee **Byung-chul.**\nEle abriu uma empresa comercial em Daegu.\nVendia o que a região produzia e buscava um negócio que pudesse crescer.', trechos: ['A Samsung foi fundada por Lee Byung-chul em 1938 como uma empresa comercial em Daegu, na Coreia.'], foto: 'o fundador', busca: 'Lee Byung-chul' },
    { papel: 'virada', texto: 'Mas a Samsung não ficou vendendo alimentos.\n\nNas décadas seguintes, entrou em outros negócios, como têxteis, seguros e comércio.\n\nEla foi mudando conforme surgiam novas oportunidades.', trechos: ['Nas três décadas seguintes o grupo se diversificou em áreas como processamento de alimentos, têxteis, seguros e comércio varejista.'] },
    { papel: 'marco', texto: '**Em 1969, nasceu a Samsung Electronics.**\nEm 1970, a empresa começou a produzir televisores em preto e branco.\nA marca que hoje faz celulares entrava no mundo da tecnologia.', trechos: ['A Samsung entrou na indústria eletrônica em 1969, com a criação da Samsung Electronics.'], foto: 'fábrica de TV', busca: 'Samsung television factory' },
    { papel: 'hoje', texto: 'A empresa que começou vendendo alimentos acabou entrando em eletrônicos, semicondutores e chips.\n\nNão foi do dia pra noite. Foram décadas de mudanças e decisões.', trechos: ['Hoje o grupo atua em eletrônicos, semicondutores, chips de memória e tecnologia de ponta em dezenas de países.'], foto: 'fábrica de chips', busca: 'Samsung semiconductor' },
  ],
  licao: 'Seu negócio não precisa ser pra sempre aquilo que ele foi no começo.', fecho: 'Às vezes, crescer significa **enxergar novas possibilidades**.',
  legenda: 'Quase ninguém imagina como essa história começou. O caminho até os celulares passou por muita coisa antes.',
});
const foto = (cor) => sharp({ create: { width: 1200, height: 800, channels: 3, background: cor } }).jpeg().toBuffer();
const cand = (titulo, fonte = 'artigo', extra = {}) => ({ titulo, fonte, url: `https://upload.wikimedia.org/${encodeURIComponent(titulo)}`, largura: 1200, altura: 800, descricao: titulo, data: '', autor: 'Fulano de Tal', licenca: 'CC BY-SA 4.0', exige: 'crédito + compartilha igual (CC BY-SA)', origem: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(titulo)}`, ...extra });

test('banco: a próxima marca pula as que saíram em 120 dias; a que falhou volta depois de 14', () => {
  const agora = Date.parse('2026-12-04T12:00:00Z'); const dia = 86400000;
  assert.ok(Banco.MARCAS.length >= 90); assert.strictEqual(new Set(Banco.MARCAS.map((m) => Banco.chave(m.marca))).size, Banco.MARCAS.length, 'sem marca repetida');
  const [m1, m2, m3] = Banco.MARCAS;
  assert.strictEqual(Banco.proxima([], { agora }).marca, m1.marca);
  assert.strictEqual(Banco.proxima([{ marca: m1.marca, em: new Date(agora - 30 * dia).toISOString() }, { marca: m2.marca, em: new Date(agora - 5 * dia).toISOString(), falhou: true }], { agora }).marca, m3.marca);
  assert.strictEqual(Banco.proxima([{ marca: m1.marca, em: new Date(agora - 130 * dia).toISOString() }], { agora }).marca, m1.marca, 'passados 120 dias, volta');
  assert.strictEqual(Banco.proxima([{ marca: m1.marca, em: new Date(agora - 20 * dia).toISOString(), falhou: true }], { agora }).marca, m1.marca, 'falha de 20 dias atrás não segura');
  assert.strictEqual(Banco.proxima([{ marca: m1.marca, em: new Date(agora - 3 * dia).toISOString(), falhou: true, motivo: 'o roteiro foi reprovado 3 vezes: número' }], { agora }).marca, m1.marca, 'roteiro reprovado: a marca volta em 2 dias');
  assert.strictEqual(Banco.proxima([{ marca: m1.marca, em: new Date(agora - 1 * dia).toISOString(), falhou: true, motivo: 'o roteiro foi reprovado 3 vezes: número' }], { agora }).marca, m2.marca);
});

test('roteiro: o modelo do Pedro passa; ano trocado, trecho inventado, pedido de seguir e capa sem a marca são reprovados', () => {
  const ok = R.fiscal(R.normalizar(ROTEIRO()), { marca: 'Samsung', fonteTexto: FONTE.texto });
  assert.deepStrictEqual(ok.motivos, []);
  assert.deepStrictEqual(Object.keys(ok.evidencias).sort(), ['capa', 'fundador', 'hoje', 'marco', 'origem', 'virada']);
  assert.match(R.normalizar(ROTEIRO()).telas[0].texto, /^Pois é\. \*\*A Samsung/, 'o "Pois é." do modelo entra pelo código');
  const com = (f) => { const d = ROTEIRO(); f(d); return R.fiscal(R.normalizar(d), { marca: 'Samsung', fonteTexto: FONTE.texto }).motivos.join(' | '); };
  assert.match(com((d) => { d.telas[0].texto = d.telas[0].texto.replace('1938', '1948'); }), /número que não está na fonte: 1948 \(não calcule/, 'ano tem de ser exato');
  assert.match(com((d) => { d.telas[2].trechos = ['A empresa sempre sonhou em dominar o mundo.']; d.telas[2].texto = 'Mas o dono sonhava em dominar o mundo desde criança, dizem os amigos da família dele naquela época distante.'; }), /"virada" não tem uma frase da FONTE/);
  assert.match(com((d) => { d.fecho = 'Siga para ver **mais histórias** assim.'; }), /não peça para seguir/);
  assert.match(com((d) => { d.capa = 'Ela **já vendeu peixe seco** antes de fabricar celular no mundo.'; }), /nome da marca/);
  assert.match(com((d) => { d.telas.pop(); }), /nesta ordem/);
  assert.doesNotMatch(com((d) => { d.telas.splice(1, 1); }), /nesta ordem/, 'sem fundador na fonte: 6 telas valem');
  assert.doesNotMatch(com((d) => { d.telas[4].trechos = []; d.telas[4].texto = 'A empresa que começou vendendo alimentos virou uma gigante da tecnologia.\n\nNão foi do dia pra noite. Foram décadas de mudanças e decisões.'; }), /"hoje" não tem/, 'tela-resumo sem número passa');
  assert.match(com((d) => { d.telas[4].trechos = []; d.telas[4].texto = 'A empresa que começou vendendo alimentos hoje atua em 74 países.\n\nNão foi do dia pra noite. Foram décadas de mudanças e decisões.'; }), /"hoje" não tem|número que não está/, 'com número, continua precisando da fonte');
  assert.match(com((d) => { d.capa = 'A **icônica Samsung já vendeu peixe seco** antes de fabricar celular.'; }), /propaganda/);
  const telas = R.telasDe(R.normalizar(ROTEIRO()), 'Samsung');
  assert.strictEqual(telas.length, 7);
  assert.strictEqual(telas[6].texto, `A história da Samsung deixa uma coisa pra gente pensar:\nSeu negócio não precisa ser pra sempre aquilo que ele foi no começo.\n\nÀs vezes, crescer significa **enxergar novas possibilidades**.\n${R.CTA}`);
  assert.deepStrictEqual(telas.filter((t) => t.quer_foto).map((t) => t.id), ['s1', 's2', 's3', 's5', 's6'], 'fotos nas mesmas telas do modelo');
  assert.match(R.recortarFonte(FONTE.texto), /== História ==/); assert.doesNotMatch(R.recortarFonte(FONTE.texto), /Lista de produtos/);
});

test('roteiro: reescreve com os motivos da reprovação e desiste na 3ª', async () => {
  const pedidos = [];
  const ruim = ROTEIRO(); ruim.telas[3].texto = ruim.telas[3].texto.replace('1969', '1979');
  const r = await R.escrever({ marca: 'Samsung', fonte: FONTE }, { pedir: async (o) => { pedidos.push(o.usuario); return { dados: pedidos.length === 1 ? ruim : ROTEIRO() }; } });
  assert.strictEqual(r.tentativas, 2); assert.match(pedidos[1], /REPROVADA[\s\S]*1979/); assert.doesNotMatch(pedidos[0], /Lista de produtos/, 'a IA recebe só abertura e história');
  await assert.rejects(R.escrever({ marca: 'Samsung', fonte: FONTE }, { pedir: async () => ({ dados: ruim }) }), (e) => e.code === 'ROTEIRO' && /reprovado 3 vezes/.test(e.message));
});

test('fotos: logo, mapa, SVG, arquivo pequeno e licença fechada ficam fora; a IA casa pelo texto e nunca repete', async () => {
  const it = (title, lic, w = 1200, h = 800) => ({ title, imageinfo: [{ width: w, height: h, thumburl: 'https://upload.wikimedia.org/x.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:x', extmetadata: { LicenseShortName: { value: lic }, Artist: { value: '<a href="#">Fulano</a>' }, ImageDescription: { value: 'Loja <b>antiga</b>' } } }] });
  assert.strictEqual(F.candidata(it('File:Samsung logo.jpg', 'Public domain'), 'artigo'), null);
  assert.strictEqual(F.candidata(it('File:Mapa da Coreia.png', 'CC0'), 'artigo'), null);
  assert.strictEqual(F.candidata(it('File:Loja.svg', 'CC0'), 'artigo'), null);
  assert.strictEqual(F.candidata(it('File:Loja.jpg', 'CC BY-NC 2.0'), 'artigo'), null);
  assert.strictEqual(F.candidata(it('File:Loja.jpg', 'Fair use'), 'artigo'), null);
  assert.strictEqual(F.candidata(it('File:Loja.jpg', 'CC0', 400, 300), 'artigo'), null);
  const c = F.candidata(it('File:Loja de 1938.jpg', 'CC BY-SA 4.0'), 'artigo');
  assert.strictEqual(c.autor, 'Fulano'); assert.strictEqual(c.descricao, 'Loja antiga'); assert.match(c.exige, /compartilha igual/);
  const telas = R.telasDe(R.normalizar(ROTEIRO()), 'Samsung');
  const cands = [cand('Fábrica de TV'), cand('Lee Byung-chul', 'fundador'), cand('Mercado de Daegu'), cand('Loja')];
  const m = await F.casar(telas, cands, { pedir: async () => ({ dados: { escolhas: [{ tela: 's1', foto: 2 }, { tela: 's2', foto: 2 }, { tela: 's3', foto: 1 }, { tela: 's5', foto: 0 }, { tela: 's6', foto: null }, { tela: 's4', foto: 3 }, { tela: 's5', foto: 9 }] } }) });
  assert.deepStrictEqual([...m], [['s1', 2], ['s3', 1], ['s5', 0]], 'repetida, tela sem foto no modelo e índice inválido saem');
  const sem = await F.casar(telas, cands, { pedir: async () => { throw new Error('sem IA'); } });
  assert.strictEqual(sem.get('s3'), 1, 'sem IA: a tela do fundador pega a foto do artigo do fundador'); assert.strictEqual(new Set(sem.values()).size, sem.size);
});

test('ponta a ponta: o carrossel fica em "Para aprovar" com 7 telas no padrão do Pedro e SEM bloqueio', async () => {
  const a = Object.assign(arm.memoria(), { duravel: true }); arm._definir(a);
  const G = require('../../../static/qualityGates'); const Mo = require('../../../static/contentModel'); const conta = require('../account').ACCOUNT.ig_id;
  const cands = [cand('Mercado de Daegu 1938'), cand('Lee Byung-chul', 'fundador', { licenca: 'Public domain', exige: 'nenhuma' }), cand('Linha de TV 1970'), cand('Sala limpa')];
  const deps = { artigo: async () => FONTE, pedir: async (o) => (o.etapa === 'marca_fotos' ? { dados: { escolhas: [{ tela: 's1', foto: 0 }, { tela: 's3', foto: 1 }, { tela: 's5', foto: 2 }, { tela: 's6', foto: 3 }] } } : { dados: ROTEIRO() }), candidatas: async () => ({ candidatas: cands, erros: [] }), baixar: async () => foto('#777777') };
  const r = await Mc.criar({ marca: 'Samsung', wiki: 'Samsung' }, { deps });
  assert.strictEqual(r.slides, 7); assert.strictEqual(r.fotos, 4); assert.deepStrictEqual(r.avisos, []);
  const c = (await a.conteudos.obter(conta, r.id)).doc;
  assert.strictEqual(c.status, 'em_revisao'); assert.strictEqual(c.formato_visual, 'historia');
  const v = Mo.versaoAtiva(c);
  assert.deepStrictEqual(v.slides.map((s) => s.dados.pos), ['capa', 'texto', 'foto_texto', 'texto', 'foto_texto', 'texto_foto', 'texto'], 'tela sem foto escolhida (s2) vira só texto');
  assert.ok(v.slides.every((s) => s.layout === 'historia'));
  assert.match(v.slides[6].texto, /Siga o perfil para conhecer as histórias que existem por trás das grandes marcas\.$/);
  assert.match(v.legenda, /Fonte: Wikipédia\.\nFotos: Fulano de Tal \(CC BY-SA 4\.0\), via Wikimedia Commons\./);
  assert.ok(c.imagens.every((i) => i.origem && i.licenca)); assert.strictEqual(c.imagens.length, 4);
  assert.strictEqual(c.claims.length, 6); assert.ok(c.claims.every((k) => k.estado === 'sustentada'), JSON.stringify(c.claims.map((k) => [k.id, k.estado, k.motivo_estado])));
  assert.deepStrictEqual(G.avaliar(c, { conta: Mo.ACCOUNT_PIN }).bloqueios.map((b) => `${b.id}: ${b.detalhe || b.titulo}`), []);
  assert.strictEqual(c.arte.renders.length, 7); assert.ok(c.arte.renders.every((x) => x.metrics.cabe !== false));
  // tela longa demais para dividir com a foto: perde a foto e vira só texto (a marca não é descartada)
  const longo = ROTEIRO(); longo.telas[1].texto = 'Quem começou tudo foi Lee **Byung-chul.**\nEle abriu uma empresa comercial em Daegu, na Coreia, e vendia o que a região produzia: peixe seco, mantimentos e macarrão.\nNas décadas seguintes, o grupo entrou em processamento de alimentos, têxteis, seguros e comércio varejista, e foi mudando sempre que surgia uma oportunidade nova de negócio para crescer mais.\n\nEle queria crescer.'; // 59 palavras: passa no fiscal (até 60), não cabe com foto
  const rl = await Mc.criar({ marca: 'Samsung', wiki: 'Samsung' }, { deps: { ...deps, pedir: async (o) => (o.etapa === 'marca_fotos' ? { dados: { escolhas: [{ tela: 's1', foto: 0 }, { tela: 's3', foto: 1 }, { tela: 's5', foto: 2 }, { tela: 's6', foto: 3 }] } } : { dados: longo }) } });
  const vl = Mo.versaoAtiva((await a.conteudos.obter(conta, rl.id)).doc);
  assert.strictEqual(vl.slides[2].dados.pos, 'texto'); assert.ok(!vl.slides[2].imagem_id); assert.strictEqual(rl.fotos, 3);
  // poucas fotos e capa sem foto: a marca não rende e nada é criado
  const antes = (await a.conteudos.listar(conta)).length;
  await assert.rejects(Mc.criar({ marca: 'Samsung', wiki: 'Samsung' }, { deps: { ...deps, candidatas: async () => ({ candidatas: cands.slice(0, 1), erros: [] }), casar: async () => new Map([['s1', 0]]) } }), (e) => e.code === 'FOTOS' && /só 1 foto/.test(e.message));
  await assert.rejects(Mc.criar({ marca: 'Samsung', wiki: 'Samsung' }, { deps: { ...deps, casar: async () => new Map([['s3', 1], ['s5', 2], ['s6', 3]]) } }), (e) => e.code === 'FOTOS' && /sem foto de capa/.test(e.message));
  assert.strictEqual((await a.conteudos.listar(conta)).length, antes);
});

test('passo do piloto: uma marca por rodada até a meta; marca que não rende fica de fora, erro passageiro só espera', async () => {
  const cfg = { mix: { historia: 2 } }; const est = { criados: [] }; const dia = '2026-12-04'; let agora = Date.parse('2026-12-04T13:00:00Z');
  const feitas = []; let modo = 'ok';
  const deps = { criarMarca: async (m) => { feitas.push(m.marca); if (modo === 'fotos') throw Object.assign(new Error('sem foto de capa'), { code: 'FOTOS' }); if (modo === 'ia') throw Object.assign(new Error('IA sem cota'), { code: 'SEM_IA' }); return { id: `c_${m.marca}`, titulo: `A ${m.marca} começou assim`, fotos: 4 }; } };
  const roda = async () => { const r = { avisos: [] }; await Mc.passo(cfg, est, r, { agora, dia, deps, restante: () => 200000 }); return r; };
  const [m1, m2, m3, m4] = require('./banco').MARCAS.map((m) => m.marca);
  assert.strictEqual((await roda()).marcas.criada, m1);
  assert.strictEqual(est.criados[0].linha, 'historia');
  modo = 'fotos'; const rf = await roda(); assert.strictEqual(rf.marcas.falhou, m2); assert.strictEqual(rf.marcas.passageiro, false);
  assert.match((await roda()).marcas.parado, /espera até/);
  agora += 4 * 60000; modo = 'ia'; const ri = await roda(); assert.strictEqual(ri.marcas.falhou, m3); assert.strictEqual(ri.marcas.passageiro, true);
  agora += 21 * 60000; modo = 'ok'; assert.strictEqual((await roda()).marcas.criada, m3, 'erro passageiro não queima a marca');
  assert.match((await roda()).marcas.parado, /meta do dia feita \(2\)/);
  assert.deepStrictEqual(feitas, [m1, m2, m3, m3]); assert.ok(!feitas.includes(m4));
  assert.strictEqual((await Mc.passo({ mix: { historia: 0 } }, est, {}, { agora, dia, deps })), null);
  const r2 = { avisos: [] }; await Mc.passo(cfg, { criados: [] }, r2, { agora, dia, deps, restante: () => 90000 }); assert.match(r2.marcas.parado, /sem tempo/);
});

test('posts pedidos pelo Pedro: o modelo da Samsung entra com as 7 artes dele inteiras e a Lamborghini com o roteiro fixo; os dois aprováveis e criados uma vez', async () => {
  const a = Object.assign(arm.memoria(), { duravel: true }); arm._definir(a);
  const G = require('../../../static/qualityGates'); const Mo = require('../../../static/contentModel'); const conta = require('../account').ACCOUNT.ig_id;
  const Se = require('./sementes');
  const artigoLambo = { titulo: 'Lamborghini', url: 'https://pt.wikipedia.org/wiki/Lamborghini', veiculo: 'Wikipédia', texto: `A Automobili Lamborghini é uma fabricante italiana de automóveis esportivos de luxo e de alto desempenho, criada originalmente para competir com a Ferrari. ${'Abertura. '.repeat(300)}\n\n== História ==\nFundada em 1963 por Ferruccio Lamborghini (1916–1993) como uma filial da sua bem-sucedida fábrica de tratores Lamborghini Trattori, que produzia tratores com motores de tanques da Segunda Guerra Mundial. Instalou-se em Sant’Agata Bolognese e contratou uma série de engenheiros de renome para construir os seus carros, como foi o caso de Giotto Bizzarrini (responsável pela criação da Ferrari 250 GTO), Giampaolo Dallara e Paolo Stanzani.\n\nEm 1964, foi produzido o primeiro carro Lamborghini, o modelo 350 GT, que combinava um chassi desenhado por Dallara com um motor V12 concebido por Bizzarrini. Ainda em 1966, foi lançado o mítico Lamborghini Miura. No entanto, a empresa estava há muito tempo em dificuldades financeiras e em 1981 tinha sido vendida aos irmãos Mimram, que revitalizaram a marca.` };
  const cands = [cand('Lamborghini Reventón'), cand('Ferruccio lamborghini', 'artigo', { descricao: "anni '70 Ferruccio Lamborghini fotografato tra un trattore e una vettura" }), cand('1968ish Bertone Lamborghini', 'fundador'), cand('Lamborghini 22PS 1951', 'fundador'), cand('Lamborghini 350 GT - Concorso', 'busca')];
  const deps = { marcas: { artigo: async () => artigoLambo, candidatas: async () => ({ candidatas: cands, erros: [] }), baixar: async () => foto('#556677') } };
  const est = {}; const r = { avisos: [] };
  const out = await Se.passo(est, r, { deps });
  assert.strictEqual(out.length, 2); assert.ok(out.every((x) => /em Aprovar/.test(x)), out.join(' | '));
  const sam = (await a.conteudos.obter(conta, est.sementes_marca.samsung.id)).doc; const lam = (await a.conteudos.obter(conta, est.sementes_marca.lamborghini.id)).doc;
  for (const c of [sam, lam]) { assert.strictEqual(c.status, 'em_revisao'); assert.deepStrictEqual(G.avaliar(c, { conta: Mo.ACCOUNT_PIN }).bloqueios.map((b) => `${b.id}: ${b.detalhe || b.titulo}`), []); assert.strictEqual(Mo.versaoAtiva(c).slides.length, 7); }
  assert.ok(Mo.versaoAtiva(sam).slides.every((s) => s.layout === 'foto_inteira' && s.imagem_id), 'as artes do Pedro vão inteiras');
  const d = (await a.arquivos.obter(conta, `img:${Mo.versaoAtiva(sam).slides[0].imagem_id}`)).dados; const meta = await sharp(Buffer.from(d)).metadata();
  assert.deepStrictEqual([meta.width, meta.height], [1080, 1350]);
  assert.match(Mo.versaoAtiva(lam).slides[0].texto, /Lamborghini nasceu de uma fábrica de tratores/); assert.strictEqual(lam.imagens.length, 5);
  assert.deepStrictEqual(est.marcas_hist.map((h) => h.marca), ['Samsung', 'Lamborghini'], 'as duas marcas não se repetem no motor');
  // segunda rodada: nada novo
  const antes = (await a.conteudos.listar(conta)).length;
  assert.deepStrictEqual(await Se.passo(est, { avisos: [] }, { deps }), []);
  assert.strictEqual((await a.conteudos.listar(conta)).length, antes);
  // falha: tenta até 3 vezes e para
  const est2 = {}; for (let i = 0; i < 5; i++) await Se.passo(est2, { avisos: [] }, { deps: { samsung: async () => { throw new Error('x'); }, lamborghini: async () => ({ id: 'c_l', titulo: 'L' }) } });
  assert.strictEqual(est2.sementes_marca.samsung.tentativas, 3); assert.strictEqual(est2.sementes_marca.lamborghini.id, 'c_l');
});
