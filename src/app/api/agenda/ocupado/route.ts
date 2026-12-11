// Livre/ocupado do dono (Google conectado na Central) para os horários que a IA oferece no Vendedor IA.
// GET /api/agenda/ocupado?de=<ISO>&ate=<ISO>   Authorization: Bearer <AVANTEZA_CAPTURE_KEY> (503 sem a variável, 401 errada).
// Resposta: { ocupados: [{ inicio, fim }] } (ISO; só horários, sem título nem participantes). Sem dono conectado: lista vazia.
import { autorizarServico, jsonResp } from "@/lib/servico";
import { ocupadosDoDono } from "@/lib/agenda/integrada";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const negado = autorizarServico(req, "AVANTEZA_CAPTURE_KEY");
  if (negado) return negado;
  const u = new URL(req.url);
  const de = new Date(u.searchParams.get("de") ?? ""); const ate = new Date(u.searchParams.get("ate") ?? "");
  if (Number.isNaN(de.getTime()) || Number.isNaN(ate.getTime()) || ate <= de) return jsonResp({ error: "Período inválido." }, 400);
  if (ate.getTime() - de.getTime() > 31 * 86_400_000) return jsonResp({ error: "Período longo demais (máx. 31 dias)." }, 400);
  try { return jsonResp({ ocupados: (await ocupadosDoDono(de, ate)) ?? [] }); }
  catch { return jsonResp({ error: "Google indisponível agora." }, 502); }
}
