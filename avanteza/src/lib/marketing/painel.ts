// Monta o painel do Marketing próprio a partir das tabelas mkt_* (leitura) — a parte pura (montarPainel) é testada sem banco.
import { rawQuery } from "@/lib/db/client";
import { addDays, spDate } from "@/lib/dates";
import { diasEntre, listarDias, parsePeriodo, resolverPeriodo, variacaoPct, type PeriodoId, type PeriodoResolvido } from "@/lib/dashboards/periodo";
import { derivar, frequencia, somar, zeroTotais, type Derivadas, type Totais } from "./metricas";
import { contextoDaConta, diagnosticar, selos as calcularSelos, type Achado, type LinhaDiaria, type Selo } from "./diagnostico";

export const MAX_DIAS_PERIODO = 366;

export interface PeriodoMarketing extends Omit<PeriodoResolvido, "id"> {
  id: PeriodoId | "custom";
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const valida = (s: string) => DATA.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/** ?periodo=7|30|90|mes ou ?de=YYYY-MM-DD&ate=YYYY-MM-DD (personalizado, até 366 dias, não termina no futuro). */
export function resolverPeriodoMarketing(sp: Record<string, string | string[] | undefined>, hoje: string = spDate()): PeriodoMarketing {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  let de = um(sp.de), ate = um(sp.ate);
  if (valida(de) && valida(ate)) {
    if (ate > hoje) ate = hoje;
    if (de > ate) [de, ate] = [ate, de];
    if (diasEntre(de, ate) > MAX_DIAS_PERIODO) de = addDays(ate, -(MAX_DIAS_PERIODO - 1));
    const dias = diasEntre(de, ate);
    const antAte = addDays(de, -1);
    return { id: "custom", atual: { de, ate, dias }, anterior: { de: addDays(antAte, -(dias - 1)), ate: antAte, dias } };
  }
  return resolverPeriodo(parsePeriodo(sp.periodo), hoje);
}

// ─── Entradas (linhas do banco) ──────────────────────────────────────────────

export interface LinhaDiaDb {
  ad_id: string; dia: string; campaign_id: string | null; campaign_name: string | null; adset_name: string | null; ad_name: string | null;
  gasto: number; impressoes: number; cliques: number; cliques_link: number; conversas: number; leads_form: number; lp_views: number;
  video_3s: number; thruplay: number; video_p25: number; video_p50: number; video_p75: number; video_p100: number;
}
export interface LinhaFunilDb { ad_id: string; dia: string; leads: number; responderam: number; qualificados: number; reunioes: number; ganhos: number; receita: number; perdidos: number; perdidos_motivos: Record<string, number> | null }
export interface AnuncioDb {
  ad_id: string; ad_name: string | null; campaign_id: string | null; campaign_name: string | null; adset_name: string | null; status: string | null;
  titulo: string | null; texto: string | null; cta: string | null; cta_url: string | null; thumb_url: string | null; imagem_url: string | null; video_url: string | null;
  permalink: string | null; preview_url: string | null; ranking_qualidade: string | null; ranking_engajamento: string | null; ranking_conversao: string | null;
  criado_meta: string | null;
}
export interface AlcanceDb { ad_id: string; alcance: number | null; impressoes: number | null }
export interface SyncDb {
  ultimo_leve: string | null; ultimo_completo: string | null; ultimo_funil: string | null; erro: string | null; erro_funil: string | null; erro_em: string | null;
  rodando_ate: string | null; resultado: { avisos?: string[]; campanhas?: Array<{ id: string; nome: string; proprio: boolean; motivo: string }> } | null;
}

// ─── Saída ───────────────────────────────────────────────────────────────────

export type Metricas = Totais & Derivadas & { frequencia: number | null };
export interface SerieDia { dia: string; gasto: number; conversas: number; leads: number; qualificados: number; ctrLink: number | null; impressoes: number }
export interface CartaoAnuncio {
  id: string; nome: string; campanha: string; conjunto: string | null; status: string | null; criadoMeta: string | null;
  criativo: { thumb: string | null; imagem: string | null; video: string | null; permalink: string | null; preview: string | null; titulo: string | null; texto: string | null; cta: string | null; ctaUrl: string | null };
  rankings: { qualidade: string | null; engajamento: string | null; conversao: string | null };
  m: Metricas;
  selos: Selo[];
  achados: Achado[];
  serie: SerieDia[];
}
export interface LinhaCampanha { id: string; nome: string; anuncios: number; m: Metricas }
export interface EtapaFunil { chave: string; rotulo: string; valor: number; taxa: number | null; fonte: "Meta" | "Vendedor IA" }

export interface PainelMarketing {
  periodo: PeriodoMarketing;
  atual: Metricas;
  anterior: Metricas;
  variacao: Partial<Record<keyof Metricas, number | null>>;
  serie: SerieDia[];
  funil: EtapaFunil[];
  perdidos: Array<{ motivo: string; quantidade: number }>;
  campanhas: LinhaCampanha[];
  anuncios: CartaoAnuncio[];
  temFunil: boolean;
  temDados: boolean;
}

const metr = (t: Totais, freq: number | null): Metricas => ({ ...t, ...derivar(t), frequencia: freq });

function paraTotaisDia(l: LinhaDiaDb): LinhaDiaria {
  return {
    dia: l.dia, gasto: Number(l.gasto), impressoes: Number(l.impressoes), cliques: Number(l.cliques), cliquesLink: Number(l.cliques_link), conversas: Number(l.conversas),
    leadsForm: Number(l.leads_form), lpViews: Number(l.lp_views), video3s: Number(l.video_3s), thruplay: Number(l.thruplay),
    p25: Number(l.video_p25), p50: Number(l.video_p50), p75: Number(l.video_p75), p100: Number(l.video_p100),
  };
}
function paraTotaisFunil(l: LinhaFunilDb): LinhaDiaria {
  return { dia: l.dia, leads: l.leads, responderam: l.responderam, qualificados: l.qualificados, reunioes: l.reunioes, ganhos: l.ganhos, receita: Number(l.receita), perdidos: l.perdidos, perdidosPorMotivo: l.perdidos_motivos ?? {} };
}

export interface EntradaPainel {
  periodo: PeriodoMarketing;
  dias: LinhaDiaDb[];
  funil: LinhaFunilDb[];
  anuncios: AnuncioDb[];
  /** Alcance da janela por anúncio (só para os períodos padrão). */
  alcance: AlcanceDb[];
  temFunil: boolean;
}

export function montarPainel(e: EntradaPainel): PainelMarketing {
  const { atual, anterior } = e.periodo;
  const dentro = (d: string, p: { de: string; ate: string }) => d >= p.de && d <= p.ate;
  const diasAtual = e.dias.filter((l) => dentro(l.dia, atual)).map((l) => ({ ...paraTotaisDia(l), ad: l.ad_id }));
  const diasAnt = e.dias.filter((l) => dentro(l.dia, anterior)).map(paraTotaisDia);
  const funAtual = e.funil.filter((l) => dentro(l.dia, atual)).map((l) => ({ ...paraTotaisFunil(l), ad: l.ad_id }));
  const funAnt = e.funil.filter((l) => dentro(l.dia, anterior)).map(paraTotaisFunil);

  const alcancePorAd = new Map(e.alcance.map((a) => [a.ad_id, a]));
  const alcanceTotal = e.alcance.reduce((s, a) => s + (a.alcance ?? 0), 0);
  const impAlcance = e.alcance.reduce((s, a) => s + (a.impressoes ?? 0), 0);

  const tAtual = somar([...diasAtual, ...funAtual]);
  const tAnt = somar([...diasAnt, ...funAnt]);
  const mAtual = metr(tAtual, alcanceTotal > 0 ? frequencia(impAlcance, alcanceTotal) : null);
  const mAnt = metr(tAnt, null);
  const variacao: PainelMarketing["variacao"] = {};
  for (const k of ["gasto", "conversas", "cpl", "leads", "qualificados", "custoQualificado", "reunioes", "custoReuniao", "ganhos", "receita", "roas", "ctrLink", "ctr", "cpc", "cpm", "impressoes", "hookRate"] as const) {
    variacao[k] = variacaoPct(mAtual[k] as number | null, mAnt[k] as number | null);
  }

  // Série diária da conta
  const datas = listarDias(atual.de, atual.ate);
  const porDia = new Map<string, Totais>(datas.map((d) => [d, zeroTotais()]));
  for (const l of [...diasAtual, ...funAtual]) { const t = porDia.get(l.dia); if (t) porDia.set(l.dia, somar([t, l])); }
  const serie: SerieDia[] = datas.map((d) => { const t = porDia.get(d)!; return { dia: d, gasto: t.gasto, conversas: t.conversas, leads: t.leads, qualificados: t.qualificados, ctrLink: derivar(t).ctrLink, impressoes: t.impressoes }; });

  // Funil completo
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  const funil: EtapaFunil[] = [
    { chave: "impressoes", rotulo: "Impressões", valor: tAtual.impressoes, taxa: null, fonte: "Meta" },
    { chave: "cliques", rotulo: "Cliques no link", valor: tAtual.cliquesLink, taxa: pct(tAtual.cliquesLink, tAtual.impressoes), fonte: "Meta" },
    { chave: "conversas", rotulo: "Conversas iniciadas", valor: tAtual.conversas, taxa: pct(tAtual.conversas, tAtual.cliquesLink), fonte: "Meta" },
    { chave: "leads", rotulo: "Leads no Vendedor IA", valor: tAtual.leads, taxa: pct(tAtual.leads, tAtual.conversas), fonte: "Vendedor IA" },
    { chave: "responderam", rotulo: "Responderam", valor: tAtual.responderam, taxa: pct(tAtual.responderam, tAtual.leads), fonte: "Vendedor IA" },
    { chave: "qualificados", rotulo: "Qualificados", valor: tAtual.qualificados, taxa: pct(tAtual.qualificados, tAtual.responderam), fonte: "Vendedor IA" },
    { chave: "reunioes", rotulo: "Reuniões", valor: tAtual.reunioes, taxa: pct(tAtual.reunioes, tAtual.qualificados), fonte: "Vendedor IA" },
    { chave: "ganhos", rotulo: "Ganhos", valor: tAtual.ganhos, taxa: pct(tAtual.ganhos, tAtual.reunioes), fonte: "Vendedor IA" },
  ];
  const perdidos = Object.entries(tAtual.perdidosPorMotivo).map(([motivo, quantidade]) => ({ motivo, quantidade })).sort((a, b) => b.quantidade - a.quantidade);

  // Por anúncio
  const info = new Map(e.anuncios.map((a) => [a.ad_id, a]));
  const ids = new Set<string>([...diasAtual.filter((l) => (l.gasto ?? 0) > 0 || (l.impressoes ?? 0) > 0).map((l) => l.ad), ...funAtual.map((l) => l.ad)]);
  const nomeDia = new Map<string, LinhaDiaDb>();
  for (const l of e.dias) { const a = nomeDia.get(l.ad_id); if (!a || l.dia > a.dia) nomeDia.set(l.ad_id, l); }
  const base = [...ids].map((id) => {
    const dias = [...diasAtual.filter((l) => l.ad === id), ...funAtual.filter((l) => l.ad === id)];
    const t = somar(dias);
    const alc = e.periodo.id !== "custom" ? alcancePorAd.get(id) : undefined;
    return { id, dias, t, freq: alc ? frequencia(alc.impressoes, alc.alcance) : null };
  });
  const conta = contextoDaConta(base.map((b) => b.t));
  const comAchados = base.map((b) => ({ ...b, achados: diagnosticar({ totais: b.t, dias: b.dias, frequencia: b.freq, conta }) }));
  const mapaSelos = calcularSelos(comAchados.map((b) => ({ id: b.id, totais: b.t, achados: b.achados })));

  const anuncios: CartaoAnuncio[] = comAchados.map((b) => {
    const a = info.get(b.id);
    const nd = nomeDia.get(b.id);
    const porDiaAd = new Map<string, Totais>();
    for (const l of b.dias) porDiaAd.set(l.dia, somar([porDiaAd.get(l.dia) ?? zeroTotais(), l]));
    return {
      id: b.id,
      nome: a?.ad_name ?? nd?.ad_name ?? b.id,
      campanha: a?.campaign_name ?? nd?.campaign_name ?? "—",
      conjunto: a?.adset_name ?? nd?.adset_name ?? null,
      status: a?.status ?? null,
      criadoMeta: a?.criado_meta ?? null,
      criativo: { thumb: a?.thumb_url ?? null, imagem: a?.imagem_url ?? null, video: a?.video_url ?? null, permalink: a?.permalink ?? null, preview: a?.preview_url ?? null, titulo: a?.titulo ?? null, texto: a?.texto ?? null, cta: a?.cta ?? null, ctaUrl: a?.cta_url ?? null },
      rankings: { qualidade: a?.ranking_qualidade ?? null, engajamento: a?.ranking_engajamento ?? null, conversao: a?.ranking_conversao ?? null },
      m: metr(b.t, b.freq),
      selos: mapaSelos.get(b.id) ?? [],
      achados: b.achados,
      serie: datas.map((d) => { const t = porDiaAd.get(d) ?? zeroTotais(); return { dia: d, gasto: t.gasto, conversas: t.conversas, leads: t.leads, qualificados: t.qualificados, ctrLink: derivar(t).ctrLink, impressoes: t.impressoes }; }),
    };
  }).sort((x, y) => y.m.gasto - x.m.gasto);

  // Por campanha
  const camp = new Map<string, { id: string; nome: string; ads: CartaoAnuncio[] }>();
  for (const a of anuncios) {
    const id = info.get(a.id)?.campaign_id ?? nomeDia.get(a.id)?.campaign_id ?? a.campanha;
    const c = camp.get(id) ?? { id, nome: a.campanha, ads: [] };
    c.ads.push(a);
    camp.set(id, c);
  }
  const campanhas: LinhaCampanha[] = [...camp.values()].map((c) => {
    const t = somar(c.ads.map((a) => a.m));
    return { id: c.id, nome: c.nome, anuncios: c.ads.length, m: metr(t, null) };
  }).sort((x, y) => y.m.gasto - x.m.gasto);

  return {
    periodo: e.periodo, atual: mAtual, anterior: mAnt, variacao, serie, funil, perdidos, campanhas, anuncios,
    temFunil: e.temFunil, temDados: e.dias.length > 0,
  };
}

// ─── Leitura do banco ────────────────────────────────────────────────────────

export interface EstadoSync {
  ultimoLeve: string | null; ultimoCompleto: string | null; ultimoFunil: string | null;
  erro: string | null; erroFunil: string | null; erroEm: string | null; rodando: boolean;
  avisos: string[];
  campanhas: Array<{ id: string; nome: string; proprio: boolean; motivo: string }>;
}

export async function lerEstadoSync(agora = Date.now()): Promise<EstadoSync> {
  const r = (await rawQuery<SyncDb>("select ultimo_leve, ultimo_completo, ultimo_funil, erro, erro_funil, erro_em, rodando_ate, resultado from avanteza.mkt_sync where id"))[0];
  return {
    ultimoLeve: r?.ultimo_leve ?? null, ultimoCompleto: r?.ultimo_completo ?? null, ultimoFunil: r?.ultimo_funil ?? null,
    erro: r?.erro ?? null, erroFunil: r?.erro_funil ?? null, erroEm: r?.erro_em ?? null,
    rodando: Boolean(r?.rodando_ate && Date.parse(r.rodando_ate) > agora),
    avisos: r?.resultado?.avisos ?? [], campanhas: r?.resultado?.campanhas ?? [],
  };
}

export async function carregarPainel(periodo: PeriodoMarketing, sync: EstadoSync): Promise<PainelMarketing> {
  const de = periodo.anterior.de, ate = periodo.atual.ate;
  const [dias, funil, anuncios, alcance] = await Promise.all([
    rawQuery<LinhaDiaDb>("select ad_id, to_char(dia, 'YYYY-MM-DD') dia, campaign_id, campaign_name, adset_name, ad_name, gasto, impressoes, cliques, cliques_link, conversas, leads_form, lp_views, video_3s, thruplay, video_p25, video_p50, video_p75, video_p100 from avanteza.mkt_anuncio_dia where dia between $1 and $2", [de, ate]),
    rawQuery<LinhaFunilDb>("select ad_id, to_char(dia, 'YYYY-MM-DD') dia, leads, responderam, qualificados, reunioes, ganhos, receita, perdidos, perdidos_motivos from avanteza.mkt_funil_dia where dia between $1 and $2", [de, ate]),
    rawQuery<AnuncioDb>("select ad_id, ad_name, campaign_id, campaign_name, adset_name, status, titulo, texto, cta, cta_url, thumb_url, imagem_url, video_url, permalink, preview_url, ranking_qualidade, ranking_engajamento, ranking_conversao, criado_meta from avanteza.mkt_anuncio"),
    periodo.id === "custom" ? Promise.resolve([] as AlcanceDb[]) : rawQuery<AlcanceDb>("select ad_id, alcance, impressoes from avanteza.mkt_alcance where janela = $1", [periodo.id]),
  ]);
  return montarPainel({ periodo, dias, funil, anuncios, alcance, temFunil: Boolean(sync.ultimoFunil) });
}

