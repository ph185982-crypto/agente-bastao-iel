// Cliente do funil por anúncio do Vendedor IA (somente leitura):
//   GET {VENDEDORIA_URL}/api/integracoes/avanteza/marketing-funil?from=YYYY-MM-DD&to=YYYY-MM-DD
//   Authorization: Bearer {AVANTEZA_METRICS_KEY}   (a mesma chave que os Dashboards já usam; nenhuma variável nova)
// Sem a chave, o Marketing funciona só com os números da Meta e mostra o funil como "não configurado".
import { z } from "zod";
import { URL_PADRAO } from "@/lib/financeiro/vendedoria";

export const TIMEOUT_MS = 15_000;

const n = z.number().finite();
const linha = z.object({
  adId: z.string().min(1).max(80), dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leads: n, responderam: n, qualificados: n, reunioes: n, ganhos: n, receita: n, perdidos: n,
  perdidosPorMotivo: z.record(z.string(), n),
});
export const funilSchema = z.object({
  versao: n, geradoEm: z.string(), periodo: z.object({ from: z.string(), to: z.string() }),
  linhas: z.array(linha), titulos: z.record(z.string(), z.string()).optional(),
});
export type FunilResposta = z.infer<typeof funilSchema>;
export type LinhaFunil = z.infer<typeof linha>;

export type CodigoFunil = "nao-configurado" | "nao-autorizado" | "sem-chave-la" | "http" | "rede" | "formato";
export class FunilErro extends Error {
  constructor(message: string, public codigo: CodigoFunil) { super(message); this.name = "FunilErro"; }
}

export interface OpcoesFunil { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch }

export async function buscarFunil(de: string, ate: string, o: OpcoesFunil = {}): Promise<FunilResposta> {
  const env = o.env ?? process.env;
  const chave = env.AVANTEZA_METRICS_KEY?.trim();
  if (!chave) throw new FunilErro("AVANTEZA_METRICS_KEY não configurada: o funil do Vendedor IA fica de fora.", "nao-configurado");
  const base = (env.VENDEDORIA_URL?.trim() || URL_PADRAO).replace(/\/+$/, "");
  const url = `${base}/api/integracoes/avanteza/marketing-funil?from=${encodeURIComponent(de)}&to=${encodeURIComponent(ate)}`;
  const f = o.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(url, { method: "GET", headers: { Authorization: `Bearer ${chave}`, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new FunilErro("Não foi possível falar com o Vendedor IA (rede ou tempo esgotado).", "rede");
  }
  if (res.status === 401) throw new FunilErro("O Vendedor IA recusou a chave (AVANTEZA_METRICS_KEY diferente nos dois projetos).", "nao-autorizado");
  if (res.status === 503) throw new FunilErro("O Vendedor IA ainda não tem AVANTEZA_METRICS_KEY configurada.", "sem-chave-la");
  if (res.status === 404) throw new FunilErro("O Vendedor IA ainda não tem o endpoint do funil por anúncio (publique a versão nova).", "http");
  if (!res.ok) throw new FunilErro(`O Vendedor IA respondeu HTTP ${res.status} no funil por anúncio.`, "http");
  const corpo = await res.json().catch(() => null);
  const r = funilSchema.safeParse(corpo);
  if (!r.success) throw new FunilErro("Resposta inesperada do Vendedor IA no funil por anúncio.", "formato");
  return r.data;
}

/** Junta o funil às linhas da Meta: só os anúncios próprios (os ids que a Meta trouxe). Funil de anúncio desconhecido fica de fora. */
export function filtrarFunilProprio(linhas: LinhaFunil[], adsProprios: Set<string>): LinhaFunil[] {
  return linhas.filter((l) => adsProprios.has(l.adId));
}
