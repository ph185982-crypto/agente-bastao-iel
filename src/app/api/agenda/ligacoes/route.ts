// Consultoria gratuita marcada pela IA (Vendedor IA): cria o evento no Google Agenda do dono, com Meet, na hora.
// POST /api/agenda/ligacoes   Authorization: Bearer <AVANTEZA_CAPTURE_KEY> (503 sem a variável, 401 errada).
// Corpo: { ligacao_id, lead_id, inicio, fim, nome, empresa?, telefone?, faturamento?, card?, convidado? }.
// Resposta: { google_evento_id, meet }. Idempotente por ligacao_id: de novo com `convidado` só acrescenta o convidado e o
// Google manda o convite. 409 = ninguém com o Google conectado; 502 = o Google falhou (o Vendedor IA segue sem link).
import { autorizarServico, jsonResp } from "@/lib/servico";
import { marcarConsultoriaNoGoogle, SemGoogle } from "@/lib/agenda/integrada";
import type { LigacaoIA } from "@/lib/agenda/integrada-base";

export const dynamic = "force-dynamic";

const txt = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: Request) {
  const negado = autorizarServico(req, "AVANTEZA_CAPTURE_KEY");
  if (negado) return negado;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = txt(b?.ligacao_id, 100), lead = txt(b?.lead_id, 100), inicio = txt(b?.inicio, 40), fim = txt(b?.fim, 40);
  if (!id || !lead || !inicio || !fim || Number.isNaN(Date.parse(inicio)) || Number.isNaN(Date.parse(fim)) || Date.parse(fim) <= Date.parse(inicio)) {
    return jsonResp({ error: "Dados da consultoria inválidos." }, 400);
  }
  const card = txt(b?.card, 300);
  const l: LigacaoIA = {
    id, lead_id: lead, inicio: new Date(inicio).toISOString(), fim: new Date(fim).toISOString(), status: "SCHEDULED",
    nome: txt(b?.nome) ?? "Lead", empresa: txt(b?.empresa), telefone: txt(b?.telefone, 30),
    faturamento: typeof b?.faturamento === "number" && Number.isFinite(b.faturamento) ? b.faturamento : null,
    card: card && card.startsWith("/comercial/") ? card : null, no_google: false, meet: null, tipo: "consultoria",
  };
  try {
    return jsonResp(await marcarConsultoriaNoGoogle(l, txt(b?.convidado, 200)));
  } catch (e) {
    if (e instanceof SemGoogle) return jsonResp({ error: e.message }, 409);
    if (e instanceof Error && /inválido/.test(e.message)) return jsonResp({ error: e.message }, 400);
    return jsonResp({ error: "Google indisponível agora." }, 502);
  }
}
