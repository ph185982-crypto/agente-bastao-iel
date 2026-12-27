// Agenda: DELETE cancela a reunião no Google Agenda de quem está logado (os convidados são avisados pelo Google).
import { GoogleDesconectado, cancelarReuniao } from "@/lib/agenda/google";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { await cancelarReuniao(s.sess.email, (await params).id); return json({ ok: true }); }
  catch (e) { return json({ error: msg(e) }, e instanceof GoogleDesconectado ? 409 : 400); }
}
