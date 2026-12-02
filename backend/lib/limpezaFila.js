// Limpeza da fila de 02/12/2026 (pedido do Pedro): "tire os posts que a ferramenta tinha gerado; vamos trabalhar apenas
// com os novos". Roda UMA vez, pela rodada do piloto. ARQUIVA (não apaga: dá para recuperar) tudo o que a ferramenta gerou
// e ainda está esperando decisão. Fica de fora: o motor de curiosidade (os novos), o que o Pedro já aprovou/agendou, o
// que já foi publicado e os vídeos dele mesmo (Reels que ele gravou e mandou editar).
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');
const M = require('../../static/contentModel');

const conta = () => ACCOUNT.ig_id;
const VERSAO = 1;

// Pura: este conteúdo sai da fila?
function deveArquivar(c) {
  if (!c || c.legado) return false;
  if (['publicado', 'arquivado', 'aprovado'].includes(c.status)) return false;
  if (c.agenda?.publicar_em) return false;                 // agendado pelo Pedro
  if (c.curiosidade) return false;                         // os novos (motor de curiosidade)
  if (c.video && !c.repost && c.origem?.tipo !== 'repost') return false; // vídeo do próprio Pedro
  if (['publicando'].includes(c.studio?.estado)) return false;
  return true;
}

// Arquiva em lotes dentro do tempo da rodada. Devolve { arquivados, restantes, concluido }.
async function limpar({ deps = {}, restante = () => 60000, agora = Date.now() } = {}) {
  const a = deps.armazem || armazem();
  if (!a?.duravel) return { arquivados: 0, concluido: false };
  const lista = await a.conteudos.listar(conta());
  let arquivados = 0; let vistos = 0;
  for (const it of lista) {
    if (restante() < 20000) return { arquivados, restantes: lista.length - vistos, concluido: false };
    vistos += 1;
    try {
      const reg = await a.conteudos.obter(conta(), it.id); const c = reg?.doc;
      if (!deveArquivar(c)) continue;
      c.status = 'arquivado'; c.arquivado_em = new Date(agora).toISOString(); c.arquivado_motivo = 'Limpeza de 02/12: a fila passou a ter só os posts novos (motor de curiosidade).';
      if (c.studio) c.studio = { ...c.studio, estado: c.studio.estado === 'gerando' ? 'erro' : c.studio.estado, erro: c.studio.estado === 'gerando' ? 'Arquivado na limpeza da fila.' : c.studio.erro };
      M.registrar(c, 'sistema', 'arquivado', 'Arquivado na limpeza da fila de 02/12 (pedido do Pedro). Dá para recuperar.');
      await a.conteudos.salvar(conta(), c.id, c, reg.rev);
      arquivados += 1;
    } catch { /* conflito de versão: fica para a próxima rodada */ }
  }
  return { arquivados, restantes: 0, concluido: true };
}

module.exports = { limpar, deveArquivar, VERSAO };
