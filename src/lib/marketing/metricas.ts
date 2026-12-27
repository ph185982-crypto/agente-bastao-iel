// Matemática do Marketing próprio: soma das linhas diárias e métricas derivadas. Regra pura (sem banco, sem rede).
//
// Somam entre dias: gasto, impressões, cliques, cliques no link, conversas, vídeo (3 s, ThruPlay, quartis) e o funil.
// NÃO somam: alcance, frequência, CTR, CPC, CPM — são recalculados das somas (CTR = cliques ÷ impressões) e o alcance da
// janela vem pronto do Windsor (mkt_alcance). Divisão por zero vira null ("—" na tela), nunca 0 nem infinito.

export interface NumerosDia {
  gasto: number;
  impressoes: number;
  cliques: number;
  cliquesLink: number;
  conversas: number;
  leadsForm: number;
  lpViews: number;
  video3s: number;
  thruplay: number;
  p25: number; p50: number; p75: number; p100: number;
}
export interface NumerosFunil {
  leads: number;
  responderam: number;
  qualificados: number;
  reunioes: number;
  ganhos: number;
  receita: number;
  perdidos: number;
  perdidosPorMotivo: Record<string, number>;
}
export type Totais = NumerosDia & NumerosFunil;

export const ZERO_DIA: NumerosDia = { gasto: 0, impressoes: 0, cliques: 0, cliquesLink: 0, conversas: 0, leadsForm: 0, lpViews: 0, video3s: 0, thruplay: 0, p25: 0, p50: 0, p75: 0, p100: 0 };
export const ZERO_FUNIL: NumerosFunil = { leads: 0, responderam: 0, qualificados: 0, reunioes: 0, ganhos: 0, receita: 0, perdidos: 0, perdidosPorMotivo: {} };
export const zeroTotais = (): Totais => ({ ...ZERO_DIA, ...ZERO_FUNIL, perdidosPorMotivo: {} });

const CAMPOS_DIA = Object.keys(ZERO_DIA) as Array<keyof NumerosDia>;
const CAMPOS_FUNIL = ["leads", "responderam", "qualificados", "reunioes", "ganhos", "receita", "perdidos"] as const;

const n = (v: unknown): number => {
  const x = typeof v === "string" ? Number(v) : (v as number);
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
};
export const centavos = (v: number) => Math.round(v * 100) / 100;

/** Soma linhas (do dia e/ou do funil) num total. */
export function somar(linhas: Array<Partial<NumerosDia> & Partial<NumerosFunil>>): Totais {
  const t = zeroTotais();
  for (const l of linhas) {
    for (const c of CAMPOS_DIA) t[c] += n(l[c]);
    for (const c of CAMPOS_FUNIL) t[c] += n(l[c]);
    for (const [m, q] of Object.entries(l.perdidosPorMotivo ?? {})) t.perdidosPorMotivo[m] = (t.perdidosPorMotivo[m] ?? 0) + n(q);
  }
  t.gasto = centavos(t.gasto);
  t.receita = centavos(t.receita);
  return t;
}

/** a ÷ b; null quando b é 0 (ou algum lado não é número). */
export function razao(a: number | null | undefined, b: number | null | undefined): number | null {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return a / b;
}
const pct = (a: number, b: number) => { const r = razao(a, b); return r == null ? null : r * 100; };
const custo = (gasto: number, qtd: number) => { const r = razao(gasto, qtd); return r == null ? null : centavos(r); };

export interface Derivadas {
  /** CTR (todos os cliques) em %: cliques ÷ impressões × 100. */
  ctr: number | null;
  /** CTR do link em %: cliques no link ÷ impressões × 100. */
  ctrLink: number | null;
  /** Custo por clique no link (cai para todos os cliques se não houver dado de link). */
  cpc: number | null;
  /** Custo por mil impressões. */
  cpm: number | null;
  /** Custo por conversa iniciada (lead da Meta). */
  cpl: number | null;
  /** Custo por lead que chegou ao Vendedor IA. */
  custoLeadCrm: number | null;
  custoQualificado: number | null;
  custoReuniao: number | null;
  custoGanho: number | null;
  /** Receita ÷ investimento. */
  roas: number | null;
  /** Hook rate em %: reproduções de 3 s ÷ impressões × 100 (só anúncio com vídeo). */
  hookRate: number | null;
  /** Hold rate em %: ThruPlay ÷ reproduções de 3 s × 100. */
  holdRate: number | null;
  /** Conversa → lead no CRM → respondeu → qualificado → reunião → ganho, em %. */
  taxaClique: number | null;
  taxaConversa: number | null;
  taxaResposta: number | null;
  taxaQualificacao: number | null;
  taxaReuniao: number | null;
  taxaGanho: number | null;
}

export function derivar(t: Totais): Derivadas {
  const cliquesCpc = t.cliquesLink > 0 ? t.cliquesLink : t.cliques;
  const temVideo = t.video3s > 0;
  return {
    ctr: pct(t.cliques, t.impressoes),
    ctrLink: pct(t.cliquesLink, t.impressoes),
    cpc: custo(t.gasto, cliquesCpc),
    cpm: (() => { const r = razao(t.gasto, t.impressoes); return r == null ? null : centavos(r * 1000); })(),
    cpl: custo(t.gasto, t.conversas),
    custoLeadCrm: custo(t.gasto, t.leads),
    custoQualificado: custo(t.gasto, t.qualificados),
    custoReuniao: custo(t.gasto, t.reunioes),
    custoGanho: custo(t.gasto, t.ganhos),
    roas: (() => { const r = razao(t.receita, t.gasto); return r == null ? null : Math.round(r * 100) / 100; })(),
    hookRate: temVideo ? pct(t.video3s, t.impressoes) : null,
    holdRate: temVideo ? pct(t.thruplay, t.video3s) : null,
    taxaClique: pct(t.cliquesLink, t.impressoes),
    taxaConversa: pct(t.conversas, t.cliquesLink),
    taxaResposta: pct(t.responderam, t.leads),
    taxaQualificacao: pct(t.qualificados, t.leads),
    taxaReuniao: pct(t.reunioes, t.qualificados),
    taxaGanho: pct(t.ganhos, t.reunioes),
  };
}

/** Mediana (ignora null/NaN); null sem valores. */
export function mediana(xs: Array<number | null | undefined>): number | null {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Frequência = impressões ÷ alcance (alcance da janela, nunca a soma do alcance diário). */
export const frequencia = (impressoes: number | null | undefined, alcance: number | null | undefined): number | null => {
  const r = razao(impressoes ?? null, alcance ?? null);
  return r == null ? null : Math.round(r * 100) / 100;
};
