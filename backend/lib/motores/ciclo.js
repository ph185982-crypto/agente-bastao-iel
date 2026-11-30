// Ciclo de medição dos 3 motores (plano de 27/11, seção 4). Puro: recebe os posts lidos da Meta (placar) já ligados à ficha
// de cada conteúdo e o estado dos motores; devolve o estado novo. Quem grava é motores/index.js.
//  - 48 h depois de publicado (post "maduro"), cada peça de motor é julgada pelos envios por alcance:
//      abaixo de 0,3% → tema vai para o descarte; de 0,3% a 1,5% → fica no banco; acima de 1,5% → 3 variações em 10 dias.
//    Com menos de 1.000 de alcance a taxa é ruído (1 envio muda a faixa): espera até 7 dias e, sem alcance, não decide nada.
//  - Toda segunda: relatório por motor (mediana de alcance, envios/alcance, curtidas/alcance, seguidores ganhos).
//  - Piso por motor (últimos 8 posts): motor abaixo do piso perde espaço para os outros (produz em dias alternados) enquanto
//    outro motor estiver acima do piso. Sem outro acima, nada muda (não há para quem dar a vaga).
const DIA = 86400000;
const MIN_ALCANCE = 1000;
const FAIXA = { descarte: 0.003, campeao: 0.015 };
const PISO = {
  acervo: { alcance: 10000, envios: 0.01, texto: 'mediana de 10 mil de alcance e 1% de envios em 8 posts' },
  nostalgia: { alcance: 10000, envios: 0.01, texto: 'mediana de 10 mil de alcance e 1% de envios em 8 posts' },
  conta: { alcance: 0, envios: 0.01, texto: '1% de envios por alcance em 8 posts' },
};
const MOTORES = ['acervo', 'nostalgia', 'conta'];
const NOMES = { acervo: 'Motor 1 · Acervo', nostalgia: 'Motor 2 · Nostalgia de negócio', conta: 'Motor 3 · Conta do dono' };

const mediana = (xs) => { const v = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b); if (!v.length) return null; const m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const taxa = (parte, alc) => (parte == null || !alc ? null : parte / alc);
const r4 = (n) => (n == null ? null : Math.round(n * 10000) / 10000);

// posts: [{ id, publicado_em, alcance, compartilhamentos, curtidas, seguidores_ganhos, maduro, ficha: { motor, motor_pauta, content_id, abertura } }]
function julgar(posts, estado = {}, { agora = Date.now() } = {}) {
  const e = { descarte: [...(estado.descarte || [])], variacoes: [...(estado.variacoes || [])], avaliados: { ...(estado.avaliados || {}) }, banco: [...(estado.banco || [])] };
  const decisoes = [];
  for (const p of posts) {
    const motor = p.ficha?.motor; const pauta = p.ficha?.motor_pauta;
    if (!motor || !pauta || !p.maduro || e.avaliados[p.id]) continue;
    const idade = agora - Date.parse(p.publicado_em);
    if ((p.alcance || 0) < MIN_ALCANCE) {
      if (idade >= 7 * DIA) { e.avaliados[p.id] = { classe: 'sem_amostra', em: new Date(agora).toISOString() }; decisoes.push({ post: p.id, motor, pauta, classe: 'sem_amostra', alcance: p.alcance || 0 }); }
      continue;
    }
    const t = taxa(p.compartilhamentos, p.alcance) ?? 0;
    const classe = t < FAIXA.descarte ? 'descarte' : t > FAIXA.campeao ? 'campeao' : 'banco';
    e.avaliados[p.id] = { classe, taxa: r4(t), em: new Date(agora).toISOString() };
    if (classe === 'descarte' && !e.descarte.includes(pauta)) e.descarte.push(pauta);
    if (classe === 'banco' && !e.banco.includes(pauta)) e.banco.push(pauta);
    if (classe === 'campeao' && !e.variacoes.some((v) => v.pauta === pauta && Date.parse(v.ate) > agora)) {
      e.variacoes.push({ motor, pauta, base: p.ficha.content_id || null, abertura: p.ficha.abertura || null, restantes: 3, proxima_em: new Date(agora).toISOString(), ate: new Date(agora + 10 * DIA).toISOString(), taxa: r4(t) });
    }
    decisoes.push({ post: p.id, motor, pauta, classe, taxa: r4(t), alcance: p.alcance });
  }
  // avaliados com mais de 90 dias saem do índice (o post já não muda)
  for (const [id, v] of Object.entries(e.avaliados)) if (agora - Date.parse(v.em) > 90 * DIA) delete e.avaliados[id];
  e.variacoes = e.variacoes.filter((v) => v.restantes > 0 && Date.parse(v.ate) > agora);
  return { estado: e, decisoes };
}

// Resumo de um conjunto de posts de um motor.
function resumo(ps) {
  const m = ps.filter((p) => p.alcance);
  return {
    n: m.length,
    alcance: mediana(m.map((p) => p.alcance)),
    envios: r4(mediana(m.map((p) => taxa(p.compartilhamentos, p.alcance)))),
    curtidas: r4(mediana(m.map((p) => taxa(p.curtidas, p.alcance)))),
    seguidores: m.some((p) => p.seguidores_ganhos != null) ? m.reduce((s, p) => s + (p.seguidores_ganhos || 0), 0) : null,
  };
}

// Situação do piso nos últimos 8 posts maduros de cada motor.
function pisos(posts) {
  const out = {};
  for (const motor of MOTORES) {
    const ps = posts.filter((p) => p.ficha?.motor === motor && p.maduro && p.alcance).sort((a, b) => Date.parse(b.publicado_em) - Date.parse(a.publicado_em)).slice(0, 8);
    const r = resumo(ps); const piso = PISO[motor];
    const situacao = r.n < 8 ? 'pouco_dado' : (r.alcance >= piso.alcance && (r.envios ?? 0) >= piso.envios) ? 'acima' : 'abaixo';
    out[motor] = { ...r, situacao, piso: piso.texto };
  }
  return out;
}

// Peso de cada motor na fila: abaixo do piso com outro motor acima → 0,5 (dias alternados). Senão 1.
function pesos(p) {
  const algumAcima = MOTORES.some((m) => p[m]?.situacao === 'acima');
  return Object.fromEntries(MOTORES.map((m) => [m, algumAcima && p[m]?.situacao === 'abaixo' ? 0.5 : 1]));
}

// Relatório da semana (7 dias até `agora`), por motor, com o piso de 8 posts.
function relatorio(posts, { agora = Date.now() } = {}) {
  const semana = posts.filter((p) => p.ficha?.motor && agora - Date.parse(p.publicado_em) <= 7 * DIA && p.maduro);
  const piso = pisos(posts);
  const motores = MOTORES.map((m) => ({ motor: m, nome: NOMES[m], semana: resumo(semana.filter((p) => p.ficha.motor === m)), piso: piso[m] }));
  const todosAcima = MOTORES.every((m) => piso[m].situacao === 'acima');
  return { gerado_em: new Date(agora).toISOString(), motores, pesos: pesos(piso), volume: todosAcima ? 'Os três motores estão acima do piso: se continuar assim por duas semanas, dá para subir o volume.' : 'Volume segue em 2 a 3 posts por dia (sobe só com os três motores acima do piso por duas semanas).' };
}

const pctTxt = (x) => (x == null ? '—' : `${(x * 100).toFixed(1).replace('.', ',')}%`);
function textoRelatorio(r) {
  const linhas = r.motores.map((m) => `${m.nome}: ${m.semana.n} post(s) na semana · alcance mediano ${m.semana.alcance == null ? '—' : Math.round(m.semana.alcance).toLocaleString('pt-BR')} · envios ${pctTxt(m.semana.envios)} · curtidas ${pctTxt(m.semana.curtidas)}${m.semana.seguidores != null ? ` · ${m.semana.seguidores} seguidores` : ''} · piso: ${m.piso.situacao === 'acima' ? 'acima' : m.piso.situacao === 'abaixo' ? 'abaixo' : 'pouco dado'}`);
  return [...linhas, r.volume].join('\n');
}

module.exports = { julgar, relatorio, textoRelatorio, pisos, pesos, resumo, MOTORES, NOMES, PISO, FAIXA, MIN_ALCANCE };
