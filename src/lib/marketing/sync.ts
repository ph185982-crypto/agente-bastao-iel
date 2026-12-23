// Sincronização do Marketing próprio: Windsor.ai (Meta Ads) + funil do Vendedor IA → tabelas mkt_* da Central.
//
// Cadência (cron /api/cron/marketing a cada 15 min, e o botão "Atualizar agora"):
//   - leve: ontem e hoje (os números do dia e as conversões que ainda chegam), funil dos últimos 7 dias;
//   - completa (se a última tem mais de 60 min, ou forçada pelo botão / mudança de configuração): 90 dias de números,
//     criativos (URLs do fbcdn expiram e são renovadas aqui), alcance das janelas 7/30/90/mês e funil de 90 dias.
// O Windsor guarda os dados da Meta em cache por ~15 min: "atualizado há X min" mede a nossa leitura, não a da Meta.
// Uma trava (mkt_sync.rodando_ate) impede duas rodadas ao mesmo tempo. Só lê da Meta e do Vendedor IA; só escreve nas mkt_*.
import { rawQuery } from "@/lib/db/client";
import { addDays, spDate } from "@/lib/dates";
import { chaveWindsorAdsDaPlataforma, esconderChave, WindsorErro } from "@/lib/channels/windsor";
import { resolverPeriodo, PERIODOS } from "@/lib/dashboards/periodo";
import { CONTA_PADRAO, criarFiltroProprio, type CanalDeCliente, type ConfigMarketing } from "./proprio";
import { criarFonteAnunciosProprios, type CampanhaVista, type FonteAnunciosProprios, type InfoAnuncio, type LinhaAnuncioDia } from "./windsor";
import { buscarFunil, filtrarFunilProprio, FunilErro, type FunilResposta } from "./funil";

export const INTERVALO_COMPLETO_MS = 60 * 60_000;
export const TRAVA_MS = 4 * 60_000;
export const DIAS_COMPLETO = 90;

export type ModoSync = "auto" | "leve" | "completo";

export interface ResultadoSync {
  ok: boolean;
  modo?: "leve" | "completo";
  pulado?: string;
  linhas?: number;
  anuncios?: number;
  funil?: number | null;
  campanhas?: CampanhaVista[];
  avisos?: string[];
  erro?: string;
  erroFunil?: string;
}

export interface DepsSync {
  env?: NodeJS.ProcessEnv;
  agora?: () => Date;
  /** Fonte do Windsor injetável (testes). */
  fonte?: (filtro: ReturnType<typeof criarFiltroProprio>, chave: string) => FonteAnunciosProprios;
  funil?: (de: string, ate: string) => Promise<FunilResposta>;
}

// ─── Leitura de configuração ─────────────────────────────────────────────────

export async function lerConfig(): Promise<ConfigMarketing & { atualizadoPor: string | null; atualizadoEm: string | null }> {
  const r = await rawQuery<{ ad_account_id: string; incluir: string[]; excluir: string[]; atualizado_por: string | null; atualizado_em: string | null }>(
    "select ad_account_id, incluir, excluir, atualizado_por, atualizado_em from avanteza.mkt_config where id",
  );
  const c = r[0];
  return { contaId: c?.ad_account_id || CONTA_PADRAO, incluir: c?.incluir ?? [], excluir: c?.excluir ?? [], atualizadoPor: c?.atualizado_por ?? null, atualizadoEm: c?.atualizado_em ?? null };
}

export async function lerCanaisDeClientes(): Promise<CanalDeCliente[]> {
  const r = await rawQuery<{ cliente: string; ad_account_id: string | null; campaign_ids: string[] | null; campaign_name_filter: string | null }>(
    "select c.name as cliente, ch.ad_account_id, ch.campaign_ids, ch.campaign_name_filter from avanteza.client_channels ch join avanteza.clients c on c.id = ch.client_id where ch.ad_account_id is not null",
  );
  return r.map((x) => ({ cliente: x.cliente, adAccountId: x.ad_account_id, campaignIds: x.campaign_ids ?? [], campaignNameFilter: x.campaign_name_filter }));
}

// ─── Escrita em lote (parametrizada) ─────────────────────────────────────────

async function upsertLote(tabela: string, colunas: string[], pk: string[], linhas: Array<Record<string, unknown>>, atualizar = colunas.filter((c) => !pk.includes(c))) {
  for (let i = 0; i < linhas.length; i += 200) {
    const lote = linhas.slice(i, i + 200);
    const params: unknown[] = [];
    const valores = lote.map((l) => `(${colunas.map((c) => { params.push(l[c] ?? null); return `$${params.length}`; }).join(", ")})`).join(", ");
    const set = [...atualizar.map((c) => `${c} = excluded.${c}`), "atualizado_em = now()"].join(", ");
    await rawQuery(`insert into avanteza.${tabela} (${colunas.join(", ")}) values ${valores} on conflict (${pk.join(", ")}) do update set ${set}`, params);
  }
}

const COLS_DIA = ["ad_id", "dia", "campaign_id", "campaign_name", "adset_id", "adset_name", "ad_name", "gasto", "impressoes", "alcance", "cliques", "cliques_link", "conversas", "leads_form", "lp_views", "video_3s", "thruplay", "video_p25", "video_p50", "video_p75", "video_p100", "video_tempo_medio"];
const COLS_ANUNCIO = ["ad_id", "ad_name", "campaign_id", "campaign_name", "adset_id", "adset_name", "status", "objetivo", "criado_meta", "titulo", "texto", "cta", "cta_url", "thumb_url", "imagem_url", "video_url", "permalink", "preview_url", "ranking_qualidade", "ranking_engajamento", "ranking_conversao"];

async function gravarDias(linhas: LinhaAnuncioDia[], de: string, ate: string) {
  await upsertLote("mkt_anuncio_dia", COLS_DIA, ["ad_id", "dia"], linhas as unknown as Array<Record<string, unknown>>);
  // O que não veio mais na janela (anúncio excluído da configuração, dia corrigido pela Meta) sai — sem buraco na leitura.
  const chaves = linhas.map((l) => `${l.ad_id}|${l.dia}`);
  await rawQuery("delete from avanteza.mkt_anuncio_dia where dia between $1 and $2 and not ((ad_id || '|' || dia::text) = any($3::text[]))", [de, ate, chaves]);
  // Nome/campanha mais recentes também no cadastro do anúncio (o criativo completo vem na sincronização completa).
  const ultimo = new Map<string, LinhaAnuncioDia>();
  for (const l of linhas) { const a = ultimo.get(l.ad_id); if (!a || l.dia > a.dia) ultimo.set(l.ad_id, l); }
  await upsertLote("mkt_anuncio", ["ad_id", "ad_name", "campaign_id", "campaign_name", "adset_id", "adset_name"], ["ad_id"], [...ultimo.values()].map((l) => ({ ...l })));
}

async function gravarCriativos(anuncios: InfoAnuncio[]) {
  await upsertLote("mkt_anuncio", COLS_ANUNCIO, ["ad_id"], anuncios as unknown as Array<Record<string, unknown>>);
}

async function gravarFunil(f: FunilResposta, de: string, ate: string): Promise<number> {
  const proprios = new Set((await rawQuery<{ ad_id: string }>("select ad_id from avanteza.mkt_anuncio")).map((r) => r.ad_id));
  const linhas = filtrarFunilProprio(f.linhas, proprios);
  await upsertLote("mkt_funil_dia", ["ad_id", "dia", "leads", "responderam", "qualificados", "reunioes", "ganhos", "receita", "perdidos", "perdidos_motivos"], ["ad_id", "dia"],
    linhas.map((l) => ({ ad_id: l.adId, dia: l.dia, leads: l.leads, responderam: l.responderam, qualificados: l.qualificados, reunioes: l.reunioes, ganhos: l.ganhos, receita: l.receita, perdidos: l.perdidos, perdidos_motivos: JSON.stringify(l.perdidosPorMotivo) })));
  const chaves = linhas.map((l) => `${l.adId}|${l.dia}`);
  await rawQuery("delete from avanteza.mkt_funil_dia where dia between $1 and $2 and not ((ad_id || '|' || dia::text) = any($3::text[]))", [de, ate, chaves]);
  return linhas.length;
}

// ─── Rodada ──────────────────────────────────────────────────────────────────

export async function sincronizarMarketing(modo: ModoSync = "auto", deps: DepsSync = {}): Promise<ResultadoSync> {
  const env = deps.env ?? process.env;
  const agora = deps.agora ?? (() => new Date());
  const trava = await rawQuery<{ ultimo_completo: string | null }>(
    "update avanteza.mkt_sync set rodando_ate = $1 where id and (rodando_ate is null or rodando_ate < $2) returning ultimo_completo",
    [new Date(agora().getTime() + TRAVA_MS).toISOString(), agora().toISOString()],
  );
  if (!trava.length) return { ok: true, pulado: "outra atualização já está em andamento" };
  const ultimoCompleto = trava[0].ultimo_completo ? Date.parse(trava[0].ultimo_completo) : 0;
  const efetivo: "leve" | "completo" = modo === "completo" || (modo === "auto" && agora().getTime() - ultimoCompleto > INTERVALO_COMPLETO_MS) ? "completo" : "leve";

  const chave = chaveWindsorAdsDaPlataforma(env);
  const hoje = spDate(agora());
  const de = efetivo === "completo" ? addDays(hoje, -(DIAS_COMPLETO - 1)) : addDays(hoje, -1);
  const out: ResultadoSync = { ok: false, modo: efetivo, avisos: [] };
  try {
    if (!chave) throw new WindsorErro("Configure WINDSOR_ADS_API_KEY (conta Windsor da agência) na Vercel da Central para ler as campanhas.", "chave");
    const [cfg, canais] = await Promise.all([lerConfig(), lerCanaisDeClientes()]);
    const filtro = criarFiltroProprio(cfg, canais);
    const fonte = deps.fonte ? deps.fonte(filtro, chave) : criarFonteAnunciosProprios({ chave }, filtro);

    const diario = await fonte.diario({ de, ate: hoje });
    await gravarDias(diario.linhas, de, hoje);
    out.linhas = diario.linhas.length;
    out.campanhas = diario.campanhas;
    out.avisos!.push(...diario.avisos);

    if (efetivo === "completo") {
      const cr = await fonte.criativos({ de, ate: hoje });
      await gravarCriativos(cr.anuncios);
      out.anuncios = cr.anuncios.length;
      out.avisos!.push(...cr.avisos);
      for (const id of PERIODOS) {
        const p = resolverPeriodo(id, hoje);
        try {
          const alc = await fonte.alcance({ de: p.atual.de, ate: p.atual.ate });
          await upsertLote("mkt_alcance", ["janela", "ad_id", "de", "ate", "alcance", "impressoes", "frequencia"], ["janela", "ad_id"],
            alc.map((a) => ({ janela: id, ad_id: a.ad_id, de: p.atual.de, ate: p.atual.ate, alcance: a.alcance, impressoes: a.impressoes, frequencia: a.alcance && a.impressoes ? Math.round((a.impressoes / a.alcance) * 100) / 100 : null })));
          await rawQuery("delete from avanteza.mkt_alcance where janela = $1 and not (ad_id = any($2::text[]))", [id, alc.map((a) => a.ad_id)]);
        } catch (e) {
          out.avisos!.push(`Alcance ${id}: ${e instanceof Error ? esconderChave(e.message, chave) : "falha"}`);
        }
      }
    }
    out.ok = true;
  } catch (e) {
    out.erro = esconderChave(e instanceof Error ? e.message : "falha inesperada", chave);
  }

  // Funil do Vendedor IA (independente: falha aqui não apaga os números da Meta).
  const deFunil = efetivo === "completo" ? addDays(hoje, -(DIAS_COMPLETO - 1)) : addDays(hoje, -6);
  try {
    const f = deps.funil ? await deps.funil(deFunil, hoje) : await buscarFunil(deFunil, hoje, { env });
    out.funil = await gravarFunil(f, deFunil, hoje);
  } catch (e) {
    out.funil = null;
    out.erroFunil = e instanceof FunilErro || e instanceof Error ? e.message : "falha no funil";
  }

  await rawQuery(
    `update avanteza.mkt_sync set rodando_ate = null,
       ${out.ok ? (efetivo === "completo" ? "ultimo_completo = $1, ultimo_leve = $1," : "ultimo_leve = $1,") : ""}
       ultimo_funil = case when $2::boolean then $1 else ultimo_funil end,
       erro = $3, erro_funil = $4, erro_em = case when $3::text is not null or $4::text is not null then $1 else erro_em end,
       resultado = resultado || $5::jsonb
     where id`,
    [agora().toISOString(), out.funil != null, out.erro ?? null, out.erroFunil ?? null, JSON.stringify({ modo: efetivo, linhas: out.linhas ?? 0, funil: out.funil, avisos: out.avisos, ...(efetivo === "completo" && out.ok ? { anuncios: out.anuncios ?? 0, campanhas: out.campanhas ?? [] } : {}) })],
  );
  return out;
}
