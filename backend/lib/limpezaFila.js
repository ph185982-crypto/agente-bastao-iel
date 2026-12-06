// Limpeza da fila de 02/12/2026 (pedido do Pedro): "tire os posts que a ferramenta tinha gerado; vamos trabalhar apenas
// com os novos". Roda UMA vez, pela rodada do piloto. ARQUIVA (não apaga: dá para recuperar) tudo o que a ferramenta gerou
// e ainda está esperando decisão. Fica de fora: o motor de curiosidade (os novos), o que o Pedro já aprovou/agendou, o
// que já foi publicado e os vídeos dele mesmo (Reels que ele gravou e mandou editar).
const { armazem } = require('./armazem');
const { ACCOUNT } = require('./account');
const M = require('../../static/contentModel');

const conta = () => ACCOUNT.ig_id;
const VERSAO = 3;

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

// Limpeza 2 (06/12, Pedro: "este modelo não funciona, tira esse de produção"): sai da fila o Reel do motor de curiosidade
// (texto numa caixa escura sobre fotos de acervo) que ainda espera decisão. O que ele já agendou ou publicou fica.
function deveArquivarV2(c) {
  if (!c || !c.curiosidade) return false;
  if (['publicado', 'arquivado', 'aprovado'].includes(c.status)) return false;
  if (c.agenda?.publicar_em) return false;
  if (['publicando'].includes(c.studio?.estado)) return false;
  return true;
}
// Limpeza 3 (06/12): a 2 arquivou só 1 Reel de curiosidade e o Pedro tinha mostrado 4. Pega também o que não tem
// c.curiosidade mas veio do motor (origem 'curiosidade' ou studio.origem 'curiosidade') e o aprovado ainda sem horário.
function deveArquivarV3(c) {
  if (!c) return false;
  const doMotor = !!c.curiosidade || c.origem?.tipo === 'curiosidade' || c.studio?.origem === 'curiosidade';
  if (!doMotor) return false;
  if (['publicado', 'arquivado'].includes(c.status)) return false;
  if (c.agenda?.publicar_em) return false;
  if (['publicando', 'publicado'].includes(c.studio?.estado)) return false;
  return true;
}
const REGRAS = { 1: { deve: deveArquivar, motivo: 'Limpeza de 02/12: a fila passou a ter só os posts novos (motor de curiosidade).', log: 'Arquivado na limpeza da fila de 02/12 (pedido do Pedro). Dá para recuperar.' },
  3: { deve: deveArquivarV3, motivo: 'Limpeza de 06/12: o Pedro tirou de produção o Reel de curiosidade.', log: 'Arquivado: o Pedro tirou este modelo de produção em 06/12. Dá para recuperar.' },
  2: { deve: deveArquivarV2, motivo: 'Limpeza de 06/12: o Pedro tirou de produção o Reel de curiosidade (Linha A).', log: 'Arquivado: o Pedro tirou este modelo de produção em 06/12. Dá para recuperar.' } };

// Arquiva em lotes dentro do tempo da rodada. Devolve { arquivados, restantes, concluido }.
async function limpar({ deps = {}, restante = () => 60000, agora = Date.now(), versao = 1 } = {}) {
  const R = REGRAS[versao] || REGRAS[1];
  const a = deps.armazem || armazem();
  if (!a?.duravel) return { arquivados: 0, concluido: false };
  const lista = await a.conteudos.listar(conta());
  let arquivados = 0; let vistos = 0;
  for (const it of lista) {
    if (restante() < 20000) return { arquivados, restantes: lista.length - vistos, concluido: false };
    vistos += 1;
    try {
      const reg = await a.conteudos.obter(conta(), it.id); const c = reg?.doc;
      if (!R.deve(c)) continue;
      c.status = 'arquivado'; c.arquivado_em = new Date(agora).toISOString(); c.arquivado_motivo = R.motivo;
      if (c.studio) c.studio = { ...c.studio, estado: c.studio.estado === 'gerando' ? 'erro' : c.studio.estado, erro: c.studio.estado === 'gerando' ? 'Arquivado na limpeza da fila.' : c.studio.erro };
      M.registrar(c, 'sistema', 'arquivado', R.log);
      await a.conteudos.salvar(conta(), c.id, c, reg.rev);
      arquivados += 1;
    } catch { /* conflito de versão: fica para a próxima rodada */ }
  }
  return { arquivados, restantes: 0, concluido: true };
}

module.exports = { deveArquivarV2, deveArquivarV3, limpar, deveArquivar, VERSAO };
