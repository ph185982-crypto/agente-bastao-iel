// Motor de curiosidade: modo AMOSTRA (Fase 1). Nada aqui agenda, publica ou mexe na configuração do piloto.
// GET  /api/curiosidade/amostra        → lote atual (peças, fichas e relatório)
// POST /api/curiosidade/amostra        → começa um lote novo de 15 peças
// POST /api/curiosidade/amostra/passo  → avança uma etapa (o app chama em sequência até concluir)
const express = require('express');
const { limita } = require('../lib/access');
const A = require('../lib/curiosidade/amostra');

const router = express.Router();
const rota = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { if (!res.headersSent) res.status(e.status || 500).json({ error: String(e.message || 'Erro na amostra.').slice(0, 300), code: e.code || 'AMOSTRA' }); } };
// A tela não precisa das leituras inteiras (transcrições): manda só o resumo de cada uma.
const visao = (l) => (l ? { ...l, fila: undefined, fila_total: (l.fila || []).length, leituras: undefined, leituras_total: Object.keys(l.leituras || {}).length, vagas: l.vagas.map((v) => ({ ...v, trabalho: v.trabalho ? { etapa: v.trabalho.etapa, pauta: v.trabalho.pauta?.assunto || null } : null })) } : null);

router.get('/amostra', rota(async (req, res) => { res.json({ lote: visao(await A.atual()) }); }));
router.post('/amostra', limita({ max: 3, janelaMs: 10 * 60000, nome: 'curiosidade-amostra' }), rota(async (req, res) => {
  const at = await A.atual().catch(() => null);
  if (at && at.estado === 'gerando' && req.body?.forcar !== true) return res.status(409).json({ error: 'Já há uma amostra sendo gerada.', lote: visao(at) });
  res.status(201).json({ lote: visao(await A.iniciar()) });
}));
router.post('/amostra/passo', limita({ max: 40, janelaMs: 60000, nome: 'curiosidade-passo' }), rota(async (req, res) => { res.json({ lote: visao(await A.passo(req.body?.id || null)) }); }));

module.exports = router;
