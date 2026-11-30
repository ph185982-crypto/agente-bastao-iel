// Filtro antes de publicar (plano dos 3 motores, seção 3). Toda peça de motor só é aprovada/agendada se passar nos 6 itens:
//  1. Original: desenhado ou narrado por nós; nada de vídeo/foto de terceiro sem edição material; sem cópia de outra conta.
//  2. Abertura: tem número, ano ou algo que a pessoa reconhece (e foi escolhida entre várias versões quando o motor gera várias).
//  3. Envio: dá para completar "eu mandaria isso para ___".
//  4. Uma ideia por post.
//  5. Fato conferido: nenhum bloqueio de fatos nos portões da ferramenta (cada número ligado a fonte ou a cálculo de exemplo).
//  6. Sem repetição: o tema não saiu nos últimos 30 dias, a não ser como variação de um campeão.
// Pura: recebe o conteúdo, o histórico de uso dos temas e (opcional) o resultado dos portões.
const M = require('../../../static/contentModel');

const DIA = 86400000;
const ORIGENS_COPIA = new Set(['reciclagem', 'clone', 'copia', 'repost']);

function aberturaDe(c) {
  if (c.ficha?.abertura) return String(c.ficha.abertura);
  const v = M.versaoAtiva(c); const s = v?.slides?.[0];
  return [s?.titulo, s?.texto].filter(Boolean).join(' ').replace(/\*\*/g, '');
}

function avaliar(c, { historico = [], bloqueios = null, agora = Date.now() } = {}) {
  const f = c.ficha || {}; const itens = [];
  const item = (id, nome, ok, detalhe) => itens.push({ id, nome, ok: !!ok, detalhe });
  // 1. Original
  const deCopia = ORIGENS_COPIA.has(c.origem?.tipo) || !!c.reciclagem || !!c.clone;
  const imagensTerceiros = (c.imagens || []).filter((i) => i && i.tipo !== 'recorte' && i.tipo !== 'pedro' && i.origem !== 'ferramenta');
  item('original', 'Original', !deCopia && imagensTerceiros.length === 0 && f.original !== false,
    deCopia ? 'Peça copiada de outra conta não conta como original.' : imagensTerceiros.length ? `${imagensTerceiros.length} imagem(ns) de terceiros sem edição material.` : 'Desenhado ou narrado pela ferramenta, sem foto ou vídeo de terceiros.');
  // 2. Abertura
  const ab = aberturaDe(c);
  const reconhece = /\d/.test(ab) || f.reconhecivel === true;
  item('abertura', 'Abertura', reconhece && ab.length >= 8, reconhece ? `“${ab.slice(0, 90)}”${f.abertura_versoes ? ` (melhor entre ${f.abertura_versoes} versões)` : ''}` : 'A abertura não tem número, ano nem algo que a pessoa reconheça.');
  // 3. Envio
  item('envio', 'Envio', String(f.envio_para || '').trim().length >= 4, f.envio_para ? `Eu mandaria isso para ${f.envio_para}.` : 'Ninguém para quem mandar: não publica.');
  // 4. Uma ideia
  const v = M.versaoAtiva(c); const telas = v?.slides?.length || 0;
  item('uma_ideia', 'Uma ideia', !!f.ideia && telas <= 10, f.ideia ? `Ideia única: ${String(f.ideia).slice(0, 90)}.` : 'Sem a ideia central marcada na ficha.');
  // 5. Fato conferido
  const deFato = (bloqueios || []).filter((b) => b.eixo === 'fatos');
  item('fato', 'Fato conferido', bloqueios ? deFato.length === 0 : (f.fontes || []).length > 0, deFato.length ? `${deFato[0].titulo}: ${String(deFato[0].detalhe || '').slice(0, 120)}` : 'Todo número tem fonte ou é cálculo de exemplo avisado.');
  // 6. Sem repetição
  const pauta = c.motor?.pauta; const variacao = !!c.motor?.variacao_de;
  const repetiu = pauta && !variacao && historico.some((h) => h.pauta === pauta && h.content_id !== c.id && !h.descartado && agora - Date.parse(h.em) < 30 * DIA);
  item('repeticao', 'Sem repetição', !repetiu, repetiu ? 'Este tema já saiu nos últimos 30 dias.' : variacao ? 'Variação de um campeão (permitida).' : 'Tema novo nos últimos 30 dias.');
  return { ok: itens.every((i) => i.ok), itens, em: new Date(agora).toISOString() };
}

module.exports = { avaliar, aberturaDe };
