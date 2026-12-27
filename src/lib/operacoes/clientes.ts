// Operações → Clientes (27/12/2026: Carteira, Canais e contas e Marketplaces num lugar só). Lista com logo, canais, vendas e
// andamento de cada cliente. Só leitura; nunca lê token nem o texto técnico de erro.
import { rawQuery } from "../db/client";
import { addDays } from "../dates";
import { carteira, type CartaoCarteira } from "../motor/repo";
import { ordenarPorRisco } from "../motor/saude";
import { versoesImagens } from "../imagens";
import { estadoFonte, type EstadoFonte } from "../channels/dashboards";

/** Onde o cliente está: "conectado" = a Central coleta; "problema" = precisa reconectar; "manual" = só o acesso cadastrado. */
export interface CanalDoCliente { marca: string; nome: string; estado: "conectado" | "problema" | "manual" }
export interface ClienteLista extends CartaoCarteira {
  cor: number | null; logo: string | null; canais: CanalDoCliente[];
  /** Vendas dos últimos 7 dias completos e dos 7 anteriores; null = sem marketplace conectado. */
  vendas: { atual: number; anterior: number } | null;
}

export const NOME_MARCA: Record<string, string> = {
  mercadolivre: "Mercado Livre", shopee: "Shopee", tiktok: "TikTok Shop", amazon: "Amazon", magalu: "Magalu", meta: "Meta Ads", instagram: "Instagram", google: "Google",
};
const ORDEM = Object.keys(NOME_MARCA);

/** Junta as contas conectadas e os acessos cadastrados numa lista só, sem repetir a marca. Pura. */
export function juntarCanais(
  contas: { marketplace: string; ok: boolean }[], fontes: { marca: string; estado: EstadoFonte }[], acessos: string[],
): CanalDoCliente[] {
  const m = new Map<string, CanalDoCliente["estado"]>();
  for (const a of acessos) if (NOME_MARCA[a]) m.set(a, "manual");
  for (const f of fontes) {
    if (f.estado === "sem-fonte") continue;
    m.set(f.marca, f.estado === "erro" || f.estado === "desconectado" ? "problema" : "conectado");
  }
  for (const c of contas) if (NOME_MARCA[c.marketplace]) m.set(c.marketplace, c.ok && m.get(c.marketplace) !== "problema" ? "conectado" : "problema");
  return [...m].map(([marca, estado]) => ({ marca, nome: NOME_MARCA[marca], estado })).sort((a, b) => ORDEM.indexOf(a.marca) - ORDEM.indexOf(b.marca));
}

interface LinhaCanal { client_id: string; status: string; ads_source: string | null; ig_source: string | null; gbp_source: string | null; last_sync_at: string | null; ig_last_sync_at: string | null; gbp_last_sync_at: string | null; ads_erro: boolean; ig_erro: boolean; gbp_erro: boolean }
export const fontesDoCanal = (l: LinhaCanal) => [
  { marca: "meta", estado: estadoFonte(l.ads_source, l.status, l.last_sync_at, l.ads_erro).estado },
  { marca: "instagram", estado: estadoFonte(l.ig_source, l.status, l.ig_last_sync_at, l.ig_erro).estado },
  { marca: "google", estado: estadoFonte(l.gbp_source, l.status, l.gbp_last_sync_at, l.gbp_erro).estado },
];

/** Canais de cada cliente (id → lista). `clientId` limita a um. */
export async function canaisDosClientes(clientId: string | null = null): Promise<Map<string, CanalDoCliente[]>> {
  const [contas, canais, acessos] = await Promise.all([
    rawQuery<{ client_id: string; marketplace: string; ok: boolean }>(
      "select client_id, marketplace, (status = 'active' and last_error is null) as ok from avanteza.marketplace_accounts where $1::uuid is null or client_id = $1", [clientId]),
    rawQuery<LinhaCanal>(
      `select client_id, status, ads_source, ig_source, gbp_source, last_sync_at, ig_last_sync_at, gbp_last_sync_at,
              (last_error is not null) as ads_erro, (ig_last_error is not null) as ig_erro, (gbp_last_error is not null) as gbp_erro
         from avanteza.client_channels where provider = 'meta' and ($1::uuid is null or client_id = $1)`, [clientId]),
    rawQuery<{ client_id: string; categoria: string }>("select distinct client_id, categoria from avanteza.acessos where client_id is not null and ($1::uuid is null or client_id = $1)", [clientId]),
  ]);
  const out = new Map<string, CanalDoCliente[]>();
  for (const id of new Set([...contas, ...canais, ...acessos].map((x) => x.client_id))) {
    out.set(id, juntarCanais(contas.filter((c) => c.client_id === id), canais.filter((c) => c.client_id === id).flatMap(fontesDoCanal), acessos.filter((a) => a.client_id === id).map((a) => a.categoria)));
  }
  return out;
}

export async function listarClientes(hoje: string): Promise<ClienteLista[]> {
  const [cartoes, cores, canais, vendas, logos] = await Promise.all([
    carteira(hoje),
    rawQuery<{ id: string; cor: number | null }>("select id, cor from avanteza.clients where active"),
    canaisDosClientes(),
    rawQuery<{ client_id: string; atual: number; anterior: number }>(
      `select m.client_id, coalesce(sum(s.revenue) filter (where s.snapshot_date >= $1::date), 0)::float8 as atual,
              coalesce(sum(s.revenue) filter (where s.snapshot_date < $1::date), 0)::float8 as anterior
         from avanteza.marketplace_accounts m left join avanteza.daily_snapshots s on s.account_id = m.id and s.snapshot_date >= $2::date and s.snapshot_date < $3::date
        group by m.client_id`, [addDays(hoje, -7), addDays(hoje, -14), hoje]),
    versoesImagens("cliente"),
  ]);
  const cor = new Map(cores.map((c) => [c.id, c.cor]));
  const v = new Map(vendas.map((x) => [x.client_id, { atual: Number(x.atual), anterior: Number(x.anterior) }]));
  return ordenarPorRisco(cartoes).map((c) => ({ ...c, cor: cor.get(c.id) ?? null, logo: logos[c.id] ?? null, canais: canais.get(c.id) ?? [], vendas: v.get(c.id) ?? null }));
}
