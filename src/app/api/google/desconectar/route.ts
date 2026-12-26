// Agenda: desliga o Google Agenda de quem está logado (revoga no Google e apaga a autorização guardada).
import { desconectarGoogle } from "@/lib/agenda/google";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { await desconectarGoogle(s.sess.email); return json({ ok: true }); } catch (e) { return json({ error: msg(e) }, 400); }
}
