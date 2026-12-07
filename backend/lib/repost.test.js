// Repost com headline: motor de headline (regras do MrBeast + eliminação por código), arte do topo e criação do post.
// node --test backend/lib/repost.test.js
const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const Hd = require('./headlineRepost');
const arm = require('./armazem');

const ITEM = { tipo: 'reel', legenda: 'Ele vendia picolé na praia e hoje tem 40 lojas. A história do seu Zé é inacreditável', tema: 'vendedor de picolé vira dono de rede' };

test('headline: elimina longa, clichê, política, palavra difícil e o que os portões de aprovação barrariam; a 1ª boa vence', async () => {
  const { boas, motivos } = Hd.eliminar(['Você não vai acreditar no que ele fez', 'Ele vendia picolé e o presidente Lula ajudou', 'O mindset que transformou a vida do vendedor', 'Ele vendia picolé e hoje fatura 900 mil', 'Ele vendia picolé na praia e hoje tem 40 lojas e muito mais coisa boa', 'Ele vendia picolé. Hoje tem 40 lojas.', 'Ele errou 3 vezes antes de abrir a loja', 'O que ele fez com o primeiro lucro?'], { legenda: ITEM.legenda });
  assert.deepStrictEqual(boas, ['Ele errou 3 vezes antes de abrir a loja', 'O que ele fez com o primeiro lucro?'], 'número grande (40, 900 mil) trava o Aprovar sem fonte: sai; número pequeno fica');
  assert.ok(motivos.some((m) => /clichê/.test(m))); assert.ok(motivos.some((m) => /política/.test(m))); assert.ok(motivos.some((m) => /difícil/.test(m)));
  assert.ok(motivos.some((m) => /aprovação \(Número/.test(m))); assert.ok(motivos.some((m) => /mais de 10/.test(m)));
  let pedido;
  const r = await Hd.gerar(ITEM, { deps: { dna: null, pedirJson: async (o) => { pedido = o; return { dados: { headlines: ['Incrível o que ele fez', 'Ele vendia picolé. Hoje tem 40 lojas.', 'Do isopor na praia ao próprio negócio'], legenda: 'Começou com um isopor. Você teria coragem?', cta: 'pra ver a próxima virada' }, llm: { provider: 'groq' } }; } } });
  assert.strictEqual(pedido.pago, 'nunca'); assert.match(pedido.sistema, /MrBeast/); assert.match(pedido.sistema, /no máximo 10 palavras/); assert.match(pedido.sistema, /só até 12/);
  assert.strictEqual(r.headline, 'Do isopor na praia ao próprio negócio'); assert.match(r.legenda, /Segue o @pedro_destrava pra ver a próxima virada\./);
  // legenda da IA com dinheiro, citação e "segundo Fulano" que não estão no post: sai, fica headline + chamada
  const r2 = await Hd.gerar(ITEM, { deps: { dna: null, pedirJson: async () => ({ dados: { headlines: ['Do isopor na praia ao próprio negócio'], legenda: 'Ele faturou R$ 5 mil no primeiro mês. Segundo Joaquim Barbosa foi "o melhor negócio do mundo inteiro".', cta: 'ganhar R$ 100 por dia' } }) } });
  assert.strictEqual(r2.legenda, 'Do isopor na praia ao próprio negócio\n\nSegue o @pedro_destrava pra ver o próximo.');
  assert.ok(Hd.textoAprovavel({ headline: r2.headline, legenda: r2.legenda }).ok);
});

test('headline: sem IA, sai da legenda original só se passar nos portões; sem legenda nem IA, não há headline', async () => {
  const semIa = { dna: null, pedirJson: async () => { throw new Error('cota'); } };
  const r = await Hd.gerar({ tipo: 'reel', legenda: 'Ele vendia picolé na praia e virou dono de rede. Veja a história' }, { deps: semIa });
  assert.strictEqual(r.headline, 'Ele vendia picolé na praia e virou dono de rede'); assert.strictEqual(r.sem_ia, true);
  assert.strictEqual(await Hd.gerar(ITEM, { deps: semIa }), null, '"hoje tem 40 lojas" travaria o Aprovar: sem headline, o item é barrado');
  assert.strictEqual(await Hd.gerar({ legenda: '' }, { deps: { dna: null, pedirJson: async () => ({ dados: {} }) } }), null);
});

test('arte: topo com o Pedro e a headline, imagem original inteira embaixo; preto e branco; continuação só com a imagem', async () => {
  const A = require('./arte');
  const img = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: '#3a7bd5' } }).jpeg().toBuffer();
  for (const fundo of ['preto', 'branco']) {
    const r = await A.renderizarSlide({ id: 's1', layout: 'repost', tema_visual: 'repost', texto: 'Ele vendia picolé. Hoje tem 40 lojas.', dados: { fundo } }, { imagem: img });
    const m = await sharp(r.png).metadata(); assert.strictEqual(m.width, 1080); assert.strictEqual(m.height, 1350);
    assert.ok(r.metrics.elementos.includes('perfil_pedro') && r.metrics.elementos.includes('post_original_inteiro')); assert.notStrictEqual(r.metrics.cabe, false);
    const px = await sharp(r.png).extract({ left: 1000, top: 20, width: 10, height: 10 }).raw().toBuffer();
    assert.ok(fundo === 'preto' ? px[0] < 20 : px[0] > 235, `fundo ${fundo}`);
  }
  const c = await A.renderizarSlide({ id: 's2', layout: 'repost', tema_visual: 'repost', texto: '', dados: { fundo: 'preto', continuacao: true } }, { imagem: img });
  assert.ok(!c.metrics.elementos.includes('headline'));
});

test('criarRepost: guarda as imagens, monta as telas, legenda e fonte do post original, e cai em "Para aprovar"', async () => {
  const a = Object.assign(arm.memoria(), { duravel: true }); arm._definir(a);
  const F = require('./formatosCarrossel');
  const img = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#e74c3c' } }).jpeg().toBuffer();
  const r = await F.criarRepost({ imagens: [img, img], headline: 'Ele vendia picolé. Hoje tem 40 lojas.', legenda: 'Começou com um isopor.\n\nSegue o @pedro_destrava pra ver mais.', fundo: 'branco', origem: { permalink: 'https://www.instagram.com/p/X1/', handle: 'pagina', legenda: ITEM.legenda, item_id: 'rc_1' } });
  assert.strictEqual(r.slides, 2); assert.strictEqual(r.formato, 'repost');
  const c = (await a.conteudos.obter(require('./account').ACCOUNT.ig_id, r.id)).doc;
  assert.strictEqual(c.status, 'em_revisao'); assert.strictEqual(c.repost.fundo, 'branco'); assert.strictEqual(c.imagens.length, 2); assert.ok(c.imagens.every((i) => i.origem));
  const v = require('../../static/contentModel').versaoAtiva(c);
  assert.strictEqual(v.slides[0].texto, 'Ele vendia picolé. Hoje tem 40 lojas.'); assert.strictEqual(v.slides[1].dados.continuacao, true);
  assert.match(c.fonte_principal.texto, /40 lojas/);
  // A headline "40 lojas" travaria o Aprovar (número sem fonte): é exatamente o que o motor agora elimina antes.
  const G = require('../../static/qualityGates'); const Mo = require('../../static/contentModel');
  assert.ok(G.avaliar(c, { conta: Mo.ACCOUNT_PIN }).bloqueios.some((b) => b.id === 'numero_sem_afirmacao'));
  await assert.rejects(F.criarRepost({ imagens: [], headline: 'Uma headline qualquer aqui' }), /não tem imagem/);
});

test('ponta a ponta: o que o motor gera cai em "Para aprovar" SEM bloqueio (imagem e Reel), então o Aprovar fica liberado', async () => {
  const a = Object.assign(arm.memoria(), { duravel: true }); arm._definir(a);
  const G = require('../../static/qualityGates'); const Mo = require('../../static/contentModel'); const conta = require('./account').ACCOUNT.ig_id;
  const ia = { dna: null, pedirJson: async () => ({ dados: { headlines: ['Ele vendia picolé. Hoje tem 40 lojas.', 'Do isopor na praia ao próprio negócio'], legenda: 'Começou com um isopor. Você teria coragem?', cta: 'ver a próxima virada' } }) };
  const h = await Hd.gerar(ITEM, { deps: ia });
  const legenda = `${h.legenda}\n\nCréditos: @pagina`;
  // imagem
  const img = await sharp({ create: { width: 900, height: 900, channels: 3, background: '#e74c3c' } }).jpeg().toBuffer();
  const r = await require('./formatosCarrossel').criarRepost({ imagens: [img], headline: h.headline, legenda, origem: { permalink: 'https://www.instagram.com/p/X2/', handle: 'pagina', legenda: ITEM.legenda, item_id: 'rc_2' } });
  const c = (await a.conteudos.obter(conta, r.id)).doc;
  assert.strictEqual(c.status, 'em_revisao');
  assert.deepStrictEqual(G.avaliar(c, { conta: Mo.ACCOUNT_PIN }).bloqueios.map((b) => b.id), []);
  // Reel: criado, editado pelo worker (resultado falso) e pronto para aprovar
  process.env.BLOB_READ_WRITE_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || 'vercel_blob_rw_teste_x';
  const V = require('./videos');
  const rv = await V.criarRepostVideo({ video_url: 'https://cdn.exemplo/v.mp4', headline: h.headline, legenda, fundo: 'branco', origem: { permalink: 'https://www.instagram.com/reel/X2/', handle: 'pagina', item_id: 'rc_3' } }, { deps: {
    baixar: async () => Buffer.alloc(50000, 1), put: async (p) => ({ url: `https://blob.teste/${p}`, pathname: p }),
    topo: async () => ({ png: Buffer.from('png'), altura: 373, fundo: '#FFFFFF' }), registrarEnvio: async (id) => ({ id }),
  } });
  const r0 = await a.conteudos.obter(conta, rv.id); r0.doc.video.estado = 'editando'; await a.conteudos.salvar(conta, rv.id, r0.doc, r0.rev);
  const pre = `videos/${rv.id}/`;
  await V.registrarResultado(rv.id, { resultado: { url: `https://blob.teste/${pre}final.mp4`, pathname: `${pre}final.mp4`, poster_url: `https://blob.teste/${pre}poster.jpg`, duracao_s: 20 } });
  const cv = (await a.conteudos.obter(conta, rv.id)).doc;
  assert.strictEqual(cv.status, 'em_revisao'); assert.strictEqual(cv.motion.estado, 'pronto'); assert.ok(Mo.versaoAtiva(cv));
  assert.match(Mo.versaoAtiva(cv).legenda, /Créditos: @pagina/);
  assert.deepStrictEqual(G.avaliar(cv, { conta: Mo.ACCOUNT_PIN }).bloqueios.map((b) => b.id), []);
});

test('repost de Reel: baixa o vídeo, desenha o topo, sobe os dois e manda para o editor no estilo cabecalho', async () => {
  const a = Object.assign(arm.memoria(), { duravel: true }); arm._definir(a);
  process.env.BLOB_READ_WRITE_TOKEN = process.env.BLOB_READ_WRITE_TOKEN || 'vercel_blob_rw_teste_x';
  const V = require('./videos'); const subidos = []; let envio = null;
  const r = await V.criarRepostVideo({ video_url: 'https://cdn.exemplo/v.mp4', headline: 'Ele vendia picolé. Hoje tem 40 lojas.', legenda: 'Legenda pronta.\n\nSegue o @pedro_destrava pra ver mais.', fundo: 'branco', origem: { permalink: 'https://www.instagram.com/reel/X/', handle: 'pagina', item_id: 'rc_1' } }, { deps: {
    baixar: async () => Buffer.alloc(50000, 1),
    put: async (p, dados, o) => { subidos.push([p, o.contentType]); return { url: `https://blob.teste/${p}`, pathname: p }; },
    topo: async () => ({ png: Buffer.from('png'), altura: 373, fundo: '#FFFFFF' }),
    registrarEnvio: async (id, e) => { envio = { id, ...e }; return { id }; },
  } });
  assert.ok(r.id.startsWith('vd_'));
  assert.deepStrictEqual(subidos.map((x) => x[1]), ['video/mp4', 'image/png', 'image/png'], 'vídeo, topo e a chamada para seguir'); assert.match(envio.pathname, /original\.mp4$/);
  assert.match(subidos[2][0], /cta\.png$/);
  const c = (await a.conteudos.obter(require('./account').ACCOUNT.ig_id, r.id)).doc;
  assert.strictEqual(c.video.estilo, 'cabecalho'); assert.strictEqual(c.video.cabecalho.fundo, 'branco'); assert.match(c.video.cabecalho.png_url, /cabecalho\.png$/);
  assert.strictEqual(c.repost.conta, 'pagina'); assert.match(c.video.cabecalho.legenda, /Legenda pronta/);
  assert.match(c.video.cabecalho.cta_png_url, /cta\.png$/, 'o editor recebe a chamada para seguir');
  await assert.rejects(V.criarRepostVideo({ video_url: null, headline: 'qualquer coisa aqui' }), /link de vídeo/);
});

// ── Critérios da varredura (backend/lib/repost.js) ─────────────────────────────
const Rp = require('./repost');
const AGORA = Date.parse('2026-12-02T12:00:00-03:00');
const diasAtras = (d) => new Date(AGORA - d * 86400000).toISOString();
const it = (o = {}) => ({ id: o.id || `i${Math.random().toString(36).slice(2, 8)}`, rede: 'instagram', tipo: 'reel', vl: 4, visualizacoes: 2000000, curtidas: 60000, comentarios: 400, publicado_em: diasAtras(5), video_url: 'https://cdn.test/v.mp4', thumbnail: `https://cdn.test/t_${o.id || 'x'}.jpg`, legenda: 'Você sabia que esse homem trabalha 12 horas e ainda estuda à noite para mudar de vida', conta: { handle: 'motivapage', idioma: 'pt' }, permalink: `https://instagram.com/p/${o.id || Math.random()}`, reciclado: [], ...o });

test('página de vídeo: Reel com 300 mil+ e 3× o normal da página entra (depois dos de 1 milhão); fora da lista, não', () => {
  const V = require('./reciclagem/paginasVideo').PAGINAS_VIDEO.find((p) => !p.confirmar).handle;
  const doVideo = (o) => it({ conta: { handle: V, idioma: 'en' }, legenda: 'This machine was built in 1950 and still works', ...o });
  const ok = Rp.avaliar(doVideo({ visualizacoes: 450000, vl_views: 4, curtidas: 9000, comentarios: 80 }), { agora: AGORA });
  assert.ok(ok.ok, 'viral da própria página de vídeo entra');
  assert.ok(ok.nota < Rp.avaliar(doVideo({ visualizacoes: 2000000 }), { agora: AGORA }).nota, 'o de 1 milhão vem antes');
  assert.match(Rp.avaliar(doVideo({ visualizacoes: 250000, vl_views: 6 }), { agora: AGORA }).motivo, /mínimo 1 milhão/, 'abaixo de 300 mil não');
  assert.match(Rp.avaliar(doVideo({ visualizacoes: 600000, vl_views: 2 }), { agora: AGORA }).motivo, /mínimo 1 milhão/, 'normal da página (menos de 3×) não');
  assert.ok(!Rp.avaliar(doVideo({ visualizacoes: 600000, vl_views: 5, curtidas: 900 }), { agora: AGORA }).ok, 'pouca curtida não');
  assert.ok(!Rp.avaliar(doVideo({ visualizacoes: 600000, vl_views: 5, curtidas: 9000, tipo: 'imagem', midias: ['https://cdn.test/1.jpg'] }), { agora: AGORA }).ok, 'só Reel');
  assert.match(Rp.avaliar(it({ visualizacoes: 600000, vl_views: 5 }), { agora: AGORA, paginasRepost: new Set(['motivapage']) }).motivo, /mínimo 1 milhão/, 'página fora da lista de vídeo segue com 1 milhão');
});

test('varredura: só viral de 1 milhão+ com curtidas e comentários, até 60 dias, com mídia, tema fora e nicho', () => {
  const P = new Set(['motivapage']);
  assert.ok(Rp.avaliar(it(), { agora: AGORA, paginasRepost: P }).ok);
  assert.match(Rp.avaliar(it({ visualizacoes: 800000 }), { agora: AGORA, paginasRepost: P }).motivo, /800 mil de visualizações \(mínimo 1 milhão\)/);
  assert.ok(Rp.avaliar(it({ visualizacoes: 1200000, vl: 0.8 }), { agora: AGORA, paginasRepost: P }).ok, 'o índice da página não importa mais: vale o número absoluto');
  assert.match(Rp.avaliar(it({ curtidas: 4000 }), { agora: AGORA, paginasRepost: P }).motivo, /pouca curtida/);
  assert.match(Rp.avaliar(it({ comentarios: 12 }), { agora: AGORA, paginasRepost: P }).motivo, /pouco comentário/);
  assert.ok(Rp.avaliar(it({ curtidas: 0, comentarios: 300 }), { agora: AGORA, paginasRepost: P }).ok, 'curtida escondida pela página: valem os comentários');
  // imagem e carrossel não têm visualizações na API: valem as curtidas
  const img = (o) => it({ tipo: 'imagem', visualizacoes: null, midias: ['https://cdn.test/1.jpg'], ...o });
  assert.ok(Rp.avaliar(img({ curtidas: 55000, comentarios: 300 }), { agora: AGORA, paginasRepost: P }).ok);
  assert.match(Rp.avaliar(img({ curtidas: 12000, comentarios: 300 }), { agora: AGORA, paginasRepost: P }).motivo, /12 mil curtidas \(mínimo 40 mil/);
  assert.ok(Rp.avaliar(it({ publicado_em: diasAtras(1) }), { agora: AGORA, paginasRepost: P }).ok, 'quem já bateu 1 milhão não precisa esperar 3 dias');
  assert.ok(Rp.avaliar(it({ publicado_em: diasAtras(40) }), { agora: AGORA, paginasRepost: P }).ok);
  assert.match(Rp.avaliar(it({ publicado_em: diasAtras(70) }), { agora: AGORA }).motivo, /velho \(mais de 60 dias\)/);
  assert.match(Rp.avaliar(it({ video_url: null, thumbnail: null }), { agora: AGORA }).motivo, /mídia/);
  for (const l of ['O Lula falou isso na eleição', 'Trecho da novela das nove', 'Morreu no acidente de ontem', 'Ganhe dinheiro fácil no tigrinho']) assert.match(Rp.avaliar(it({ legenda: l }), { agora: AGORA, paginasRepost: P }).motivo, /tema fora/, l);
  assert.match(Rp.avaliar(it({ legenda: 'Receita de bolo de cenoura', conta: { handle: 'outra' } }), { agora: AGORA, paginasRepost: P }).motivo, /nichos/);
  assert.ok(Rp.avaliar(it({ legenda: 'Ele começou vendendo na rua e hoje é dono da maior rede do país', conta: { handle: 'business.page', idioma: 'en' } }), { agora: AGORA, paginasRepost: P }).ok, 'história de empreendedor de página fora da lista entra');
  // página de motivação: só com assunto de curiosidade na legenda
  const Mt = new Set(['motivapage']);
  assert.match(Rp.avaliar(it({ legenda: 'Acorde cedo e vença o dia com disciplina' }), { agora: AGORA, paginasRepost: P, paginasMotivacao: Mt }).motivo, /página de motivação/);
  assert.ok(Rp.avaliar(it({ legenda: 'A fábrica que montava o Fusca no Brasil nos anos 70' }), { agora: AGORA, paginasRepost: P, paginasMotivacao: Mt }).ok);
  assert.match(Rp.avaliar(it({ reciclado: [{ formato: 'repost' }] }), { agora: AGORA }).motivo, /reciclado/);
  const maior = Rp.avaliar(it({ visualizacoes: 4000000 }), { agora: AGORA, paginasRepost: P }).nota; const menor = Rp.avaliar(it({ visualizacoes: 1100000 }), { agora: AGORA, paginasRepost: P }).nota;
  assert.ok(maior > menor, 'mais visualizações vem antes');
});

test('varredura: fila sem folga (abaixo de 1 milhão não entra), no máximo 3 por página e sem assunto repetido em 30 dias', () => {
  const P = new Set(['p1', 'p2']);
  const itens = [
    ...[1, 2, 3, 4].map((i) => it({ id: `a${i}`, visualizacoes: 3000000, conta: { handle: 'p1', idioma: 'pt' }, legenda: ['Bananas amarelas crescem rápido no sítio motivação', 'Cavalos selvagens correm soltos pelo pampa gaúcho', 'Navios antigos afundados guardam tesouros escondidos', 'Foguete espacial decola levando satélite brasileiro'][i - 1] })),
    it({ id: 'b1', visualizacoes: 600000, conta: { handle: 'p2', idioma: 'pt' }, legenda: 'Pedreiro construiu casa sozinho durante cinco meses seguidos' }),
    it({ id: 'b2', conta: { handle: 'p2', idioma: 'pt' }, legenda: 'Padeiro acorda madrugada inteira fazendo pães quentinhos' }),
    it({ id: 'b3', conta: { handle: 'p2', idioma: 'pt' }, legenda: 'Relojoeiro conserta engrenagens minúsculas usando pinças' }),
  ];
  const historico = [{ em: diasAtras(10), permalink: 'x', assunto: Rp.chaveAssunto('Padeiro acorda madrugada inteira fazendo pães quentinhos') }];
  const f = Rp.fila(itens, { agora: AGORA, paginasRepost: P, historico, precisa: 10 });
  const ids = f.map((x) => x.item.id);
  assert.strictEqual(ids.filter((i) => i.startsWith('a')).length, 3, 'teto de 3 por página');
  assert.ok(!ids.includes('b2'), 'assunto repetido fica fora');
  assert.ok(!ids.includes('b1'), 'faltou item, mas 600 mil não entra: não existe mais folga');
  assert.ok(ids.includes('b3') && f.every((x) => x.folga === false));
  assert.strictEqual(Rp.fila(itens, { agora: AGORA, paginasRepost: P, porPaginaHoje: { p1: 3 }, precisa: 10 }).filter((x) => x.item.conta.handle === 'p1').length, 0, 'conta o que já saiu hoje');
});

// A IA que enxerga (falsa): descreve a capa; o filtro e a escolha da headline usam isso.
const LER = async () => ({ leitura: require('./curiosidade/midia').normalizarLeitura({ descricao: 'trabalhador numa fábrica antiga de carros', nicho: 'carros_motos', sinais: {}, marca_dagua: { tem: false }, idioma: 'pt', depende_fala: false, pauta: {} }) });

test('repost 04/12: a IA vê a capa; tema fora (sensual, criança, política) é barrado e a headline sem molde/sem citar a imagem não passa', async () => {
  const base = { baixarImagem: async () => Buffer.alloc(2000), criarRepostVideo: async () => ({ id: 'v' }), criarRepost: async () => ({ id: 'i' }) };
  const lerCom = (x) => async () => ({ leitura: require('./curiosidade/midia').normalizarLeitura({ descricao: 'mulher de biquíni na praia', nicho: 'mundo_lugares', sinais: { sensual: true }, marca_dagua: { tem: false }, idioma: 'pt', ...x }) });
  await assert.rejects(Rp.montar(it(), { deps: { ...base, ler: lerCom({}), headline: { gerar: async () => ({ headline: 'Todo mundo conhece essa praia', legenda: 'L' }) } } }), /tema fora: conteúdo sensual/);
  await assert.rejects(Rp.montar(it(), { deps: { ...base, ler: lerCom({ sinais: {}, nicho: 'fora', descricao: 'frase motivacional' }), headline: { gerar: async () => ({ headline: 'Todo mundo conhece essa frase', legenda: 'L' }) } } }), /fora dos nichos/);
  // "O que acontece quando" já usado hoje e headline que não cita a imagem: nenhuma passa
  await assert.rejects(Rp.montar(it(), { moldesHoje: ['o_que_acontece'], deps: { ...base, ler: LER, headline: { gerar: async () => ({ headline: 'O que acontece quando a fábrica para?', opcoes: ['Todo mundo conhece essa caixa misteriosa'], legenda: 'L' }) } } }), /nenhuma headline passou/);
  // a que respeita o rodízio e cita a imagem vence, mesmo vindo depois
  const r = await Rp.montar(it(), { moldesHoje: ['o_que_acontece'], deps: { ...base, ler: LER, headline: { gerar: async () => ({ headline: 'O que acontece quando a fábrica para?', opcoes: ['À primeira vista, essa fábrica de carros parece comum'], legenda: 'L' }) } } });
  assert.deepStrictEqual([r.headline, r.molde], ['À primeira vista, essa fábrica de carros parece comum', 'primeira_vista']);
});

test('montar: Reel com vídeo vai como vídeo; sem vídeo é barrado (não vira imagem); estrangeiro que depende da fala é barrado', async () => {
  const h = (extra = {}) => ({ gerar: async () => ({ headline: 'Todo mundo conhece esse trabalhador da fábrica', opcoes: [], legenda: 'L', ...extra }) });
  const chamadas = [];
  const deps = { ler: LER, headline: h(), criarRepostVideo: async (o) => { assert.match(o.legenda, /Créditos: @motivapage$/); chamadas.push(['video', o.fundo, o.origem.handle]); return { id: 'v1' }; }, criarRepost: async (o) => { chamadas.push(['imagem', o.imagens.length]); return { id: 'i1' }; }, baixarImagem: async () => Buffer.alloc(2000) };
  assert.deepStrictEqual(await Rp.montar(it(), { fundo: 'branco', deps }), { id: 'v1', formato: 'reel', headline: 'Todo mundo conhece esse trabalhador da fábrica', molde: 'cena', fundo: 'branco' });
  const semBaixador = { ...deps, resolverVideo: async () => { throw new Error('sem serviço'); } };
  await assert.rejects(Rp.montar(it(), { deps: { ...semBaixador, criarRepostVideo: async () => { throw new Error('403 do CDN'); } } }), (e) => e.code === 'VIDEO' && /link da Meta: 403 do CDN \| baixador: sem serviço/.test(e.message), 'Reel não vira imagem sem avisar');
  await assert.rejects(Rp.montar(it({ video_url: null }), { deps: semBaixador }), (e) => e.code === 'VIDEO' && /a Meta não mandou o link/.test(e.message));
  // sem link da Meta: o baixador pelo link do post resolve
  const urls = [];
  const viaB = await Rp.montar(it({ video_url: null }), { deps: { ...deps, resolverVideo: async (p) => { assert.match(p, /instagram\.com/); return 'https://cdn/baixado.mp4'; }, criarRepostVideo: async (o) => { urls.push(o.video_url); return { id: 'vb' }; } } });
  assert.deepStrictEqual([viaB.formato, viaB.via, urls[0]], ['reel', 'baixador', 'https://cdn/baixado.mp4']);
  await assert.rejects(Rp.montar(it({ legenda: 'This man works twelve hours a day', conta: { handle: 'x', idioma: 'en' } }), { deps: { ...deps, headline: h({ depende_da_fala: true }) } }), /depende da fala/);
  const carrossel = await Rp.montar(it({ tipo: 'carrossel', midias: ['https://a/1.jpg', 'https://a/2.jpg'] }), { deps });
  assert.strictEqual(carrossel.formato, 'imagem');
  assert.deepStrictEqual(chamadas, [['video', 'branco', 'motivapage'], ['imagem', 2]]);
  assert.strictEqual((await Rp.montar(it(), { fundo: 'preto', deps })).fundo, 'preto', 'o botão Preto é respeitado');
});

const png = (cor) => sharp({ create: { width: 120, height: 150, channels: 3, background: cor } }).png().toBuffer();
test('fundo: branco fixo; preto só quando o original é quase todo branco', async () => {
  assert.strictEqual(Rp.FUNDO_PADRAO, 'branco');
  assert.strictEqual(await Rp.fundoAuto(await png('#FFFFFF')), 'preto');
  assert.strictEqual(await Rp.fundoAuto(await png('#F4F4F2')), 'preto');
  assert.strictEqual(await Rp.fundoAuto(await png('#7A8C99')), 'branco');
  assert.strictEqual(await Rp.fundoAuto(await png('#000000')), 'branco');
  assert.strictEqual(await Rp.fundoAuto(Buffer.from('não é imagem')), 'branco');
});

test('passo: cria até o máximo, fundo branco (preto no original claro), registra o histórico e marca o item como reciclado', async () => {
  const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m);
  const itens = [1, 2, 3].map((i) => it({ id: `p${i}`, visualizacoes: (1 + i) * 1000000, conta: { handle: `pg${i}`, idioma: 'pt' }, legenda: ['Pedreiro constrói casas sozinho trabalhando', 'Padeiro acorda cedinho assando pãezinhos no trabalho', 'Pescador enfrenta tempestade enorme buscando dinheiro'][i - 1] }));
  const fundos = []; const marcados = [];
  const deps = { armazem: m, coletar: { listar: async () => ({ itens }), marcarReciclado: async (id) => marcados.push(id) }, headline: { gerar: async (x) => ({ headline: { p1: 'Todo mundo conhece esse pedreiro da fábrica', p2: 'À primeira vista, essa fábrica de pães parece comum', p3: 'Se você cresceu perto de fábrica, conhece esse pescador' }[x.id], legenda: 'L' }) }, ler: LER, criarRepostVideo: async (o) => { fundos.push(o.fundo); return { id: `c_${o.origem.item_id}` }; },
    baixarImagem: async (u) => png(/p3/.test(u) ? '#FFFFFF' : '#3A5A40') };
  const r = await Rp.passo({ n: 2, max: 4, agora: AGORA, deps });
  assert.deepStrictEqual(r.criados.map((c) => c.item_id), ['p3', 'p2']);
  assert.deepStrictEqual(fundos, ['preto', 'branco'], 'p3 tem capa branca: topo preto; p2 é normal: branco');
  assert.deepStrictEqual(r.criados.map((c) => c.fundo), ['preto', 'branco']);
  assert.deepStrictEqual(marcados, ['p3', 'p2']);
  const hist = (await m.config.obter(require('./account').ACCOUNT.ig_id)).repost_historico;
  assert.strictEqual(hist.length, 2);
  const r2 = await Rp.passo({ n: 5, agora: AGORA, deps: { ...deps, coletar: { ...deps.coletar, listar: async () => ({ itens }) } } });
  assert.deepStrictEqual(r2.criados.map((c) => c.item_id), ['p1'], 'o que já saiu não volta (mesmo permalink)');
});

test('legenda do repost: a chamada "Segue o @pedro_destrava pra" sai UMA vez, mesmo quando a IA já devolve a frase pronta (bug de 02/12)', async () => {
  const casos = [
    { cta: 'Segue o @pedro_destrava pra ver mais curiosidades', legenda: 'Começou com um isopor. Você teria coragem?' },
    { cta: 'segue o pedro_destrava pra ver mais curiosidades.', legenda: 'Começou com um isopor. Segue o @pedro_destrava pra mais histórias assim.' },
    { cta: 'pra ver mais curiosidades', legenda: 'Começou com um isopor. Você teria coragem?' },
  ];
  for (const d of casos) {
    const r = await Hd.gerar({ tipo: 'reel', legenda: 'Ele vendia picolé na praia e virou dono de rede.' }, { deps: { dna: null, pedirJson: async () => ({ dados: { headlines: ['Do isopor na praia ao próprio negócio'], ...d } }) } });
    assert.strictEqual((r.legenda.match(/segue o @pedro_destrava/gi) || []).length, 1, r.legenda);
    assert.doesNotMatch(r.legenda, /pra Segue/i);
    assert.match(r.legenda, /Segue o @pedro_destrava pra ver mais curiosidades\.$/);
  }
});

test('visão fora do ar: o viral barrado não é queimado (não entra no histórico) e a rodada tenta os outros', async () => {
  const handles = require('./reciclagem/paginasRepost').PAGINAS.slice(0, 3).map((p) => p.handle);
  const itens = handles.map((h, i) => it({ id: `vz${i}`, legenda: ['Fusca azul restaurado depois de trinta anos parado na garagem', 'Ponte gigante construída sobre o rio em tempo recorde', 'Fábrica antiga de brinquedos de lata no interior paulista'][i], conta: { handle: h, idioma: 'pt' }, publicado_em: new Date(Date.now() - 5 * 86400000).toISOString() }));
  const P = new Set(handles.map((h) => h.toLowerCase()));
  assert.ok(Rp.fila(itens, { paginasRepost: P, precisa: 10 }).length >= 2, 'os itens do teste são candidatos');
  let tentou = 0; let cfg = {};
  const a = { duravel: true, config: { obter: async () => cfg, salvar: async (_c, d) => { cfg = { ...cfg, ...d }; } } };
  const deps = { armazem: a, coletar: { listar: async () => itens }, baixarImagem: async () => Buffer.alloc(2000), ler: async () => { tentou += 1; throw Object.assign(new Error('Leitura da mídia indisponível: groq: 404'), { code: 'VISAO' }); } };
  const p = await Rp.passo({ n: 3, deps, restanteMs: () => 200000 });
  assert.strictEqual(tentou, 3, 'cada vídeo tenta seguir pelo texto (estes têm legenda sem português suficiente e são barrados)');
  assert.strictEqual(p.criados.length, 0); assert.ok(p.barrados[0].visao);
  assert.ok((cfg.repost_historico || []).every((h) => h.motivo === 'barrado pelo texto sem visao'), 'barrado pelo texto sai da fila (os próximos virais têm vez)');
  assert.strictEqual(Rp.fila(itens, { paginasRepost: P, historico: cfg.repost_historico, precisa: 10 }).length, 0);
  // falha antiga de 04/12 sem motivo (era visão) não bloqueia o viral
  const hist = [{ em: new Date().toISOString(), dia: '2026-12-04', permalink: itens[0].permalink, falhou: true }];
  assert.ok(Rp.fila(itens, { paginasRepost: P, historico: hist, precisa: 10 }).some((x) => x.item.id === 'vz0'));
});

test('sem IA que enxerga: vídeo de página de curiosidade com legenda limpa segue pelo texto, marcado para conferir; o resto é barrado', async () => {
  const P = new Set(['fatosdesconhecidos']);
  const ok = it({ conta: { handle: 'fatosdesconhecidos', idioma: 'pt' }, legenda: 'Você sabia que esse carro antigo da fábrica tinha um motor escondido embaixo do banco? Muita gente não conhecia essa história' });
  assert.ok(Rp.semVisaoPermitido(ok, { paginasCuriosidade: P }).ok);
  assert.ok(Rp.semVisaoPermitido({ ...ok, conta: { handle: 'motivapage' } }, { paginasCuriosidade: P }).ok, 'qualquer página do radar vale se a legenda é de curiosidade');
  assert.match(Rp.semVisaoPermitido({ ...ok, conta: { handle: 'motivapage' }, legenda: 'Acorde cedo e vença o dia com disciplina, porque ninguém vai fazer isso por você' }, {}).motivo, /legenda/);
  assert.match(Rp.semVisaoPermitido({ ...ok, legenda: 'Amazing old car engine hidden under the seat' }, { paginasCuriosidade: P }).motivo, /português/);
  assert.match(Rp.semVisaoPermitido({ ...ok, legenda: 'Você sabia que esse carro antigo era do Bolsonaro? Para que ele usava isso na campanha' }, { paginasCuriosidade: P }).motivo, /tema fora|política/);
  assert.match(Rp.semVisaoPermitido({ ...ok, legenda: 'Você sabia que essa modelo de biquíni sensual aparece no carro antigo? Que coisa para quem' }, { paginasCuriosidade: P }).motivo, /sensual|tema fora/);
  // montar: a visão falha e o vídeo segue, com conferir_capa ligado
  let origem = null;
  const deps = { paginasCuriosidade: P, ler: async () => { throw Object.assign(new Error('Leitura da mídia indisponível: groq: 404'), { code: 'VISAO' }); }, baixarImagem: async () => png('#3A5A40'),
    headline: { gerar: async () => ({ headline: 'Esse carro escondia o motor embaixo do banco', opcoes: [], legenda: 'L' }) }, criarRepostVideo: async (o) => { origem = o.origem; return { id: 'c_v' }; } };
  const r = await Rp.montar(ok, { deps });
  assert.strictEqual(r.formato, 'reel'); assert.strictEqual(origem.conferir_capa, true);
  await assert.rejects(Rp.montar({ ...ok, legenda: 'Acorde cedo e vença o dia com disciplina, porque ninguém vai fazer isso por você' }, { deps }), (e) => e.code === 'VISAO' && /sem ela não dá: legenda/.test(e.message));
});

test('renovar a mídia: pega o link novo do vídeo e da capa na página de origem, pelo permalink', async () => {
  const pedidos = [];
  const graph = async (_m, _id, p) => { pedidos.push(p.fields); return { business_discovery: { media: { data: [
    { permalink: 'https://www.instagram.com/reel/OUTRO/', media_type: 'VIDEO', media_url: 'https://cdn/x.mp4' },
    { permalink: 'https://www.instagram.com/reel/ABC/', media_type: 'VIDEO', media_url: 'https://cdn/novo.mp4', thumbnail_url: 'https://cdn/novo.jpg' },
  ] } } }; };
  const item = it({ permalink: 'https://instagram.com/reel/ABC', video_url: 'https://cdn/velho.mp4', conta: { handle: 'fatosdesconhecidos' } });
  const r = await Rp.renovarMidia(item, { graph, igId: '178' });
  assert.deepStrictEqual([r.renovado, r.video_url, r.thumbnail], [true, 'https://cdn/novo.mp4', 'https://cdn/novo.jpg']);
  assert.match(pedidos[0], /business_discovery\.username\(fatosdesconhecidos\)/);
  const nao = await Rp.renovarMidia({ ...item, permalink: 'https://instagram.com/reel/ZZZ' }, { graph, igId: '178' });
  assert.strictEqual(nao.renovado, false); assert.strictEqual(nao.video_url, 'https://cdn/velho.mp4');
  // montar usa o link novo
  let url = null;
  await Rp.montar(item, { fundo: 'branco', deps: { graph, igId: '178', ler: LER, baixarImagem: async () => Buffer.alloc(2000), headline: { gerar: async () => ({ headline: 'Todo mundo conhece esse trabalhador da fábrica', opcoes: [], legenda: 'L' }) }, criarRepostVideo: async (o) => { url = o.video_url; return { id: 'v' }; } } });
  assert.strictEqual(url, 'https://cdn/novo.mp4');
});

test('página internacional: legenda em inglês de curiosidade entra (marcada para conferir a fala); sensível em inglês fica fora', () => {
  const P = new Set();
  const en = it({ conta: { handle: 'oddly.engineering', idioma: 'en' }, legenda: 'How this old factory machine made engines for cars in the 1950s. The mechanism is still working today' });
  assert.ok(Rp.avaliar(en, { agora: AGORA, paginasRepost: P }).ok);
  const sv = Rp.semVisaoPermitido(en, {}); assert.ok(sv.ok); assert.strictEqual(sv.estrangeiro, true);
  assert.ok(!Rp.semVisaoPermitido(it({ legenda: 'This sexy model shows the old car engine and the mechanism from the factory' }), {}).ok);
  assert.ok(!Rp.semVisaoPermitido(it({ legenda: 'The kids love this old car engine and how it works in the factory' }), {}).ok);
  assert.match(Rp.avaliar(it({ conta: { handle: 'x', idioma: 'en' }, legenda: 'Best makeup tutorial for the summer with the new palette you have to try' }), { agora: AGORA, paginasRepost: P }).motivo, /nichos/);
});

test('falha passageira (vídeo que não baixou) segura o post só por 6 h; tema fora continua 30 dias', () => {
  const P = new Set(['p1']);
  const a = it({ id: 'v1', conta: { handle: 'p1', idioma: 'pt' }, legenda: 'Você sabia que essa fábrica antiga de carros fazia motores à mão para o mundo todo' });
  const h = (motivo, horas) => [{ em: new Date(AGORA - horas * 3600000).toISOString(), dia: '2026-12-02', permalink: a.permalink, falhou: true, motivo, regra: 4 }];
  assert.strictEqual(Rp.fila([a], { agora: AGORA, paginasRepost: P, historico: h('VIDEO', 2).map((x) => ({ ...x, regra: 4 })), precisa: 5 }).length, 0);
  assert.strictEqual(Rp.fila([a], { agora: AGORA, paginasRepost: P, historico: h('VIDEO', 7), precisa: 5 }).length, 1);
  assert.strictEqual(Rp.fila([a], { agora: AGORA, paginasRepost: P, historico: h('FILTRO', 7 * 24), precisa: 5 }).length, 0);
});

test('headline do repost fora dos 5 moldes vale (sem a IA que enxerga elas vinham assim e todo vídeo era barrado); no motor de curiosidade não', () => {
  const Rg = require('./curiosidade/regras');
  const op = [{ texto: 'Baía de Guanabara: uma porta de entrada esquecida', nota: 10 }];
  assert.strictEqual(Rg.escolherAbertura(op, {}).escolhida, null);
  assert.strictEqual(Rg.escolherAbertura(op, { aceitaOutro: true }).escolhida.texto, op[0].texto);
  assert.strictEqual(Rg.escolherAbertura([{ texto: 'O que acontece quando a ponte abre?', nota: 10 }], { aceitaOutro: true, usadosHoje: ['o_que_acontece'] }).escolhida, null, '"O que acontece" continua 1 por dia');
});

test('página de vídeo escolhida a dedo: qualquer língua entra e vem antes na fila; sensível continua fora', () => {
  const P = new Set();
  const v = it({ id: 'pv1', conta: { handle: 'interestingengineering', idioma: 'en', lista: 'video' }, legenda: 'Wait for it 😮 #satisfying' });
  assert.ok(Rp.avaliar(v, { agora: AGORA, paginasRepost: P }).ok, 'legenda sem nicho, mas a página é de vídeo');
  const sv = Rp.semVisaoPermitido(v, {}); assert.ok(sv.ok); assert.strictEqual(sv.estrangeiro, true);
  assert.ok(!Rp.semVisaoPermitido({ ...v, legenda: 'This sexy girl tries the old machine' }, {}).ok);
  assert.ok(!Rp.semVisaoPermitido({ ...v, legenda: 'Trump visits the old factory' }, {}).ok);
  const outra = it({ id: 'po1', conta: { handle: 'p1', idioma: 'pt' }, legenda: 'Você sabia que essa fábrica antiga de carros fazia motores à mão para o mundo todo' });
  const f = Rp.fila([outra, v], { agora: AGORA, paginasRepost: new Set(['p1']), precisa: 5 });
  assert.deepStrictEqual(f.map((x) => x.item.id), ['pv1', 'po1'], 'a página de vídeo vem primeiro');
});

test('lista de páginas de vídeo: handles válidos, sem repetir, e entram no radar como lista "video"', () => {
  const P = require('./reciclagem/paginasVideo').PAGINAS_VIDEO;
  assert.ok(P.length >= 30);
  assert.ok(P.every((p) => /^[a-z0-9._]{2,30}$/.test(p.handle) && /^https?:\/\//.test(p.fonte)));
  assert.strictEqual(new Set(P.map((p) => p.handle)).size, P.length);
  const ig = require('./reciclagem/contas').contas(null).instagram;
  assert.strictEqual(ig.filter((x) => x.lista === 'video').length, P.length);
});
