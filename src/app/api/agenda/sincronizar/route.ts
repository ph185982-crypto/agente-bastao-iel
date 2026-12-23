// Agenda integrada: "Sincronizar agora" — reuniões semanais dos clientes e ligações da IA para o Google (idempotente).
import { sincronizarAgenda } from "@/lib/agenda/integrada";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { return json({ resumo: await sincronizarAgenda(s.sess.email) }); }
  catch (e) { return json({ error: faltaAtualizarBanco(e) ? AVISO_BANCO : msg(e) }, 500); }
}
