// Headline do "repost com headline" (decisão do Pedro, 01/12/2026): o post original de outra página vai inteiro, sem
// nenhuma outra edição; em cima, fundo preto ou branco com a foto, o nome e o @ do Pedro e UMA headline magnética.
// A headline segue o que o MrBeast ensina sobre título e miniatura:
//  - lacuna de curiosidade: a pessoa precisa ver o post para fechar a pergunta ("o que acontece depois?");
//  - algo em jogo: dinheiro, risco, resultado, um antes e depois;
//  - concreto e visual (coisa que se vê), nada abstrato;
//  - curta (até 10 palavras), palavras de criança de 10 anos, jeito de conversa do dia a dia;
//  - promete SÓ o que o post mostra (título que engana derruba a retenção e a confiança).
// Ponte do perfil: quando couber, "quem ganha com isso / o truque por trás / o que isso ensina sobre dinheiro".
// IA gratuita (pago: 'nunca', DeepSeek como reserva barata dentro do teto); o código elimina e escolhe.

const MAX_PALAVRAS = 10;
const limpa = (s, n = 400) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palavras = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
// Palavras de quem escreve "difícil": a headline fala com quem não conhece o assunto.
const DIFICEIS = /\b(paradigma|disruptiv|alavanc|sinergi|resili|empoder|mindset|estrat[eé]gico|otimiz|potencializ|monetiz|escalabil|performance|insight|framework|holistic|proativ|inova[cç][aã]o|ecossistema|jornada|protagonis|ressignific|exponencial|consolid)\w*/i;
const POLITICO = /\b(lula|bolsonaro|haddad|moraes|tarc[ií]sio|pt\b|psol|pl\b|stf|elei[çc][aã]o|candidat|deputad|senador|ministro|governo federal)/i;
const VICIOS = /\b(voc[eê] n[aã]o vai acreditar|chocante|imperd[ií]vel|incr[ií]vel|surpreendente|descubra|confira|veja s[oó]|olha s[oó]|nos dias de hoje|em um mundo cada vez mais|isso nos mostra que|voc[eê] sabia)\b/i;
const numeros = (t) => (String(t || '').match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/[.,]/g, ''));

const SISTEMA = `Você escreve a HEADLINE de um repost no Instagram do @pedro_destrava. O post original (vídeo ou imagem de outra página) vai inteiro, sem mudar nada; a única coisa nova é a sua headline, em letra grande, logo abaixo da foto e do nome do Pedro.
Objetivo: a pessoa PARA de rolar, assiste o post até o fim e SEGUE o Pedro para ver mais.
Escreva como o MrBeast ensina:
1. Lacuna de curiosidade: a headline abre uma pergunta que só o post responde. Nunca entregue o final.
2. Algo em jogo: dinheiro, risco, um resultado, um antes e depois, uma escolha difícil.
3. Concreto e visual: fale do que aparece no post (pessoa, objeto, lugar, número que está na legenda). Nada abstrato.
4. Curta: no máximo ${MAX_PALAVRAS} palavras. Melhor ainda 5 a 8.
5. Simples: escreva para quem nunca estudou o assunto, com palavras do dia a dia, como se falasse com um amigo no bar. Proibido palavra difícil, termo de marketing, inglês.
6. Verdade: prometa só o que o post mostra. Número só se estiver na legenda original.
7. Quando couber de verdade, faça a ponte com dinheiro, trabalho ou "o truque por trás" (é o assunto do Pedro). Se não couber, só a curiosidade.
Proibido: "você não vai acreditar", "chocante", "incrível", "descubra", "confira", "você sabia", nome de político ou partido, emoji, hashtag, aspas.
Também escreva a LEGENDA do post: 2 frases curtas no mesmo tom (a 2ª puxa a pessoa a comentar ou mandar para alguém) e "cta": complete "Segue o @pedro_destrava pra" com 3 a 7 palavras.
Diga também se o post SÓ se entende ouvindo a fala (entrevista, palestra, explicação falada): "depende_da_fala": true; se a imagem conta a história sozinha (ação, antes e depois, curiosidade visual): false.
Responda APENAS JSON: {"headlines":["",""],"legenda":"","cta":"","depende_da_fala":false} com 8 headlines diferentes entre si (tipos variados: pergunta, contraste, número da legenda, "o que acontece quando…", "por que…", desafio, antes e depois, segredo por trás).`;

// Só elimina; a ordem do modelo vale (ele põe a melhor primeiro).
function eliminar(lista, { legenda = '', dna = null } = {}) {
  const permitidos = new Set(numeros(legenda));
  let proib = null; try { proib = require('./dnaEditorial').regexProibidas(dna); } catch { /* sem DNA */ }
  const out = []; const motivos = [];
  for (const h0 of lista || []) {
    const h = limpa(h0, 140).replace(/^["“'”]+|["“'”]+$/g, '').replace(/[#\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();
    const m = (x) => motivos.push(`${x}: "${h}"`);
    if (!h) continue;
    if (palavras(h).length > MAX_PALAVRAS) { m(`mais de ${MAX_PALAVRAS} palavras`); continue; }
    if (palavras(h).length < 3) { m('curta demais'); continue; }
    if (VICIOS.test(h) || (proib && proib.test(h))) { m('clichê ou expressão proibida'); continue; }
    if (POLITICO.test(h)) { m('política'); continue; }
    if (DIFICEIS.test(semAcento(h)) || DIFICEIS.test(h)) { m('palavra difícil'); continue; }
    if (numeros(h).some((n) => !permitidos.has(n) && !(Number(n) >= 1 && Number(n) <= 10 && n.length <= 2))) { m('número que não está no post'); continue; }
    if (out.some((x) => semAcento(x) === semAcento(h))) continue;
    out.push(h);
  }
  return { boas: out, motivos };
}

// Sem IA (ou IA fora do ar): a headline sai da própria legenda original, curta, sem inventar nada.
function headlineDaLegenda(legenda) {
  const primeira = limpa(String(legenda || '').split(/\n|[.!?](?:\s|$)/)[0], 200).replace(/[#@]\S+/g, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();
  const ps = palavras(primeira).slice(0, MAX_PALAVRAS);
  return ps.length >= 3 ? ps.join(' ').replace(/[,;:]$/, '') : null;
}

async function gerar(item, { deps = {} } = {}) {
  const legenda = limpa(item?.legenda, 1500);
  const contexto = [item?.tema ? `TEMA: ${item.tema}` : '', item?.tese ? `IDEIA CENTRAL: ${item.tese}` : '', `TIPO: ${item?.tipo === 'reel' ? 'vídeo (Reel)' : item?.tipo === 'carrossel' ? 'carrossel de imagens' : 'imagem'}`, item?.analise?.motivo ? `POR QUE VIRALIZOU: ${item.analise.motivo}` : ''].filter(Boolean).join('\n');
  const dna = deps.dna !== undefined ? deps.dna : await require('./dnaEditorial').ler().catch(() => null);
  let dados = null; let ia = null;
  try {
    const pedir = deps.pedirJson || require('./llmJson').pedirJson;
    const usuario = `${contexto}\nLEGENDA ORIGINAL (material de outra página; só para entender o post, não copie):\n${legenda || '(sem legenda)'}`;
    const r = await pedir({ sistema: SISTEMA, usuario, maxTokens: 700, temperatura: 0.8, pago: 'nunca', etapa: 'headline_repost' });
    dados = r?.dados || null; ia = r?.llm?.provider || null;
  } catch (e) { dados = null; ia = `falhou: ${String(e.message).slice(0, 60)}`; }
  const { boas, motivos } = eliminar(Array.isArray(dados?.headlines) ? dados.headlines : [], { legenda, dna });
  const headline = boas[0] || headlineDaLegenda(legenda);
  if (!headline) return null;
  const cta = limpa(dados?.cta, 60).replace(/^pra\s+/i, '');
  const corpo = limpa(dados?.legenda, 300);
  const legendaFinal = [corpo || headline, `Segue o @pedro_destrava pra ${cta || 'ver o próximo'}.`].join('\n\n');
  return { headline, opcoes: boas.slice(0, 8), legenda: legendaFinal, eliminadas: motivos, ia, sem_ia: !boas.length, depende_da_fala: typeof dados?.depende_da_fala === 'boolean' ? dados.depende_da_fala : null };
}

module.exports = { gerar, eliminar, headlineDaLegenda, SISTEMA, MAX_PALAVRAS };
