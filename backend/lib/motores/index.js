// Os 3 motores automáticos do @pedro_destrava (plano de 27/11/2026, pedido do Pedro em 30/11: "implemente tudo").
//  Motor 1 · Acervo          → Reel narrado (Studio: voz, recortes do Pedro e arte por código), tema campeão do próprio perfil.
//  Motor 2 · Nostalgia        → Reel narrado, marca/produto que o público de 25 a 44 anos reconhece + lição para quem vende.
//                              Entra na semana 2, primeiro como 5 Reels de teste (só para quem não segue; trial da Meta).
//  Motor 3 · Conta do dono    → carrossel desenhado por código, uma conta que dói (só em dia útil).
// Tudo passa pelo filtro antes de publicar (filtro.js) e pela aprovação do Pedro. O ciclo de medição (ciclo.js) roda na
// coleta diária do placar: descarte, banco, 3 variações de campeão em 10 dias, relatório de segunda e piso por motor.
// Estado em config.motores_estado: usados (tema, conteúdo, quando), descarte, banco, variacoes, avaliados, pesos, relatorio.
const crypto = require('crypto');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const Bancos = require('./bancos');
const Conta = require('./conta');
const Filtro = require('./filtro');
const Ciclo = require('./ciclo');

const conta = () => ACCOUNT.ig_id;
const DIA = 86400000;
const MOTORES = ['conta', 'acervo', 'nostalgia'];
const TESTES_NOSTALGIA = 5;
const OFFSET_MS = 3 * 3600000;
const diaSP = (t) => new Date(t - OFFSET_MS).toISOString().slice(0, 10);
const semanaDe = (dia) => { const d = new Date(`${dia}T12:00:00Z`); const seg = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DIA); return seg.toISOString().slice(0, 10); };
const diaDaSemana = (dia) => new Date(`${dia}T12:00:00Z`).getUTCDay(); // 0 = domingo

async function lerEstado(a = armazem()) { return a?.duravel ? ((await a.config.obter(conta())).motores_estado || {}) : {}; }
async function gravarEstado(e, a = armazem()) { if (a?.duravel) await a.config.salvar(conta(), { motores_estado: e }); }

// Quantas peças de cada motor hoje: mix do piloto × regras do plano (dia útil, início da nostalgia, peso do piso).
function cotaHoje(motor, cfg, E, dia) {
  let n = Number(cfg.mix?.[motor]) || 0;
  if (!n) return 0;
  const dow = diaDaSemana(dia);
  if (motor === 'conta' && (dow === 0 || dow === 6)) return 0;                       // Motor 3: 1 carrossel por dia útil
  if (motor === 'nostalgia' && cfg.nostalgia_inicio && dia < cfg.nostalgia_inicio) return 0; // Motor 2 entra na semana 2
  const peso = E.pesos?.[motor] ?? 1;
  if (peso < 1) { const ordem = Math.floor(Date.parse(`${dia}T12:00:00Z`) / DIA); if (ordem % 2) return 0; } // abaixo do piso: dias alternados
  return n;
}

// Temas usados nos últimos 30 dias (fora os descartados pelo Pedro) e os temas no descarte não voltam.
function livres(lista, E, agora) {
  const usados = new Set((E.usados || []).filter((u) => !u.descartado && agora - Date.parse(u.em) < 30 * DIA).map((u) => u.pauta));
  const descarte = new Set(E.descarte || []);
  return lista.filter((p) => !usados.has(p.id) && !descarte.has(p.id));
}
const variacaoDevida = (E, motor, agora) => (E.variacoes || []).find((v) => v.motor === motor && v.restantes > 0 && Date.parse(v.proxima_em) <= agora && Date.parse(v.ate) > agora);
function consumirVariacao(E, v, agora) { v.restantes -= 1; v.proxima_em = new Date(agora + 3 * DIA).toISOString(); }

// Filtro antes de publicar: calcula com os portões da ferramenta e grava no conteúdo (o cartão de aprovação mostra).
async function avaliarESalvar(id, { a = armazem(), E = null, agora = Date.now() } = {}) {
  const reg = await a.conteudos.obter(conta(), id); if (!reg?.doc) return null;
  const c = reg.doc; const est = E || await lerEstado(a);
  let bloqueios = [];
  try { bloqueios = require('../studio').prepararRevisao(c).bloqueios; } catch { bloqueios = null; }
  c.filtro = Filtro.avaliar(c, { historico: est.usados || [], bloqueios, agora });
  await a.conteudos.salvar(conta(), id, c, reg.rev);
  return c.filtro;
}

// Chamado pelo studio.decidir ao aprovar: peça de motor que não passa no filtro não é aprovada nem agendada.
async function exigirFiltro(c, { agora = Date.now() } = {}) {
  if (!c?.motor) return null;
  const E = await lerEstado();
  let bloqueios = null; try { bloqueios = require('../studio').prepararRevisao(c).bloqueios; } catch { /* sem portões: item 5 usa a ficha */ }
  const f = Filtro.avaliar(c, { historico: E.usados || [], bloqueios, agora });
  if (!f.ok) {
    const falhas = f.itens.filter((i) => !i.ok);
    throw Object.assign(new Error(`Não passou no filtro antes de publicar: ${falhas.map((i) => `${i.nome} (${i.detalhe})`).join('; ')}`), { status: 409, code: 'FILTRO', filtro: f });
  }
  return f;
}

// Cria uma peça de um motor. Devolve o item para o índice do piloto ou null (sem pauta).
async function criarPeca(motor, { E, agora, dia, deps = {} }) {
  const v = variacaoDevida(E, motor, agora);
  if (motor === 'conta') {
    const ids = Object.keys(Conta.PAUTAS);
    let pauta = v?.pauta; let variante = 0;
    if (v) variante = (E.usados || []).filter((u) => u.pauta === pauta).length;
    else { const l = livres(ids.map((id) => ({ id })), E, agora); if (!l.length) return null; pauta = l[0].id; variante = (E.usados || []).filter((u) => u.pauta === pauta).length; }
    const capasUsadas = (E.usados || []).filter((u) => agora - Date.parse(u.em) < 30 * DIA).map((u) => String(u.abertura || '').toLowerCase());
    const r = await (deps.criarConta || Conta.criar)(pauta, { variante, deps: { capasUsadas }, variacaoDe: v?.base || null });
    if (v) consumirVariacao(E, v, agora);
    return { id: r.id, titulo: r.titulo, pauta, abertura: r.abertura, variacao: !!v, estado: 'concluida', formato: 'conta' };
  }
  // Reels (Acervo e Nostalgia): pelo Studio, narrado, com os recortes do Pedro e arte por código.
  const lista = motor === 'acervo' ? [...await Bancos.acervoDoRaioX({ deps }), ...Bancos.ACERVO_SEMENTES] : Bancos.NOSTALGIA;
  let pauta = v ? lista.find((p) => p.id === v.pauta) : livres(lista, E, agora)[0];
  if (!pauta) return null;
  const testeNostalgia = motor === 'nostalgia' && (E.nostalgia_testes || 0) < TESTES_NOSTALGIA;
  const ficha = { original: true, abertura: null, reconhecivel: true, envio_para: motor === 'acervo' ? 'quem vende e lembra desse assunto' : 'quem vende e lembra dessa marca', ideia: pauta.titulo, fontes: [{ tipo: 'pesquisa_studio', texto: 'Fatos conferidos pela pesquisa do Studio.' }] };
  const studio = deps.studio || require('../studio');
  const c = await studio.criar({
    texto: Bancos.briefing(motor, pauta, { variacao: v || null }), formato: 'reels', objetivo: 'seguidores', titulo: pauta.titulo,
    request_id: `motor:${motor}:${pauta.id}:${dia}:${v ? v.restantes : 'n'}`,
    motor: { id: motor, pauta: pauta.id, variacao_de: v?.base || null }, ficha, teste_reel: testeNostalgia,
  });
  if (!deps.studio && (process.env.VERCEL || process.env.K_SERVICE)) await require('../studioFila').enfileirar(c).catch(() => {});
  if (v) consumirVariacao(E, v, agora);
  if (testeNostalgia) E.nostalgia_testes = (E.nostalgia_testes || 0) + 1;
  return { id: c.id, titulo: pauta.titulo, pauta: pauta.id, abertura: null, variacao: !!v, estado: 'em_andamento', formato: 'reels', via: 'studio', teste: testeNostalgia };
}

// Passo dos motores dentro da rodada do piloto. `est` é o estado do piloto (índice `criados`).
async function passo(cfg, est, r, { agora = Date.now(), dia = diaSP(agora), deps = {}, restante = () => 60000 } = {}) {
  const a = deps.armazem || armazem(); if (!a?.duravel && !deps.criarConta) return;
  const E = await lerEstado(a);
  // decisões do Pedro (descartado) liberam o tema
  const descartados = new Set((est.criados || []).filter((x) => x.decidido === 'descartado').map((x) => x.id));
  for (const u of E.usados || []) if (descartados.has(u.content_id)) u.descartado = true;
  E.tentativas = E.tentativas?.dia === dia ? E.tentativas : { dia };
  for (const motor of MOTORES) {
    if (restante() < 25000) break;
    const cota = cotaHoje(motor, cfg, E, dia); if (!cota) continue;
    const feitas = (est.criados || []).filter((x) => x.dia === dia && x.linha === motor && x.decidido !== 'descartado' && x.estado !== 'erro').length;
    const tent = E.tentativas[motor] || 0;
    if (feitas >= cota || tent >= cota * 3) continue;
    E.tentativas[motor] = tent + 1;
    try {
      const p = await criarPeca(motor, { E, agora, dia, deps });
      if (!p) { r.avisos.push(`${Ciclo.NOMES[motor]}: sem tema livre no banco.`); continue; }
      (est.criados ||= []).push({ id: p.id, dia, em: new Date(agora).toISOString(), titulo: p.titulo, estado: p.estado, formato: p.formato, linha: motor, motor_pauta: p.pauta, ...(p.via ? { via: p.via } : {}) });
      est.criados_hoje = (est.criados_hoje || 0) + 1;
      (E.usados ||= []).push({ motor, pauta: p.pauta, content_id: p.id, em: new Date(agora).toISOString(), abertura: p.abertura, variacao: p.variacao });
      E.usados = E.usados.filter((u) => agora - Date.parse(u.em) < 120 * DIA).slice(-400);
      (r.motores ||= []).push({ motor, id: p.id, pauta: p.pauta, variacao: p.variacao, teste: !!p.teste });
      if (p.estado === 'concluida') {
        (r.novos_prontos ||= []).push(`${Ciclo.NOMES[motor]}: ${p.titulo}`.slice(0, 90));
        await avaliarESalvar(p.id, { a, E, agora }).catch(() => {});
      }
    } catch (e) { r.avisos.push(`${Ciclo.NOMES[motor]} falhou: ${String(e.message).slice(0, 120)}`); }
  }
  await gravarEstado(E, a);
}

// Reels dos motores em produção no Studio: acompanha o estado, re-enfileira o que parou e aplica o filtro quando fica pronto.
async function acompanhar(est, r, { agora = Date.now(), deps = {} } = {}) {
  const a = deps.armazem || armazem(); if (!a?.duravel) return;
  const ativos = (est.criados || []).filter((x) => x.via === 'studio' && x.estado === 'em_andamento');
  if (!ativos.length) return;
  const E = await lerEstado(a);
  for (const x of ativos) {
    try {
      const reg = await a.conteudos.obter(conta(), x.id); const c = reg?.doc; if (!c) { x.estado = 'erro'; continue; }
      const st = c.studio || {};
      if (st.estado === 'pronto' || c.status === 'em_revisao') {
        x.estado = 'concluida'; (r.novos_prontos ||= []).push(`${Ciclo.NOMES[x.linha] || 'Motor'}: ${x.titulo}`.slice(0, 90));
        await avaliarESalvar(x.id, { a, E, agora });
      } else if (st.estado === 'erro' || c.status === 'arquivado') {
        x.estado = 'erro'; r.avisos.push(`${Ciclo.NOMES[x.linha] || 'Motor'}: ${String(st.erro || 'o Studio não concluiu').slice(0, 110)}`);
      } else if (st.estado === 'gerando' && (!st.lease || agora - Date.parse(st.lease) > 180000) && (!st.adiar_ate || Date.parse(st.adiar_ate) <= agora) && agora - Date.parse(x.em) > 120000) {
        if (process.env.VERCEL || process.env.K_SERVICE || deps.kick) await (deps.kick || require('../../routes/studio')._internos.kick)(c).catch(() => {});
      }
      if (agora - Date.parse(x.em) > 2 * DIA && x.estado === 'em_andamento') { x.estado = 'erro'; r.avisos.push(`${x.titulo}: o Reel não ficou pronto em 2 dias.`); }
    } catch (e) { r.avisos.push(`${x.id}: ${String(e.message).slice(0, 100)}`); }
  }
}

// Depois da coleta diária do placar: julga as peças maduras, atualiza pesos e, na segunda, gera o relatório da semana.
async function aposColeta(posts, { agora = Date.now(), deps = {} } = {}) {
  const a = deps.armazem || armazem(); if (!a?.duravel) return null;
  const E = await lerEstado(a);
  const j = Ciclo.julgar(posts, E, { agora });
  Object.assign(E, j.estado);
  const pisos = Ciclo.pisos(posts); E.pesos = Ciclo.pesos(pisos); E.pisos = pisos;
  if (j.decisoes.length) E.ultimas_decisoes = [...j.decisoes, ...(E.ultimas_decisoes || [])].slice(0, 40);
  const dia = diaSP(agora); const semana = semanaDe(dia);
  let novoRelatorio = null;
  if (diaDaSemana(dia) === 1 && E.relatorio_semana !== semana) {
    novoRelatorio = Ciclo.relatorio(posts, { agora }); E.relatorio = novoRelatorio; E.relatorio_semana = semana;
    E.relatorios = [novoRelatorio, ...(E.relatorios || [])].slice(0, 8);
    const texto = Ciclo.textoRelatorio(novoRelatorio);
    await (deps.notificar || ((o) => require('../push').notificar(o)))({ corpo: `Relatório dos motores da semana. ${texto.split('\n')[0]}`.slice(0, 180), tag: `motores-${semana}` }).catch(() => {});
  }
  await gravarEstado(E, a);
  return { decisoes: j.decisoes, relatorio: novoRelatorio };
}

// Painel (rota /api/top/motores): situação, bancos, fila de variações e o último relatório.
async function painel({ agora = Date.now() } = {}) {
  const a = armazem(); const E = await lerEstado(a);
  const cfg = await require('../top/piloto').config();
  const dia = diaSP(agora);
  const acervo = await Bancos.acervoDoRaioX().catch(() => []);
  return {
    hoje: Object.fromEntries(MOTORES.map((m) => [m, cotaHoje(m, cfg, E, dia)])), mix: cfg.mix, nostalgia_inicio: cfg.nostalgia_inicio || null,
    nostalgia_testes: { feitos: E.nostalgia_testes || 0, total: TESTES_NOSTALGIA },
    bancos: { conta: livres(Object.keys(Conta.PAUTAS).map((id) => ({ id })), E, agora).length, acervo: livres([...acervo, ...Bancos.ACERVO_SEMENTES], E, agora).length, nostalgia: livres(Bancos.NOSTALGIA, E, agora).length, acervo_do_raio_x: acervo.length },
    descarte: E.descarte || [], variacoes: E.variacoes || [], pesos: E.pesos || {}, pisos: E.pisos || null,
    relatorio: E.relatorio || null, relatorio_texto: E.relatorio ? Ciclo.textoRelatorio(E.relatorio) : null, ultimas_decisoes: (E.ultimas_decisoes || []).slice(0, 15),
    regras: { faixa: Ciclo.FAIXA, min_alcance: Ciclo.MIN_ALCANCE, piso: Ciclo.PISO },
  };
}

module.exports = { passo, acompanhar, aposColeta, painel, exigirFiltro, avaliarESalvar, cotaHoje, livres, lerEstado, gravarEstado, MOTORES, TESTES_NOSTALGIA, diaSP, semanaDe };
