// Os 3 motores (plano de 27/11/2026): Conta do dono, filtro antes de publicar, ciclo de medição e passo no piloto.
// node --test backend/lib/motores/motores.test.js
const test = require('node:test');
const assert = require('node:assert');
const arm = require('../armazem');
const M = require('../../../static/contentModel');
const G = require('../../../static/qualityGates');
const { ACCOUNT } = require('../account');
const Conta = require('./conta');
const Filtro = require('./filtro');
const Ciclo = require('./ciclo');
const Motores = require('./index');
const Placar = require('../placar');

const DIA = 86400000;
const SP = (dia, hhmm) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const novo = () => { const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m); return m; };
const ler = async (id) => (await arm.armazem().conteudos.obter(ACCOUNT.ig_id, id)).doc;
const arteFalsa = { renderizarSlide: async () => ({ png: Buffer.from('x'), metrics: { cabe: true, elementos: [] } }) };
const sharpFalso = () => ({ flatten: () => ({ jpeg: () => ({ toBuffer: async () => Buffer.from('j') }) }) });

test('Conta do dono: todas as pautas têm 6 a 8 telas, legenda de 600 a 1.200 e abertura com número', () => {
  for (const id of Object.keys(Conta.PAUTAS)) for (let v = 0; v < 3; v++) {
    const p = Conta.montar(id, { variante: v });
    assert.ok(p.slides.length >= 6 && p.slides.length <= 8, `${id}/${v}: ${p.slides.length} telas`);
    assert.ok(p.legenda.length >= 600 && p.legenda.length <= 1200, `${id}/${v}: legenda ${p.legenda.length}`);
    assert.match(p.capa.escolhida, /\d/, `${id}/${v}: abertura sem número`);
    assert.ok(p.capa.versoes >= 3);
    assert.match(p.legenda, /Valores de exemplo/);
    assert.ok(/[Mm]anda pra/.test(p.slides[p.slides.length - 1].texto), 'última tela pede o envio');
  }
});

test('Conta do dono: a conta fecha (sobra = preço − custos) e a variante muda os valores', () => {
  const a = Conta.montar('sobra_marketplace', { variante: 0 }); const b = Conta.montar('sobra_marketplace', { variante: 1 });
  assert.strictEqual(a.slides[0].dados.valor, 'R$ 14');   // 100 − 14 − 6 − 6 − 2 − 8 − 50
  assert.notStrictEqual(a.slides[0].dados.valor, b.slides[0].dados.valor);
  const d = Conta.montar('desconto_25'); assert.match(d.legenda, /27 vendas/); // 400 ÷ 15 = 26,7 → 27
});

test('Conta do dono: conteúdo pronto para aprovar passa nos portões de fatos e no filtro', async () => {
  novo();
  const r = await Conta.criar('prazo_recebimento', { deps: { arte: arteFalsa, sharp: sharpFalso } });
  const c = await ler(r.id);
  assert.strictEqual(c.status, 'em_revisao'); assert.strictEqual(c.motor.id, 'conta'); assert.strictEqual(c.formato_visual, 'conta');
  const copia = M.clone(c); copia.claims.forEach((k) => { k.revisao = { confirmada_por_pedro: true }; });
  const g = G.avaliar(copia, { conta: M.ACCOUNT_PIN });
  assert.deepStrictEqual(g.bloqueios.map((b) => b.id), [], 'nenhum número sem afirmação');
  const f = Filtro.avaliar(c, { historico: [], bloqueios: g.bloqueios });
  assert.ok(f.ok, JSON.stringify(f.itens.filter((i) => !i.ok)));
  assert.deepStrictEqual(f.itens.map((i) => i.id), ['original', 'abertura', 'envio', 'uma_ideia', 'fato', 'repeticao']);
});

test('filtro: foto de terceiro, cópia de outra conta, sem envio e tema repetido em 30 dias não passam; variação passa', () => {
  const base = M.novoConteudo({ titulo: 'x', formato: 'carrossel', origem: { tipo: 'formato' } });
  M.criarVersao(base, { slides: [{ id: 's1', texto: 'Sobram R$ 14 de cada R$ 100' }], legenda: 'x', legenda_claim_ids: [], cta: '', hashtags: [] }, { quem: 'sistema', rotulo: 't' });
  base.motor = { id: 'conta', pauta: 'sobra_marketplace' }; base.ficha = { abertura: 'Sobram R$ 14 de cada R$ 100', envio_para: 'quem vende', ideia: 'sobra', fontes: [{}] };
  const agora = Date.now();
  assert.ok(Filtro.avaliar(base, { bloqueios: [] }).ok);
  const foto = { ...base, imagens: [{ id: 'i1', tipo: 'banco', origem: 'pexels' }] };
  assert.strictEqual(Filtro.avaliar(foto, { bloqueios: [] }).itens.find((i) => i.id === 'original').ok, false);
  const copia = { ...base, origem: { tipo: 'reciclagem' } };
  assert.strictEqual(Filtro.avaliar(copia, { bloqueios: [] }).itens.find((i) => i.id === 'original').ok, false);
  const semEnvio = { ...base, ficha: { ...base.ficha, envio_para: '' } };
  assert.strictEqual(Filtro.avaliar(semEnvio, { bloqueios: [] }).itens.find((i) => i.id === 'envio').ok, false);
  const hist = [{ pauta: 'sobra_marketplace', content_id: 'outro', em: new Date(agora - 5 * DIA).toISOString() }];
  assert.strictEqual(Filtro.avaliar(base, { historico: hist, bloqueios: [], agora }).itens.find((i) => i.id === 'repeticao').ok, false);
  assert.ok(Filtro.avaliar(base, { historico: [{ ...hist[0], descartado: true }], bloqueios: [], agora }).ok, 'descartado pelo Pedro não conta');
  assert.ok(Filtro.avaliar({ ...base, motor: { ...base.motor, variacao_de: 'c_x' } }, { historico: hist, bloqueios: [], agora }).ok, 'variação de campeão pode');
  const fato = Filtro.avaliar(base, { bloqueios: [{ eixo: 'fatos', titulo: 'Número sem fonte', detalhe: '“R$ 14”' }] });
  assert.strictEqual(fato.itens.find((i) => i.id === 'fato').ok, false);
});

test('ciclo: 48 h → descarte abaixo de 0,3%, banco de 0,3% a 1,5%, 3 variações em 10 dias acima de 1,5%; pouco alcance espera', () => {
  const agora = Date.parse('2026-12-07T12:00:00Z');
  const post = (id, motor, pauta, alcance, envios, diasAtras = 3) => ({ id, publicado_em: new Date(agora - diasAtras * DIA).toISOString(), alcance, compartilhamentos: envios, curtidas: 10, maduro: true, ficha: { motor, motor_pauta: pauta, content_id: `c_${id}`, abertura: 'Abre' } });
  const r = Ciclo.julgar([post('a', 'conta', 'p1', 5000, 5), post('b', 'acervo', 'p2', 5000, 40), post('c', 'nostalgia', 'p3', 5000, 100), post('d', 'conta', 'p4', 600, 30), post('e', 'conta', 'p5', 400, 0, 8)], {}, { agora });
  assert.deepStrictEqual(r.estado.descarte, ['p1']);
  assert.deepStrictEqual(r.estado.banco, ['p2']);
  assert.strictEqual(r.estado.variacoes.length, 1);
  assert.deepStrictEqual([r.estado.variacoes[0].pauta, r.estado.variacoes[0].restantes, r.estado.variacoes[0].ate.slice(0, 10)], ['p3', 3, '2026-12-17']);
  assert.ok(!r.estado.avaliados.d, '600 de alcance com 3 dias: ainda espera');
  assert.strictEqual(r.estado.avaliados.e.classe, 'sem_amostra', 'com 7 dias e sem alcance, encerra sem decidir');
  const de2 = Ciclo.julgar([post('a', 'conta', 'p1', 5000, 500)], r.estado, { agora });
  assert.strictEqual(de2.decisoes.length, 0, 'post já julgado não é julgado de novo');
});

test('ciclo: piso de 8 posts; motor abaixo perde espaço só quando outro está acima', () => {
  const agora = Date.now();
  const ps = (motor, alcance, envios, n) => Array.from({ length: n }, (_, i) => ({ id: `${motor}${i}`, publicado_em: new Date(agora - (i + 3) * DIA).toISOString(), alcance, compartilhamentos: envios, curtidas: 50, seguidores_ganhos: 2, maduro: true, ficha: { motor } }));
  const todos = [...ps('conta', 3000, 60, 8), ...ps('acervo', 2000, 5, 8), ...ps('nostalgia', 2000, 5, 3)];
  const p = Ciclo.pisos(todos);
  assert.deepStrictEqual([p.conta.situacao, p.acervo.situacao, p.nostalgia.situacao], ['acima', 'abaixo', 'pouco_dado']);
  assert.deepStrictEqual(Ciclo.pesos(p), { acervo: 0.5, nostalgia: 1, conta: 1 });
  assert.deepStrictEqual(Ciclo.pesos(Ciclo.pisos(ps('acervo', 2000, 5, 8))), { acervo: 1, nostalgia: 1, conta: 1 }, 'ninguém acima: ninguém perde vaga');
  const rel = Ciclo.relatorio(todos, { agora });
  assert.strictEqual(rel.motores.length, 3);
  assert.ok(rel.motores.every((m) => 'alcance' in m.semana && 'envios' in m.semana && 'curtidas' in m.semana && 'seguidores' in m.semana));
  assert.match(Ciclo.textoRelatorio(rel), /Motor 3 · Conta do dono/);
});

test('cota do dia: conta só em dia útil, nostalgia só depois do início, abaixo do piso em dias alternados', () => {
  const cfg = { mix: { conta: 1, acervo: 1, nostalgia: 1 }, nostalgia_inicio: '2026-12-07' };
  assert.strictEqual(Motores.cotaHoje('conta', cfg, {}, '2026-12-05'), 0, 'sábado');
  assert.strictEqual(Motores.cotaHoje('conta', cfg, {}, '2026-12-04'), 1, 'sexta');
  assert.strictEqual(Motores.cotaHoje('nostalgia', cfg, {}, '2026-12-06'), 0);
  assert.strictEqual(Motores.cotaHoje('nostalgia', cfg, {}, '2026-12-07'), 1);
  const E = { pesos: { acervo: 0.5 } };
  const dias = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((d) => Motores.cotaHoje('acervo', cfg, E, d));
  assert.deepStrictEqual(dias.sort(), [0, 0, 1, 1]);
});

test('passo dos motores no piloto: cria a Conta do dono e os Reels pelo Studio; descarte e tema usado não voltam', async () => {
  novo();
  const studios = [];
  const studio = { criar: async (o) => { studios.push(o); return { id: `st_${studios.length}` }; } };
  const cfg = { mix: { conta: 1, acervo: 1, nostalgia: 1 }, nostalgia_inicio: '2026-12-01' };
  const est = { criados: [] }; const r = { avisos: [] };
  const deps = { studio, postsRaioX: [{ id: '9', tipo: 'reel', em: '2026-03-01T10:00:00Z', alcance: 90000, envios: 4500, legenda: 'Se você nasceu entre os anos 80 e 90, você lembra disso. A loja que mudou tudo.' }], criarConta: (p, o) => Conta.criar(p, { ...o, deps: { ...o.deps, arte: arteFalsa, sharp: sharpFalso } }) };
  await Motores.passo(cfg, est, r, { agora: SP('2026-12-02', '09:00'), deps });
  assert.deepStrictEqual(est.criados.map((x) => x.linha).sort(), ['acervo', 'conta', 'nostalgia']);
  const conta = est.criados.find((x) => x.linha === 'conta'); assert.strictEqual(conta.estado, 'concluida');
  assert.ok((await ler(conta.id)).filtro?.ok, 'filtro aplicado na hora');
  const acervo = studios.find((o) => o.motor.id === 'acervo');
  assert.strictEqual(acervo.motor.pauta, 'ac:9', 'o campeão do Raio-X vem antes das sementes');
  assert.strictEqual(acervo.formato, 'reels'); assert.ok(acervo.texto.length >= 200);
  const nost = studios.find((o) => o.motor.id === 'nostalgia'); assert.strictEqual(nost.teste_reel, true, 'os 5 primeiros da nostalgia são Reel de teste');
  assert.ok(est.criados.filter((x) => x.via === 'studio').every((x) => x.estado === 'em_andamento'));
  // de novo no mesmo dia: a cota está cheia
  await Motores.passo(cfg, est, r, { agora: SP('2026-12-02', '10:00'), deps });
  assert.strictEqual(est.criados.length, 3);
  // no dia seguinte, os temas usados não se repetem e o descartado também não volta
  const E = await Motores.lerEstado(); E.descarte = ['sobra_marketplace', 'desconto_25']; await Motores.gravarEstado(E);
  await Motores.passo(cfg, est, r, { agora: SP('2026-12-03', '09:00'), deps });
  const contas = est.criados.filter((x) => x.linha === 'conta').map((x) => x.motor_pauta);
  assert.strictEqual(new Set(contas).size, contas.length);
  assert.ok(!contas.slice(1).some((p) => ['sobra_marketplace', 'desconto_25'].includes(p)), contas.join(','));
  assert.notStrictEqual(studios.filter((o) => o.motor.id === 'acervo')[1].motor.pauta, 'ac:9');
});

test('variação devida vem antes do banco e consome uma das 3', async () => {
  novo();
  await Motores.gravarEstado({ variacoes: [{ motor: 'conta', pauta: 'frete_gratis', base: 'c_campeao', abertura: 'x', restantes: 3, proxima_em: new Date(SP('2026-12-02', '00:00')).toISOString(), ate: new Date(SP('2026-12-12', '00:00')).toISOString() }], usados: [{ motor: 'conta', pauta: 'frete_gratis', content_id: 'c_campeao', em: new Date(SP('2026-11-30', '09:00')).toISOString() }] });
  const est = { criados: [] }; const r = { avisos: [] };
  await Motores.passo({ mix: { conta: 1 } }, est, r, { agora: SP('2026-12-02', '09:00'), deps: { criarConta: (p, o) => Conta.criar(p, { ...o, deps: { ...o.deps, arte: arteFalsa, sharp: sharpFalso } }) } });
  const c = await ler(est.criados[0].id);
  assert.deepStrictEqual([c.motor.pauta, c.motor.variacao_de, c.motor.variante], ['frete_gratis', 'c_campeao', 1]);
  const E = await Motores.lerEstado(); assert.strictEqual(E.variacoes[0].restantes, 2);
  assert.ok(c.filtro.ok, 'variação de campeão passa no "sem repetição"');
});

test('aprovação: peça de motor que não passa no filtro é recusada (409)', async () => {
  novo();
  const c = M.novoConteudo({ titulo: 'x', formato: 'carrossel', origem: { tipo: 'formato' } });
  M.criarVersao(c, { slides: [{ id: 's1', texto: 'sem número nenhum' }], legenda: 'x', legenda_claim_ids: [], cta: '', hashtags: [] }, { quem: 'sistema', rotulo: 't' });
  c.motor = { id: 'conta', pauta: 'x' }; c.ficha = { envio_para: '', ideia: 'x' };
  await assert.rejects(Motores.exigirFiltro(c), (e) => e.status === 409 && /Abertura/.test(e.message) && /Envio/.test(e.message));
  assert.strictEqual(await Motores.exigirFiltro({ titulo: 'sem motor' }), null, 'conteúdo fora dos motores não passa pelo filtro');
});

test('acompanhar: Reel do Studio pronto vira "concluída" com o filtro aplicado; erro vira erro', async () => {
  novo();
  const a = arm.armazem();
  const ok = M.novoConteudo({ titulo: 'Reel', formato: 'reels', origem: { tipo: 'texto' } }); ok.id = 'st_ok'; ok.status = 'em_revisao'; ok.studio = { estado: 'pronto' };
  M.criarVersao(ok, { slides: [{ id: 's1', texto: 'Em 2004 o Orkut chegou' }], legenda: 'x', legenda_claim_ids: [], cta: '', hashtags: [] }, { quem: 'sistema', rotulo: 't' });
  ok.motor = { id: 'nostalgia', pauta: 'no:orkut' }; ok.ficha = { envio_para: 'quem vende', ideia: 'Orkut', reconhecivel: true, fontes: [{}] };
  const ruim = M.novoConteudo({ titulo: 'R2', formato: 'reels', origem: { tipo: 'texto' } }); ruim.id = 'st_ruim'; ruim.status = 'rascunho'; ruim.studio = { estado: 'erro', erro: 'pesquisa falhou' };
  await a.conteudos.salvar(ACCOUNT.ig_id, ok.id, ok, 0); await a.conteudos.salvar(ACCOUNT.ig_id, ruim.id, ruim, 0);
  const agora = Date.now();
  const est = { criados: [{ id: 'st_ok', via: 'studio', estado: 'em_andamento', linha: 'nostalgia', titulo: 'Reel', em: new Date(agora - 60000).toISOString() }, { id: 'st_ruim', via: 'studio', estado: 'em_andamento', linha: 'acervo', titulo: 'R2', em: new Date(agora - 60000).toISOString() }] };
  const r = { avisos: [] };
  await Motores.acompanhar(est, r, { agora });
  assert.deepStrictEqual(est.criados.map((x) => x.estado), ['concluida', 'erro']);
  assert.ok((await ler('st_ok')).filtro);
  assert.match(r.avisos.join(' '), /pesquisa falhou/);
});

test('placar: a ficha leva o motor; a coleta chama o ciclo e o relatório sai uma vez na segunda', async () => {
  novo();
  const c = M.novoConteudo({ titulo: 't', formato: 'carrossel', origem: { tipo: 'formato' } }); c.motor = { id: 'conta', pauta: 'frete_gratis' }; c.ficha = { abertura: 'Frete' };
  assert.deepStrictEqual([Placar.fichaDe(c).motor, Placar.fichaDe(c).motor_pauta, Placar.fichaDe(c).abertura], ['conta', 'frete_gratis', 'Frete']);
  const avisos = [];
  const segunda = SP('2026-12-07', '09:00');
  const posts = [{ id: 'p1', publicado_em: new Date(segunda - 3 * DIA).toISOString(), alcance: 4000, compartilhamentos: 80, curtidas: 100, maduro: true, ficha: { motor: 'conta', motor_pauta: 'frete_gratis', content_id: 'c1' } }];
  const r1 = await Motores.aposColeta(posts, { agora: segunda, deps: { notificar: async (o) => avisos.push(o) } });
  assert.ok(r1.relatorio); assert.strictEqual(avisos.length, 1);
  assert.strictEqual(r1.decisoes[0].classe, 'campeao');
  const r2 = await Motores.aposColeta(posts, { agora: segunda + 3600000, deps: { notificar: async (o) => avisos.push(o) } });
  assert.strictEqual(r2.relatorio, null, 'uma vez por semana'); assert.strictEqual(avisos.length, 1);
  const E = await Motores.lerEstado(); assert.strictEqual(E.variacoes[0].pauta, 'frete_gratis');
});
