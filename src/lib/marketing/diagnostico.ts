// Diagnóstico de cada anúncio por regras (sem IA, sempre disponível). Recalculado a cada leitura da página, então
// acompanha cada sincronização. Regra pura; os limites ficam em LIMITES para o teste e para a tela explicarem o porquê.
import { centavos, derivar, mediana, razao, somar, type NumerosDia, type NumerosFunil, type Totais } from "./metricas";

export const LIMITES = {
  /** Mínimo de impressões para julgar CTR e hook rate (abaixo disso é ruído). */
  impressoesMin: 1000,
  ctrBom: 1.3, // × mediana da conta
  ctrRuim: 0.7,
  hookBom: 30, // %
  hookRuim: 20,
  frequenciaFadiga: 3,
  quedaCtrFadiga: 0.2, // 20 % de queda
  cplBom: 0.7, // × média da conta
  cplRuim: 1.5,
  diasSemResultado: 3,
  gastoMinSemResultado: 30, // R$
  leadsMinQualificacao: 5,
  qualificacaoRuim: 20, // %
  qualificacaoBoa: 50,
} as const;

export type Nivel = "bom" | "atencao" | "ruim" | "info";
export type CodigoRegra = "ctr" | "hook" | "fadiga" | "cpl" | "sem_resultado" | "qualificacao" | "pouco_dado";
export interface Achado {
  codigo: CodigoRegra;
  nivel: Nivel;
  titulo: string;
  detalhe: string;
  acao?: string;
}

export type LinhaDiaria = { dia: string } & Partial<NumerosDia> & Partial<NumerosFunil>;

export interface ContextoConta {
  /** Mediana do CTR do link (%) entre os anúncios próprios com impressões suficientes. */
  ctrMediano: number | null;
  /** CPL médio da conta (gasto total ÷ conversas totais). */
  cplMedio: number | null;
}

export interface EntradaDiagnostico {
  totais: Totais;
  /** Série diária do anúncio no período (qualquer ordem). */
  dias: LinhaDiaria[];
  /** Frequência do anúncio na janela (impressões ÷ alcance), quando disponível. */
  frequencia: number | null;
  conta: ContextoConta;
}

const f1 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const f2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const reais = (v: number) => `R$ ${f2(v)}`;

/** Contexto da conta a partir dos totais de cada anúncio. */
export function contextoDaConta(anuncios: Totais[]): ContextoConta {
  const ctrs = anuncios.filter((t) => t.impressoes >= LIMITES.impressoesMin).map((t) => derivar(t).ctrLink);
  const total = somar(anuncios);
  const cpl = razao(total.gasto, total.conversas);
  return { ctrMediano: mediana(ctrs), cplMedio: cpl == null ? null : centavos(cpl) };
}

/** CTR do link (%) da série entre os índices [i, j). */
function ctrJanela(dias: LinhaDiaria[], i: number, j: number): number | null {
  const s = somar(dias.slice(Math.max(0, i), Math.max(0, j)));
  if (s.impressoes < 200) return null;
  return derivar(s).ctrLink;
}

/** Queda do CTR: últimos 3 dias com entrega vs. os até 7 dias anteriores. Fração (0,25 = caiu 25 %); null sem dado. */
export function quedaCtr(dias: LinhaDiaria[]): number | null {
  const ord = [...dias].filter((d) => (d.impressoes ?? 0) > 0).sort((a, b) => a.dia.localeCompare(b.dia));
  if (ord.length < 5) return null;
  const fim = ord.length;
  const recente = ctrJanela(ord, fim - 3, fim);
  const antes = ctrJanela(ord, fim - 10, fim - 3);
  if (recente == null || antes == null || antes === 0) return null;
  return (antes - recente) / antes;
}

/** Dias seguidos (do mais recente para trás) com gasto e sem conversa, e o gasto somado neles. */
export function sequenciaSemResultado(dias: LinhaDiaria[]): { dias: number; gasto: number } {
  const ord = [...dias].sort((a, b) => b.dia.localeCompare(a.dia));
  let q = 0, gasto = 0;
  for (const d of ord) {
    const g = d.gasto ?? 0;
    if (g <= 0) { if (q === 0) continue; break; } // dias sem entrega no fim (pausado) não contam nem interrompem antes de começar
    if ((d.conversas ?? 0) > 0 || (d.leads ?? 0) > 0) break;
    q++; gasto += g;
  }
  return { dias: q, gasto: centavos(gasto) };
}

export function diagnosticar(e: EntradaDiagnostico): Achado[] {
  const t = e.totais;
  const d = derivar(t);
  const out: Achado[] = [];
  const L = LIMITES;

  if (t.impressoes < L.impressoesMin) {
    out.push({ codigo: "pouco_dado", nivel: "info", titulo: "Pouco dado ainda", detalhe: `${t.impressoes.toLocaleString("pt-BR")} impressões no período; CTR e gancho só são julgados a partir de ${L.impressoesMin.toLocaleString("pt-BR")}.` });
  }

  // 1. CTR vs. mediana da conta
  if (t.impressoes >= L.impressoesMin && d.ctrLink != null && e.conta.ctrMediano != null && e.conta.ctrMediano > 0) {
    const r = d.ctrLink / e.conta.ctrMediano;
    if (r >= L.ctrBom) out.push({ codigo: "ctr", nivel: "bom", titulo: "CTR acima da conta", detalhe: `CTR do link ${f2(d.ctrLink)}% contra a mediana de ${f2(e.conta.ctrMediano)}% dos nossos anúncios.`, acao: "Bom candidato para receber mais verba ou virar base de novas variações." });
    else if (r <= L.ctrRuim) out.push({ codigo: "ctr", nivel: "ruim", titulo: "CTR abaixo da conta", detalhe: `CTR do link ${f2(d.ctrLink)}% contra a mediana de ${f2(e.conta.ctrMediano)}%.`, acao: "Teste outro título, primeira frase ou imagem; o criativo não está chamando o clique." });
  }

  // 2. Hook rate (vídeo)
  if (d.hookRate != null && t.impressoes >= L.impressoesMin) {
    if (d.hookRate >= L.hookBom) out.push({ codigo: "hook", nivel: "bom", titulo: "Gancho forte", detalhe: `${f1(d.hookRate)}% das impressões viraram 3 s de vídeo${d.holdRate != null ? `; ${f1(d.holdRate)}% delas foram até o ThruPlay` : ""}.` });
    else if (d.hookRate < L.hookRuim) out.push({ codigo: "hook", nivel: "ruim", titulo: "Gancho fraco", detalhe: `Só ${f1(d.hookRate)}% das impressões chegaram a 3 s de vídeo (bom: ${L.hookBom}% ou mais).`, acao: "Troque os 3 primeiros segundos: comece pela dor ou pelo resultado, com texto na tela." });
  }

  // 3. Fadiga: frequência alta e CTR caindo
  const queda = quedaCtr(e.dias);
  if (queda != null && queda >= L.quedaCtrFadiga) {
    if (e.frequencia != null && e.frequencia > L.frequenciaFadiga) {
      out.push({ codigo: "fadiga", nivel: "ruim", titulo: "Em fadiga", detalhe: `Frequência ${f2(e.frequencia)} (acima de ${L.frequenciaFadiga}) e o CTR dos últimos 3 dias caiu ${f1(queda * 100)}% em relação aos dias anteriores.`, acao: "O mesmo público já viu demais: renove o criativo ou amplie o público." });
    } else {
      out.push({ codigo: "fadiga", nivel: "atencao", titulo: "CTR caindo", detalhe: `O CTR dos últimos 3 dias caiu ${f1(queda * 100)}%${e.frequencia != null ? `; frequência ${f2(e.frequencia)}, ainda abaixo de ${L.frequenciaFadiga}` : ""}.`, acao: "Acompanhe: se a frequência passar de 3, é fadiga." });
    }
  }

  // 4. CPL vs. média da conta
  if (d.cpl != null && e.conta.cplMedio != null && e.conta.cplMedio > 0 && t.conversas >= 2) {
    const r = d.cpl / e.conta.cplMedio;
    if (r <= L.cplBom) out.push({ codigo: "cpl", nivel: "bom", titulo: "Lead barato", detalhe: `${reais(d.cpl)} por conversa contra ${reais(e.conta.cplMedio)} na média da conta.` });
    else if (r >= L.cplRuim) out.push({ codigo: "cpl", nivel: "ruim", titulo: "Lead caro", detalhe: `${reais(d.cpl)} por conversa, ${f1((r - 1) * 100)}% acima da média da conta (${reais(e.conta.cplMedio)}).`, acao: "Reveja público e oferta; se o CTR está bom, o problema está depois do clique (mensagem inicial, página)." });
  }

  // 5. Gastando sem resultado
  const seq = sequenciaSemResultado(e.dias);
  const minGasto = Math.max(L.gastoMinSemResultado, e.conta.cplMedio != null ? e.conta.cplMedio * 2 : 0);
  if (seq.dias >= L.diasSemResultado && seq.gasto >= minGasto) {
    out.push({ codigo: "sem_resultado", nivel: "ruim", titulo: "Gastando sem resultado", detalhe: `${seq.dias} dias seguidos com gasto (${reais(seq.gasto)}) e nenhuma conversa.`, acao: "Pause ou troque o criativo; confira se o botão do WhatsApp está funcionando." });
  }

  // 6. Qualificação (só com o funil do Vendedor IA)
  if (t.leads >= L.leadsMinQualificacao) {
    const q = (t.qualificados / t.leads) * 100;
    if (q < L.qualificacaoRuim) out.push({ codigo: "qualificacao", nivel: "ruim", titulo: "Qualificação baixa", detalhe: `Só ${f1(q)}% dos ${t.leads} leads deste anúncio qualificaram.`, acao: "Público errado ou promessa ampla demais: deixe claro para quem é (loja física, CNPJ, faturamento)." });
    else if (q >= L.qualificacaoBoa) out.push({ codigo: "qualificacao", nivel: "bom", titulo: "Traz o público certo", detalhe: `${f1(q)}% dos ${t.leads} leads qualificaram.` });
  }

  const peso: Record<Nivel, number> = { ruim: 0, atencao: 1, bom: 2, info: 3 };
  return out.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
}

export type Selo = "melhor_custo_qualificado" | "melhor_ctr" | "em_fadiga" | "sem_resultado";
export const ROTULO_SELO: Record<Selo, string> = {
  melhor_custo_qualificado: "Melhor custo por qualificado",
  melhor_ctr: "Melhor CTR",
  em_fadiga: "Em fadiga",
  sem_resultado: "Gastando sem resultado",
};

/** Selos da galeria: os dois "melhores" (um anúncio cada) e os alertas que saíram do diagnóstico. */
export function selos(anuncios: Array<{ id: string; totais: Totais; achados: Achado[] }>): Map<string, Selo[]> {
  const out = new Map<string, Selo[]>(anuncios.map((a) => [a.id, []]));
  const comQualif = anuncios.filter((a) => a.totais.qualificados > 0 && a.totais.gasto > 0);
  if (comQualif.length) {
    const melhor = comQualif.reduce((m, a) => (a.totais.gasto / a.totais.qualificados < m.totais.gasto / m.totais.qualificados ? a : m));
    out.get(melhor.id)!.push("melhor_custo_qualificado");
  }
  const comCtr = anuncios.filter((a) => a.totais.impressoes >= LIMITES.impressoesMin && derivar(a.totais).ctrLink != null);
  if (comCtr.length) {
    const melhor = comCtr.reduce((m, a) => ((derivar(a.totais).ctrLink ?? 0) > (derivar(m.totais).ctrLink ?? 0) ? a : m));
    out.get(melhor.id)!.push("melhor_ctr");
  }
  for (const a of anuncios) {
    if (a.achados.some((x) => x.codigo === "fadiga" && x.nivel === "ruim")) out.get(a.id)!.push("em_fadiga");
    if (a.achados.some((x) => x.codigo === "sem_resultado")) out.get(a.id)!.push("sem_resultado");
  }
  return out;
}
