// Leitura dos anúncios PRÓPRIOS no Windsor.ai (conector facebook = Meta Ads), somente leitura.
//
//   GET https://connectors.windsor.ai/facebook?date_from=…&date_to=…&fields=…&api_key=<WINDSOR_ADS_API_KEY>
//
// Três consultas separadas (campos de natureza diferente geram linhas diferentes e alguns não combinam):
//   1. diária por anúncio (date + ad_id): gasto, impressões, cliques, conversas, vídeo;
//   2. criativo e estado por anúncio (sem date): título, texto, CTA, miniatura, vídeo, rankings de qualidade;
//   3. alcance da janela por anúncio (sem date): alcance e frequência não somam entre dias.
// O campo video_asset_* não combina com ranking/omni no Windsor ("Breakdown fields [video_asset] are incompatible"), por
// isso não é pedido. Se o Windsor recusar algum campo, a consulta é refeita com o conjunto mínimo (nada inventado).
// `ctr` do Windsor vem em fração (0,0187 = 1,87 %); aqui o CTR é sempre recalculado das somas.
import { WindsorErro, criarConsulta, type Intervalo, type Linha, type OpcoesWindsor } from "@/lib/channels/windsor";
import { safeImageUrl } from "@/lib/marketplaces/images";
import { normalizarConta, type FiltroProprio } from "./proprio";

export const CONECTOR = "facebook";
const CONVERSA = "actions_onsite_conversion_messaging_conversation_started_7d";

const ID = ["account_id", "campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name"] as const;
export const CAMPOS_DIA_MINIMOS = ["date", ...ID, "spend", "impressions", "clicks", "link_clicks", CONVERSA] as const;
export const CAMPOS_DIA = [
  ...CAMPOS_DIA_MINIMOS, "reach", "actions_lead", "actions_landing_page_view",
  "actions_video_view", "video_thruplay_watched_actions_video_view",
  "video_p25_watched_actions_video_view", "video_p50_watched_actions_video_view", "video_p75_watched_actions_video_view", "video_p100_watched_actions_video_view",
  "video_avg_time_watched_actions_video_view",
] as const;
export const CAMPOS_CRIATIVO_MINIMOS = [...ID, "thumbnail_url", "title", "body"] as const;
export const CAMPOS_CRIATIVO = [
  ...CAMPOS_CRIATIVO_MINIMOS, "image_url", "effective_instagram_media__media_url", "effective_instagram_media__thumbnail_url",
  "instagram_permalink_url", "facebook_permalink_url", "ad_preview_shareable_link", "call_to_action_type", "call_to_action_url",
  "effective_status", "objective", "ad_created_time", "quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking",
] as const;
export const CAMPOS_ALCANCE = [...ID, "reach", "impressions"] as const;

export interface LinhaAnuncioDia {
  ad_id: string; dia: string;
  campaign_id: string | null; campaign_name: string | null; adset_id: string | null; adset_name: string | null; ad_name: string | null;
  gasto: number; impressoes: number; alcance: number | null; cliques: number; cliques_link: number; conversas: number;
  leads_form: number; lp_views: number; video_3s: number; thruplay: number;
  video_p25: number; video_p50: number; video_p75: number; video_p100: number; video_tempo_medio: number | null;
}
export interface InfoAnuncio {
  ad_id: string; ad_name: string | null; campaign_id: string | null; campaign_name: string | null; adset_id: string | null; adset_name: string | null;
  status: string | null; objetivo: string | null; criado_meta: string | null;
  titulo: string | null; texto: string | null; cta: string | null; cta_url: string | null;
  thumb_url: string | null; imagem_url: string | null; video_url: string | null; permalink: string | null; preview_url: string | null;
  ranking_qualidade: string | null; ranking_engajamento: string | null; ranking_conversao: string | null;
}
export interface AlcanceAnuncio { ad_id: string; alcance: number | null; impressoes: number | null }
export interface CampanhaVista { id: string; nome: string; proprio: boolean; motivo: string }

const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") { const x = Number(v); return Number.isFinite(x) ? x : null; }
  return null;
};
const z = (v: unknown) => num(v) ?? 0;
const txt = (v: unknown, max = 2000): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : null);
const dia = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
/** URL https de vídeo/página (mesma regra de segurança das imagens: só https, sem javascript:). */
const urlSegura = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  try { const u = new URL(v.trim()); return u.protocol === "https:" ? u.toString() : null; } catch { return null; }
};
const ranking = (v: unknown): string | null => { const t = txt(v, 60); return t && t.toUpperCase() !== "UNKNOWN" ? t.toUpperCase() : null; };

/** Consulta com recuo: se o Windsor recusar um campo, tenta de novo só com os mínimos. */
async function consultarComRecuo(consultar: (c: readonly string[], i: Intervalo) => Promise<Linha[]>, campos: readonly string[], minimos: readonly string[], i: Intervalo, avisos: string[], rotulo: string): Promise<Linha[]> {
  try {
    return await consultar(campos, i);
  } catch (e) {
    if (e instanceof WindsorErro && (e.codigo === "campo" || e.codigo === "api") && campos.length > minimos.length) {
      avisos.push(`${rotulo}: o Windsor recusou algum campo extra; li só os campos básicos.`);
      return consultar(minimos, i);
    }
    throw e;
  }
}

export interface FonteAnunciosProprios {
  diario(i: { de: string; ate: string }): Promise<{ linhas: LinhaAnuncioDia[]; campanhas: CampanhaVista[]; avisos: string[] }>;
  criativos(i: { de: string; ate: string }): Promise<{ anuncios: InfoAnuncio[]; avisos: string[] }>;
  alcance(i: { de: string; ate: string }): Promise<AlcanceAnuncio[]>;
}

/** Só as linhas da conta e das campanhas próprias; anota as campanhas vistas (com o motivo) para a tela de configuração. */
function separar(linhas: Linha[], filtro: FiltroProprio, campanhas?: Map<string, CampanhaVista>): Linha[] {
  return linhas.filter((l) => {
    const c = filtro.classificar({ accountId: l.account_id, campaignId: l.campaign_id, campaignName: l.campaign_name });
    const id = txt(l.campaign_id, 60);
    if (campanhas && id && normalizarConta(l.account_id) && c.motivo !== "outra conta de anúncios" && !campanhas.has(id)) {
      campanhas.set(id, { id, nome: txt(l.campaign_name, 300) ?? id, proprio: c.proprio, motivo: c.motivo });
    }
    return c.proprio && Boolean(txt(l.ad_id, 60));
  });
}

export function lerLinhaDia(l: Linha): LinhaAnuncioDia | null {
  const ad = txt(l.ad_id, 60), d = dia(l.date);
  if (!ad || !d) return null;
  return {
    ad_id: ad, dia: d,
    campaign_id: txt(l.campaign_id, 60), campaign_name: txt(l.campaign_name, 300), adset_id: txt(l.adset_id, 60), adset_name: txt(l.adset_name, 300), ad_name: txt(l.ad_name, 300),
    gasto: Math.round(z(l.spend) * 100) / 100, impressoes: Math.round(z(l.impressions)), alcance: num(l.reach),
    cliques: Math.round(z(l.clicks)), cliques_link: Math.round(z(l.link_clicks)), conversas: Math.round(z(l[CONVERSA])),
    leads_form: Math.round(z(l.actions_lead)), lp_views: Math.round(z(l.actions_landing_page_view)),
    video_3s: Math.round(z(l.actions_video_view)), thruplay: Math.round(z(l.video_thruplay_watched_actions_video_view)),
    video_p25: Math.round(z(l.video_p25_watched_actions_video_view)), video_p50: Math.round(z(l.video_p50_watched_actions_video_view)),
    video_p75: Math.round(z(l.video_p75_watched_actions_video_view)), video_p100: Math.round(z(l.video_p100_watched_actions_video_view)),
    video_tempo_medio: num(l.video_avg_time_watched_actions_video_view),
  };
}

/** Uma linha por anúncio e dia (o Windsor pode repetir): soma as repetidas. */
export function consolidarDias(linhas: LinhaAnuncioDia[]): LinhaAnuncioDia[] {
  const m = new Map<string, LinhaAnuncioDia>();
  const somaveis = ["gasto", "impressoes", "cliques", "cliques_link", "conversas", "leads_form", "lp_views", "video_3s", "thruplay", "video_p25", "video_p50", "video_p75", "video_p100"] as const;
  for (const l of linhas) {
    const k = `${l.ad_id}|${l.dia}`;
    const a = m.get(k);
    if (!a) { m.set(k, { ...l }); continue; }
    for (const c of somaveis) a[c] += l[c];
    a.gasto = Math.round(a.gasto * 100) / 100;
    a.alcance = a.alcance != null && l.alcance != null ? Math.max(a.alcance, l.alcance) : a.alcance ?? l.alcance;
  }
  return [...m.values()];
}

/** Uma linha por anúncio: prefere o valor não vazio e o ranking conhecido (o Windsor repete linhas com UNKNOWN). */
export function lerCriativos(linhas: Linha[]): InfoAnuncio[] {
  const m = new Map<string, InfoAnuncio>();
  for (const l of linhas) {
    const ad = txt(l.ad_id, 60);
    if (!ad) continue;
    const videoUrl = urlSegura(l.effective_instagram_media__media_url);
    const novo: InfoAnuncio = {
      ad_id: ad, ad_name: txt(l.ad_name, 300), campaign_id: txt(l.campaign_id, 60), campaign_name: txt(l.campaign_name, 300), adset_id: txt(l.adset_id, 60), adset_name: txt(l.adset_name, 300),
      status: txt(l.effective_status, 40), objetivo: txt(l.objective, 60), criado_meta: txt(l.ad_created_time, 40),
      titulo: txt(l.title, 300), texto: txt(l.body, 3000), cta: txt(l.call_to_action_type, 60), cta_url: urlSegura(l.call_to_action_url),
      thumb_url: safeImageUrl(l.effective_instagram_media__thumbnail_url) ?? safeImageUrl(l.thumbnail_url),
      imagem_url: safeImageUrl(l.image_url),
      video_url: videoUrl,
      permalink: urlSegura(l.instagram_permalink_url) ?? urlSegura(l.facebook_permalink_url),
      preview_url: urlSegura(l.ad_preview_shareable_link),
      ranking_qualidade: ranking(l.quality_ranking), ranking_engajamento: ranking(l.engagement_rate_ranking), ranking_conversao: ranking(l.conversion_rate_ranking),
    };
    const a = m.get(ad);
    if (!a) { m.set(ad, novo); continue; }
    for (const k of Object.keys(novo) as Array<keyof InfoAnuncio>) if (a[k] == null && novo[k] != null) (a as unknown as Record<string, unknown>)[k] = novo[k];
  }
  return [...m.values()];
}

export function criarFonteAnunciosProprios(o: OpcoesWindsor, filtro: FiltroProprio): FonteAnunciosProprios {
  const consultar = criarConsulta(o, CONECTOR);
  return {
    async diario(i) {
      const avisos: string[] = [];
      const brutas = await consultarComRecuo(consultar, CAMPOS_DIA, CAMPOS_DIA_MINIMOS, i, avisos, "Números diários");
      const campanhas = new Map<string, CampanhaVista>();
      const proprias = separar(brutas, filtro, campanhas);
      const linhas = consolidarDias(proprias.map(lerLinhaDia).filter((x): x is LinhaAnuncioDia => x !== null));
      return { linhas, campanhas: [...campanhas.values()], avisos: [...avisos, ...filtro.avisos] };
    },
    async criativos(i) {
      const avisos: string[] = [];
      const brutas = await consultarComRecuo(consultar, CAMPOS_CRIATIVO, CAMPOS_CRIATIVO_MINIMOS, i, avisos, "Criativos");
      return { anuncios: lerCriativos(separar(brutas, filtro)), avisos };
    },
    async alcance(i) {
      const brutas = separar(await consultar(CAMPOS_ALCANCE, i), filtro);
      const m = new Map<string, AlcanceAnuncio>();
      for (const l of brutas) {
        const ad = txt(l.ad_id, 60);
        if (!ad) continue;
        const a = m.get(ad);
        const alc = num(l.reach), imp = num(l.impressions);
        if (!a) m.set(ad, { ad_id: ad, alcance: alc, impressoes: imp });
        else { a.alcance = Math.max(a.alcance ?? 0, alc ?? 0) || null; a.impressoes = (a.impressoes ?? 0) + (imp ?? 0); }
      }
      return [...m.values()];
    },
  };
}
