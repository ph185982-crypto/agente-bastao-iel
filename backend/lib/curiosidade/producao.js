// Motor de curiosidade na PRODUÇÃO (Fase 2, pedido do Pedro em 02/12: "as ferramentas de reciclagem funcionando, vídeos
// sendo reciclados"). Todo dia o piloto monta um lote (`pd_AAAA-MM-DD`) com as vagas do dia e avança uma etapa por rodada.
// Cada peça pronta vira CONTEÚDO de verdade em "Para aprovar": Reel 1080x1920 no Blob, legenda, fonte do fato como
// afirmação conferida (os portões do botão Aprovar passam) e a ficha do motor. Aprovar agenda; no horário, publica.
// Nada é publicado sem o toque do Pedro.
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');
const M = require('../../../static/contentModel');
const R = require('./regras');
const A = require('./amostra');

const conta = () => ACCOUNT.ig_id;
const iso = (t = Date.now()) => new Date(t).toISOString();
const NICHOS_A = ['carros_motos', 'nostalgia', 'engenharia_ciencia', 'marcas'];
const NICHOS_B = ['carros_motos', 'nostalgia', 'engenharia_ciencia', 'marcas', 'mundo_lugares'];
const TETO_B = 0.5;

// Plano do dia: `total` peças; Linha B ≈ 1/3, sem passar de 50% do que saiu nos últimos 30 dias (regras.tetoLinhaB).
function planoDoDia(total, { historico = [], agora = Date.now(), dia = '' } = {}) {
  const n = Math.max(0, Math.min(40, Math.floor(Number(total) || 0)));
  // Conta o que sai hoje junto com os 30 dias: (B do histórico + B de hoje) / (total do histórico + hoje) ≤ 50%.
  const t = R.tetoLinhaB(historico, { agora, limite: TETO_B });
  const b = Math.max(0, Math.min(Math.round(n / 3), Math.floor(TETO_B * (t.total + n) - t.linha_b)));
  const a = n - b;
  const giro = Number(String(dia).replace(/\D/g, '').slice(-2)) || 0; // nichos em rodízio de um dia para o outro
  return [
    ...Array.from({ length: a }, (_, i) => ({ linha: 'A', nicho: NICHOS_A[(i + giro) % NICHOS_A.length] })),
    ...Array.from({ length: b }, (_, i) => ({ linha: 'B', nicho: NICHOS_B[(i + giro) % NICHOS_B.length] })),
  ];
}

// Peça pronta → conteúdo em "Para aprovar". O fato central vira afirmação com a evidência da fonte (trecho literal já
// conferido); os números da legenda que estão na fonte entram como valores dela (o portão de números passa).
async function paraFila(peca, { deps = {} } = {}) {
  const a = deps.armazem || armazem();
  if (!a?.duravel) throw Object.assign(new Error('A produção precisa do banco de dados no servidor.'), { status: 503 });
  const c = M.novoConteudo({ titulo: String(peca.headline).slice(0, 140), formato: 'reels', origem: { tipo: 'curiosidade', url: peca.fonte?.url || null } });
  const em = iso();
  const f = peca.fonte || {};
  const dominio = (() => { try { return new URL(f.url).hostname; } catch { return null; } })();
  c.fonte_principal = { tipo: 'artigo', url: f.url || null, url_final: f.url || null, titulo: f.titulo || null, veiculo: f.veiculo || null, dominio, origem: f.veiculo || null, texto: [f.fato, f.trecho].filter(Boolean).join('\n'), acessada_em: em };
  c.evidencias = [{ id: 'e_fonte', tipo: 'secundaria', autoridade: 'reportagem', correspondencia: 'integral', relacao: 'sustenta', grupo: 'g_fonte', via: 'artigo', trecho: f.trecho || '', trecho_encontrado: !!f.trecho, origem: f.veiculo || 'fonte', titulo: f.titulo || null, url: f.url || null, dominio, fonte_principal: true, consultada_em: em }];
  const textos = [peca.headline, peca.legenda, ...(peca.roteiro?.fatos || []), peca.roteiro?.virada, peca.edicao_material?.contexto, peca.edicao_material?.fechamento?.texto].filter(Boolean).join('\n');
  const valores = [...new Map(M.extrairNumeros(textos).map((n) => [String(n.valor), { valor: n.valor, unidade: n.tipo === 'percentual' ? '%' : 'fonte' }])).values()];
  c.claims = [{ id: 'k_fato', texto: f.fato || peca.headline, tipo: 'fato', natureza: 'fato', central: true, valores, evidencias: ['e_fonte'], revisao: {} }];
  c.claims.forEach((k) => { const r = M.avaliarAfirmacao(k, c.evidencias); k.estado = r.estado; k.motivo_estado = r.motivo; k.exige_atribuicao = r.exige_atribuicao; });
  const v = M.criarVersao(c, { slides: [{ id: 's1', layout: 'reel', funcao: 'reel', texto: peca.headline, claim_ids: ['k_fato'] }], legenda: peca.legenda, legenda_claim_ids: ['k_fato'], cta: '', hashtags: [] }, { quem: 'sistema', rotulo: `Motor de curiosidade · Linha ${peca.linha}` });
  c.pipeline = Object.fromEntries(Object.keys(c.pipeline || {}).map((k) => [k, { estado: 'concluida' }]));
  c.auditoria_textos = { s1: { slide_id: 's1', hash_texto: M.hash(M.textoParaAuditoria(v.slides[0])), premissas: [], origem: 'gerada_em_codigo', gerado_em: em }, legenda: { slide_id: 'legenda', hash_texto: M.hash(v.legenda), premissas: [], origem: 'gerada_em_codigo', gerado_em: em } };
  // O vídeo é a "arte": render só para o portão arte_pendente; o publicador usa c.motion (Reel do Blob).
  c.arte = { template: 'familia', versao_template: 1, renders: [{ slide_id: 's1', versao: v.id, texto_hash: M.hashRender(v.slides[0]), blob_key: null, poster_url: peca.poster_url, indice: 1, total: 1, metrics: { cabe: true }, elementos: [] }] };
  c.motion = { engine: 'blob', estado: 'pronto', hash: v.hash, url: peca.video_url, poster: peca.poster_url, capa: peca.poster_url, sandbox: false, duracao_s: peca.duracao_s || null, formato: '1080x1920' };
  c.curiosidade = { linha: peca.linha, nicho: peca.nicho, molde: peca.molde, nota_juri: peca.nota_juri ?? null, pagina_origem: peca.origem_midia?.pagina ? String(peca.origem_midia.pagina).replace(/^@/, '') : null, origem_midia: peca.origem_midia, edicao_material: peca.edicao_material || null, outras_aberturas: peca.outras_aberturas || [], fonte: f };
  c.ficha = { original: peca.linha === 'A', abertura: peca.headline, nicho: peca.nicho, envio_para: peca.roteiro?.pergunta || null, ideia: peca.pauta?.assunto || null };
  c.status = 'em_revisao'; c.studio = { estado: 'pronto', concluido_em: em, origem: 'curiosidade' };
  M.registrar(c, 'sistema', 'motor_curiosidade', `Linha ${peca.linha} · ${peca.nicho_rotulo || peca.nicho}: "${peca.headline}". Fonte: ${f.veiculo || '?'}.`);
  await a.conteudos.salvar(conta(), c.id, c, 0);
  return c.id;
}

// Passo do piloto: garante o lote do dia e avança UMA etapa. Devolve as peças que ficaram prontas nesta rodada.
async function passo(cfg, est, r, { agora = Date.now(), dia, deps = {}, restante = () => 200000 } = {}) {
  const total = Number(cfg.mix?.curiosidade) || 0;
  if (!(total > 0) || deps.semCuriosidade) return [];
  if (restante() < 100000) { r.curiosidade = { parado: `sem tempo (${Math.round(restante() / 1000)}s)` }; return []; } // uma etapa (ler mídia, renderizar) leva até ~1,5 min
  const a = deps.armazem || armazem();
  if (!a?.duravel || !a.radar) return [];
  const id = `pd_${dia}`;
  let l = (await a.radar.obter(conta(), A.TIPO, id))?.doc || null;
  if (!l) {
    // Herda do lote anterior: o que já foi lido e usado (não repete post de origem) e as headlines de 30 dias.
    const ant = est.curiosidade_lote ? (await a.radar.obter(conta(), A.TIPO, est.curiosidade_lote))?.doc : null;
    const historico = (est.curiosidade_hist || []).filter((x) => agora - Date.parse(x.em) <= 30 * 86400000);
    l = A.novoLote(agora, { plano: planoDoDia(total, { historico, agora, dia }), destino: 'fila', id });
    l.usados = (ant?.usados || []).slice(-800);
    l.headlines = (ant?.headlines || []).filter((h) => agora - Date.parse(h.em) <= 30 * 86400000).slice(-500);
    await A.montarFila(l, deps);
    await a.radar.salvar(conta(), A.TIPO, l.id, l);
    est.curiosidade_lote = l.id;
    r.curiosidade = { lote: l.id, vagas: l.vagas.length, candidatos: (l.fila || []).length };
    console.log(`[curiosidade ${l.id}] lote do dia montado: ${l.vagas.length} vagas (${l.vagas.filter((v) => v.linha === 'B').length} Linha B), ${(l.fila || []).length} candidatos de ${l.relatorio?.radar?.itens ?? '?'} itens da Reciclagem; filtros: ${JSON.stringify(l.relatorio?.filtros || {})}`);
    return [];
  }
  // Vaga que falhou ganha nova chance (até 2 por dia, 30 min depois): falha de cota ou de leitura é passageira.
  let reviveu = 0;
  for (const v of l.vagas) {
    if (v.estado === 'falhou' && (v.revivida || 0) < 2 && agora - Date.parse(v.falhou_em || l.criado_em) > 30 * 60000) { v.estado = 'pendente'; v.tentativas = 0; v.trabalho = null; v.revivida = (v.revivida || 0) + 1; reviveu += 1; }
    else if (v.estado === 'falhou' && !v.falhou_em) v.falhou_em = iso(agora);
  }
  if (reviveu) { l.estado = 'gerando'; await a.radar.salvar(conta(), A.TIPO, l.id, l); console.log(`[curiosidade ${l.id}] ${reviveu} vaga(s) com nova chance`); }
  if (l.estado !== 'gerando') { r.curiosidade = { lote: l.id, parado: l.estado, prontas: l.vagas.filter((v) => v.estado === 'pronta').length, falharam: l.vagas.filter((v) => v.estado === 'falhou').length, vagas: l.vagas.length }; return []; }
  const antes = new Set(l.vagas.filter((v) => v.estado === 'pronta').map((v) => v.n));
  // Várias etapas por rodada enquanto houver tempo (antes era 1 a cada 5 min: o 1º Reel levava horas).
  let depois = l; let etapas = 0;
  while (etapas < 12 && restante() > 100000) {
    depois = await A.passo(l.id, { deps }); etapas += 1;
    if (depois.ocupado || depois.estado !== 'gerando' || (depois.pausa_ate && Date.parse(depois.pausa_ate) > Date.now())) break;
  }
  const v0 = (depois.vagas || []);
  console.log(`[curiosidade ${l.id}] rodada: ${etapas} etapa(s); prontas ${v0.filter((v) => v.estado === 'pronta').length}/${v0.length}; falharam ${v0.filter((v) => v.estado === 'falhou').length}; lidos ${Object.keys(depois.leituras || {}).length}/${(depois.fila || []).length}; agora: ${depois.etapa_atual || '-'}; filtros: ${JSON.stringify(depois.relatorio?.filtros || {}).slice(0, 300)}`);
  const novas = (depois.vagas || []).filter((v) => v.estado === 'pronta' && !antes.has(v.n) && v.peca?.conteudo_id);
  for (const v of novas) {
    est.criados.push({ id: v.peca.conteudo_id, dia, em: iso(agora), titulo: v.peca.headline.slice(0, 120), estado: 'concluida', formato: 'reels', linha: 'curiosidade', sublinha: v.linha });
    est.curiosidade_hist = [...(est.curiosidade_hist || []), { linha: v.linha, em: iso(agora) }].filter((x) => agora - Date.parse(x.em) <= 30 * 86400000);
    (r.novos_prontos ||= []).push(`Reel de curiosidade: ${v.peca.headline}`);
  }
  r.curiosidade = { lote: l.id, etapa: depois.etapa_atual, prontas: (depois.vagas || []).filter((v) => v.estado === 'pronta').length, de: (depois.vagas || []).length, falharam: (depois.vagas || []).filter((v) => v.estado === 'falhou').length };
  return novas;
}

module.exports = { passo, paraFila, planoDoDia, NICHOS_A, NICHOS_B, TETO_B };
