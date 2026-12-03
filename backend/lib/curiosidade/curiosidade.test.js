// Motor de curiosidade (Fase 1): regras, leitura da mídia, fonte, roteiro com fiscal, montagem e amostra.
// node --test backend/lib/curiosidade/curiosidade.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const sharp = require('sharp');
const R = require('./regras');
const Md = require('./midia');
const Ro = require('./roteiro');
const arm = require('../armazem');
const { ACCOUNT } = require('../account');

const DIA = 86400000; const AGORA = Date.parse('2026-12-02T12:00:00-03:00');

// ── Filtro por imagem e transcrição ─────────────────────────────────────────────────────────────────────────────────
test('filtro: barra pelo que a IA VIU na imagem e pelo que se OUVE na transcrição, não só pela legenda', () => {
  const ok = R.filtrarConteudo({ descricao: 'Um Fusca azul dos anos 70 numa linha de montagem', transcricao: 'esse carro foi fabricado em São Bernardo', legenda: 'olha isso', nicho: 'carros_motos' });
  assert.ok(ok.ok, JSON.stringify(ok.motivos));
  // legenda inocente, imagem sensual (sinal da visão)
  assert.deepStrictEqual(R.filtrarConteudo({ descricao: 'mulher na praia', legenda: 'curiosidade do dia', flags: { sensual: true }, nicho: 'mundo_lugares' }).motivos.map((m) => m.id), ['sensual']);
  // legenda inocente, político na fala
  assert.ok(R.filtrarConteudo({ descricao: 'homem falando num palanque', transcricao: 'o Lula disse que a fábrica vai voltar', legenda: 'você sabia?', nicho: 'marcas' }).motivos.some((m) => m.id === 'politica'));
  // morte, criança na imagem, religião, saúde, entretenimento
  for (const [x, id] of [[{ transcricao: 'ele morreu no acidente' }, 'morte'], [{ flags: { crianca: true } }, 'crianca'], [{ legenda: 'Deus fez esse milagre' }, 'religiao'], [{ transcricao: 'esse chá cura a diabetes' }, 'saude'], [{ descricao: 'cena do filme da Marvel' }, 'entretenimento']]) {
    assert.ok(R.filtrarConteudo({ descricao: 'motor antigo', nicho: 'engenharia_ciencia', ...x }).motivos.some((m) => m.id === id), id);
  }
  // idioma: estrangeiro só passa se a IA disser que não depende da fala
  assert.ok(R.filtrarConteudo({ descricao: 'ponte gigante', idioma: 'en', depende_fala: true, nicho: 'engenharia_ciencia' }).motivos.some((m) => m.id === 'idioma'));
  assert.ok(R.filtrarConteudo({ descricao: 'ponte gigante', idioma: 'en', depende_fala: false, nicho: 'engenharia_ciencia' }).ok);
  // fora dos nichos (motivação)
  assert.ok(R.filtrarConteudo({ descricao: 'homem de terno andando', legenda: 'disciplina é tudo, foco no sucesso' }).motivos.some((m) => m.id === 'nicho'));
  // "quando eu era criança" na nostalgia NÃO é criança na imagem
  assert.ok(R.filtrarConteudo({ descricao: 'fita VHS numa locadora', transcricao: 'quando eu era criança a gente alugava fita', nicho: 'nostalgia' }).ok);
  // páginas de motivação ficam inativas para o motor (não saem da lista)
  assert.strictEqual(R.paginaAtivaParaCuriosidade({ handle: 'x', nicho: 'motivacao' }), false);
  assert.strictEqual(R.paginaAtivaParaCuriosidade({ handle: 'y', nicho: 'curiosidade' }), true);
});

test('leitura da mídia: valida a resposta da IA e descarta marca d\'água de outra conta ou de outra rede (a da página de origem fica)', () => {
  const l = Md.normalizarLeitura({ descricao: 'Kombi', nicho: 'qualquer', sinais: { politica: 'sim', sensual: true }, marca_dagua: { tem: true, de_quem: 'outra_rede' }, idioma: 'português', pauta: { fato_central: 'A Kombi foi fabricada no Brasil até 2013.' } });
  assert.strictEqual(l.nicho, 'fora'); assert.strictEqual(l.sinais.politica, false); assert.strictEqual(l.sinais.sensual, true); assert.strictEqual(l.idioma, 'pt');
  assert.strictEqual(Md.descartaPorMarca(l.marca_dagua), true);
  assert.strictEqual(Md.descartaPorMarca({ tem: true, de_quem: 'outra_conta' }), true);
  assert.strictEqual(Md.descartaPorMarca({ tem: true, de_quem: 'origem' }), false);
  assert.strictEqual(Md.descartaPorMarca({ tem: false }), false);
  assert.strictEqual(Md.normalizarLeitura({ marca_dagua: { tem: true } }).marca_dagua.de_quem, 'outra_conta', 'sem dizer de quem: trata como de outra conta (descarta)');
});

// ── Moldes de abertura ─────────────────────────────────────────────────────────────────────────────────────────────
test('moldes: classifica, limita a 20% por dia e "O que acontece quando…?" no máximo 1', () => {
  assert.strictEqual(R.moldeDe('Todo mundo conhece esse carro'), 'cena');
  assert.strictEqual(R.moldeDe('Se você nasceu entre 1985 e 1995, lembra disso'), 'geracao');
  assert.strictEqual(R.moldeDe('Em 1974, a Volkswagen fez uma aposta'), 'ano');
  assert.strictEqual(R.moldeDe('À primeira vista é só uma ponte'), 'primeira_vista');
  assert.strictEqual(R.moldeDe('300 operários levaram 4 anos'), 'numero');
  assert.strictEqual(R.moldeDe('O que acontece quando o motor esquenta?'), 'o_que_acontece');
  assert.strictEqual(R.tetoMolde(15), 3);
  assert.strictEqual(R.podeUsarMolde('ano', ['ano', 'ano'], 15), true);
  assert.strictEqual(R.podeUsarMolde('ano', ['ano', 'ano', 'ano'], 15), false);
  assert.strictEqual(R.podeUsarMolde('o_que_acontece', [], 15), true);
  assert.strictEqual(R.podeUsarMolde('o_que_acontece', ['o_que_acontece'], 15), false);
  assert.strictEqual(R.podeUsarMolde('outro', [], 15), false);
  // rodízio: a melhor nota é "ano", mas o dia já tem 3 → vai a próxima válida
  const midia = { descricao: 'Fusca azul numa fábrica', transcricao: '' };
  const ops = [{ texto: 'Em 1959, o Fusca saía da fábrica', nota: 9 }, { texto: 'Todo mundo conhece o Fusca', nota: 8 }, { texto: 'O que acontece quando o Fusca para?', nota: 10 }];
  const e1 = R.escolherAbertura(ops, { usadosHoje: ['ano', 'ano', 'ano', 'o_que_acontece'], totalDia: 15, midia });
  assert.strictEqual(e1.escolhida.texto, 'Todo mundo conhece o Fusca');
  // e a abertura tem de citar algo que aparece na mídia
  const e2 = R.escolherAbertura([{ texto: 'Todo mundo conhece essa caixa misteriosa', nota: 10 }, { texto: 'Todo mundo conhece o Fusca azul', nota: 5 }], { midia });
  assert.strictEqual(e2.escolhida.texto, 'Todo mundo conhece o Fusca azul');
});

test('headline repetida nos últimos 30 dias é barrada (igual ou quase igual); a de 40 dias atrás pode', () => {
  const hist = [{ headline: 'Todo mundo conhece o Fusca, mas ninguém sabe disso', em: new Date(AGORA - 5 * DIA).toISOString() }, { headline: 'Em 1974, a fábrica parou por um motivo estranho', em: new Date(AGORA - 40 * DIA).toISOString() }];
  assert.ok(R.headlineRepetida('Todo mundo conhece o Fusca mas ninguém sabe disso!', hist, { agora: AGORA }));
  assert.ok(R.headlineRepetida('Todo mundo conhece o Fusca, mas quase ninguém sabe disso', hist, { agora: AGORA }));
  assert.ok(!R.headlineRepetida('Em 1974, a fábrica parou por um motivo estranho', hist, { agora: AGORA }));
  assert.ok(!R.headlineRepetida('Se você nasceu nos anos 80, lembra da Kombi', hist, { agora: AGORA }));
});

// ── Linha B: duração, edição material e teto ───────────────────────────────────────────────────────────────────────
test('duração: original com menos de 8 s ou trecho útil abaixo de 15 s descarta; o final fica entre 15 e 60 s', () => {
  assert.strictEqual(R.planejarCorte({ original_s: 6 }).ok, false);
  assert.match(R.planejarCorte({ original_s: 12, ini: 0, fim: 12 }).motivo, /trecho útil/);
  const longo = R.planejarCorte({ original_s: 240, ini: 30, fim: 200 });
  assert.ok(longo.ok); assert.ok(longo.final_s <= 60, `final ${longo.final_s}`); assert.strictEqual(longo.ini, 30);
  const ok = R.planejarCorte({ original_s: 40, ini: 5, fim: 30 });
  assert.deepStrictEqual([ok.ok, ok.ini, ok.fim, ok.final_s], [true, 5, 30, 29.5], 'abertura 2 + trecho 25 + fechamento 2,5');
});

test('edição material: sem abertura, corte, contexto novo e fechamento, a peça não vai para aprovação', () => {
  const boa = { abertura: { texto: 'Todo mundo conhece esse motor', s: 2.5 }, corte_s: { ini: 3, fim: 30 }, contexto: 'Em 1959, a fábrica fazia 50 unidades por dia, todas à mão.', fechamento: { texto: 'Você teria coragem?', s: 2.5 } };
  assert.ok(R.edicaoMaterialCompleta(boa, { headline: boa.abertura.texto }).ok);
  assert.deepStrictEqual(R.edicaoMaterialCompleta({ ...boa, contexto: 'Todo mundo conhece esse motor' }, { headline: boa.abertura.texto }).faltas, ['contexto novo (não pode repetir o título)']);
  assert.ok(R.edicaoMaterialCompleta({ ...boa, abertura: { texto: 'x', s: 6 } }).faltas[0].startsWith('abertura'));
  assert.ok(R.edicaoMaterialCompleta({ ...boa, corte_s: { ini: 0, fim: 10 } }).faltas[0].startsWith('corte'));
  assert.ok(R.edicaoMaterialCompleta({ ...boa, fechamento: null }).faltas[0].startsWith('fechamento'));
});

test('teto da Linha B: no máximo 50% do publicado em 30 dias (configurável)', () => {
  const em = (d) => new Date(AGORA - d * DIA).toISOString();
  const pubs = [{ linha: 'A', em: em(1) }, { linha: 'B', em: em(2) }, { linha: 'A', em: em(3) }, { linha: 'B', em: em(4) }, { linha: 'B', em: em(45) }];
  const t = R.tetoLinhaB(pubs, { agora: AGORA });
  assert.deepStrictEqual([t.total, t.linha_b, t.pct, t.pode_mais_uma], [4, 2, 0.5, false]);
  assert.strictEqual(R.tetoLinhaB([...pubs, { linha: 'A', em: em(1) }], { agora: AGORA }).pode_mais_uma, true);
  assert.strictEqual(R.tetoLinhaB(pubs, { agora: AGORA, limite: 0.7 }).pode_mais_uma, true);
});

// ── Legenda ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('legenda: 600 a 1.200 caracteres, uma chamada só e nunca "Segue o @pedro_destrava pra Segue…"', () => {
  const historia = 'O Fusca chegou ao Brasil nos anos 50. '.repeat(18) + 'Segue o @pedro_destrava pra mais histórias.';
  const leg = R.montarLegenda({ historia, chamada: 'Manda para aquele amigo que teve um Fusca.', credito: 'paginax' });
  assert.ok(!/segue o @pedro_destrava/i.test(leg), 'frase de seguir vinda da IA sai');
  const v = R.validarLegenda(leg);
  assert.ok(v.ok, v.problemas.join('; ')); assert.strictEqual(v.chamada, 'enviar');
  assert.match(leg, /Vídeo original: @paginax$/);
  assert.ok(R.validarLegenda('Segue o @pedro_destrava pra Segue o @pedro_destrava pra ver mais. ' + 'x'.repeat(700)).problemas.some((p) => /duplicada/.test(p)));
  assert.ok(R.validarLegenda('a'.repeat(700) + ' Manda pra um amigo. Comenta aqui o que achou.').problemas.some((p) => /mais de uma chamada/.test(p)));
  assert.ok(R.validarLegenda('curta. Manda pra alguém.').problemas.some((p) => /curta/.test(p)));
  // história de marca fala "a marca" o tempo todo: isso não é uma segunda chamada
  assert.ok(R.validarLegenda('A marca nasceu em 1962 e a marca cresceu. '.repeat(18) + 'Comenta aqui o que achou.').ok);
  assert.ok(R.montarLegenda({ historia: 'x'.repeat(2000), chamada: 'Manda pra alguém.' }).length <= 1200);
});

// ── Roteiro: fiscal com reescrita ──────────────────────────────────────────────────────────────────────────────────
const FONTE = { fato: 'O Fusca foi o carro mais vendido do Brasil entre 1959 e 1982.', trecho: 'foi o carro mais vendido do Brasil entre 1959 e 1982', veiculo: 'Wikipédia', titulo: 'Volkswagen Fusca', url: 'https://pt.wikipedia.org/wiki/Volkswagen_Fusca', texto: 'O Volkswagen Fusca foi o carro mais vendido do Brasil entre 1959 e 1982. Mais de 3 milhões de unidades foram feitas em São Bernardo do Campo.' };
const MIDIA = { descricao: 'Fusca azul saindo da linha de montagem numa fábrica', transcricao: '' };
const roteiroBom = (extra = {}) => ({
  aberturas: [
    { texto: 'Todo mundo conhece o Fusca da fábrica', molde: 'cena' }, { texto: 'Esse Fusca azul tem uma história', molde: 'cena' },
    { texto: 'Se você nasceu entre 1970 e 1980, andou de Fusca', molde: 'geracao' }, { texto: 'Se você cresceu nos anos 80, lembra desse Fusca', molde: 'geracao' },
    { texto: 'Em 1959, o primeiro Fusca saiu da fábrica', molde: 'ano' }, { texto: 'Em 1982, a fábrica do Fusca mudou tudo', molde: 'ano' },
    { texto: 'À primeira vista é só um Fusca azul', molde: 'primeira_vista' }, { texto: 'À primeira vista, essa fábrica parece comum', molde: 'primeira_vista' },
    { texto: '3 milhões de Fuscas saíram dessa fábrica', molde: 'numero' }, { texto: '23 anos como o Fusca mais vendido', molde: 'numero' },
  ],
  fatos: ['O Fusca foi o carro mais vendido do Brasil, ano após ano, por muito tempo.', 'Isso durou de 1959 a 1982, sem nenhum outro modelo passar na frente dele.', 'Cada um deles era montado na fábrica de São Bernardo do Campo, em São Paulo.'],
  virada: 'No total, mais de 3 milhões de unidades saíram da mesma fábrica brasileira.', pergunta: 'Quem da sua família teve um Fusca e qual era a cor dele?',
  contexto: 'Entre 1959 e 1982, foi o carro mais vendido do país.', fechamento: 'Qual era a cor do Fusca da sua família?',
  legenda_historia: 'O Fusca não foi só um carro. Entre 1959 e 1982, ele foi o mais vendido do Brasil, ano após ano. A fábrica de São Bernardo do Campo produziu mais de 3 milhões de unidades. Muita família brasileira aprendeu a dirigir nele, viajou nele e guardou foto ao lado dele. O motor traseiro, o barulho inconfundível e a manutenção simples fizeram dele o carro de quem estava começando a vida. Até hoje tem gente que restaura um Fusca só para lembrar do pai, do avô ou da primeira viagem de férias. Se você tem uma história com um Fusca, ela provavelmente começa numa garagem apertada e termina numa estrada.',
  chamada: 'Manda para quem teve um Fusca na família.',
  ...extra,
});

test('roteiro: o fiscal devolve o motivo, a IA reescreve (até 2 vezes) e só então descarta', async () => {
  const chamadas = [];
  // 1ª versão com número inventado e sem pergunta → reprovada; 2ª boa → aprovada na 2ª
  let n = 0;
  const pedir = async (o) => {
    chamadas.push(o.etapa);
    if (o.etapa === 'juri_curiosidade') { const ls = o.usuario.split('\n'); const i = (t) => Number((ls.find((l) => l.includes(t)) || '-1.').split('.')[0]); return { dados: { notas: [{ i: i('Em 1959, o primeiro'), nota: 9 }, { i: i('Todo mundo conhece o Fusca da'), nota: 8 }] } }; }
    n += 1;
    if (n === 1) return { dados: roteiroBom({ virada: 'No total, foram 9 milhões de unidades vendidas em todo o país, de norte a sul.', pergunta: 'Comenta aí embaixo qual era a cor do Fusca da sua família' }) };
    return { dados: roteiroBom() };
  };
  const r = await Ro.escrever({ linha: 'A', nicho: 'carros_motos', pauta: { assunto: 'Fusca', gancho: '', tipo: 'recorde', por_que_enviado: '' }, fonte: FONTE, midia: MIDIA }, { deps: { pedirJson: pedir } });
  assert.ok(r.ok, r.motivo); assert.strictEqual(r.fiscal.aprovado_na, 2);
  assert.match(r.fiscal.motivos[0].join(' '), /número que não está na fonte: 9 milhões/);
  assert.match(r.fiscal.motivos[0].join(' '), /terminar com "\?"/);
  assert.strictEqual(r.abertura.texto, 'Em 1959, o primeiro Fusca saiu da fábrica', 'a melhor nota do júri que cita a mídia');
  assert.strictEqual(r.outras.length, 9);
  // sempre ruim → 3 versões e descarte
  const r2 = await Ro.escrever({ linha: 'A', nicho: 'carros_motos', pauta: { assunto: 'Fusca' }, fonte: FONTE, midia: MIDIA }, { deps: { pedirJson: async () => ({ dados: roteiroBom({ fatos: ['Um só fato.'] }) }) } });
  assert.strictEqual(r2.ok, false); assert.strictEqual(r2.fiscal.tentativas, 3); assert.match(r2.motivo, /reprovou 3 vezes/);
});

test('roteiro: o prompt pede os 5 moldes e proíbe "O que acontece quando"; a headline nunca sai desse molde', () => {
  assert.match(Ro.SISTEMA, /Nunca comece com "O que acontece quando"/);
  for (const m of ['"cena"', '"geracao"', '"ano"', '"primeira_vista"', '"numero"']) assert.ok(Ro.SISTEMA.includes(m), m);
});

// ── Fonte ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test('fonte: pauta sem fonte que sustente o fato central não segue; com fonte, o link vai para a ficha', async () => {
  const F = require('./fonte');
  const wiki = async () => [{ titulo: 'Volkswagen Fusca', url: 'https://pt.wikipedia.org/wiki/Volkswagen_Fusca', veiculo: 'Wikipédia', texto: FONTE.texto }];
  const sem = await F.conferirPauta({ fato_central: 'O Fusca foi o carro mais vendido da Argentina em 1940.', consulta: 'Fusca' }, { deps: { wikipedia: wiki, busca: { provedor: () => null }, conferirNoTexto: async () => null } });
  // o fato que está na fonte passa já na conferência em código (sem IA)
  const cod = await F.conferirPauta({ fato_central: FONTE.fato, consulta: 'Fusca' }, { deps: { wikipedia: wiki, busca: { provedor: () => null }, conferirNoTexto: async () => { throw new Error('não devia chamar a IA'); } } });
  assert.ok(cod.ok); assert.match(cod.tentativas[0].resultado, /conferido em código/);
  assert.strictEqual(sem.ok, false); assert.match(sem.motivo, /nenhuma fonte sustenta/);
  const com = await F.conferirPauta({ fato_central: FONTE.fato, consulta: 'Fusca' }, { deps: { wikipedia: wiki, busca: { provedor: () => null }, conferirNoTexto: async (fato, d) => ({ url: d.url, titulo: d.titulo, veiculo: d.veiculo, trecho: FONTE.trecho }) } });
  assert.ok(com.ok); assert.strictEqual(com.fonte.url, 'https://pt.wikipedia.org/wiki/Volkswagen_Fusca'); assert.ok(FONTE.texto.includes(com.fonte.trecho), 'trecho literal da fonte');
  assert.strictEqual((await F.conferirPauta({ fato_central: '', consulta: '' })).ok, false);
});

test('acervo: licenças livres (domínio público, CC0, CC BY, CC BY-SA); ND e NC ficam fora; a exigência de crédito fica registrada', () => {
  const A = require('./acervo');
  for (const ok of ['Public domain', 'CC0', 'CC BY 4.0', 'CC BY 3.0 br', 'PD-US', 'cc-by-2.0', 'CC BY-SA 4.0', 'CC BY-SA 3.0 br']) assert.ok(A.licencaLivre(ok), ok);
  for (const nao of ['CC BY-NC 2.0', 'CC BY-ND 3.0', 'CC BY-NC-SA 4.0', 'GFDL', '']) assert.ok(!A.licencaLivre(nao), nao);
  assert.strictEqual(A.exigencia('CC BY-SA 4.0'), 'crédito + compartilha igual (CC BY-SA)'); assert.strictEqual(A.exigencia('Public domain'), 'nenhuma');
  assert.strictEqual(A.pontuar({ title: 'File:Logo VW.png', imageinfo: [{ width: 2000, height: 2000 }] }, 'vw logo'), -1);
  assert.ok(A.pontuar({ title: 'File:Fusca 1970 azul.jpg', imageinfo: [{ width: 1600, height: 1200 }] }, 'fusca 1970') > 0);
});

// ── Montagem (ffmpeg de verdade) ───────────────────────────────────────────────────────────────────────────────────
test('montagem Linha B: abertura + trecho + fechamento, 1080x1920, entre 15 e 60 s, com o vídeo original inteiro na tela (sem cobrir)', { timeout: 180000 }, async () => {
  const Rd = require('./render');
  const ff = require('ffmpeg-static');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cur-test-'));
  const src = path.join(dir, 'in.mp4');
  spawnSync(ff, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', src]);
  const r = await Rd.renderB({ mp4: fs.readFileSync(src), ini: 2, fim: 22, abertura: { texto: 'Todo mundo conhece esse motor', s: 2.5 }, contexto: 'Em 1959 a fábrica fazia 50 unidades por dia.', fechamento: { texto: 'Você teria coragem?', s: 2.5 } });
  fs.writeFileSync(path.join(dir, 'out.mp4'), r.mp4);
  const info = await Md.sondar(path.join(dir, 'out.mp4'));
  assert.ok(info.duracao >= 15 && info.duracao <= 60, `duração ${info.duracao}`);
  assert.ok(Math.abs(info.duracao - 25) < 1.5, `abertura 2,5 + trecho 20 + fechamento 2,5 ≈ 25 s (veio ${info.duracao})`);
  assert.deepStrictEqual([info.largura, info.altura, info.tem_audio], [1080, 1920, true]);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ── Amostra (ponta a ponta com dependências falsas) ────────────────────────────────────────────────────────────────
test('amostra: gera as 15 vagas sem criar conteúdo na fila, sem agendar e sem mexer no piloto; Linha B tem a edição material', { timeout: 120000 }, async () => {
  const m = Object.assign(arm.memoria(), { duravel: true }); arm._definir(m);
  await m.config.salvar(ACCOUNT.ig_id, { piloto: { motores_versao: 3, mix: { conta: 1, acervo: 1, nostalgia: 1, repost: 0, frase: 0 } } });
  const A = require('./amostra');
  const nichos = ['carros_motos', 'nostalgia', 'engenharia_ciencia', 'marcas', 'mundo_lugares'];
  const itens = Array.from({ length: 30 }, (_, i) => ({ id: `rc_${String(i).padStart(16, '0')}`, rede: 'instagram', tipo: 'reel', video_url: `https://cdn.test/v${i}.mp4`, thumbnail: `https://cdn.test/t${i}.jpg`, legenda: `post ${i}`, conta: { handle: i % 7 === 0 ? 'motivapage' : `pag${i}` }, vl: 30 - i, permalink: `https://www.instagram.com/reel/${i}/` }));
  const subidos = []; let contagem = 0;
  const PALAVRAS = 'opala kombi brasilia chevette monza santana corcel maverick variant belina escort puma gurgel dodge galaxie caravan passat parati voyage apollo logus pointer verona tempra premio elba marea palio siena strada ipanema chevy marajo diplomata omega vectra kadett astra'.split(' ');
  const img = await sharp({ create: { width: 400, height: 700, channels: 3, background: '#557' } }).jpeg().toBuffer();
  const deps = {
    coletar: { listar: async () => ({ itens }) },
    paginas: [{ handle: 'motivapage', nicho: 'motivacao' }],
    baixar: async () => img,
    put: async (p, dados) => { subidos.push(p); return { url: `https://blob.test/${p}` }; },
    midia: {
      quadros: async () => ({ duracao: 40, tem_audio: true, quadros: [{ jpg: img }, { jpg: img }] }),
      transcrever: async () => ({ texto: 'esse Fusca azul saiu da fábrica', segmentos: [{ ini: 0, fim: 5, texto: 'a' }, { ini: 5, fim: 10, texto: 'b' }, { ini: 10, fim: 30, texto: 'c' }], duracao: 40 }),
      ler: async ({ legenda }) => { const i = Number(String(legenda).replace(/\D/g, '')) || 0; return { provedor: 'gemini', leitura: Md.normalizarLeitura({ descricao: 'Fusca azul saindo da fábrica', nicho: nichos[i % 5], sinais: {}, marca_dagua: i === 3 ? { tem: true, de_quem: 'outra_rede' } : { tem: false }, idioma: 'pt', depende_fala: false, pauta: { assunto: `Fusca ${i}`, fato_central: FONTE.fato, consulta: 'Fusca' } }) }; },
    },
    fonte: { conferirPauta: async () => ({ ok: true, fonte: FONTE, tentativas: [{ url: FONTE.url, resultado: 'sustenta' }] }) },
    acervo: { buscarAcervo: async () => ({ imagens: [{ dados: img, meta: { banco: 'Wikimedia Commons', titulo: 'File:Fusca.jpg', origem: 'https://commons.wikimedia.org/wiki/File:Fusca.jpg', autor: 'Fulano', licenca: 'CC BY 4.0' } }, { dados: img, meta: { banco: 'Wikimedia Commons', titulo: 'File:Fusca2.jpg', origem: 'https://commons.wikimedia.org/wiki/File:Fusca2.jpg', autor: 'Ciclano', licenca: 'Public domain' } }], erros: [] }) },
    roteiroDeps: { pedirJson: async (o) => {
      if (o.etapa === 'juri_curiosidade') return { dados: { notas: [] } };
      // cada peça com aberturas diferentes (senão a regra de headline repetida barra, como deve)
      const k = (contagem += 1); const extra = ` ${PALAVRAS[(k * 3) % PALAVRAS.length]} ${PALAVRAS[(k * 3 + 1) % PALAVRAS.length]} ${PALAVRAS[(k * 3 + 2) % PALAVRAS.length]}`;
      const base = roteiroBom(); return { dados: { ...base, aberturas: base.aberturas.map((a) => ({ ...a, texto: a.texto + extra })) } };
    } },
    pedirJson: async () => ({ dados: { ini: 4, fim: 28 } }),
    render: { renderA: async () => ({ mp4: Buffer.from('a'), duracao_s: 32, poster: img }), renderB: async ({ ini, fim }) => ({ mp4: Buffer.from('b'), duracao_s: 2.5 + (fim - ini) + 2.5, poster: img }) },
    arte: { renderizarSlide: async () => ({ png: await sharp({ create: { width: 1080, height: 1350, channels: 3, background: '#222' } }).png().toBuffer() }) },
  };
  // monta o lote sem passar pela rede (a fila vem das deps)
  const l = A.novoLote(AGORA); await A.montarFila(l, deps);
  assert.strictEqual(l.relatorio.filtros['pagina de motivacao (inativa)'], 5, 'páginas de motivação ficam fora do motor');
  for (let i = 0; i < 300 && l.vagas.some((v) => ['pendente', 'em_andamento'].includes(v.estado)); i++) {
    const v = l.vagas.find((x) => ['pendente', 'em_andamento'].includes(x.estado));
    await A.etapaVaga(l, v, deps);
  }
  const prontas = l.vagas.filter((v) => v.estado === 'pronta');
  assert.strictEqual(l.vagas.length, 15);
  assert.deepStrictEqual(l.vagas.filter((v) => v.estado === 'falhou').map((v) => v.motivos.at(-1)), []);
  assert.strictEqual(prontas.length, 15);
  // nada na fila de aprovação, nada agendado, piloto intacto
  assert.strictEqual((await m.conteudos.listar(ACCOUNT.ig_id)).length, 0);
  assert.ok(prontas.every((v) => v.peca.status === 'amostra' && v.peca.agendada === false && v.peca.publicada === false));
  assert.deepStrictEqual((await m.config.obter(ACCOUNT.ig_id)).piloto.mix, { conta: 1, acervo: 1, nostalgia: 1, repost: 0, frase: 0 });
  // toda peça tem fonte do fato e origem da mídia; Linha B com edição material completa e crédito
  for (const v of prontas) { assert.ok(v.peca.fonte, `fonte da vaga ${v.n}`); assert.ok(v.peca.origem_midia?.tipo, `origem da vaga ${v.n}`); }
  for (const v of prontas.filter((x) => x.linha === 'B')) {
    assert.ok(R.edicaoMaterialCompleta(v.peca.edicao_material, { headline: v.peca.headline }).ok);
    assert.match(v.peca.legenda, /Vídeo original: @pag\d+/);
    assert.notStrictEqual(v.peca.origem_midia.pagina, '@motivapage');
  }
  for (const v of prontas.filter((x) => x.linha === 'A')) assert.ok(v.peca.origem_midia.imagens.every((i) => i.licenca && i.origem));
  // o Reel com marca d'água de outra rede não entrou na Linha B
  assert.ok(!prontas.some((v) => v.linha === 'B' && /\/3\/$/.test(v.peca.origem_midia.permalink || '')));
  assert.ok(l.relatorio.filtros["marca d'água de outra rede (só Linha B)"] >= 1);
  // "O que acontece quando" no máximo uma vez; nenhum molde acima de 3 em 15
  const moldes = prontas.map((v) => v.peca.molde);
  assert.ok(moldes.filter((x) => x === 'o_que_acontece').length <= 1);
  for (const mo of new Set(moldes)) if (mo && mo !== 'outro') assert.ok(moldes.filter((x) => x === mo).length <= 3 || mo === 'cena' && false, `${mo}: ${moldes.filter((x) => x === mo).length}`);
  // relatório
  const s = A.resumo(l);
  assert.strictEqual(s.pecas, 15); assert.ok(s.caidas_por_filtro); assert.strictEqual(s.custo_por_peca.gasto_pago_usd, 0);
  assert.ok(subidos.every((p) => p.startsWith(`curiosidade/amostra/${l.id}/`)));
});

test('fonte em código: acha a frase da fonte com os números e as palavras do fato (sem IA); fato que não está lá não passa', () => {
  const F = require('./fonte');
  const texto = 'A Kombi é uma van. No Brasil, foi fabricada ininterruptamente entre 2 de setembro de 1957 e 18 de dezembro de 2013, sendo praticamente o automóvel mais antigo do país. A última saiu às 22h.';
  assert.match(F.acharTrecho('No Brasil, a Kombi foi fabricada sem parar entre 1957 e 2013.', texto).trecho, /^No Brasil,/);
  assert.strictEqual(F.acharTrecho('A Kombi foi fabricada entre 1960 e 2013.', texto), null, 'número que não está na fonte');
  assert.strictEqual(F.acharTrecho('O Fusca voou até a Lua.', texto), null);
  assert.match(F.fraseConcreta(F.frasesDe(texto)), /1957/);
});

test('pauta semente: o fato é uma frase REAL do artigo da Wikipédia (a fonte passa sempre); sem artigo, tenta outra', async () => {
  const A = require('./amostra');
  const l = A.novoLote(AGORA, { plano: [{ linha: 'A', nicho: 'carros_motos' }] }); l.fila = [];
  const texto = 'O Romi-Isetta foi um automóvel produzido no Brasil entre 1956 e 1961, pelas Indústrias Romi S.A., com sede em Santa Bárbara d\'Oeste. Era pequeno e tinha a porta na frente do carro.';
  let n = 0;
  const deps = {
    wikipedia: async (q) => (n++ === 0 ? [] : [{ titulo: 'Romi-Isetta', url: 'https://pt.wikipedia.org/wiki/Romi-Isetta', veiculo: 'Wikipédia', texto }]),
    pedirJson: async (o) => (o.etapa === 'fato_semente' ? { dados: { frase: 'O Romi-Isetta foi um automóvel produzido no Brasil entre 1956 e 1961, pelas Indústrias Romi S.A., com sede em Santa Bárbara d\'Oeste.' } } : { dados: { assunto: 'Romi-Isetta', titulo_wikipedia: 'Romi-Isetta' } }),
  };
  const v = l.vagas[0];
  await A.etapaVaga(l, v, deps); // 1ª semente sem artigo
  assert.strictEqual(v.trabalho.etapa, 'candidato');
  await A.etapaVaga(l, v, deps); // 2ª com artigo
  assert.strictEqual(v.trabalho.etapa, 'acervo');
  assert.match(v.trabalho.fonte.trecho, /^O Romi-Isetta foi um automóvel produzido no Brasil entre 1956 e 1961/);
  assert.ok(texto.includes(v.trabalho.fonte.trecho), 'trecho literal');
});

test('fiscal: "anos 80", "década de 90" e "anos 80 e 90" são época, não número sem fonte', () => {
  const Ro2 = require('./roteiro');
  assert.deepStrictEqual(Ro2.numerosForaDaFonte(['Se você cresceu nos anos 80 e 90, lembra disso.', 'Na década de 70 era assim.', 'Nos anos 80/90 todo mundo tinha.'], 'texto sem números'), []);
  assert.deepStrictEqual(Ro2.numerosForaDaFonte(['Foram 300 mil unidades nos anos 80.'], 'texto sem números'), ['300 mil']);
});
