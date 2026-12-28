// Posts agendados (Instagram Reels + LinkedIn pessoal): tela /agendados, envio dos vídeos ao Blob, importação do
// calendário, simulação, testes e o cron que publica (/api/agendados/rodada, CRON_SECRET da Vercel).
const express = require('express');
const crypto = require('crypto');
const AG = require('../lib/agendados');
const access = require('../lib/access');
const { limita } = access;

const router = express.Router();
const erro = (res, e) => { console.warn(`[agendados] ${e.status || 500} ${e.code || ''}: ${String(e.message).slice(0, 300)}`); return res.status(e.status || 500).json({ error: e.status ? e.message : 'Falha na fila de posts agendados.', code: e.code || 'AGENDADOS', ...(e.problemas ? { problemas: e.problemas } : {}) }); };
const iguais = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function autorizado(req) {
  const h = String(req.headers?.authorization || ''); const bearer = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (bearer && process.env.CRON_SECRET && iguais(bearer, process.env.CRON_SECRET)) return true;
  if (bearer && access.verify(bearer)) return true;
  return ['aberto_local', 'aberto_publico'].includes(access.estadoAcesso());
}

router.get('/', async (req, res) => { try { res.json(await AG.painel()); } catch (e) { erro(res, e); } });
router.get('/simulacao', async (req, res) => { try { res.json(await AG.simulacao()); } catch (e) { erro(res, e); } });

// Envio direto do navegador para o Blob (client upload): só MP4, até 100 MB, em agendados/<arquivo do calendário>.
router.post('/blob', limita({ max: 60, janelaMs: 60000, nome: 'agendados-blob' }), async (req, res) => {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: 'Armazenamento de vídeo desligado (falta BLOB_READ_WRITE_TOKEN).', code: 'SEM_BLOB' });
    const body = req.body;
    if (!body || typeof body.type !== 'string' || !body.payload) return res.status(400).json({ error: 'Corpo inválido para o upload.', code: 'ENTRADA' });
    const { handleUpload } = require('@vercel/blob/client');
    const r = await handleUpload({
      request: req, body, token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname) => {
        if (!autorizado(req)) throw Object.assign(new Error('Acesso restrito. Entre com o código de acesso.'), { status: 401, code: 'AUTH_REQUIRED' });
        const nome = String(pathname || '').replace(/^agendados\//, '');
        if (!/^agendados\//.test(String(pathname)) || !AG.ARQUIVO.test(nome)) throw Object.assign(new Error('O arquivo precisa ser um MP4 do calendário (NN_AAAA-MM-DD_slug.mp4).'), { status: 400, code: 'CAMINHO' });
        return { allowedContentTypes: ['video/mp4'], maximumSizeInBytes: 100 * 1048576, addRandomSuffix: true, validUntil: Date.now() + 3600 * 1000 };
      },
    });
    res.json(r);
  } catch (e) { erro(res, e); }
});

// Sessão curta da fila (1 h, só /api/agendados/*), pedida pelo workflow agendados-sessao.yml com o token OIDC do runner.
// Volta cifrada com a chave pública de quem disparou: o repositório é público e o log também. Serve para enviar vídeos e
// importar o calendário de fora do navegador, sem cadastrar chave nova.
router.post('/sessao', limita({ max: 5, janelaMs: 60000, nome: 'agendados-sessao' }), async (req, res) => {
  try {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = access.sign({ sub: 'github-agendados', escopo: 'agendados', exp });
    console.log('[agendados] sessão de 1 h aberta pelo workflow');
    res.json({ cifrado: require('../lib/raioX').cifrar({ token, exp }, req.body?.chave || req.query?.chave) });
  } catch (e) { erro(res, e); }
});

// Token de envio para um vídeo do calendário (envio fora do navegador, com a sessão acima). Só agendados/<NN_AAAA-MM-DD_slug.mp4>, só MP4, até 100 MB, vale 1 h.
router.post('/token-blob', limita({ max: 60, janelaMs: 60000, nome: 'agendados-token' }), async (req, res) => {
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: 'Armazenamento de vídeo desligado (falta BLOB_READ_WRITE_TOKEN).', code: 'SEM_BLOB' });
    const arquivo = String(req.body?.arquivo || '');
    if (!AG.ARQUIVO.test(arquivo)) return res.status(400).json({ error: 'O arquivo precisa ser um MP4 do calendário (NN_AAAA-MM-DD_slug.mp4).', code: 'CAMINHO' });
    const pathname = `agendados/${arquivo}`;
    const { generateClientTokenFromReadWriteToken } = require('@vercel/blob/client');
    const clientToken = await generateClientTokenFromReadWriteToken({ token: process.env.BLOB_READ_WRITE_TOKEN, pathname, allowedContentTypes: ['video/mp4'], maximumSizeInBytes: 100 * 1048576, addRandomSuffix: true, validUntil: Date.now() + 3600 * 1000 });
    res.json({ clientToken, pathname });
  } catch (e) { erro(res, e); }
});

// Importa o calendário e as URLs dos vídeos. Confere cada URL (200 e video/mp4) antes de gravar.
router.post('/importar', limita({ max: 10, janelaMs: 60000, nome: 'agendados-importar' }), async (req, res) => {
  try {
    const { calendario, videos = {} } = req.body || {};
    const conferidos = {}; const problemas = [];
    for (const [arquivo, v] of Object.entries(videos || {}).slice(0, 60)) {
      const url = String(v?.url || '');
      if (!AG.HOST_VIDEO.test(url)) { problemas.push(`${arquivo}: URL fora do armazenamento.`); continue; }
      try {
        const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) });
        const tipo = String(r.headers.get('content-type') || '');
        if (r.status !== 200 || !/^video\/mp4/i.test(tipo)) { problemas.push(`${arquivo}: respondeu ${r.status} ${tipo || 'sem tipo'}.`); continue; }
        conferidos[arquivo] = { url, bytes: Number(r.headers.get('content-length')) || Number(v.bytes) || null };
      } catch { problemas.push(`${arquivo}: não respondeu.`); }
    }
    if (problemas.length) return res.status(400).json({ error: `Vídeo(s) com problema: ${problemas.slice(0, 4).join(' ')}`, code: 'VIDEO', problemas });
    const r = await AG.importar({ calendario, videos: conferidos }); const sim = await AG.simulacao();
    console.log(`[agendados] importação: ${r.gravadas} gravadas, ${r.mantidas} mantidas, ${Object.keys(conferidos).length} vídeo(s) novos; fila ${sim.total} (${sim.primeira} a ${sim.ultima}), sem vídeo: ${sim.sem_video.length}`);
    res.json({ ...r, simulacao: sim });
  } catch (e) { erro(res, e); }
});

router.post('/ativar', async (req, res) => { try { res.json(await AG.definirAtivo(req.body?.ativo === true)); } catch (e) { erro(res, e); } });
router.post('/empurrar', async (req, res) => { try { res.json(await AG.empurrar(req.body?.dias)); } catch (e) { erro(res, e); } });
router.post('/diagnostico/instagram/:ordem', limita({ max: 3, janelaMs: 60000, nome: 'agendados-diag' }), async (req, res) => { try { const r = await AG.diagnosticarInstagram(req.params.ordem, { rede: String(req.query?.rede || 'instagram') }); console.log('[agendados] diagnóstico instagram', JSON.stringify(r).slice(0, 1500)); res.json(r); } catch (e) { erro(res, e); } });
// De quem é o token da Meta e a que ele tem acesso (só leitura; o token não sai na resposta nem no log).
router.get('/diagnostico/token', limita({ max: 5, janelaMs: 60000, nome: 'agendados-token-meta' }), async (req, res) => { try { const r = await require('../lib/metaInspecao').inspecionarToken(); console.log(`[agendados] inspeção do token: válido ${r.token.valido}, página ${r.pagina.ok === true}, instagram ligado ${r.pagina.bate_com_o_esperado === true}`); res.json(r); } catch (e) { erro(res, e); } });
router.post('/cancelar', async (req, res) => { try { const r = await AG.cancelar({ rede: String(req.body?.rede || ''), ordens: req.body?.ordens, motivo: req.body?.motivo }); console.log(`[agendados] cancelar ${r.rede}: ${r.canceladas.join(',') || 'nenhuma'}`); res.json(r); } catch (e) { erro(res, e); } });
router.post('/pausar', async (req, res) => { try { res.json(await AG.pausarRede(String(req.body?.rede || ''), req.body?.pausada === true)); } catch (e) { erro(res, e); } });
router.post('/repetir/:id', async (req, res) => { try { res.json(await AG.repetir(req.params.id)); } catch (e) { erro(res, e); } });
router.post('/teste/linkedin/apagar', limita({ max: 5, janelaMs: 60000, nome: 'agendados-teste' }), async (req, res) => { try { res.json(await AG.apagarTesteLinkedin()); } catch (e) { erro(res, e); } });
router.post('/teste/:rede', limita({ max: 5, janelaMs: 60000, nome: 'agendados-teste' }), async (req, res) => { try { const r = await AG.testar(String(req.params.rede)); console.log(`[agendados] teste ${r.rede}: ${r.resultado}${r.motivo ? ` (${String(r.motivo).slice(0, 160)})` : ''}`); res.json(r); } catch (e) { erro(res, e); } });

// Cron da Vercel (GET com Authorization: Bearer CRON_SECRET; ver ROTAS_CRON em lib/access.js).
const rodar = async (req, res) => {
  try {
    const r = await AG.rodada();
    // Uma linha por rodada (sem legenda nem token): dá para acompanhar pelos logs da Vercel.
    console.log(`[agendados] rodada: ${r.pulado || (r.ativo ? 'ligada' : 'pausada')} (${r.origem || '-'})${(r.resultados || []).map((x) => ` | ${x.rede} ${String(x.ordem).padStart(2, '0')}: ${x.resultado}${x.motivo ? ` (${String(x.motivo).slice(0, 120)})` : ''}`).join('')}`);
    res.json(r);
  } catch (e) { erro(res, e); }
};
router.get('/rodada', rodar);
router.post('/rodada', rodar);

module.exports = router;
