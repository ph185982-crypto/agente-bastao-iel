// Motor de curiosidade (02/12/2026): as regras em funções puras, testáveis sem rede nem banco.
// Por que existe: a fila de 02/12 teve 42 reposts e só a Conta do dono prestava. A headline era escrita sem ver o post,
// o "O que acontece quando…?" abria metade delas, o filtro de tema só lia a legenda e o vídeo ia inteiro com moldura.
// Estas regras impedem cada um desses defeitos em código (a IA propõe, o código decide).

const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const limpa = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

// ── Nichos ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Só estes cinco entram no motor. Motivação, autoajuda, frases, religião, relacionamento, pets e notícia do dia ficam fora.
const NICHOS = {
  carros_motos: { rotulo: 'Carros, motos e comerciais antigos', re: /\b(carro|carros|moto|motos|motor|fusca|opala|chevette|gol |kombi|brasilia|monza|santana|uno|corcel|maverick|caminhao|onibus|montadora|automovel|automoveis|piloto|corrida|formula 1|rally|pneu|cambio|cilindr|cavalos de potencia|velocidade|comercial antigo|propaganda antiga)\w*/ },
  nostalgia: { rotulo: 'Nostalgia de geração (anos 80 e 90)', re: /\b(anos ?(70|80|90)|decada de|nostalgi|infancia|antigamente|na minha epoca|geracao|quem lembra|lembra disso|vhs|fita k7|cassete|orelhao|fliperama|locadora|disquete|walkman|tamagotchi|bala|chiclete|figurinha|album de|tv de tubo|atari|super nintendo|mega drive|telefone fixo|discador)\w*/ },
  engenharia_ciencia: { rotulo: 'Engenharia e "como funciona"', re: /\b(engenhari|como funciona|como e feito|como sao feitos|fabrica|maquina|mecanism|fisica|quimica|ciencia|cientist|tecnologia|invencao|inventou|inventor|construcao|ponte|turbina|motor a jato|aviao|navio|submarino|foguete|satelite|energia|eletric|robo|processo de producao|linha de montagem)\w*/ },
  marcas: { rotulo: 'Por trás de marca famosa', re: /\b(marca|empresa|fundador|fundou|logotipo|logo da|slogan|faturamento|franquia|rede de lojas|coca.cola|mcdonald|nike|adidas|apple|samsung|nestle|havaianas|natura|boticario|magalu|casas bahia|ambev|ferrari|lamborghini|porsche|toyota|volkswagen|ford|honda)\w*/ },
  negocios: { rotulo: 'Empreendedores e histórias de negócio', re: /\b(empreendedor|empresari|bilionari|milionari|comecou vendendo|vendia na rua|camelo|ambulante|startup|faliu|falencia|fortuna|investidor|dono da|dona da|abriu a primeira loja|primeira loja|virou imperio|negocio de familia)\w*/ },
  mundo_lugares: { rotulo: 'Mundo e lugares', re: /\b(pais|paises|cidade|vila|ilha|deserto|montanha|vulcao|oceano|floresta|caverna|lugar|lugares|mundo|planeta|japao|china|russia|dubai|egito|antartida|amazonia|maravilha|patrimonio|monumento|piramide|predio mais|maior do mundo|menor do mundo)\w*/ },
};
const NICHOS_FORA = /\b(motivac|autoajuda|mentalidade|mindset|disciplina|foco total|sucesso|vencedor|frase do dia|reflexao|deus|jesus|oracao|igreja|fe em|relacionament|namor|casament|ex namorad|pet|cachorr|gato|gatinh|noticia|urgente|ultima hora|plantao)\w*/;
const NICHOS_IDS = Object.keys(NICHOS);

// Classifica pelo texto (descrição da imagem + transcrição + legenda). A IA também classifica; esta é a conferência em código.
function nichoDoTexto(texto) {
  const t = ` ${semAcento(texto)} `;
  const pontos = NICHOS_IDS.map((id) => ({ id, n: (t.match(new RegExp(NICHOS[id].re.source, 'g')) || []).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return pontos[0]?.id || null;
}
// Página de motivação/autoajuda fica INATIVA para este motor (continua na lista da Reciclagem).
const paginaAtivaParaCuriosidade = (p) => !!p && p.nicho !== 'motivacao' && p.ativa_curiosidade !== false;

// ── Filtro por conteúdo (imagem + transcrição + legenda) ──────────────────────────────────────────────────────────
const SENSIVEIS = {
  politica: /\b(lula|bolsonaro|haddad|moraes|tarcisio|dilma|temer|trump|biden|putin|stf|eleic|candidat|partido|deputad|senador|vereador|prefeito|governador|presidente da republica|ministro|petista|bolsonarista|esquerda|direita|comunis|congresso|camara dos deputados)\w*/,
  sensual: /\b(sensual|sexy|lingerie|biquini|nude|nua|nu |seminua|onlyfans|bumbum|decote|provocante|sexo|sexual|erotic)\w*/,
  morte: /\b(morte|morreu|morto|morta|falec|tragedia|acidente fatal|assassin|homicid|suicid|velorio|enterro|luto|cadaver|massacre|atentado|vitimas)\w*/,
  // Texto: só sinais fortes ("quando eu era criança" é comum na nostalgia). Criança NA IMAGEM vem da visão (flags.crianca).
  crianca: /\b(bebe|bebes|menino de \d|menina de \d|filho de \d|filha de \d|criancas? de \d+ anos)\b/,
  religiao: /\b(deus|jesus|oracao|igreja|pastor|milagre|bencao|biblia|versiculo|espirita|macumba)\w*/,
  saude: /\b(cura|curar|emagrec|dieta milagrosa|remedio caseiro|cancer|diabetes|pressao alta|tratamento|suplement|detox|chá que)\w*/,
  entretenimento: /\b(novela|bbb|big brother|filme|serie de tv|serie da netflix|netflix|disney|marvel|pixar|anime|desenho animado|personagem|trailer|cena do filme|episodio|harry potter|star wars|pokemon|bob esponja|simpsons|chaves|chapolin|jogo de futebol|gol de)\w*/,
};
const ROTULO_SENSIVEL = { politica: 'política ou político', sensual: 'conteúdo sensual', morte: 'morte ou tragédia', crianca: 'criança', religiao: 'religião ou promessa de milagre', saude: 'saúde sem fonte', entretenimento: 'personagem ou obra de entretenimento de terceiros', idioma: 'idioma diferente de português', nicho: 'fora dos nichos do motor' };

// flags: o que a IA viu na imagem (mesmos nomes de SENSIVEIS, true/false). idioma: 'pt' | outro. depende_fala: a IA diz se
// o vídeo só se entende ouvindo. Devolve { ok, motivos:[{id, rotulo}] }.
function filtrarConteudo({ descricao = '', transcricao = '', legenda = '', flags = {}, idioma = 'pt', depende_fala = null, nicho = null } = {}) {
  const texto = ` ${semAcento([descricao, transcricao, legenda].join(' '))} `;
  const motivos = [];
  for (const [id, re] of Object.entries(SENSIVEIS)) {
    if (flags?.[id] === true || re.test(texto)) motivos.push({ id, rotulo: ROTULO_SENSIVEL[id] });
  }
  if (idioma && idioma !== 'pt' && depende_fala !== false) motivos.push({ id: 'idioma', rotulo: ROTULO_SENSIVEL.idioma });
  const n = nicho && NICHOS[nicho] ? nicho : nichoDoTexto(texto);
  if (!n) motivos.push({ id: 'nicho', rotulo: ROTULO_SENSIVEL.nicho });
  return { ok: !motivos.length, motivos, nicho: n || null };
}

// ── Moldes de abertura ────────────────────────────────────────────────────────────────────────────────────────────
// Rodízio obrigatório entre os cinco moldes; "O que acontece quando…?" no máximo 1 por dia; nenhum molde acima de 20%.
const MOLDES = {
  cena: { rotulo: 'Cena ou personagem ("Todo mundo conhece…")', re: /^(todo mundo (conhece|ja viu|lembra|ja usou|ja comeu|ja teve)|voce (ja viu|conhece|lembra)|esse (cara|homem|carro|lugar|predio)|essa (mulher|maquina|cidade|marca)|este |esta )/ },
  geracao: { rotulo: '"Se você nasceu entre…"', re: /^se voce (nasceu|cresceu|viveu)\b/ },
  ano: { rotulo: '"Em 19XX…"', re: /^(em|no ano de) (1[89]\d\d|20[0-2]\d)\b/ },
  primeira_vista: { rotulo: '"À primeira vista…"', re: /^a primeira vista\b/ },
  numero: { rotulo: 'Número', re: /^(r\$ ?)?\d/ },
  o_que_acontece: { rotulo: '"O que acontece quando…?"', re: /^o que acontece (quando|se)\b/ },
};
const MOLDES_ROTACAO = ['cena', 'geracao', 'ano', 'primeira_vista', 'numero'];
function moldeDe(texto) {
  const t = semAcento(limpa(texto)).replace(/^["“'«]+/, '');
  for (const id of ['o_que_acontece', 'geracao', 'ano', 'primeira_vista', 'numero', 'cena']) if (MOLDES[id].re.test(t)) return id;
  return 'outro';
}
const MAX_PCT_MOLDE = 0.2;
// Quantas peças do dia podem usar o mesmo molde. Com 15 peças: 3. Nunca menos que 1.
const tetoMolde = (totalDia, pct = MAX_PCT_MOLDE) => Math.max(1, Math.floor(Math.max(1, totalDia) * pct));
function podeUsarMolde(molde, usadosHoje = [], totalDia = 15, { aceitaOutro = false } = {}) {
  const n = usadosHoje.filter((m) => m === molde).length;
  if (molde === 'o_que_acontece') return n < 1;
  // Fora do rodízio: no motor de curiosidade não vale; no repost (headline sobre o post de outra página) vale (04/12: sem a
  // IA que enxerga, as headlines vinham fora dos 5 moldes e TODOS os vídeos eram barrados).
  if (molde === 'outro') return aceitaOutro;
  return n < tetoMolde(totalDia);
}

// ── Headline repetida (30 dias) ───────────────────────────────────────────────────────────────────────────────────
const PARADAS = new Set('a o e de do da dos das um uma que em no na nos nas por pra para com sem se ele ela isso esse essa este esta voce mais muito como quando ja nao sim ao aos as os foi era ser tem ter'.split(' '));
const palavrasChave = (t) => semAcento(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !PARADAS.has(w));
function semelhanca(a, b) {
  const x = new Set(palavrasChave(a)); const y = new Set(palavrasChave(b));
  if (!x.size || !y.size) return 0;
  let c = 0; for (const w of x) if (y.has(w)) c += 1;
  return c / Math.max(x.size, y.size);
}
const LIMIAR_REPETIDA = 0.75;
function headlineRepetida(h, historico = [], { agora = Date.now(), dias = 30 } = {}) {
  const lim = agora - dias * 86400000;
  const alvo = semAcento(limpa(h)).replace(/[^a-z0-9 ]/g, '');
  return historico.some((x) => {
    const t = typeof x === 'string' ? x : x.headline; const em = typeof x === 'string' ? agora : Date.parse(x.em || 0);
    if (!t || em < lim) return false;
    return semAcento(limpa(t)).replace(/[^a-z0-9 ]/g, '') === alvo || semelhanca(t, h) >= LIMIAR_REPETIDA;
  });
}
// A headline precisa citar algo que aparece na mídia (palavra da descrição da imagem ou da transcrição).
function citaMidia(headline, { descricao = '', transcricao = '' } = {}) {
  const fonte = new Set(palavrasChave(`${descricao} ${transcricao}`).map((w) => w.slice(0, 6)));
  return palavrasChave(headline).some((w) => fonte.has(w.slice(0, 6)));
}

// Escolhe a abertura: na ordem da nota do júri, a 1ª que respeita o rodízio, cita a mídia e não repete os 30 dias.
function escolherAbertura(opcoes = [], { usadosHoje = [], totalDia = 15, historico = [], midia = null, agora = Date.now(), aceitaOutro = false } = {}) {
  const motivos = [];
  const ordenadas = [...opcoes].map((o, i) => ({ ...o, molde: moldeDe(o.texto), _i: i })).sort((a, b) => (Number(b.nota) || 0) - (Number(a.nota) || 0) || a._i - b._i);
  for (const o of ordenadas) {
    if (!podeUsarMolde(o.molde, usadosHoje, totalDia, { aceitaOutro })) { motivos.push(`${o.molde}: molde no limite do dia: "${o.texto}"`); continue; }
    if (midia && !citaMidia(o.texto, midia)) { motivos.push(`não cita nada da mídia: "${o.texto}"`); continue; }
    if (headlineRepetida(o.texto, historico, { agora })) { motivos.push(`repetida (30 dias): "${o.texto}"`); continue; }
    return { escolhida: o, motivos };
  }
  return { escolhida: null, motivos };
}

// ── Duração e edição material (Linha B) ───────────────────────────────────────────────────────────────────────────
const DURACAO = { original_min_s: 8, trecho_min_s: 15, final_min_s: 15, final_max_s: 60, abertura_min_s: 1.5, abertura_max_s: 3, fechamento_min_s: 2, fechamento_max_s: 3 };
// Ajusta o trecho pedido pela IA ao que cabe: o resultado final (abertura + trecho + fechamento) fica entre 15 e 60 s.
function planejarCorte({ original_s, ini = 0, fim = null, abertura_s = 2, fechamento_s = 2.5 } = {}) {
  const dur = Number(original_s) || 0;
  if (dur < DURACAO.original_min_s) return { ok: false, motivo: `vídeo original com ${dur.toFixed(1)} s (mínimo ${DURACAO.original_min_s} s)` };
  let a = Math.max(0, Number(ini) || 0); let b = Math.min(dur, Number.isFinite(Number(fim)) && fim !== null ? Number(fim) : dur);
  const maxTrecho = DURACAO.final_max_s - abertura_s - fechamento_s;
  if (b - a > maxTrecho) b = a + maxTrecho;
  if (b - a < DURACAO.trecho_min_s) return { ok: false, motivo: `trecho útil de ${(b - a).toFixed(1)} s (mínimo ${DURACAO.trecho_min_s} s)` };
  const final = abertura_s + (b - a) + fechamento_s;
  return { ok: final >= DURACAO.final_min_s && final <= DURACAO.final_max_s, ini: +a.toFixed(2), fim: +b.toFixed(2), final_s: +final.toFixed(2), motivo: null };
}
// Sem os quatro elementos, a peça não vai para aprovação.
function edicaoMaterialCompleta(e, { headline = '' } = {}) {
  const faltas = [];
  const ab = e?.abertura; const fe = e?.fechamento; const co = e?.corte_s;
  if (!ab?.texto || !(ab.s >= DURACAO.abertura_min_s && ab.s <= DURACAO.abertura_max_s)) faltas.push('abertura (1,5 a 3 s, com a headline)');
  if (!co || !(Number(co.fim) - Number(co.ini) >= DURACAO.trecho_min_s)) faltas.push('corte (trecho de 15 s ou mais)');
  const ctx = limpa(e?.contexto);
  if (!ctx || ctx.length < 12 || semelhanca(ctx, headline) >= 0.7) faltas.push('contexto novo (não pode repetir o título)');
  if (!fe?.texto || !(fe.s >= DURACAO.fechamento_min_s && fe.s <= DURACAO.fechamento_max_s)) faltas.push('fechamento (2 a 3 s, lição ou pergunta)');
  return { ok: !faltas.length, faltas };
}

// Teto da Linha B: no máximo X% das peças publicadas nos últimos 30 dias (padrão 50%). `publicadas`: [{linha:'A'|'B'|..., em}].
function tetoLinhaB(publicadas = [], { limite = 0.5, agora = Date.now(), dias = 30 } = {}) {
  const lim = agora - dias * 86400000;
  const rec = publicadas.filter((p) => Date.parse(p.em || 0) >= lim);
  const b = rec.filter((p) => p.linha === 'B').length;
  const pct = rec.length ? b / rec.length : 0;
  return { total: rec.length, linha_b: b, pct: +pct.toFixed(3), limite, pode_mais_uma: (b + 1) / (rec.length + 1) <= limite + 1e-9 };
}

// ── Legenda ────────────────────────────────────────────────────────────────────────────────────────────────────────
// 600 a 1.200 caracteres, a história com contexto e UMA chamada (enviar OU comentar). Corrige o "Segue o
// @pedro_destrava pra Segue o @pedro_destrava pra…" de 02/12: toda frase de "segue/siga o @…" que vier da IA sai.
const LEGENDA = { min: 600, max: 1200 };
const RE_SEGUE = /(^|[.!?\n]\s*)(segue|siga|sigam|segue a gente|me segue)[^.!?\n]*@?pedro_destrava[^.!?\n]*[.!?]?/gi;
// "marca" sozinha NÃO conta (história de marca fala "a marca" o tempo todo): só "marque/marca alguém".
const RE_CHAMADA = { enviar: /\b(manda|mande|envia|envie|compartilha|compartilhe|marque|marca (alguém|alguem|quem|aquele|aquela|um amigo|uma amiga))\b[^.!?\n]*/i, comentar: /\b(comenta|comente|conta aqui|responde|responda|diz aqui|escreve)\b[^.!?\n]*/i };
function semSegueDuplicado(t) { return String(t || '').replace(RE_SEGUE, '$1').replace(/\n{3,}/g, '\n\n').trim(); }
function montarLegenda({ historia = '', chamada = '', credito = null } = {}) {
  const corpo = semSegueDuplicado(historia);
  const cham = semSegueDuplicado(chamada).trim();
  const cred = credito ? `Vídeo original: @${String(credito).replace(/^@/, '')}` : null;
  let fim = [cham, cred].filter(Boolean).join('\n\n');
  let texto = [corpo, fim].filter(Boolean).join('\n\n');
  if (texto.length > LEGENDA.max) {
    const cabe = LEGENDA.max - fim.length - 2;
    const cortado = corpo.slice(0, Math.max(0, cabe)); const ponto = Math.max(cortado.lastIndexOf('. '), cortado.lastIndexOf('.\n'));
    texto = [ponto > 200 ? cortado.slice(0, ponto + 1) : cortado.trim(), fim].filter(Boolean).join('\n\n');
  }
  return texto;
}
function validarLegenda(t) {
  const s = String(t || ''); const problemas = [];
  if (s.length < LEGENDA.min) problemas.push(`curta: ${s.length} caracteres (mínimo ${LEGENDA.min})`);
  if (s.length > LEGENDA.max) problemas.push(`longa: ${s.length} caracteres (máximo ${LEGENDA.max})`);
  const segue = (semAcento(s).match(/segue o @pedro_destrava/g) || []).length;
  if (segue > 1 || /segue o @pedro_destrava pra segue/i.test(s)) problemas.push('chamada "Segue o @pedro_destrava" duplicada');
  const chamadas = Object.entries(RE_CHAMADA).filter(([, re]) => re.test(s)).map(([k]) => k);
  if (!chamadas.length) problemas.push('sem chamada (enviar ou comentar)');
  if (chamadas.length > 1) problemas.push('mais de uma chamada (escolha enviar OU comentar)');
  return { ok: !problemas.length, problemas, chamada: chamadas[0] || null };
}

module.exports = {
  NICHOS, NICHOS_IDS, NICHOS_FORA, SENSIVEIS, ROTULO_SENSIVEL, MOLDES, MOLDES_ROTACAO, MAX_PCT_MOLDE, DURACAO, LEGENDA, LIMIAR_REPETIDA,
  semAcento, nichoDoTexto, paginaAtivaParaCuriosidade, filtrarConteudo, moldeDe, tetoMolde, podeUsarMolde, semelhanca, headlineRepetida, citaMidia,
  escolherAbertura, planejarCorte, edicaoMaterialCompleta, tetoLinhaB, semSegueDuplicado, montarLegenda, validarLegenda, palavrasChave,
};
