// Piloto automático: produção diária, janela de aviso, agenda e publicação no horário (sem publicar nada sem aprovação).
// node --test backend/lib/top/piloto.test.js
const test = require('node:test');
const assert = require('node:assert');
const arm = require('../armazem');
const Pi = require('./piloto');
const M = require('../../../static/contentModel');
const { ACCOUNT } = require('../account');

// Os testes de mecânica do piloto rodam com a configuração de antes dos 3 motores (motores desligados, plano já marcado
// como aplicado). Os motores têm os próprios testes (backend/lib/motores/motores.test.js e o teste do plano no fim deste arquivo).
const LEGADO = { motores_versao: 9, meta_dia: 40, mix: { frase: 10, noticia: 0, marca: 15, revelacao: 15, conta: 0, acervo: 0, nostalgia: 0 } };
const novo = (legado = true) => { const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m); if (legado) m.config.salvar(ACCOUNT.ig_id, { piloto: LEGADO, piloto_estado: { limpeza_fila_v: 1 } }); return m; };
// Desde 22/11 o mix padrão não tem notícia; os testes de mecânica de notícia ligam o mix antigo.
const COM_NOTICIAS = { mix: { frase: 10, noticia: 10, marca: 10, revelacao: 10 } };
const SP = (dia, hhmm) => Date.parse(`${dia}T${hhmm}:00-03:00`);
const ler = async (id) => (await arm.armazem().conteudos.obter(ACCOUNT.ig_id, id)).doc;

test('próximo horário: depois de agora + 10 min, pulando ocupados, e vira o dia', () => {
  const cfg = { ...Pi.PADRAO, horarios: ['09:00', '12:30', '20:00'] };
  assert.strictEqual(Pi.proximoHorario(cfg, [], SP('2026-10-29', '08:55')), new Date(SP('2026-10-29', '12:30')).toISOString());
  assert.strictEqual(Pi.proximoHorario(cfg, [new Date(SP('2026-10-29', '12:30')).toISOString()], SP('2026-10-29', '10:00')), new Date(SP('2026-10-29', '20:00')).toISOString());
  assert.strictEqual(Pi.proximoHorario(cfg, [], SP('2026-10-29', '21:00')), new Date(SP('2026-10-30', '09:00')).toISOString());
  // Grade do dia toda ocupada: sem limite diário, entra num horário extra do mesmo dia (não empurra para amanhã).
  const cheia = cfg.horarios.map((h) => new Date(SP('2026-10-29', h)).toISOString());
  const extra = Pi.proximoHorario(cfg, cheia, SP('2026-10-29', '08:00'));
  assert.strictEqual(extra.slice(0, 10), '2026-10-29');
  assert.ok(cheia.every((o) => Math.abs(Date.parse(o) - Date.parse(extra)) >= 25 * 60000));
});

test('configuração valida horários e limites', async () => {
  novo();
  await assert.rejects(Pi.salvarConfig({ horarios: ['25:00'] }), /HH:MM/);
  await assert.rejects(Pi.salvarConfig({ meta_dia: 61 }), /1 a 60/);
  await assert.rejects(Pi.salvarConfig({ mix: { frase: 41 } }), /mix\.frase/);
  await assert.rejects(Pi.salvarConfig({ mix: { frase: 0, noticia: 0, marca: 0 } }), /pelo menos um/);
  const m = await Pi.salvarConfig({ mix: { frase: 10, noticia: 5, marca: 3 } });
  assert.deepStrictEqual([m.mix, m.meta_dia], [{ frase: 10, noticia: 5, marca: 3, revelacao: 0, conta: 0, acervo: 0, nostalgia: 0, repost: 0, curiosidade: 0, historia: 0 }, 18], 'meta do dia vira a soma do mix');
  const c = await Pi.salvarConfig({ meta_dia: 6, horarios: ['18:00', '09:00'] });
  assert.deepStrictEqual([c.meta_dia, c.horarios], [6, ['09:00', '18:00']]);
});

test('rodada na janela de produção: escolhe a pauta de maior prioridade com link legível e cria o carrossel', async () => {
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = [];
  const deps = {
    descobrir: async () => ({ pautas: [
      { id: 'p1', titulo: 'Baixa', prioridade: 40, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/a' }] },
      { id: 'p2', titulo: 'Alta', prioridade: 90, fontes: [{ url: 'https://paywall.example/x' }, { url: 'https://agenciabrasil.ebc.com.br/b' }] },
      { id: 'p3', titulo: 'Sem link', prioridade: 99, fontes: [] }] }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
  };
  const r = await Pi.rodada({ agora: SP('2026-10-29', '06:00'), deps });
  assert.strictEqual(r.criado.titulo, 'Alta');
  assert.deepStrictEqual(criados[0], { url: 'https://agenciabrasil.ebc.com.br/b', titulo: 'Alta', origem: 'piloto', formato: 'estatico' }); // 'auto' sem placar: rodízio estatico/ensaio (tweet saiu da produção em 21/11)
  // fora da janela de produção não cria
  const r2 = await Pi.rodada({ agora: SP('2026-10-29', '23:50'), deps });
  assert.strictEqual(r2.criado, null);
});

test('janela de aprovação: um aviso só, com a contagem de prontos', async () => {
  novo(); const avisos = [];
  const cfg = await Pi.config();
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { piloto_estado: { dia: '2026-10-29', criados: [{ id: 'x1', dia: '2026-10-29', em: new Date(SP('2026-10-29', '05:00')).toISOString(), estado: 'concluida' }, { id: 'x2', dia: '2026-10-29', em: new Date(SP('2026-10-29', '05:30')).toISOString(), estado: 'concluida' }] } });
  const deps = { notificar: async (o) => { avisos.push(o); }, descobrir: async () => ({ pautas: [] }) };
  await Pi.rodada({ agora: SP('2026-10-29', '08:05'), deps });
  await Pi.rodada({ agora: SP('2026-10-29', '08:20'), deps });
  assert.strictEqual(avisos.length, 1);
  assert.match(avisos[0].corpo, /2 posts prontos/);
  assert.ok(cfg.janelas_aprovacao.includes('08:00'));
});

async function aprovado() {
  const c = M.novoConteudo({ titulo: 'Aprovado de teste' });
  M.criarVersao(c, { slides: [{ id: 's1', funcao: 'capa', layout: 'rep_capa', texto: 'x', claim_ids: [] }], legenda: '', cta: '', hashtags: [] }, { quem: 'sistema' });
  c.top = { estado: 'concluida' }; c.status = 'aprovado'; c.revisao = { ...(c.revisao || {}), aprovada_versao: M.versaoAtiva(c).id, hash_aprovado: M.versaoAtiva(c).hash };
  await arm.armazem().conteudos.salvar(ACCOUNT.ig_id, c.id, c, 0);
  return c;
}

test('aprovar agenda no próximo horário; no horário a rodada entrega para publicação', async () => {
  novo(); const c = await aprovado(); const enviados = [];
  const ag = await Pi.agendar(c.id, { agora: SP('2026-10-29', '10:00') });
  assert.strictEqual(ag.agenda.publicar_em, new Date(SP('2026-10-29', '11:00')).toISOString());
  assert.strictEqual((await ler(c.id)).studio.estado, 'agendado');
  const antes = await Pi.rodada({ agora: SP('2026-10-29', '10:30'), deps: { enfileirar: async (x) => enviados.push(x.id), descobrir: async () => ({ pautas: [] }) } });
  assert.deepStrictEqual(antes.publicados, []);
  const r = await Pi.rodada({ agora: SP('2026-10-29', '11:01'), deps: { enfileirar: async (x) => enviados.push(x.id), descobrir: async () => ({ pautas: [] }) } });
  assert.deepStrictEqual(r.publicados, [c.id]);
  assert.deepStrictEqual(enviados, [c.id]);
  assert.strictEqual((await ler(c.id)).studio.estado, 'publicando');
});

test('publicação pausada segura o item na agenda (não publica, não perde)', async () => {
  novo(); const c = await aprovado();
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { publish_paused: true });
  await Pi.agendar(c.id, { agora: SP('2026-10-29', '10:00') });
  const r = await Pi.rodada({ agora: SP('2026-10-29', '11:05'), deps: { enfileirar: async () => { throw new Error('não deveria'); }, descobrir: async () => ({ pautas: [] }) } });
  assert.deepStrictEqual(r.publicados, []);
  assert.ok(r.avisos.some((a) => /pausadas/.test(a)));
  assert.strictEqual((await Pi.resumoDoDia({ agora: SP('2026-10-29', '11:05') })).agenda.length, 1);
});

test('conteúdo que não está aprovado nunca é publicado pela agenda', async () => {
  novo(); const c = await aprovado();
  await Pi.agendar(c.id, { agora: SP('2026-10-29', '10:00') });
  const doc = await ler(c.id); doc.status = 'em_revisao'; doc.revisao.aprovada_versao = null;
  const reg = await arm.armazem().conteudos.obter(ACCOUNT.ig_id, c.id); await arm.armazem().conteudos.salvar(ACCOUNT.ig_id, c.id, doc, reg.rev);
  const r = await Pi.rodada({ agora: SP('2026-10-29', '11:05'), deps: { enfileirar: async () => { throw new Error('não deveria'); }, descobrir: async () => ({ pautas: [] }) } });
  assert.deepStrictEqual(r.publicados, []);
  assert.strictEqual((await Pi.resumoDoDia({ agora: SP('2026-10-29', '11:05') })).agenda.length, 0);
});

test('piloto desligado: não cria nada, mas publica o que já foi aprovado e agendado', async () => {
  novo(); const c = await aprovado(); const criados = []; const enviados = [];
  await Pi.salvarConfig({ ativo: false });
  await Pi.agendar(c.id, { agora: SP('2026-10-29', '10:00') });
  const r = await Pi.rodada({ agora: SP('2026-10-29', '11:02'), deps: { criar: async (o) => { criados.push(o); return { id: 'n' }; }, enfileirar: async (x) => enviados.push(x.id), descobrir: async () => ({ pautas: [{ id: 'p', titulo: 't', fontes: [{ url: 'https://agenciabrasil.ebc.com.br/x' }] }] }) } });
  assert.deepStrictEqual(enviados, [c.id]); assert.strictEqual(criados.length, 0); assert.match(r.motivo, /desligado/);
});

test('aprovação durante a rodada não some da agenda; rodada simultânea é recusada', async () => {
  novo(); const c = await aprovado(); let segunda;
  const deps = { descobrir: async () => {
    await Pi.agendar(c.id, { agora: SP('2026-10-29', '10:00') }); // Pedro aprova enquanto a rodada roda
    segunda = await Pi.rodada({ agora: SP('2026-10-29', '10:00'), deps: { descobrir: async () => ({ pautas: [] }) } });
    return { pautas: [] };
  } };
  await Pi.rodada({ agora: SP('2026-10-29', '10:00'), deps });
  assert.strictEqual(segunda.executou, false);
  assert.deepStrictEqual((await Pi.resumoDoDia({ agora: SP('2026-10-29', '10:01') })).agenda.map((x) => x.id), [c.id]);
  const outra = await Pi.rodada({ agora: SP('2026-10-29', '10:05'), deps: { descobrir: async () => ({ pautas: [] }) } });
  assert.strictEqual(outra.executou, true); // a trava foi liberada no fim
});

test('relógio: 5 min com produção; parado dorme até o próximo compromisso (30 a 50 min); correntes simultâneas caem na mesma chave', async () => {
  const R = require('./relogio'); const t = Date.parse('2026-10-29T10:00:05Z');
  const ativo = R.proximo({ avancados: [{ id: 'x', estado: 'em_andamento' }] }, t);
  assert.strictEqual(ativo.alvo, Date.parse('2026-10-29T10:05:00Z'));
  assert.strictEqual(R.proximo({ avancados: [{ id: 'x', estado: 'em_andamento' }] }, t + 20000).chave, ativo.chave);
  // parado e sem compromisso informado: teto de 50 min, na grade (duas correntes caem na mesma chave)
  assert.strictEqual(R.proximo({ avancados: [] }, t).alvo, Date.parse('2026-10-29T10:50:00Z'));
  assert.strictEqual(R.proximo(null, t + 60000).chave, R.proximo(null, t).chave);
  // compromisso em 40 min: acorda nele; em 2 ou 20 min: espera o mínimo de 30 (poupa a cota do Neon); em 3 h: teto de 50 min
  assert.strictEqual(R.proximo({ proxima_em: Date.parse('2026-10-29T10:40:00Z') }, t).alvo, Date.parse('2026-10-29T10:40:00Z'));
  assert.strictEqual(R.proximo({ proxima_em: Date.parse('2026-10-29T10:20:00Z') }, t).alvo, Date.parse('2026-10-29T10:31:00Z'));
  assert.strictEqual(R.proximo({ proxima_em: Date.parse('2026-10-29T10:02:00Z') }, t).alvo, Date.parse('2026-10-29T10:31:00Z'));
  assert.ok(R.proximo({ proxima_em: Date.parse('2026-10-29T13:00:00Z') }, t).alvo <= t + 50 * 60000);
  const nudge = []; assert.deepStrictEqual(await R.agendarEm(Date.parse('2026-10-29T10:15:00Z'), { agora: t, enviar: async (m, o) => nudge.push(o) }), { alvo: Date.parse('2026-10-29T10:15:00Z') });
  assert.strictEqual(nudge[0].delaySeconds, 895);
  assert.strictEqual(await R.agendarEm(Date.parse('2026-10-29T13:00:00Z'), { agora: t, enviar: async () => {} }), null); // longe: o tique normal chega antes
  const enviados = []; await R.agendarProxima({ criado: { id: 'n' } }, { agora: t, enviar: async (m, o) => enviados.push(o) });
  assert.strictEqual(enviados[0].delaySeconds, 295);
  assert.ok(await R.agendarProxima({}, { agora: t, enviar: async () => { throw new Error('fila fora'); } }) === null);
});

test('pauta de serviço fica fora da fila; descarte do Pedro abre vaga na meta', async () => {
  assert.ok(Pi.deServico('Saiba quais indicadores e balanços saem nesta 5ª feira'));
  assert.ok(Pi.deServico('Governo Lula: leia a agenda de ministros do governo nesta 5ª feira'));
  assert.ok(!Pi.deServico('TCU calcula alíquota da CBS em 11,3% para 2027'));
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = [];
  await Pi.salvarConfig({ meta_dia: 1, reserva: 0 });
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { piloto_estado: { dia: '2026-10-29', criados: [{ id: 'x1', dia: '2026-10-29', em: new Date(SP('2026-10-29', '05:00')).toISOString(), estado: 'concluida' }] } });
  const deps = { criar: async (o) => { criados.push(o); return { id: `n${criados.length}` }; }, descobrir: async () => ({ pautas: [{ id: 's', titulo: 'Saiba quais balanços saem hoje', fontes: [{ url: 'https://agenciabrasil.ebc.com.br/s' }] }, { id: 'p', titulo: 'Gasto público sobe 9%', fontes: [{ url: 'https://agenciabrasil.ebc.com.br/p' }] }] }) };
  assert.strictEqual((await Pi.rodada({ agora: SP('2026-10-29', '07:00'), deps })).criado, null); // meta cheia
  await Pi.registrarDecisao('x1', 'descartado');
  const r = await Pi.rodada({ agora: SP('2026-10-29', '07:10'), deps });
  assert.strictEqual(r.criado.titulo, 'Gasto público sobe 9%');
});

test('limpeza do banco: apaga prévias de descartados e de versões antigas e fotos sem uso; mantém o que está vivo', async () => {
  novo(); const a = arm.armazem(); const conta = ACCOUNT.ig_id; const L = require('../manutencao');
  const vivo = M.novoConteudo({ titulo: 'vivo' }); M.criarVersao(vivo, { slides: [{ id: 's1', funcao: 'capa', layout: 'rep_capa', texto: 'x', imagem_id: 'f1', claim_ids: [] }], legenda: '', cta: '', hashtags: [] }, { quem: 'sistema' });
  M.criarVersao(vivo, { slides: [{ id: 's1', funcao: 'capa', layout: 'rep_capa', texto: 'y', imagem_id: 'f1', claim_ids: [] }], legenda: '', cta: '', hashtags: [] }, { quem: 'sistema' });
  vivo.imagens = [{ id: 'f1' }]; await a.conteudos.salvar(conta, vivo.id, vivo, 0);
  const morto = M.novoConteudo({ titulo: 'morto' }); morto.status = 'arquivado'; await a.conteudos.salvar(conta, morto.id, morto, 0);
  const ativa = M.versaoAtiva(vivo).id;
  for (const ch of [`render:${vivo.id}:${ativa}:s1:h`, `render:${vivo.id}:v_antiga:s1:h`, `render:${morto.id}:v1:s1:h`, `render:c_sumiu:v1:s1:h`, 'img:f1', 'img:f_orfa', 'upload:encerramento']) await a.arquivos.salvar(conta, ch, Buffer.from('x'.repeat(10)), 'image/png');
  // prévia reaproveitada: a versão ativa referencia a imagem gravada com o id da versão anterior
  vivo.arte = { renders: [{ slide_id: 's1', versao: ativa, blob_key: `render:${vivo.id}:v_antiga:s1:reusa` }, { slide_id: 's1', versao: ativa, blob_key: `render:${vivo.id}:${ativa}:s1:h` }] };
  const regV = await a.conteudos.obter(conta, vivo.id); await a.conteudos.salvar(conta, vivo.id, vivo, regV.rev);
  await a.arquivos.salvar(conta, `render:${vivo.id}:v_antiga:s1:reusa`, Buffer.from('x'), 'image/jpeg');
  const r = await L.limpar();
  const resta = (await a.arquivos.listar(conta)).map((f) => f.chave).sort();
  assert.deepStrictEqual(resta, [`render:${vivo.id}:${ativa}:s1:h`, `render:${vivo.id}:v_antiga:s1:reusa`, 'img:f1', 'upload:encerramento'].sort());
  assert.strictEqual(r.apagados, 4);
});

test('pauta que mexe com quem empreende sobe na fila do piloto', async () => {
  assert.ok(Pi.paraEmpreendedor('Governo estuda mudar o Simples Nacional para o MEI'));
  assert.ok(Pi.paraEmpreendedor('Juros altos encarecem o crédito para pequenas empresas'));
  assert.ok(!Pi.paraEmpreendedor('Cantor lança novo álbum e bate recorde'));
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = [];
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { piloto_estado: { dia: '2026-10-29', criados: [] } });
  const deps = { criar: async (o) => { criados.push(o); return { id: 'n1' }; }, descobrir: async () => ({ pautas: [
    { id: 'a', titulo: 'Ministro viaja a Genebra para reunião', prioridade: 70, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/a' }] },
    { id: 'b', titulo: 'Reforma muda imposto de quem tem CNPJ', prioridade: 60, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/b' }] }] }) };
  await Pi.rodada({ agora: SP('2026-10-29', '06:00'), deps });
  assert.strictEqual(criados[0].titulo, 'Reforma muda imposto de quem tem CNPJ');
});

test('pedido de pautas extras: vale só no dia, ignora o horário e soma ao limite de candidatos', async () => {
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = [];
  const deps = {
    descobrir: async () => ({ pautas: [{ id: 'p1', titulo: 'Uma', prioridade: 50, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/a' }] }] }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
  };
  const noite = SP('2026-10-29', '23:45');
  assert.strictEqual((await Pi.rodada({ agora: noite, deps })).criado, null, 'fora do horário não cria');
  const r = await Pi.rodada({ agora: noite, deps, extra: 3 });
  assert.strictEqual(r.criado.titulo, 'Uma', 'com extra cria mesmo fora do horário');
  const amanha = SP('2026-10-30', '23:45');
  assert.strictEqual((await Pi.rodada({ agora: amanha, deps })).criado, null, 'o extra não passa para o dia seguinte');
});

test('próxima ação: dorme até o post agendado, a janela de aprovação, a volta da cota ou o início da produção', () => {
  const VOLUME = { ...Pi.PADRAO, meta_dia: 8, reserva: 2, roteiros_dia: 5 }; // mecânica testada com o volume antigo explícito
  const cfg = { ...VOLUME, roteiros_dia: 0 }; const dia = '2026-10-29'; // fábrica de roteiros desligada: tem teste próprio abaixo
  const base = (hhmm, est = {}, extra = {}) => Pi.proximaAcao(cfg, { criados: [], agenda: [], notificado: {}, ...est }, { agora: SP(dia, hhmm), dia, hora: hhmm, ...extra });
  // roteiros de Reels faltando hoje: volta em 3 min; meta cumprida ou IA pausada: não acorda por eles
  const comRt = (rt) => Pi.proximaAcao(VOLUME, { criados: [], agenda: [], notificado: { '08:00': true, '14:00': true }, roteiros: rt }, { agora: SP(dia, '15:10'), dia, hora: '15:10', semPauta: true });
  assert.strictEqual(comRt({ dia, feitos: 2, comecados: 3 }), SP(dia, '15:13'));
  assert.strictEqual(comRt({ dia, feitos: 10, comecados: 12 }), SP(dia, '15:30'));
  assert.strictEqual(comRt({ dia, feitos: 2, comecados: 3, pausa_ate: new Date(SP(dia, '16:00')).toISOString() }), SP(dia, '15:30'));
  // de madrugada, antes da produção: acorda às 03:00
  assert.strictEqual(base('01:00'), SP(dia, '03:00'));
  // meta do dia cumprida à tarde, um post agendado para 17:00 e a janela das 14h já avisada: acorda no post
  const prontos = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, dia, estado: 'concluida' }));
  assert.strictEqual(base('15:10', { criados: prontos, notificado: { '08:00': true, '14:00': true }, agenda: [{ id: 'c1', publicar_em: new Date(SP(dia, '17:00')).toISOString() }] }), SP(dia, '17:00'));
  // IA sem cota até 16:00, dentro da janela: acorda quando a cota volta
  assert.strictEqual(base('15:10', { notificado: { '08:00': true, '14:00': true }, ia_pausa_ate: new Date(SP(dia, '16:00')).toISOString() }), SP(dia, '16:00'));
  // sem pauta nova: olha de novo em cerca de meia hora, na grade
  assert.strictEqual(base('15:10', { notificado: { '08:00': true, '14:00': true } }, { semPauta: true }), SP(dia, '15:30'));
  // piloto desligado e agenda vazia: nenhum compromisso (o relógio usa o teto)
  assert.strictEqual(Pi.proximaAcao({ ...cfg, ativo: false }, { agenda: [] }, { agora: SP(dia, '15:10'), dia, hora: '15:10' }), null);
});

test('limpeza: prévia de post publicado há mais de 21 dias, arquivos do motor antigo de vídeo e tarefas velhas saem; o recente fica', async () => {
  novo(); const a = arm.armazem(); const conta = ACCOUNT.ig_id; const L = require('../manutencao');
  const pub = M.novoConteudo({ titulo: 'publicado' }); M.criarVersao(pub, { slides: [{ id: 's1', funcao: 'capa', layout: 'rep_capa', texto: 'x', claim_ids: [] }], legenda: '', cta: '', hashtags: [] }, { quem: 'sistema' });
  const va = M.versaoAtiva(pub).id; pub.status = 'publicado'; pub.arte = { renders: [{ slide_id: 's1', versao: va, blob_key: `render:${pub.id}:${va}:s1:h` }] };
  await a.conteudos.salvar(conta, pub.id, pub, 0);
  for (const ch of [`render:${pub.id}:${va}:s1:h`, `motion:${pub.id}:${va}:parte0`, 'upload:encerramento']) await a.arquivos.salvar(conta, ch, Buffer.from('x'), 'image/jpeg');
  await a.jobs.iniciar('job_velho', 'arte', pub.id);
  // hoje: nada sai (publicado há pouco, arquivos novos)
  await L.limpar();
  assert.strictEqual((await a.arquivos.listar(conta)).length, 3);
  // 22 dias depois: a prévia e os arquivos do motor antigo saem; o conteúdo e o upload ficam
  const r = await L.limpar({ agora: Date.now() + 22 * 86400000 });
  assert.deepStrictEqual((await a.arquivos.listar(conta)).map((f) => f.chave), ['upload:encerramento']);
  assert.strictEqual(r.apagados, 2);
  assert.ok((await a.conteudos.obter(conta, pub.id)).doc, 'o conteúdo publicado continua no histórico');
  assert.strictEqual(await a.jobs.podar(-1), 1); // corte no futuro: a tarefa criada agora já conta como velha
});

test('rodada: post agendado que não sai avisa o Pedro uma vez; alertas de operação rodam uma vez por dia a partir das 8h', async () => {
  novo(); const a = arm.armazem(); const push = []; let conferidos = 0;
  await a.config.salvar(ACCOUNT.ig_id, { piloto: { ativo: false }, piloto_estado: { agenda: [{ id: 'c_fantasma_aprovado', publicar_em: new Date(SP('2026-10-29', '09:00')).toISOString() }] } });
  const deps = { semLimpeza: true, notificar: async (o) => { push.push(o); }, alertas: async () => { conferidos++; return { frases: ['Banco de dados em 80% do limite gratuito (410 de 512 MB).'] }; }, publicar: async () => { throw new Error('A Meta recusou a publicação.'); } };
  const r1 = await Pi.rodada({ agora: SP('2026-10-29', '09:05'), deps });
  assert.strictEqual(conferidos, 1); assert.deepStrictEqual(r1.alertas, ['Banco de dados em 80% do limite gratuito (410 de 512 MB).']);
  await Pi.rodada({ agora: SP('2026-10-29', '09:20'), deps });
  assert.strictEqual(conferidos, 1, 'alertas só uma vez por dia');
  assert.ok(push.filter((p) => /não foi publicado/.test(p.corpo)).length <= 1, 'falha de publicação avisa no máximo uma vez por post por dia');
});

test('formato automático: com placar o piloto segue os envios reais (com 20% de teste); a leitura diária dos resultados roda uma vez por dia', async () => {
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = []; let coletas = 0;
  const placar = { pesos: { formato: { estatico: 0.8, ensaio: 0.2 } } };
  const deps = (u) => ({ semLimpeza: true, placar, sortear: () => u, coletarMetricas: async () => { coletas++; return { snapshot: { posts: [1, 2, 3], parcial: false } }; },
    descobrir: async () => ({ pautas: [{ id: `p${criados.length}`, titulo: `Pauta ${criados.length}`, prioridade: 90, fontes: [{ url: `https://agenciabrasil.ebc.com.br/${criados.length}` }] }] }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; } });
  const r = await Pi.rodada({ agora: SP('2026-10-29', '07:10'), deps: deps(0.1) });
  assert.strictEqual(criados[0].formato, 'estatico'); assert.deepStrictEqual(r.metricas, { posts: 3, parcial: false });
  // a peça criada fica "em andamento" no índice: marca como concluída para abrir a vaga da próxima
  const a = arm.armazem(); const cfg = await a.config.obter(ACCOUNT.ig_id); cfg.piloto_estado.criados.forEach((x) => { x.estado = 'concluida'; }); await a.config.salvar(ACCOUNT.ig_id, { piloto_estado: cfg.piloto_estado });
  await Pi.rodada({ agora: SP('2026-10-29', '07:30'), deps: deps(0.95) });
  assert.strictEqual(criados[1].formato, 'ensaio', 'o formato com menos envios ainda recebe a parte de teste');
  assert.strictEqual(coletas, 1, 'resultados lidos uma vez por dia');
});

test('40 por dia: frases em lote, pauta de marca conhecida e até 3 carrosséis em produção ao mesmo tempo', async () => {
  novo(); await Pi.salvarConfig(COM_NOTICIAS); const criados = []; let lotes = 0;
  const pautas = [
    { id: 'n1', titulo: 'Juros sobem de novo', prioridade: 50, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/n1' }] },
    { id: 'n2', titulo: 'Inflação de alimentos', prioridade: 40, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/n2' }] },
    { id: 'n3', titulo: 'Desemprego cai', prioridade: 30, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/n3' }] }];
  const marcas = [
    { id: 'm1', titulo: 'Cacau Show abre 300 lojas', fontes: [{ url: 'https://exame.com/m1' }] },
    { id: 'm2', titulo: 'Banco Central muda regra', fontes: [{ url: 'https://exame.com/m2' }] }];
  const deps = {
    descobrir: async (o) => ({ pautas: /^marcas/.test(o?.pilares?.[0]?.id || '') ? marcas : /^pessoas/.test(o?.pilares?.[0]?.id || '') ? [] : pautas }),
    iaMarcas: async ({ usuario }) => ({ dados: { itens: [{ i: 0, marca: 'Cacau Show', conhecida: 9 }, { i: 1, marca: 'Banco Central', conhecida: 3 }] }, usuario }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
    passo: async (id) => ({ conteudo: { top: { estado: 'em_andamento' } } }), // continuam em produção
    frases: async (n) => { lotes++; return { criados: Array.from({ length: n }, (_, k) => ({ id: `f_${lotes}_${k}`, frase: `Frase ${lotes}.${k}` })), barradas: [] }; },
  };
  let r = await Pi.rodada({ agora: SP('2026-11-22', '06:00'), deps });
  assert.deepStrictEqual(r.frases, { criadas: 5, barradas: 0 }, 'lote de até 5 frases por rodada');
  assert.deepStrictEqual(criados[0], { url: 'https://exame.com/m1', titulo: 'Cacau Show abre 300 lojas', origem: 'piloto', formato: 'marca', marca: 'Cacau Show' }, 'marca conhecida vira "Por trás da marca"; Banco Central não');
  r = await Pi.rodada({ agora: SP('2026-11-22', '06:05'), deps });
  r = await Pi.rodada({ agora: SP('2026-11-22', '06:10'), deps });
  assert.strictEqual(criados.length, 3, 'cria um por rodada até 3 em produção');
  assert.ok(criados.slice(1).every((o) => o.formato !== 'marca'), 'Cacau Show não volta na mesma semana; sem outra marca, vai notícia');
  r = await Pi.rodada({ agora: SP('2026-11-22', '06:15'), deps });
  assert.strictEqual(criados.length, 3, 'com 3 em produção, espera');
  const est = (await arm.armazem().config.obter(ACCOUNT.ig_id)).piloto_estado;
  assert.strictEqual(est.criados.filter((x) => x.linha === 'frase' && x.estado === 'concluida').length, 10, 'as 10 frases do dia saem em 2 rodadas');
  assert.strictEqual(lotes, 2);
});

test('Quem é ele?: pauta de pessoa famosa com dinheiro vira formato marca com estilo revelacao', async () => {
  novo(); const criados = [];
  const deps = {
    descobrir: async (o) => ({ pautas: /^pessoas/.test(o?.pilares?.[0]?.id || '') ? [{ id: 'q1', titulo: 'Ator investiu US$ 500 mil no Uber e viu virar US$ 60 milhões', fontes: [{ url: 'https://exame.com/q1' }] }] : [] }),
    iaMarcas: async ({ sistema }) => ({ dados: { itens: /DINHEIRO de UMA pessoa/.test(sistema) ? [{ i: 0, marca: 'Ashton Kutcher', conhecida: 9 }] : [] } }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
    frases: async () => ({ criados: [], barradas: [] }),
    passo: async () => ({ conteudo: { top: { estado: 'em_andamento' } } }),
  };
  const r = await Pi.rodada({ agora: SP('2026-11-22', '06:00'), deps });
  assert.deepStrictEqual(criados[0], { url: 'https://exame.com/q1', titulo: 'Ator investiu US$ 500 mil no Uber e viu virar US$ 60 milhões', origem: 'piloto', formato: 'marca', marca: 'Ashton Kutcher', estilo: 'revelacao' });
  assert.strictEqual(r.criado.linha, 'revelacao');
  assert.strictEqual(Pi.tipoDe({ linha: 'revelacao', formato: 'marca' }), 'revelacao');
});

test('aviso no celular a cada conteúdo novo pronto; de madrugada acumula e avisa às 7h', async () => {
  novo(); const avisos = [];
  const base = { descobrir: async () => ({ pautas: [] }), iaMarcas: async () => ({ dados: { itens: [] } }), notificar: async (o) => { avisos.push(o); } };
  // madrugada: 2 frases prontas, sem aviso
  await Pi.rodada({ agora: SP('2026-11-23', '05:00'), deps: { ...base, frases: async () => ({ criados: [{ id: 'f1', frase: 'x', autor: 'Walt Disney' }, { id: 'f2', frase: 'y', autor: 'Steve Jobs' }], barradas: [] }) } });
  assert.ok(!avisos.some((a) => /pronto/.test(a.corpo)));
  // 7h: um carrossel em produção fica pronto → um aviso com os 3
  const est = (await arm.armazem().config.obter(ACCOUNT.ig_id)).piloto_estado;
  est.criados.push({ id: 'c9', dia: '2026-11-23', em: new Date(SP('2026-11-23', '06:00')).toISOString(), titulo: 'Carrossel X', estado: 'em_andamento', linha: 'noticia' });
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { piloto_estado: { ...est, rodando_ate: null } });
  const r = await Pi.rodada({ agora: SP('2026-11-23', '07:05'), deps: { ...base, frases: async () => ({ criados: [], barradas: [] }), passo: async () => ({ conteudo: { titulo: 'Carrossel X', top: { estado: 'concluida' } } }) } });
  assert.strictEqual(r.avisou_novos, 3);
  const a = avisos.find((x) => /prontos para publicar/.test(x.corpo));
  assert.match(a.corpo, /^3 conteúdos novos prontos para publicar: Frase de Walt Disney · Frase de Steve Jobs…/);
});

test('assunto repetido: a mesma notícia por outro veículo não vira outro post (em nenhum formato)', async () => {
  const agora = SP('2026-11-22', '10:00');
  const est = { criados: [{ titulo: 'GTA VI: como o game virou marca de entretenimento', em: new Date(agora - 3600e3).toISOString(), linha: 'marca' }] };
  assert.ok(Pi.assuntoRepetido('GTA VI vira marca de entretenimento e atrai Netflix e NBA', est, agora));
  assert.strictEqual(Pi.assuntoRepetido('Dólar fecha em alta com Fed', est, agora), null);
  assert.strictEqual(Pi.assuntoRepetido('GTA VI vira marca de entretenimento e atrai Netflix e NBA', { criados: [{ ...est.criados[0], em: new Date(agora - 8 * 86400e3).toISOString() }] }, agora), null, 'depois de 7 dias pode voltar');
});

test('repetição contra TODO conteúdo recente (também o criado à mão): nome da marca/pessoa e assunto', async () => {
  const agora = SP('2026-11-22', '10:00');
  await Pi.carregarRecentes(agora, { recentes: async () => [
    { id: 'c1', atualizado_em: new Date(agora - 86400e3).toISOString(), resumo: { titulo: 'Como Ashton Kutcher, que já investiu em Airbnb, Uber e Spotify, escolhe startups', formato: 'carrossel' } },
    { id: 'c2', atualizado_em: new Date(agora - 10 * 86400e3).toISOString(), resumo: { titulo: 'Roger Federer investiu US$ 50 milhões na On', formato: 'carrossel' } },
  ] });
  assert.ok(Pi.nomeJaUsado('Ashton Kutcher'));
  assert.ok(!Pi.nomeJaUsado('Roger Federer'), 'mais de 7 dias: pode voltar');
  assert.ok(Pi.assuntoRepetido('Ashton Kutcher investiu em Airbnb, Uber e Spotify cedo', { criados: [] }, agora));
  await Pi.carregarRecentes(agora, { recentes: async () => [] });
});

test('mix sem notícia: nada de ensaio nem post estático; marca e Quem é ele? ficam com as vagas', async () => {
  novo(); const criados = [];
  // 30/11: o padrão novo zera marca e Quem é ele? (plano dos 3 motores); este teste segue com o mix antigo (LEGADO)
  assert.deepStrictEqual([Pi.PADRAO.mix.noticia, Pi.PADRAO.mix.marca, Pi.PADRAO.mix.revelacao, Pi.PADRAO.mix.conta, Pi.PADRAO.mix.acervo], [0, 0, 0, 1, 1]);
  const deps = {
    descobrir: async (o) => ({ pautas: /^marcas|^pessoas/.test(o?.pilares?.[0]?.id || '') ? [] : [{ id: 'n1', titulo: 'Juros sobem', prioridade: 90, fontes: [{ url: 'https://agenciabrasil.ebc.com.br/n1' }] }] }),
    iaMarcas: async () => ({ dados: { itens: [] } }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
    frases: async () => ({ criados: [], barradas: [] }),
  };
  await Pi.rodada({ agora: SP('2026-11-22', '06:00'), deps });
  assert.strictEqual(criados.length, 0, 'sem pauta de marca/pessoa, o piloto não cria notícia de ensaio nem estático');
});

test('sem pauta nas manchetes, o piloto parte de um nome conhecido (Quem é ele? e Por trás da marca)', async () => {
  novo(); const criados = [];
  const deps = {
    descobrir: async () => ({ pautas: [] }), iaMarcas: async () => ({ dados: { itens: [] } }),
    proximoNome: async (tipo) => ({ id: `n_${tipo}`, titulo: tipo === 'marca' ? 'Assaí aumenta lucro em 55%' : 'Anitta investe R$ 20 milhões em startup', url: `https://x.test/${tipo}`, marca: tipo === 'marca' ? 'Assaí' : 'Anitta' }),
    criar: async (o) => { criados.push(o); return { id: `c_${criados.length}` }; },
    frases: async () => ({ criados: [], barradas: [] }), passo: async () => ({ conteudo: { top: { estado: 'em_andamento' } } }),
  };
  for (const h of ['06:00', '06:05']) await Pi.rodada({ agora: SP('2026-11-22', h), deps });
  assert.deepStrictEqual(criados.map((c) => [c.formato, c.marca, c.estilo || null]).sort(), [['marca', 'Anitta', 'revelacao'], ['marca', 'Assaí', null]]);
});

test('planos aplicados uma vez: 3 motores (30/11), fábrica de 40 (01/12), repost/frase a 0 (v3) e motor de curiosidade na produção (v4)', async () => {
  novo(false);
  await arm.armazem().config.salvar(ACCOUNT.ig_id, { piloto: { meta_dia: 40, mix: { frase: 10, noticia: 0, marca: 15, revelacao: 15 }, horarios: ['09:00', '18:00'] } });
  const c = await Pi.config();
  assert.deepStrictEqual(c.mix, { frase: 0, noticia: 0, marca: 0, revelacao: 0, conta: 1, acervo: 1, nostalgia: 1, repost: 60, curiosidade: 0, historia: 8 });
  assert.strictEqual(c.meta_dia, 60);
  assert.strictEqual(c.repost_so_video, true);
  assert.strictEqual(c.horarios.length, 40);
  assert.deepStrictEqual([c.horarios[0], c.horarios[39]], ['06:00', '23:40']);
  assert.deepStrictEqual(c.janelas_aprovacao, ['06:30', '11:30', '17:30']);
  assert.strictEqual(c.teto_dia, 45);
  assert.match(c.nostalgia_inicio, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(c.motores_versao, 9);
  // depois de aplicado, o que o Pedro mudar não é desfeito
  await Pi.salvarConfig({ mix: { frase: 0, conta: 1, acervo: 2, nostalgia: 0, repost: 10 } });
  const d = await Pi.config();
  assert.deepStrictEqual([d.mix.acervo, d.mix.marca, d.mix.repost, d.meta_dia], [2, 0, 10, 13]);
  assert.strictEqual(Pi.comPlanoDosMotores({ motores_versao: 9 }), null);
  assert.deepStrictEqual([Pi.comPlanoDosMotores({ motores_versao: 8, mix: { repost: 15 } }).mix.repost, Pi.comPlanoDosMotores({ motores_versao: 8, mix: { repost: 70 } }).mix.repost], [60, 70], 'v9: até 60 Reels por dia');
  assert.strictEqual(Pi.comPlanoDosMotores({ motores_versao: 7, mix: { curiosidade: 9, historia: 8 } }).mix.curiosidade, 0, 'v8: curiosidade sai de produção');
  // v6 → v7: Por trás da marca sobe para 8 (quem já tinha mais fica com o seu)
  assert.deepStrictEqual([Pi.comPlanoDosMotores({ motores_versao: 6, mix: { historia: 2, repost: 15 } }).mix.historia, Pi.comPlanoDosMotores({ motores_versao: 6, mix: { historia: 12 } }).mix.historia], [8, 12]);
  // quem já está na v5 só ganha os 2 carrosséis "Por trás da marca" (o repost que o Pedro ajustou fica)
  const v5 = Pi.comPlanoDosMotores({ motores_versao: 5, mix: { conta: 1, repost: 7, curiosidade: 9 } });
  assert.deepStrictEqual([v5.mix.repost, v5.mix.historia, v5.meta_dia, v5.motores_versao], [60, 8, 60, 9]);
  // quem está na fábrica de 40 (v2): só repost e frase vão a 0; horários, janelas, teto e motores ficam como estão
  const v2 = Pi.comPlanoDosMotores({ motores_versao: 2, mix: { frase: 2, conta: 1, acervo: 0, nostalgia: 1, repost: 34 }, horarios: ['09:00'], teto_dia: 45, nostalgia_inicio: '2026-12-07' });
  assert.deepStrictEqual([v2.mix.repost, v2.mix.frase, v2.mix.conta, v2.mix.acervo, v2.mix.nostalgia, v2.mix.curiosidade, v2.meta_dia, v2.motores_versao], [60, 0, 1, 0, 1, 0, 60, 9]);
  // quem já está na v3 só ganha o motor de curiosidade (o que o Pedro mudou fica)
  const v3 = Pi.comPlanoDosMotores({ motores_versao: 3, mix: { frase: 0, conta: 1, acervo: 1, nostalgia: 1, repost: 5 } });
  assert.deepStrictEqual([v3.mix.repost, v3.mix.curiosidade, v3.meta_dia, v3.motores_versao], [60, 0, 60, 9]);
  // quem já está na v4 só ganha o repost de volta
  const v4 = Pi.comPlanoDosMotores({ motores_versao: 4, mix: { conta: 1, acervo: 1, nostalgia: 1, repost: 0, curiosidade: 6 } });
  assert.deepStrictEqual([v4.mix.repost, v4.mix.curiosidade, v4.mix.historia, v4.motores_versao], [60, 0, 8, 9]);
  assert.deepStrictEqual([v2.horarios, v2.teto_dia, v2.nostalgia_inicio], [['09:00'], 45, '2026-12-07']);
  // quem estava no plano de 30/11 (v1): passa pela fábrica e termina com repost e frase a 0
  const v1 = Pi.comPlanoDosMotores({ motores_versao: 1, mix: { frase: 1, conta: 1, acervo: 0, nostalgia: 1 }, nostalgia_inicio: '2026-12-07' });
  assert.deepStrictEqual([v1.mix.acervo, v1.mix.repost, v1.mix.frase, v1.mix.curiosidade, v1.nostalgia_inicio, v1.motores_versao, v1.horarios.length], [0, 60, 0, 0, '2026-12-07', 9, 40]);
});

test('teto do dia: com 45 posts agendados no dia, o próximo vai para o dia seguinte', () => {
  const cfg = { ...Pi.PADRAO, horarios: Pi.HORARIOS_40, teto_dia: 3 };
  const ocup = ['06:00', '06:27', '06:54'].map((h) => new Date(SP('2026-12-02', h)).toISOString());
  assert.strictEqual(Pi.proximoHorario(cfg, ocup, SP('2026-12-02', '05:00')).slice(0, 10), '2026-12-03');
  assert.strictEqual(Pi.proximoHorario({ ...cfg, teto_dia: 4 }, ocup, SP('2026-12-02', '05:00')), new Date(SP('2026-12-02', '07:22')).toISOString());
});

const coletarFalso = (ultima) => { const est = { ultima_coleta: ultima ? { em: ultima } : null }; const chamadas = []; return { chamadas, disponivel: () => true, lerEstado: async () => est, salvarEstado: async (p) => Object.assign(est, p), coletar: async (o) => { chamadas.push(o); est.ultima_coleta = { em: new Date().toISOString() }; return { novos: 5, instagram: { contas_lidas: 90, recusadas: [] } }; } }; };

test('passo dos reposts: completa o mix + reserva do dia, registra a linha e varre a Reciclagem no máximo a cada 2 h', async () => {
  const cfg = { ...Pi.PADRAO, mix: { repost: 3 }, reserva: 1 };
  const est = { criados: [] }; const r = { avisos: [] }; const pedidos = [];
  const co = coletarFalso(null);
  const deps = { coletar: co, reposts: async (o) => { pedidos.push(o.n); return { criados: Array.from({ length: Math.min(2, o.n) }, (_, i) => ({ id: `rp${pedidos.length}${i}`, headline: 'O truque por trás da fila do pão', formato: 'reel', pagina: 'x' })), barrados: [], candidatos: 5 }; } };
  const o = { agora: SP('2026-12-02', '07:00'), dia: '2026-12-02', deps, restante: () => 200000 };
  await Pi.passoReposts(cfg, est, r, o); await Pi.passoReposts(cfg, est, r, o); await Pi.passoReposts(cfg, est, r, o);
  assert.deepStrictEqual(pedidos, [4, 2], 'pede o que falta (mix + reserva) e para quando completa');
  assert.strictEqual(est.criados.filter((x) => x.linha === 'repost').length, 4);
  assert.strictEqual(Pi.tipoDe(est.criados[0]), 'repost');
  assert.match(r.reposts.parado, /meta do dia feita \(4\)/, 'a 3ª rodada registra por que parou');
  assert.strictEqual(co.chamadas.length, 1, 'uma varredura só (a 2ª rodada vê a coleta recente)'); assert.strictEqual(r.varredura.contas, 90);
  // pouco tempo na rodada: não varre (a varredura leva até ~1,5 min)
  const co2 = coletarFalso(null); await Pi.passoReposts(cfg, { criados: [] }, { avisos: [] }, { ...o, deps: { ...deps, coletar: co2 }, restante: () => 60000 });
  assert.strictEqual(co2.chamadas.length, 0);
});

test('varredura cede a vez: com publicação em andamento ela é adiada, e lê 30 páginas por vez', async () => {
  const cfg = { ...Pi.PADRAO, mix: { repost: 3 }, reserva: 1 }; const pedidos = [];
  const co = coletarFalso(null); const coletar0 = co.coletar; co.coletar = async (o) => { pedidos.push(o.deps); return coletar0(o); };
  const base = { coletar: co, reposts: async () => ({ criados: [], barrados: [], candidatos: 0 }) };
  const o = { agora: SP('2026-12-04', '12:00'), dia: '2026-12-04', restante: () => 200000 };
  const r1 = { avisos: [] }; await Pi.passoReposts(cfg, { criados: [] }, r1, { ...o, deps: { ...base, listarPublicacoes: async () => [{ estado: 'aguardando_processamento' }] } });
  assert.match(r1.varredura.adiada, /1 publicação/); assert.strictEqual(pedidos.length, 0);
  const r2 = { avisos: [] }; await Pi.passoReposts(cfg, { criados: [] }, r2, { ...o, deps: { ...base, listarPublicacoes: async () => [{ estado: 'publicada' }] } });
  assert.strictEqual(pedidos.length, 1); assert.strictEqual(pedidos[0].maxContas, 30);
});

test('passo dos reposts: sem viral, espera a próxima varredura em vez de gastar as rodadas do dia', async () => {
  const cfg = { ...Pi.PADRAO, mix: { repost: 34 }, reserva: 4 };
  const est = { criados: [] }; const r = { avisos: [] }; let pedidos = 0;
  const co = coletarFalso(new Date(SP('2026-12-02', '06:30')).toISOString());
  const deps = { coletar: co, reposts: async () => { pedidos += 1; return { criados: [], barrados: [], candidatos: 0 }; } };
  const em = (h) => ({ agora: SP('2026-12-02', h), dia: '2026-12-02', deps, restante: () => 200000 });
  await Pi.passoReposts(cfg, est, r, em('07:00'));
  for (const h of ['07:05', '07:10', '07:25']) await Pi.passoReposts(cfg, est, r, em(h));
  assert.strictEqual(pedidos, 1, 'dentro dos 30 min de espera, não tenta de novo'); assert.match(r.avisos[0], /próxima varredura/);
  await Pi.passoReposts(cfg, est, r, em('07:31')); assert.strictEqual(pedidos, 2, 'passou a espera: tenta');
  assert.strictEqual(co.chamadas.length, 0, 'a última coleta foi 06:30: ainda não varre');
  await Pi.passoReposts(cfg, est, r, em('08:31'));
  assert.strictEqual(co.chamadas.length, 1, '2 h depois da coleta: varre e já tenta montar'); assert.strictEqual(pedidos, 3);
});

test('limpeza da fila de 02/12: arquiva (não apaga) o que a ferramenta gerou e ficam os novos, o agendado, o publicado e os vídeos do Pedro', async () => {
  const L = require('../limpezaFila');
  assert.strictEqual(L.deveArquivar({ status: 'em_revisao', top: {} }), true, 'carrossel antigo para aprovar');
  assert.strictEqual(L.deveArquivar({ status: 'em_revisao', repost: { conta: 'x' } }), true, 'repost antigo');
  assert.strictEqual(L.deveArquivar({ status: 'rascunho', studio: { estado: 'aguardando_roteiro' } }), true, 'roteiro antigo');
  assert.strictEqual(L.deveArquivar({ status: 'em_revisao', curiosidade: { linha: 'B' } }), false, 'os novos ficam');
  assert.strictEqual(L.deveArquivar({ status: 'aprovado', agenda: { publicar_em: '2026-12-03T12:00:00Z' } }), false, 'agendado fica');
  assert.strictEqual(L.deveArquivar({ status: 'publicado' }), false);
  assert.strictEqual(L.deveArquivar({ status: 'em_revisao', video: { estilo: 'hormozi' }, origem: { tipo: 'video' } }), false, 'vídeo do Pedro fica');
  // rodada: roda uma vez, guarda o total e libera a conta do dia
  const m = novo(); const ids = [];
  for (const [i, extra] of [{ top: {} }, { curiosidade: { linha: 'A' } }, { repost: {} }].entries()) { const c = M.novoConteudo({ titulo: `t${i}`, formato: 'carrossel' }); Object.assign(c, extra, { status: 'em_revisao' }); await m.conteudos.salvar(ACCOUNT.ig_id, c.id, c, 0); ids.push(c.id); }
  await m.config.salvar(ACCOUNT.ig_id, { piloto_estado: {} });
  const d = { limpezaFila: (o) => L.limpar({ ...o, deps: { armazem: m } }), frases: async () => ({ criados: [], barradas: [] }), semMotores: true, semRoteiros: true, semLimpeza: true, semReposts: true, semCuriosidade: true, semVarredura: true };
  const r = await Pi.rodada({ agora: SP('2026-12-02', '20:00'), deps: d });
  assert.deepStrictEqual([r.limpeza_fila.arquivados, r.limpeza_fila.concluido], [2, true]);
  const st = await Promise.all(ids.map(async (id) => (await m.conteudos.obter(ACCOUNT.ig_id, id)).doc.status));
  assert.deepStrictEqual(st, ['arquivado', 'em_revisao', 'arquivado']);
  // limpeza 2 (06/12): o Reel de curiosidade que esperava decisão sai; o agendado fica
  assert.strictEqual(L.deveArquivarV2({ status: 'em_revisao', curiosidade: { linha: 'A' } }), true);
  assert.strictEqual(L.deveArquivarV2({ status: 'aprovado', curiosidade: {}, agenda: { publicar_em: 'x' } }), false);
  assert.strictEqual(L.deveArquivarV2({ status: 'em_revisao', repost: {} }), false, 'repost não é deste motor');
  const r2 = await Pi.rodada({ agora: SP('2026-12-06', '12:00'), deps: d });
  assert.deepStrictEqual([r2.limpeza_fila.arquivados, r2.limpeza_fila.concluido], [1, true]);
  assert.strictEqual((await m.conteudos.obter(ACCOUNT.ig_id, ids[1])).doc.status, 'arquivado');
  assert.strictEqual(L.deveArquivarV3({ status: 'aprovado', origem: { tipo: 'curiosidade' } }), true, 'aprovado sem horário, vindo do motor');
  assert.strictEqual(L.deveArquivarV3({ status: 'em_revisao', studio: { origem: 'curiosidade' } }), true);
  assert.strictEqual(L.deveArquivarV3({ status: 'aprovado', curiosidade: {}, agenda: { publicar_em: 'x' } }), false);
  const r3 = await Pi.rodada({ agora: SP('2026-12-06', '12:30'), deps: d });
  assert.deepStrictEqual([r3.limpeza_fila.concluido], [true]);
  const r4 = await Pi.rodada({ agora: SP('2026-12-06', '13:00'), deps: d });
  assert.strictEqual(r4.limpeza_fila, undefined, 'cada limpeza roda uma vez');
});
