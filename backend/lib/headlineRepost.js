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

// Os MESMOS portões que liberam o botão Aprovar (static/qualityGates.js): um texto que eles barram nunca vai para a fila.
// Monta um conteúdo mínimo só com o texto (a arte é conferida depois, ao salvar) e ignora os bloqueios de arte.
// Barra, por exemplo: número que precisa de fonte (dinheiro, %, ano, 13 ou mais), citação entre aspas e "segundo Fulano"
// que não estão no post original, expressão proibida e @ errado.
function textoAprovavel({ headline = '', legenda = '', original = '' } = {}) {
  try {
    const M = require('../../static/contentModel'); const G = require('../../static/qualityGates');
    const c = M.novoConteudo({ titulo: String(headline).slice(0, 140) || 'repost', formato: 'carrossel', origem: { tipo: 'repost' } });
    if (original) c.fonte_principal = { tipo: 'texto', titulo: 'Post original', texto: String(original).slice(0, 4000) };
    M.criarVersao(c, { slides: [{ id: 's1', funcao: 'capa', layout: 'repost', tema_visual: 'repost', texto: String(headline), dados: {}, claim_ids: [] }], legenda: String(legenda), legenda_claim_ids: [], cta: '', hashtags: [] }, { quem: 'sistema', rotulo: 'conferência do repost' });
    const b = G.avaliar(c, { conta: M.ACCOUNT_PIN }).bloqueios.filter((x) => x.eixo !== 'arte');
    return { ok: !b.length, motivo: b.length ? [...new Set(b.map((x) => x.titulo))].join('; ') : null };
  } catch (e) { return { ok: false, motivo: `conferência falhou: ${String(e.message).slice(0, 80)}` }; }
}

const SISTEMA = `Você escreve a HEADLINE de um repost no Instagram do @pedro_destrava. O post original (vídeo ou imagem de outra página) vai inteiro, sem mudar nada; a única coisa nova é a sua headline, em letra grande, logo abaixo da foto e do nome do Pedro.
Objetivo: a pessoa PARA de rolar, assiste o post até o fim e SEGUE o Pedro para ver mais.
Escreva como o MrBeast ensina:
1. Lacuna de curiosidade: a headline abre uma pergunta que só o post responde. Nunca entregue o final.
2. Algo em jogo: dinheiro, risco, um resultado, um antes e depois, uma escolha difícil.
3. Concreto e visual: fale do que aparece no post (pessoa, objeto, lugar, número que está na legenda). Nada abstrato.
4. Curta: no máximo ${MAX_PALAVRAS} palavras. Melhor ainda 5 a 8.
5. Simples: escreva para quem nunca estudou o assunto, com palavras do dia a dia, como se falasse com um amigo no bar. Proibido palavra difícil, termo de marketing, inglês.
6. Verdade: prometa só o que o post mostra. Número: só até 12 e só se estiver no post; nada de dinheiro, porcentagem ou ano. Nada entre aspas e nada de "segundo Fulano".
7. Quando couber de verdade, faça a ponte com dinheiro, trabalho ou "o truque por trás" (é o assunto do Pedro). Se não couber, só a curiosidade.
8. Entende-se em 1 segundo: quem bate o olho já sabe do que se trata (o MrBeast testa assim: se precisa explicar, é ruim). Um assunto só por headline.
9. Contraste ou impossível: o que surpreende é a distância entre o que parece e o que é ("Parece brinquedo, mas…", "Essa máquina faz em segundos o que levava um dia", "Ninguém acreditava que isso ia funcionar"). Extremos (o maior, o mais antigo, o único) SÓ se a legenda original disser.
10. A headline é a promessa e o vídeo é a entrega: ela fala do momento que o vídeo mostra, para a pessoa ficar até ver acontecer.
Proibido: "você não vai acreditar", "chocante", "incrível", "descubra", "confira", "você sabia", nome de político ou partido, emoji, hashtag, aspas.
CTA PARA GANHAR SEGUIDOR (um pedido só: seguir). Em "cta", complete "Segue o @pedro_destrava pra" com 3 a 7 palavras que prometem MAIS do mesmo tipo de vídeo, concreto e ligado a este post ("ver mais máquinas que parecem impossíveis", "conhecer a história do próximo carro antigo", "ver como outras coisas são feitas"). Nada genérico como "mais conteúdo" ou "não perder nada".
Também escreva a LEGENDA do post. Se for VÍDEO: conte a história do vídeo em 3 a 5 frases curtas de conversa (o que é, de onde vem, por que é curioso), SÓ com o que está na legenda original e na imagem, e feche com UMA frase de lição curta, no estilo "Antes da automação digital, já existia automação de verdade." Se for imagem: 2 frases curtas (a 2ª puxa a pessoa a comentar ou mandar para alguém). E "cta": complete "Segue o @pedro_destrava pra" com 3 a 7 palavras.
Diga também se o post SÓ se entende ouvindo a fala (entrevista, palestra, explicação falada): "depende_da_fala": true; se a imagem conta a história sozinha (ação, antes e depois, curiosidade visual): false.
Responda APENAS JSON: {"headlines":["",""],"legenda":"","cta":"","depende_da_fala":false} com 8 headlines diferentes entre si. 04/12: comece cada uma por um destes moldes, variando (no máximo 2 de cada): "Todo mundo conhece…" / "Esse/Essa …" (cena ou personagem), "Se você nasceu/cresceu…", "Em 19XX…" (ano que esteja na legenda), "À primeira vista…", ou um número que esteja na legenda. NUNCA comece com "O que acontece quando". Toda headline cita algo que APARECE na imagem (veja O QUE APARECE NA IMAGEM).`;

// Só elimina; a ordem do modelo vale (ele põe a melhor primeiro).
function eliminar(lista, { legenda = '', dna = null } = {}) {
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
    const ap = textoAprovavel({ headline: h, original: legenda });
    if (!ap.ok) { m(`não passaria na aprovação (${ap.motivo})`); continue; }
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
  const contexto = [item?.descricao_midia ? `O QUE APARECE NA IMAGEM (visto pela IA): ${limpa(item.descricao_midia, 400)}` : '', item?.tema ? `TEMA: ${item.tema}` : '', item?.tese ? `IDEIA CENTRAL: ${item.tese}` : '', `TIPO: ${item?.tipo === 'reel' ? 'vídeo (Reel)' : item?.tipo === 'carrossel' ? 'carrossel de imagens' : 'imagem'}`, item?.analise?.motivo ? `POR QUE VIRALIZOU: ${item.analise.motivo}` : ''].filter(Boolean).join('\n');
  const dna = deps.dna !== undefined ? deps.dna : await require('./dnaEditorial').ler().catch(() => null);
  let dados = null; let ia = null;
  try {
    const pedir = deps.pedirJson || require('./llmJson').pedirJson;
    const usuario = `${contexto}\nLEGENDA ORIGINAL (material de outra página; só para entender o post, não copie):\n${legenda || '(sem legenda)'}`;
    const r = await pedir({ sistema: SISTEMA, usuario, maxTokens: 700, temperatura: 0.8, pago: 'nunca', etapa: 'headline_repost' });
    dados = r?.dados || null; ia = r?.llm?.provider || null;
  } catch (e) { dados = null; ia = `falhou: ${String(e.message).slice(0, 60)}`; }
  const { boas, motivos } = eliminar(Array.isArray(dados?.headlines) ? dados.headlines : [], { legenda, dna });
  const daLegenda = headlineDaLegenda(legenda);
  const headline = boas[0] || (daLegenda && textoAprovavel({ headline: daLegenda, original: legenda }).ok ? daLegenda : null);
  if (!headline) return null;
  // Corpo e CTA da IA também passam pelos portões; o que for barrado sai (a legenda fica só com a headline e a chamada).
  // 02/12: a IA costuma devolver o CTA já com "Segue o @pedro_destrava pra …" e o código punha a frase de novo
  // ("Segue o @pedro_destrava pra Segue o @pedro_destrava pra…", em 42 de 42 reposts). Tira o começo repetido do CTA
  // e qualquer frase de "segue/siga o @pedro_destrava" que vier no corpo: a chamada sai uma vez só, montada aqui.
  let cta = limpa(dados?.cta, 90).replace(/^(segue|siga|sigam)\s+(o\s+)?@?pedro_destrava\s*/i, '').replace(/^pra\s+/i, '').replace(/[.!]+$/, '').slice(0, 60);
  if (/@?pedro_destrava/i.test(cta)) cta = '';
  if (cta && !textoAprovavel({ headline, legenda: `Segue o @pedro_destrava pra ${cta}.`, original: legenda }).ok) cta = '';
  let corpo = require('./curiosidade/regras').semSegueDuplicado(String(dados?.legenda || '')).replace(/\s+/g, ' ').trim().slice(0, item?.tipo === 'reel' ? 700 : 300);
  if (corpo && !textoAprovavel({ headline, legenda: corpo, original: legenda }).ok) { motivos.push(`legenda da IA barrada: "${corpo.slice(0, 80)}"`); corpo = ''; }
  const legendaFinal = [corpo || headline, `Segue o @pedro_destrava pra ${cta || 'ver o próximo'}.`].join('\n\n');
  return { headline, cta: cta || 'ver o próximo', opcoes: boas.slice(0, 8), legenda: legendaFinal, eliminadas: motivos, ia, sem_ia: !boas.length, depende_da_fala: typeof dados?.depende_da_fala === 'boolean' ? dados.depende_da_fala : null };
}

module.exports = { gerar, eliminar, headlineDaLegenda, textoAprovavel, SISTEMA, MAX_PALAVRAS };
