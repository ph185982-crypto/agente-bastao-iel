// Quais campanhas são da PRÓPRIA Avanteza (e entram no /marketing) e quais são de clientes.
//
// Regra (na ordem):
//   1. A campanha precisa estar na conta de anúncios configurada (mkt_config.ad_account_id; padrão 605261696580859).
//   2. Está em "incluir" (id exato ou trecho do nome) → é nossa.
//   3. Está em "excluir" (id exato ou trecho do nome) → não é.
//   4. Algum canal de cliente na MESMA conta tem filtro de campanha (campaign_ids e/ou campaign_name_filter, ver
//      src/lib/channels/campanhas.ts) e a campanha passa nele → é do cliente (ex.: “SHOW MAN” do Showman).
//   5. O resto → é nossa.
// Canal de cliente na mesma conta SEM filtro nenhum não decide nada (não dá para saber quais campanhas são dele); vira aviso.
// Nada de id fixo no código além do padrão de semente da conta.
import { campanhaPassa, normalizarNome, temFiltroCampanhas } from "@/lib/channels/campanhas";

export const CONTA_PADRAO = "605261696580859";

export interface ConfigMarketing {
  contaId: string;
  incluir: string[];
  excluir: string[];
}
export interface CanalDeCliente {
  cliente: string;
  adAccountId: string | null;
  campaignIds: string[];
  campaignNameFilter: string | null;
}
export interface Classificacao {
  proprio: boolean;
  motivo: string;
}

export const normalizarConta = (v: unknown): string => String(v ?? "").trim().replace(/^act_/i, "");

/** "id ou trecho do nome": casa por id exato ou pelo nome (sem caixa e sem acento) contendo o trecho. */
function casaItem(item: string, id: string, nome: string): boolean {
  const t = item.trim();
  if (!t) return false;
  if (t === id) return true;
  const alvo = normalizarNome(t);
  return alvo.length > 0 && normalizarNome(nome).includes(alvo);
}

/** Limpa uma lista digitada (uma por linha ou separada por vírgula): sem vazios, sem repetidos, no máximo 100. */
export function limparLista(texto: string | string[] | null | undefined): string[] {
  const partes = Array.isArray(texto) ? texto : String(texto ?? "").split(/[\n,;]+/);
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const p of partes) {
    const t = p.trim().slice(0, 120);
    if (!t || vistos.has(t.toLowerCase())) continue;
    vistos.add(t.toLowerCase());
    out.push(t);
    if (out.length >= 100) break;
  }
  return out;
}

export interface FiltroProprio {
  classificar(c: { accountId: unknown; campaignId: unknown; campaignName: unknown }): Classificacao;
  /** Canais de cliente na mesma conta sem filtro de campanha (não decidem nada). */
  avisos: string[];
}

export function criarFiltroProprio(cfg: ConfigMarketing, canais: CanalDeCliente[]): FiltroProprio {
  const conta = normalizarConta(cfg.contaId) || CONTA_PADRAO;
  const naConta = canais.filter((c) => normalizarConta(c.adAccountId) === conta);
  const comFiltro = naConta.filter((c) => temFiltroCampanhas({ campaignIds: c.campaignIds, campaignNameFilter: c.campaignNameFilter }));
  const avisos = naConta
    .filter((c) => !comFiltro.includes(c))
    .map((c) => `O canal de ${c.cliente} usa a mesma conta de anúncios sem filtro de campanha: as campanhas dele podem aparecer aqui. Configure o filtro no canal do cliente ou exclua as campanhas abaixo.`);
  return {
    avisos,
    classificar({ accountId, campaignId, campaignName }) {
      const id = String(campaignId ?? "").trim();
      const nome = String(campaignName ?? "");
      if (normalizarConta(accountId) !== conta) return { proprio: false, motivo: "outra conta de anúncios" };
      if (cfg.incluir.some((i) => casaItem(i, id, nome))) return { proprio: true, motivo: "incluída manualmente" };
      if (cfg.excluir.some((i) => casaItem(i, id, nome))) return { proprio: false, motivo: "excluída manualmente" };
      const dono = comFiltro.find((c) => campanhaPassa(id, nome, { campaignIds: c.campaignIds, campaignNameFilter: c.campaignNameFilter }));
      if (dono) return { proprio: false, motivo: `campanha do cliente ${dono.cliente}` };
      return { proprio: true, motivo: "conta da Avanteza" };
    },
  };
}
