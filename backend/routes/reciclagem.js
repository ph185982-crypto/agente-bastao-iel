// Radar de Reciclagem: API. Lista o que viralizou nas contas vigiadas (com índice de viralidade, tema, mecanismo e
// tese), as tendências do dia, as contas editáveis, e recicla uma TESE em carrossel, post estático ou roteiro de reel.
// Nada aqui publica no Instagram: o que sai vai para a fila de aprovação da Mesa ("Para aprovar") ou vira roteiro.
// POST /coletar aceita o CRON_SECRET (GitHub Actions, 09:00 de Brasília) e o app (botão "Atualizar agora").
const express = require('express');
const Coletar = require('../lib/reciclagem/coletar');
const Reciclar = require('../lib/reciclagem/reciclar');
const Contas = require('../lib/reciclagem/contas');
const llmJson = require('../lib/llmJson');
const meta = require('../lib/meta');
const { limita } = require('../lib/access');

const router = express.Router();
const { traduzir } = require('../lib/bancoErro');
const erro = (res, e0) => { const e = traduzir(e0); return res.status(e.status || (e.code === 'CONFLITO' ? 409 : 500)).json({ error: e.status || e.code ? e.message : `Erro na Reciclagem: ${String(e.message).slice(0, 160)}`, code: e.code || 'RECICLAGEM' }); };
const rota = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { if (!res.headersSent) { if (!e.status && !e.code) console.error('[reciclagem]', e.message); erro(res, e); } } };
const ID = /^rc_[a-f0-9]{16}$/;
const exigeId = (id) => { if (!ID.test(String(id))) throw Object.assign(new Error('Identificador inválido.'), { code: 'ENTRADA', status: 400 }); return id; };
// Dependências falsas só em teste local (nunca na Vercel), no mesmo padrão do Radar.
const depsDeTeste = () => (process.env.TESTE_RECICLAGEM === '1' && !process.env.VERCEL && global.__RECICLAGEM_DEPS__ ? global.__RECICLAGEM_DEPS__ : {});

async function estado() {
  const e = await Coletar.lerEstado().catch(() => ({}));
  return { banco: Coletar.disponivel(), ia: llmJson.hasLlmKey(), instagram: meta.faltando().filter((k) => k !== 'PUBLISH_SECRET').length === 0, youtube: !!process.env.YOUTUBE_API_KEY, push: require('../lib/push').configurado(), ultima_coleta: e.ultima_coleta || null, agenda: { cron_utc: '7 */2 * * *', horario_brasilia: 'a cada 2 h' }, mecanismos: Contas.MECANISMOS, idiomas: Contas.IDIOMAS, vl_alta: Coletar.VL_ALTA };
}

// Lista ordenada por VL. Filtros: dias (1–30), min_vl, mecanismo, idioma, rede.
router.get('/', rota(async (req, res) => {
  const q = req.query || {};
  const r = await Coletar.listar({ dias: q.dias, min_vl: q.min_vl, mecanismo: Contas.MECANISMOS[q.mecanismo] ? q.mecanismo : null, idioma: Contas.IDIOMAS.includes(q.idioma) ? q.idioma : null, rede: ['instagram', 'youtube'].includes(q.rede) ? q.rede : null, limite: q.limite, soImagens: q.so_imagens === '1', pendentes: q.pendentes === '1' });
  res.json({ ...r, estado: await estado() });
}));

router.get('/tendencias', rota(async (req, res) => { res.json(await Coletar.tendenciasGuardadas()); }));

// Coleta (cron do GitHub ou botão do app). Limite baixo: cada coleta gasta até 40 chamadas da Meta e 3 lotes de IA.
async function coletar(req, res) {
  if (!Coletar.disponivel()) return res.status(503).json({ error: 'A Reciclagem precisa do banco de dados no servidor (Cópia no servidor).', code: 'SEM_BANCO' });
  const origem = req.headers?.authorization === `Bearer ${process.env.CRON_SECRET}` && process.env.CRON_SECRET ? 'cron' : 'manual';
  const r = await Coletar.coletar({ deps: depsDeTeste(), origem });
  res.json({ ok: true, ...r });
}
router.post('/coletar', limita({ max: 3, janelaMs: 10 * 60000, nome: 'reciclagem-coletar' }), rota(coletar));
router.get('/coletar', limita({ max: 3, janelaMs: 10 * 60000, nome: 'reciclagem-coletar' }), rota(coletar));

// Contas vigiadas: lista curada + ajustes do Pedro. PUT recebe a configuração inteira
// { instagram: { adicionar: [{handle, nome, pais, idioma, por_que}], remover: [handle] }, youtube: { adicionar: [{canal, nome, pais, idioma}], remover: [canal] } }.
router.get('/contas', rota(async (req, res) => { res.json(await Contas.carregar()); }));
router.put('/contas', limita({ max: 20, janelaMs: 60000, nome: 'reciclagem-contas' }), rota(async (req, res) => {
  await Contas.salvarConfig(req.body || {});
  res.json(await Contas.carregar());
}));

// ── Em alta no Brasil (sem filtro de nicho: grandes páginas do Instagram, Google Trends e top de hashtag) ──────
// Vem antes de /:id. GET /em-alta/coletar é o cron da Vercel (a cada 3 h, com o CRON_SECRET); POST é o "Atualizar agora".
const EmAlta = require('../lib/reciclagem/emAlta');
const ID_EA = /^ea_[a-f0-9]{16}$/;
router.get('/em-alta', rota(async (req, res) => {
  const fonte = EmAlta.FONTES.includes(req.query?.fonte) ? req.query.fonte : null;
  const r = await EmAlta.listar({ fonte, limite: req.query?.limite });
  const e = await EmAlta.lerEstado().catch(() => ({}));
  res.json({ ...r, estado: { banco: EmAlta.disponivel(), ultima_coleta: e.ultima || null, agenda: { cron_utc: '17 */3 * * *', descricao: 'a cada 3 horas' }, fontes: EmAlta.FONTES, retencao_h: EmAlta.RETENCAO_H } });
}));
async function coletarEmAlta(req, res) {
  if (!EmAlta.disponivel()) return res.status(503).json({ error: 'O "Em alta no Brasil" precisa do banco de dados no servidor (Cópia no servidor).', code: 'SEM_BANCO' });
  const origem = process.env.CRON_SECRET && req.headers?.authorization === `Bearer ${process.env.CRON_SECRET}` ? 'cron' : 'manual';
  res.json(await EmAlta.coletar({ deps: depsDeTeste().emAlta || {}, origem }));
}
router.post('/em-alta/coletar', limita({ max: 3, janelaMs: 10 * 60000, nome: 'reciclagem-em-alta' }), rota(coletarEmAlta));
router.get('/em-alta/coletar', limita({ max: 3, janelaMs: 10 * 60000, nome: 'reciclagem-em-alta' }), rota(coletarEmAlta));
router.get('/em-alta/contas', rota(async (req, res) => { res.json(await EmAlta.carregarContas()); }));
router.put('/em-alta/contas', limita({ max: 20, janelaMs: 60000, nome: 'reciclagem-em-alta-contas' }), rota(async (req, res) => { res.json(await EmAlta.salvarConfig(req.body || {})); }));
// Leva um post do Instagram para a lista da Reciclagem e devolve o id rc_… para o "Reciclar" (clone) que já existe.
router.post('/em-alta/:id/levar', limita({ max: 20, janelaMs: 60000, nome: 'reciclagem-em-alta-levar' }), rota(async (req, res) => {
  if (!ID_EA.test(String(req.params.id))) throw Object.assign(new Error('Identificador inválido.'), { code: 'ENTRADA', status: 400 });
  res.status(201).json(await EmAlta.levarParaReciclagem(req.params.id));
}));

router.get('/:id', rota(async (req, res) => {
  const d = await Coletar.obter(exigeId(req.params.id)); if (!d) return res.status(404).json({ error: 'Item não encontrado.', code: 'NAO_ENCONTRADO' });
  res.json(Coletar.visao(d));
}));

// Recicla a TESE (nunca o texto) em carrossel, post estático ou roteiro de reel.
router.post('/:id/reciclar', limita({ max: 6, janelaMs: 60000, nome: 'reciclagem-reciclar' }), rota(async (req, res) => {
  const id = exigeId(req.params.id); const formato = String(req.body?.formato || '');
  if (!Reciclar.FORMATOS.includes(formato)) return res.status(400).json({ error: `Formato inválido. Use ${Reciclar.FORMATOS.join(', ')}.`, code: 'ENTRADA' });
  const deps = depsDeTeste();
  if (formato === 'reel' && !deps.pedirJson && !llmJson.hasLlmKey()) return res.status(503).json({ error: 'Nenhuma IA está configurada no servidor: o roteiro não pode ser escrito.', code: 'SEM_IA' });
  const r = await Reciclar.reciclar(id, { formato, deps, mesmaEstrutura: req.body?.mesma_estrutura === true });
  res.status(201).json(r);
}));

// Repost com headline (01/12): o post original inteiro + topo (foto, nome, @) + headline magnética. Vai para "Para aprovar".
router.post('/:id/repost', limita({ max: 10, janelaMs: 60000, nome: 'reciclagem-repost' }), rota(async (req, res) => {
  const d = await Coletar.obter(exigeId(req.params.id)); if (!d) return res.status(404).json({ error: 'Item não encontrado.', code: 'NAO_ENCONTRADO' });
  if (d.rede !== 'instagram') return res.status(409).json({ error: 'O repost funciona com posts do Instagram.', code: 'REDE' });
  const deps = depsDeTeste();
  const r = await require('../lib/repost').montar(d, { fundo: ['preto', 'branco'].includes(req.body?.fundo) ? req.body.fundo : 'auto', deps: deps.repost || {} });
  await Coletar.marcarReciclado(d.id, { conteudo_id: r.id, formato: 'repost' }).catch(() => {});
  res.status(201).json({ ...r, aviso: r.formato === 'capa_do_reel' ? 'A Meta não entregou o vídeo: saiu como repost da capa (imagem).' : null });
}));

// ── Clone autorizado (tradução fiel, mesma estrutura) ───────────────────────────
const Clonar = require('../lib/reciclagem/clonar');
router.post('/coletar-uma', limita({ max: 4, janelaMs: 60000, nome: 'reciclagem-leve' }), rota(async (req, res) => { res.json(await Coletar.coletarAlgumas()); }));
router.post('/:id/descartar', limita({ max: 60, janelaMs: 60000, nome: 'reciclagem-descartar' }), rota(async (req, res) => {
  const r = await Coletar.descartar(exigeId(req.params.id)); if (!r) throw Object.assign(new Error('Item não encontrado.'), { status: 404, code: 'NAO_ENCONTRADO' }); res.json(r);
}));
router.post('/:id/autorizacao', limita({ max: 20, janelaMs: 60000, nome: 'reciclagem-autorizacao' }), rota(async (req, res) => {
  res.status(201).json(await Clonar.autorizar(exigeId(req.params.id), req.body || {}));
}));
router.post('/:id/clonar', limita({ max: 6, janelaMs: 60000, nome: 'reciclagem-clonar' }), rota(async (req, res) => {
  const b = req.body || {};
  const c = await Clonar.iniciar(exigeId(req.params.id), { modo: b.modo === 'nosso' ? 'nosso' : 'original', fundo: b.fundo === 'preto' ? 'preto' : 'branco' });
  res.status(201).json(await Clonar.passo(c.id, { orcamentoMs: 40000 }));
}));
router.post('/clone/:cid/passo', limita({ max: 40, janelaMs: 60000, nome: 'reciclagem-clone-passo' }), rota(async (req, res) => {
  const cid = String(req.params.cid); if (!/^c_[a-f0-9]{6,16}$/.test(cid)) throw Object.assign(new Error('Identificador inválido.'), { status: 400, code: 'ENTRADA' });
  res.json(await Clonar.passo(cid, { orcamentoMs: 45000 }));
}));

module.exports = router;
module.exports._internos = { estado, coletar };
