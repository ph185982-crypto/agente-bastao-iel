// Posts agendados. Parte pura sempre; a fila em Postgres real quando PICO_TEST_PG estiver definido.
const test = require('node:test');
const assert = require('node:assert/strict');
const AG = require('./agendados');

const VIDEO = (n) => `https://abc123.public.blob.vercel-storage.com/agendados/${n}-x1.mp4`;
function calendario(n = 18, inicio = '2026-12-17') {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const d = new Date(`${inicio}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i - 1);
    const data = d.toISOString().slice(0, 10); const nn = String(i).padStart(2, '0');
    out.push({ ordem: i, data, arquivo: `${nn}_${data}_video_${nn}.mp4`, titulo: `Vídeo ${nn}`, tipo: i % 2 ? 'Podcast Quero Mais' : 'TV - Conectados em Cristo',
      horario_instagram: '19:00', horario_linkedin: '08:30', legenda_instagram: `Legenda IG ${nn} (teste) #empreendedorismo #shopee`, legenda_linkedin: `Legenda LI ${nn}: pergunta? #Ecommerce #Varejo`, status: 'programar' });
  }
  return out;
}

test('datas: 19:00 e 08:30 de Brasília viram 22:00 e 11:30 UTC', () => {
  assert.equal(AG.paraUtc('2026-12-17', '19:00').toISOString(), '2026-12-17T22:00:00.000Z');
  assert.equal(AG.paraUtc('2026-12-17', '08:30').toISOString(), '2026-12-17T11:30:00.000Z');
  assert.equal(AG.paraUtc('17/12/2026', '08:30'), null);
  assert.equal(AG.diaBrasilia('2026-12-18T01:00:00Z'), '2026-12-17', 'meia-noite UTC ainda é o dia anterior em Brasília');
});

test('calendário: valida padrão do arquivo, datas e ordens únicas, legenda, e barra os cortes do Fedato', () => {
  assert.equal(AG.validarCalendario(calendario()).length, 18);
  const ruim = calendario(3); ruim[1].data = ruim[0].data;
  assert.throws(() => AG.validarCalendario(ruim), /repetida/);
  const fed = calendario(2); fed[1].arquivo = fed[1].arquivo.replace('video', 'fedato');
  assert.throws(() => AG.validarCalendario(fed), /Fedato/);
  const semLeg = calendario(1); semLeg[0].legenda_linkedin = '  ';
  assert.throws(() => AG.validarCalendario(semLeg), /falta legenda/);
  const data = calendario(1); data[0].arquivo = '01_2026-12-18_video_01.mp4';
  assert.throws(() => AG.validarCalendario(data), /não bate/);
});

test('LinkedIn: legenda vai igual, só codificada (reservados com barra, hashtag clicável)', () => {
  assert.equal(AG.commentaryLinkedin('Oi (teste)! #Ecommerce e #Varejo_BR.'), 'Oi \\(teste\\)! {hashtag|\\#|Ecommerce} e {hashtag|\\#|Varejo\\_BR}.');
});

test('interruptor: POSTAGEM_ATIVA manda; sem ela vale a tela (começa desligado)', () => {
  assert.deepEqual(AG.chave({ POSTAGEM_ATIVA: 'true' }, { ativo: false }), { ativo: true, origem: 'variavel' });
  assert.deepEqual(AG.chave({ POSTAGEM_ATIVA: 'false' }, { ativo: true }), { ativo: false, origem: 'variavel' });
  assert.deepEqual(AG.chave({}, {}), { ativo: false, origem: 'tela' });
  assert.deepEqual(AG.chave({}, { ativo: true }), { ativo: true, origem: 'tela' });
});

// ── Fila em Postgres real ────────────────────────────────────────────────────
const PG = process.env.PICO_TEST_PG;
const pular = !PG && 'defina PICO_TEST_PG para rodar';

async function novoBanco() {
  const A = require('./armazem');
  const a = A.postgres({ url: PG });
  await a.sql('drop table if exists posts_agendados');
  await a.sql("delete from pico_config where conta = '74541076144'");
  return a;
}
const resp = (status, corpo, cab = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => cab[k.toLowerCase()] ?? null }, text: async () => (corpo == null ? '' : JSON.stringify(corpo)), json: async () => corpo, arrayBuffer: async () => new Uint8Array(1000).buffer });

function fakes({ agora, igFalha = null } = {}) {
  const chamadas = []; let n = 0;
  const graph = async (metodo, caminho, params = {}) => {
    chamadas.push({ rede: 'ig', metodo, caminho, params });
    if (metodo === 'POST' && caminho.endsWith('/media')) { if (igFalha) throw igFalha; return { id: `c${++n}` }; }
    if (metodo === 'GET' && params.fields === 'status_code,status') return { status_code: 'FINISHED' };
    if (metodo === 'POST' && caminho.endsWith('/media_publish')) return { id: `m${n}` };
    if (metodo === 'GET' && params.fields === 'permalink') return { permalink: `https://www.instagram.com/reel/${caminho}/` };
    return {};
  };
  const fetch = async (url, init = {}) => {
    chamadas.push({ rede: 'li', metodo: init.method || 'GET', url: String(url), corpo: init.body && typeof init.body === 'string' ? JSON.parse(init.body) : null });
    if (String(url).startsWith('https://abc123.public.blob')) return resp(200, null);
    if (url.includes('initializeUpload')) return resp(200, { value: { video: 'urn:li:video:V1', uploadToken: '', uploadInstructions: [{ uploadUrl: 'https://up.linkedin/1', firstByte: 0, lastByte: 599 }, { uploadUrl: 'https://up.linkedin/2', firstByte: 600, lastByte: 999 }] } });
    if (url.startsWith('https://up.linkedin/')) return resp(200, null, { etag: `e${url.slice(-1)}` });
    if (url.includes('finalizeUpload')) return resp(200, {});
    if (url.includes('/rest/videos/')) return resp(200, { status: 'AVAILABLE' });
    if (url.endsWith('/rest/posts') && init.method === 'POST') return resp(201, null, { 'x-restli-id': 'urn:li:share:P1' });
    if (url.includes('/rest/posts/') && init.method === 'DELETE') return resp(204, null);
    return resp(404, { message: 'nada' });
  };
  const linkedin = {
    lerCfg: async () => ({ token: 'cifrado', pessoa: 'urn:li:person:abc', expira_em: new Date(agora() + 50 * 86400000).toISOString() }),
    decifrar: () => 'tok', cliente: require('./linkedin').cliente, estado: async () => ({ conectado: true, dias_para_vencer: 50 }),
  };
  const avisos = [];
  return { chamadas, avisos, deps: { graph, igId: 'IG1', fetch, linkedin, sleep: async () => {}, pollMs: 1, agora, notificar: async (o) => { avisos.push(o.corpo); }, env: {} } };
}

test('fila: importa 36 linhas, simulação confere datas; só publica com a chave ligada, no horário, um por rede por dia', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario();
  const videos = Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }]));
  const imp = await AG.importar({ calendario: cal, videos }, { a });
  assert.deepEqual(imp, { gravadas: 36, mantidas: 0, sem_video: [] });
  await assert.rejects(() => AG.importar({ calendario: cal, videos: { [cal[0].arquivo]: { url: 'https://drive.google.com/x.mp4' } } }, { a }), /fora do armazenamento/);

  const sim = await AG.simulacao({ a });
  assert.equal(sim.total, 36); assert.deepEqual(sim.por_rede, { instagram: 18, linkedin: 18 });
  assert.equal(sim.primeira, '2026-12-17'); assert.equal(sim.ultima, '2027-01-03'); assert.deepEqual(sim.duplicadas, []);
  assert.match(sim.linhas[0].quando, /17\/12\/2026.*08:30/);

  let t = Date.parse('2026-12-17T11:31:00Z');
  const f = fakes({ agora: () => t });
  const deps = { ...f.deps, armazem: a };
  let r = await AG.rodada({ deps });
  assert.equal(r.ativo, false); assert.equal(f.chamadas.length, 0, 'desligado não chama rede nenhuma');

  await AG.definirAtivo(true, { a, env: {} });
  r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.ordem, x.resultado]), [['linkedin', 1, 'publicado']], '08:31: só o LinkedIn do dia');
  const post = f.chamadas.find((c) => c.url?.endsWith('/rest/posts'));
  assert.equal(post.corpo.visibility, 'PUBLIC'); assert.equal(post.corpo.content.media.id, 'urn:li:video:V1'); assert.equal(post.corpo.author, 'urn:li:person:abc');
  assert.match(post.corpo.commentary, /\{hashtag\|\\#\|Ecommerce\}/);
  assert.deepEqual(f.chamadas.find((c) => c.url?.includes('finalizeUpload')).corpo.finalizeUploadRequest.uploadedPartIds, ['e1', 'e2']);

  r = await AG.rodada({ deps });
  assert.equal(r.resultados.length, 0, 'mesma hora de novo: nada (não publica duas vezes)');

  t = Date.parse('2026-12-17T22:01:00Z');
  r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.ordem, x.resultado]), [['instagram', 1, 'publicado']]);
  const cont = f.chamadas.find((c) => c.caminho === 'IG1/media');
  assert.equal(cont.params.media_type, 'REELS'); assert.equal(cont.params.share_to_feed, true); assert.equal(cont.params.video_url, VIDEO(1));
  assert.equal(cont.params.caption, cal[0].legenda_instagram, 'legenda exatamente como no calendário');

  // Dia seguinte cedo: o IG do dia 18 ainda não chegou a hora; o LinkedIn sim.
  t = Date.parse('2026-12-18T11:45:00Z');
  r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.ordem]), [['linkedin', 2]]);

  // Reimportar não mexe no que já saiu.
  const imp2 = await AG.importar({ calendario: cal, videos }, { a });
  assert.equal(imp2.mantidas, 3); assert.equal(imp2.gravadas, 33);
  const lista = await AG.listar({ a });
  assert.equal(lista.filter((l) => l.status === 'publicado').length, 3);
  assert.ok(lista.find((l) => l.rede === 'instagram' && l.ordem === 1).permalink.includes('instagram.com'));
  await a.fechar();
});

test('fila: falha tenta 3 vezes com 10 min de intervalo, depois erro e aviso; repetir e empurrar datas', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(3);
  await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  await AG.definirAtivo(true, { a, env: {} });
  let t = Date.parse('2026-12-17T22:00:30Z');
  const falha = Object.assign(new Error('A Meta recusou.'), { meta: { tipo: 'outro', amigavel: 'A Meta recusou a publicação.', mensagem_original: 'Invalid parameter' } });
  const f = fakes({ agora: () => t, igFalha: falha });
  const deps = { ...f.deps, armazem: a, linkedin: { ...f.deps.linkedin } };
  // LinkedIn das 08:30 do dia 17 já "passou" há mais de 12 h? Não: 08:30 → 19:00 são 10,5 h; ele sai junto.
  let r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['instagram', 'nova_tentativa'], ['linkedin', 'publicado']]);
  r = await AG.rodada({ deps });
  assert.equal(r.resultados.length, 0, 'espera os 10 min');
  t += 10 * 60000 + 1000; r = await AG.rodada({ deps });
  assert.equal(r.resultados[0].resultado, 'nova_tentativa');
  t += 10 * 60000 + 1000; r = await AG.rodada({ deps });
  assert.equal(r.resultados[0].resultado, 'erro');
  assert.equal(f.avisos.length, 1); assert.match(f.avisos[0], /Instagram @pedro_destrava: o post 01.*3 tentativa/);
  const linha = (await AG.listar({ a })).find((l) => l.rede === 'instagram' && l.ordem === 1);
  assert.equal(linha.status, 'erro'); assert.match(linha.erro, /Invalid parameter/);

  // Empurrar 2 dias: o IG 01 (erro) e tudo o que não saiu vão 2 dias para frente; o LinkedIn 01 (publicado) fica.
  const sim = await AG.empurrar(2, { a });
  const ig = sim.linhas.filter((l) => l.rede === 'instagram').map((l) => l.quando.match(/\d{2}\/\d{2}\/\d{4}/)[0]);
  assert.deepEqual(ig, ['19/12/2026', '20/12/2026', '21/12/2026']);
  const li = sim.linhas.filter((l) => l.rede === 'linkedin').map((l) => [l.quando.match(/\d{2}\/\d{2}\/\d{4}/)[0], l.status]);
  assert.deepEqual(li, [['17/12/2026', 'publicado'], ['20/12/2026', 'pendente'], ['21/12/2026', 'pendente']]);
  assert.equal((await AG.listar({ a })).find((l) => l.rede === 'instagram' && l.ordem === 1).status, 'pendente');

  // Reimportar o mesmo calendário (ex.: para enviar mais vídeos) não desfaz o empurrão e ainda grava o vídeo novo.
  const cal3 = calendario(3);
  await AG.importar({ calendario: cal3, videos: { [cal3[2].arquivo]: { url: VIDEO(9), bytes: 2000 } } }, { a });
  const depois = (await AG.listar({ a })).filter((l) => l.rede === 'instagram');
  assert.deepEqual(depois.map((l) => l.quando.match(/\d{2}\/\d{2}\/\d{4}/)[0]), ['19/12/2026', '20/12/2026', '21/12/2026']);
  assert.equal(depois.find((l) => l.ordem === 3).video_url, VIDEO(9));
  await a.fechar();
});

test('fila: horário que passou há mais de 12 h não sai atrasado; teste do IG é Trial Reel e o do LinkedIn só para conexões', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(2);
  await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  let t = Date.parse('2026-12-16T15:00:00Z');
  const f = fakes({ agora: () => t });
  const deps = { ...f.deps, armazem: a };

  const ti = await AG.testar('instagram', { deps });
  assert.equal(ti.resultado, 'publicado');
  const c = f.chamadas.find((x) => x.caminho === 'IG1/media');
  assert.equal(c.params.trial_params, JSON.stringify({ graduation_strategy: 'MANUAL' })); assert.equal(c.params.share_to_feed, undefined);
  const tl = await AG.testar('linkedin', { deps });
  assert.equal(tl.resultado, 'publicado');
  assert.equal(f.chamadas.filter((x) => x.url?.endsWith('/rest/posts')).at(-1).corpo.visibility, 'CONNECTIONS');
  await assert.rejects(() => AG.testar('linkedin', { deps }), /Apague o teste/);
  assert.deepEqual(await AG.apagarTesteLinkedin({ deps }), { apagado: 'urn:li:share:P1' });
  // Testes não contam para o "um por dia" nem tocam nas linhas oficiais.
  assert.equal((await AG.listar({ a })).filter((l) => !l.teste && l.status !== 'pendente').length, 0);

  await AG.definirAtivo(true, { a, env: {} });
  t = Date.parse('2026-12-18T23:00:00Z'); // 18/12 20:00 em Brasília: o dia 17 inteiro passou
  const r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.ordem]), [['instagram', 2], ['linkedin', 2]]);
  const l17 = (await AG.listar({ a })).filter((l) => !l.teste && l.ordem === 1);
  assert.deepEqual(l17.map((l) => l.status), ['erro', 'erro']);
  assert.ok(f.avisos.some((x) => /passaram do horário/.test(x)));
  await a.fechar();
});

test('fila: resposta perdida na publicação final não publica de novo (confere a legenda no perfil)', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(1);
  await AG.importar({ calendario: cal, videos: { [cal[0].arquivo]: { url: VIDEO(1), bytes: 1000 } } }, { a });
  await AG.definirAtivo(true, { a, env: {} });
  let t = Date.parse('2026-12-17T22:00:30Z');
  const f = fakes({ agora: () => t });
  let publicou = 0;
  const graph = async (metodo, caminho, params) => {
    if (caminho.endsWith('/media_publish')) { publicou++; throw new Error('socket hang up'); }
    if (metodo === 'GET' && caminho === 'IG1/media') return { data: [{ id: 'm77', caption: cal[0].legenda_instagram, permalink: 'https://www.instagram.com/reel/x/' }] };
    return f.deps.graph(metodo, caminho, params);
  };
  const deps = { ...f.deps, graph, armazem: a, linkedin: { ...f.deps.linkedin, estado: async () => ({}) } };
  let r = await AG.rodada({ deps });
  assert.equal(r.resultados.find((x) => x.rede === 'instagram').resultado, 'aguardando');
  t += 15 * 60000;
  r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['instagram', 'publicado']]);
  assert.equal(publicou, 1, 'media_publish chamado uma vez só');
  assert.equal((await AG.listar({ a })).find((l) => l.rede === 'instagram').media_id, 'm77');
  await a.fechar();
});

test('fila: tabela antiga ganha "cancelado" e erro_detalhe; cancelar só mexe no que não saiu e nada volta sozinho', { skip: pular }, async () => {
  const a = await novoBanco();
  // Tabela criada pela versão anterior (check sem "cancelado", sem erro_detalhe).
  const antigo = AG.SCHEMA.replace(", 'cancelado')),", ")),").replace(/-- 27\/12[\s\S]*end \$\$;/, '');
  await a.sql(antigo.replace(/'erro', 'cancelado'/g, "'erro'").replace(" and status <> 'cancelado'", ''));
  const cal = calendario(6);
  await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  await a.sql("update posts_agendados set status = 'publicado', media_id = 'm1' where rede = 'instagram' and ordem = 5");
  const r = await AG.cancelar({ rede: 'instagram', ordens: [2, 3, 4, 5, 6, 40] }, { a });
  assert.deepEqual(r.canceladas, [2, 3, 4, 6]);
  assert.deepEqual(r.nao_mexidas, [{ ordem: 5, status: 'publicado' }]);
  assert.deepEqual(r.nao_existem, [40]);
  const linhas = await AG.listar({ a });
  assert.equal(linhas.filter((l) => l.rede === 'linkedin' && l.status === 'pendente').length, 6, 'LinkedIn fica como está');
  // Empurrar, reimportar e repetir não reativam a cancelada.
  await AG.empurrar(1, { a });
  await AG.importar({ calendario: cal, videos: {} }, { a });
  const ig = (await AG.listar({ a })).filter((l) => l.rede === 'instagram');
  assert.deepEqual(ig.map((l) => [l.ordem, l.status]), [[1, 'pendente'], [2, 'cancelado'], [3, 'cancelado'], [4, 'cancelado'], [5, 'publicado'], [6, 'cancelado']]);
  await assert.rejects(() => AG.repetir(ig[1].id, { a }), /Só dá para repetir/);
  const sim = await AG.simulacao({ a });
  assert.equal(sim.por_rede.instagram, 2); assert.equal(sim.canceladas.length, 4);
  await a.fechar();
});

test('fila: pausar uma rede só; a outra continua saindo, e a pausada não vira "atrasada"', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(2);
  await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  await AG.definirAtivo(true, { a, env: {} });
  assert.deepEqual(await AG.pausarRede('instagram', true, { a }), { pausadas: ['instagram'] });
  let t = Date.parse('2026-12-17T22:00:30Z');
  const f = fakes({ agora: () => t });
  const deps = { ...f.deps, armazem: a };
  let r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['linkedin', 'publicado']]);
  assert.deepEqual(r.pausadas, ['instagram']);
  t += 13 * 3600000; r = await AG.rodada({ deps });
  assert.equal((await AG.listar({ a })).find((l) => l.rede === 'instagram' && l.ordem === 1).status, 'pendente', 'pausada não vira erro de atraso');
  assert.equal(f.chamadas.filter((c) => c.rede === 'ig').length, 0, 'nenhuma chamada ao Instagram');
  await AG.pausarRede('instagram', false, { a });
  assert.deepEqual((await AG.painel({ a, env: {}, deps: { linkedin: f.deps.linkedin, meta: { config: () => ({}) } } })).pausadas, []);
  await a.fechar();
});

test('fila: recusa da Meta grava code, subcode, fbtrace_id, etapa e status do contêiner', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(1);
  await AG.importar({ calendario: cal, videos: { [cal[0].arquivo]: { url: VIDEO(1), bytes: 1000 } } }, { a });
  await AG.definirAtivo(true, { a, env: {} });
  const t = Date.parse('2026-12-17T22:00:30Z');
  const f = fakes({ agora: () => t });
  const graph = async (metodo, caminho, params = {}) => {
    if (metodo === 'POST' && caminho.endsWith('/media_publish')) throw Object.assign(new Error('Fatal'), { meta: { code: -1, subcode: 2207032, fbtrace_id: 'AbC', tipo: 'outro', amigavel: 'A Meta recusou a publicação.', mensagem_original: 'Fatal' } });
    if (metodo === 'GET' && params.fields === 'status_code,status') return { status_code: 'FINISHED', status: 'Finished: Media has been uploaded' };
    return f.deps.graph(metodo, caminho, params);
  };
  await AG.rodada({ deps: { ...f.deps, graph, armazem: a } });
  const l = (await AG.listar({ a })).find((x) => x.rede === 'instagram');
  assert.equal(l.status, 'pendente');
  assert.equal(l.erro_detalhe.etapa, 'media_publish'); assert.equal(l.erro_detalhe.code, -1); assert.equal(l.erro_detalhe.error_subcode, 2207032);
  assert.equal(l.erro_detalhe.fbtrace_id, 'AbC'); assert.equal(l.erro_detalhe.container_status.status_code, 'FINISHED');
  await a.fechar();
});

test('diagnóstico do Instagram cria o contêiner e lê o status, mas nunca publica', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(1);
  await AG.importar({ calendario: cal, videos: { [cal[0].arquivo]: { url: VIDEO(1), bytes: 1000 } } }, { a });
  const f = fakes({ agora: () => Date.now() });
  const d = await AG.diagnosticarInstagram(1, { deps: { ...f.deps, armazem: a } });
  assert.deepEqual(d.passos.map((p) => p.passo), ['conta', 'limite', 'criar_container', 'status_container']);
  assert.equal(f.chamadas.filter((c) => c.caminho?.endsWith('/media_publish')).length, 0);
  assert.equal((await AG.listar({ a }))[0].status, 'pendente', 'a fila não muda');
  await a.fechar();
});

test('@avanteza.oficial: rede própria, com token e id próprios; sem as variáveis não publica com a conta do Pedro', { skip: pular }, async () => {
  const a = await novoBanco();
  const cal = calendario(2, '2027-01-06').map((l) => ({ ...l, horario_avanteza: '12:00', legenda_avanteza: `${l.legenda_instagram} (avz)`, conteudo_ia: 'sim' }));
  cal.push({ ...calendario(3, '2027-01-06')[2] }); // linha sem @avanteza.oficial: só as duas redes antigas
  const imp = await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  assert.equal(imp.gravadas, 8);
  const sim = await AG.simulacao({ a });
  assert.deepEqual(sim.por_rede, { instagram: 3, linkedin: 3, instagram_avanteza: 2 });
  assert.match(sim.linhas.find((l) => l.rede === 'instagram_avanteza').quando, /12:00/);
  await AG.definirAtivo(true, { a, env: {} });
  const t = Date.parse('2027-01-06T15:00:30Z'); // 12:00 de Brasília
  const f = fakes({ agora: () => t }); const g = fakes({ agora: () => t });
  // Sem as variáveis da Avanteza: erro de configuração, e a conta do Pedro não é chamada.
  let r = await AG.rodada({ deps: { ...f.deps, armazem: a, env: {} } });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['linkedin', 'publicado'], ['instagram_avanteza', 'nova_tentativa']]);
  assert.match(r.resultados[1].motivo, /META_AVANTEZA_PAGE_ACCESS_TOKEN/);
  assert.equal(f.chamadas.filter((c) => c.rede === 'ig').length, 0);
  // Com a conta própria: publica nela.
  await a.sql("update posts_agendados set tentar_apos = null where rede = 'instagram_avanteza'");
  r = await AG.rodada({ deps: { ...f.deps, armazem: a, graphAvanteza: g.deps.graph, igIdAvanteza: 'AVZ1' } });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['instagram_avanteza', 'publicado']]);
  assert.ok(g.chamadas.some((c) => c.caminho === 'AVZ1/media' && /\(avz\)/.test(c.params.caption) && c.params.is_ai_generated === true), 'selo de IA vai no contêiner');
  assert.equal(f.chamadas.filter((c) => c.rede === 'ig').length, 0, 'nada na conta do Pedro');
  await a.fechar();
});

test('@avanteza.oficial sem variáveis próprias: usa o token do Estúdio só se a Página dele for a da Avanteza', { skip: pular }, async () => {
  const a = await novoBanco();
  // Calendário só com @avanteza.oficial e TikTok (sem @pedro_destrava e sem LinkedIn).
  const cal = calendario(1, '2027-01-06').map(({ horario_instagram, horario_linkedin, legenda_linkedin, ...l }) => ({ ...l, horario_avanteza: '12:00', horario_tiktok: '19:30' }));
  const videos = Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }]));
  assert.equal((await AG.importar({ calendario: cal, videos }, { a })).gravadas, 2);
  assert.deepEqual((await AG.listar({ a })).map((l) => l.rede), ['instagram_avanteza', 'tiktok']);
  const { horario_avanteza, horario_tiktok, ...semRede } = cal[0];
  assert.throws(() => AG.validarCalendario([semRede]), /problema/);
  await AG.definirAtivo(true, { a, env: {} });
  const t = Date.parse('2027-01-06T15:00:30Z'); const f = fakes({ agora: () => t });
  const meta = { config: () => ({ token: 'tk', igId: 'IG_PEDRO' }) }; let dono = { id: 'IG_PEDRO', username: 'pedro_destrava' };
  const chamadas = []; const graph = async (m, c, p, o = {}) => { chamadas.push([m, c, o.conta?.igId]); return c === 'me' ? { instagram_business_account: dono } : f.deps.graph(m, c, p); };
  const deps = { ...f.deps, armazem: a, env: {}, meta, graph };
  // Token de outra Página: não publica em lugar nenhum.
  let r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['instagram_avanteza', 'nova_tentativa']]);
  assert.equal(chamadas.filter(([, c]) => c !== 'me').length, 0);
  assert.equal((await AG.painel({ a, env: {}, deps })).instagram_avanteza.configurado, false);
  // Token da Página Avanteza: publica na conta dela, nunca na do Pedro.
  dono = { id: 'AVZ9', username: 'avanteza.oficial' };
  assert.deepEqual((await AG.painel({ a, env: {}, deps })).instagram_avanteza, { configurado: true, origem: 'token_do_estudio', faltando: [] });
  await a.sql('update posts_agendados set tentar_apos = null');
  r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.resultado]), [['instagram_avanteza', 'publicado']]);
  assert.ok(chamadas.some(([m, c, id]) => m === 'POST' && c === 'AVZ9/media' && id === 'AVZ9'));
  assert.equal(chamadas.filter(([, c]) => c.startsWith('IG_PEDRO')).length, 0);
  await a.fechar();
});

// ── TikTok (29/12) ──────────────────────────────────────────────────────────
function fakeTiktok({ agora, opcoes = ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'], initErro = null, putCai = false, status = ['PUBLISH_COMPLETE'] } = {}) {
  const f = fakes({ agora }); const tk = []; const T = require('./tiktok'); let n = 0;
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.includes('tiktok')) return f.deps.fetch(url, init);
    tk.push({ url: u, metodo: init.method || 'GET', corpo: typeof init.body === 'string' ? JSON.parse(init.body) : null, bytes: Buffer.isBuffer(init.body) ? init.body.length : 0 });
    if (u.includes('creator_info')) return resp(200, { data: { privacy_level_options: opcoes, comment_disabled: false, duet_disabled: true, stitch_disabled: false }, error: { code: 'ok' } });
    if (u.includes('video/init')) return initErro ? resp(403, { error: { code: initErro, message: 'x' } }) : resp(200, { data: { publish_id: `v_pub~${++n}`, upload_url: `https://open-upload.tiktokapis.com/video/?id=${n}` }, error: { code: 'ok' } });
    if (u.startsWith('https://open-upload.')) { if (putCai) throw new Error('fetch failed'); return resp(201, null); }
    if (u.includes('status/fetch')) { const s = status.length > 1 ? status.shift() : status[0]; return resp(200, { data: { status: s, publicaly_available_post_id: s === 'PUBLISH_COMPLETE' ? [7412345678901234567n.toString()] : [], ...(s === 'FAILED' ? { fail_reason: 'video_pull_failed' } : {}) }, error: { code: 'ok' } }); }
    return resp(404, {});
  };
  const tiktok = { ...T, tokenAtual: async () => ({ token: 'tk', cfg: {} }), estado: async () => ({ configurado: true, conectado: true, nome: 'Pedro' }) };
  return { ...f, tk, deps: { ...f.deps, fetch, tiktok } };
}
const calTk = (n) => calendario(n, '2027-01-06').map((l) => ({ ...l, horario_linkedin: '', legenda_linkedin: '', horario_tiktok: '19:30', conteudo_ia: true }));
async function filaTk(n = 2) {
  const a = await novoBanco(); const cal = calTk(n);
  await AG.importar({ calendario: cal, videos: Object.fromEntries(cal.map((l) => [l.arquivo, { url: VIDEO(l.ordem), bytes: 1000 }])) }, { a });
  await AG.definirAtivo(true, { a, env: {} });
  await a.sql("update posts_agendados set status = 'cancelado' where rede = 'instagram'"); // aqui o assunto é só o TikTok
  return { a, cal };
}
const H_TK = Date.parse('2027-01-06T22:31:00Z'); // 19:31 de Brasília

test('calendário: LinkedIn e TikTok são opcionais por linha; a legenda do TikTok é a do Instagram', () => {
  const [l] = AG.validarCalendario(calTk(1));
  assert.equal(l.li, null); assert.equal(l.tk.toISOString(), '2027-01-06T22:30:00.000Z'); assert.equal(l.legTk, calTk(1)[0].legenda_instagram);
  const sem = calendario(1); assert.equal(AG.validarCalendario(sem)[0].tk, null);
  assert.throws(() => AG.validarCalendario([{ ...calTk(1)[0], horario_tiktok: '7 da noite' }]), /horário inválido/);
  assert.throws(() => AG.validarCalendario([{ ...calTk(1)[0], legenda_tiktok: 'x'.repeat(2201) }]), /TikTok com 2201/);
});

test('TikTok: publica público, com selo de IA e de conteúdo próprio, uma vez só por dia', { skip: pular }, async () => {
  const { a, cal } = await filaTk(); let t = H_TK; const f = fakeTiktok({ agora: () => t }); const deps = { ...f.deps, armazem: a };
  let r = await AG.rodada({ deps });
  assert.deepEqual(r.resultados.map((x) => [x.rede, x.ordem, x.resultado]), [['tiktok', 1, 'publicado']]);
  const init = f.tk.find((c) => c.url.includes('video/init')).corpo;
  assert.equal(init.post_info.title, cal[0].legenda_instagram); assert.equal(init.post_info.privacy_level, 'PUBLIC_TO_EVERYONE');
  assert.equal(init.post_info.is_aigc, true); assert.equal(init.post_info.brand_organic_toggle, true); assert.equal(init.post_info.disable_duet, true);
  assert.equal(f.tk.find((c) => c.metodo === 'PUT').bytes, 1000);
  r = await AG.rodada({ deps }); assert.equal(r.resultados.length, 0);
  await assert.rejects(() => a.sql("update posts_agendados set publicar_em = publicar_em - interval '23 hours' where rede = 'tiktok' and ordem = 2"), /um_por_dia/, 'o banco barra dois no mesmo dia');
  await a.sql("update posts_agendados set publicado_em = '2027-01-07T12:00:00Z' where rede = 'tiktok' and ordem = 1"); // 01 saiu atrasado, já no dia 7
  t = Date.parse('2027-01-07T22:31:00Z'); r = await AG.rodada({ deps }); assert.equal(r.resultados.length, 0, 'trava: a rede já publicou nesse dia');
  assert.equal(f.tk.filter((c) => c.url.includes('video/init')).length, 1);
  await a.fechar();
});

test('TikTok: espera o processamento terminar antes de marcar como publicado', { skip: pular }, async () => {
  const { a } = await filaTk(1); await a.sql("update posts_agendados set publicar_em = now() where rede = 'tiktok'");
  const f = fakeTiktok({ agora: Date.now, status: ['PROCESSING_UPLOAD', 'PROCESSING_UPLOAD', 'PUBLISH_COMPLETE'] });
  const r = await AG.rodada({ deps: { ...f.deps, armazem: a } });
  assert.equal(r.resultados[0].resultado, 'publicado'); assert.equal(f.tk.filter((c) => c.url.includes('status/fetch')).length, 3);
  await a.fechar();
});

test('TikTok: envio sem resposta não repete o post, confere o status do mesmo publish_id', { skip: pular }, async () => {
  const { a } = await filaTk(1); let t = H_TK; const f = fakeTiktok({ agora: () => t, putCai: true }); const deps = { ...f.deps, armazem: a };
  let r = await AG.rodada({ deps }); assert.equal(r.resultados[0].resultado, 'aguardando');
  t += 15 * 60000; r = await AG.rodada({ deps });
  assert.equal(r.resultados[0].resultado, 'publicado');
  assert.equal(f.tk.filter((c) => c.url.includes('video/init')).length, 1);
  await a.fechar();
});

test('TikTok: app sem auditoria ou conta sem post público vira erro claro na hora; nada sai como "Somente eu"', { skip: pular }, async () => {
  for (const cfg of [{ initErro: 'unaudited_client_can_only_post_to_private_accounts' }, { opcoes: ['SELF_ONLY'] }]) {
    const { a } = await filaTk(1); const f = fakeTiktok({ agora: () => H_TK, ...cfg });
    const r = await AG.rodada({ deps: { ...f.deps, armazem: a } });
    assert.equal(r.resultados[0].resultado, 'erro'); assert.match(r.resultados[0].motivo, /audit/);
    assert.equal(f.tk.filter((c) => c.metodo === 'PUT').length, 0); assert.equal(f.avisos.length, 1);
    await a.fechar();
  }
});

test('TikTok: recusa do vídeo tenta de novo com outro envio, até 3 vezes', { skip: pular }, async () => {
  const { a } = await filaTk(1); let t = H_TK; const f = fakeTiktok({ agora: () => t, status: ['FAILED'] }); const deps = { ...f.deps, armazem: a };
  const res = []; for (let i = 0; i < 4; i++) { res.push((await AG.rodada({ deps })).resultados[0]?.resultado); t += 11 * 60000; }
  assert.deepEqual(res, ['nova_tentativa', 'nova_tentativa', 'erro', undefined]);
  await a.fechar();
});

test('TikTok: banco antigo passa a aceitar a rede; painel mostra o estado sem segredo', { skip: pular }, async () => {
  const A = require('./armazem'); const a0 = await novoBanco(); await AG.listar({ a: a0 });
  await a0.sql("alter table posts_agendados drop constraint posts_agendados_rede_check, add constraint posts_agendados_rede_check check (rede in ('instagram', 'linkedin', 'instagram_avanteza'))");
  await a0.fechar();
  const a = A.postgres({ url: PG }); const cal = calTk(1);
  assert.equal((await AG.importar({ calendario: cal, videos: {} }, { a })).gravadas, 2);
  const p = await AG.painel({ a, env: {}, deps: { linkedin: { estado: async () => ({}) }, tiktok: { estado: async () => ({ configurado: false, conectado: false, venceu: false, nome: null, privacidade: null }) }, meta: { config: () => ({}) } } });
  assert.deepEqual(p.tiktok.faltando, ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']); assert.ok(p.redes.some((x) => x.id === 'tiktok'));
  assert.ok(!JSON.stringify(p.tiktok).includes('refresh'));
  await a.fechar();
});
