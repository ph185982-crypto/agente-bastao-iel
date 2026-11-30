// Carrossel "top" (notícia com tese, visual da referência). Cria, avança passo a passo (cada chamada cabe no limite da
// função) e consulta. Pronto, o carrossel aparece em "Para aprovar"; publicar continua exigindo o toque do Pedro.
const express = require('express');
const T = require('../lib/top/pipeline');
const { limita } = require('../lib/access');
const { armazem } = require('../lib/armazem');
const { ACCOUNT } = require('../lib/account');
const router = express.Router();
const { traduzir } = require('../lib/bancoErro');
const erro = (res, e0) => { const e = traduzir(e0); return res.status(e.status || 500).json({ error: e.message || 'Erro no carrossel.', code: e.code || 'TOP' }); };

router.post('/carrosseis', limita({ max: 12, janelaMs: 60000, nome: 'top-criar' }), async (req, res) => {
  try { const b = req.body || {}; const c = await T.criar({ url: b.url || (b.formato === 'marca' ? b.link : null), texto: b.texto, titulo: b.titulo, origem: b.origem || 'manual', formato: b.formato || null, ...(b.formato === 'marca' ? { marca: b.marca, fotos: b.fotos, foco: b.foco, instagram: b.instagram } : {}) });
    // Criado pelo app ou pela reciclagem: entra no índice do piloto para ser avançado nas rodadas mesmo com o app fechado.
    try { await require('../lib/top/piloto').registrar(c.id, { titulo: c.titulo }); } catch { /* sem banco: o app conduz os passos */ }
    res.status(201).json(T.resumo(c)); } catch (e) { erro(res, e); }
});
router.post('/carrosseis/:id/passo', limita({ max: 30, janelaMs: 60000, nome: 'top-passo' }), async (req, res) => {
  try { const r = await T.passo(String(req.params.id).slice(0, 80)); res.json({ ...T.resumo(r.conteudo), concluido: r.concluido, ocupado: !!r.ocupado }); } catch (e) { erro(res, e); }
});
router.get('/carrosseis/:id', async (req, res) => {
  try { const r = await armazem().conteudos.obter(ACCOUNT.ig_id, String(req.params.id).slice(0, 80)); if (!r?.doc?.top) return res.status(404).json({ error: 'Carrossel não encontrado.' }); res.json(T.resumo(r.doc)); } catch (e) { erro(res, e); }
});
const Piloto = require('../lib/top/piloto');
router.get('/piloto', async (req, res) => { try { res.json(await Piloto.resumoDoDia()); } catch (e) { erro(res, e); } });
router.put('/piloto', async (req, res) => { try { await Piloto.salvarConfig(req.body || {}); res.json(await Piloto.resumoDoDia()); } catch (e) { erro(res, e); } });
// Os 3 motores (plano de 27/11): situação de hoje, bancos de tema, variações, piso e o relatório de segunda. Só leitura.
router.get('/motores', async (req, res) => { try { res.json(await require('../lib/motores').painel()); } catch (e) { erro(res, e); } });
const Relogio = require('../lib/top/relogio');
// Toda rodada vinda de fora (GitHub, app aberto) também religa o relógio da fila, se a corrente tiver parado.
const rodar = async (req, res) => { try { const r = await Piloto.rodada({ extra: req.method === 'POST' ? Number(req.body?.extra) || 0 : 0 }); await Relogio.agendarProxima(r); res.json(r); } catch (e) { erro(res, e); } };
router.post('/piloto/rodada', limita({ max: 6, janelaMs: 60000, nome: 'top-piloto' }), rodar);
router.get('/piloto/rodada', rodar); // rotina diária da Vercel usa GET
// Publicação que falhou (ex.: trava corrigida depois): volta para a agenda no próximo horário livre, sem nova aprovação —
// só aceita conteúdo que continua aprovado na mesma versão.
router.post('/carrosseis/:id/reagendar', async (req, res) => {
  try {
    const id = String(req.params.id).slice(0, 80); const reg = await armazem().conteudos.obter(ACCOUNT.ig_id, id);
    if (!reg) return res.status(404).json({ error: 'Conteúdo não encontrado.' });
    if (reg.doc.status !== 'aprovado' || !reg.doc.revisao?.aprovada_versao) return res.status(409).json({ error: 'O conteúdo não está aprovado.', code: 'NAO_APROVADO' });
    const c = await Piloto.agendar(id); res.json({ id: c.id, agenda: c.agenda });
  } catch (e) { erro(res, e); }
});
router.post('/carrosseis/:id/reparar', async (req, res) => { try { const c = await T.reparar(String(req.params.id).slice(0, 80)); res.json(T.resumo(c)); } catch (e) { erro(res, e); } });
router.post('/carrosseis/:id/revalidar', async (req, res) => {
  try { const r = await T.revalidar(String(req.params.id).slice(0, 80)); if (r.bloqueios.length) await Piloto.marcarEstado(r.conteudo.id, 'abaixo_da_regua'); res.json({ ...T.resumo(r.conteudo), bloqueios: r.bloqueios.map((b) => b.titulo) }); } catch (e) { erro(res, e); }
});
router.post('/carrosseis/:id/previas', async (req, res) => { try { res.json(await T.refazerPrevias(String(req.params.id).slice(0, 80), { forcar: req.body?.forcar === true })); } catch (e) { erro(res, e); } });
router.post('/carrosseis/:id/desagendar', async (req, res) => { try { const c = await Piloto.desagendar(String(req.params.id).slice(0, 80)); res.json({ id: c?.id, agenda: c?.agenda || null }); } catch (e) { erro(res, e); } });
// "Por trás da marca": fotos candidatas de cada slide e troca manual de uma foto (redesenha só aquele slide).
router.get('/carrosseis/:id/fotos', async (req, res) => { try { res.json(await T.fotosDoCarrossel(String(req.params.id).slice(0, 80))); } catch (e) { erro(res, e); } });
router.post('/carrosseis/:id/foto', limita({ max: 20, janelaMs: 60000, nome: 'top-foto' }), async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.slide_id || (!b.candidata_id && !b.url)) return res.status(400).json({ error: 'Informe o slide e a foto (candidata_id ou url).', code: 'ENTRADA' });
    const r = await T.trocarFoto(String(req.params.id).slice(0, 80), { slide_id: String(b.slide_id).slice(0, 10), candidata_id: b.candidata_id ? String(b.candidata_id).slice(0, 80) : null, url: b.url ? String(b.url).slice(0, 2000) : null });
    res.json({ ...T.resumo(r.conteudo), slide_id: r.slide_id, foto: r.foto, redesenhados: r.redesenhados });
  } catch (e) { erro(res, e); }
});
router.get('/regua', (req, res) => res.json({ ...T.regua(), etapas: T.ETAPAS.map((e) => ({ id: e, rotulo: T.ROTULO[e] })) }));
module.exports = router;
