// Agenda integrada: reunião semanal de um cliente (dia, hora, duração, ativa, convidar o cliente).
// PUT { client_id, dia_semana 1..7, hora "HH:MM", duracao, ativo, convidar_cliente } → salva e sincroniza esse cliente.
import { salvarSemanal } from "@/lib/agenda/integrada";
import { validarSemanal } from "@/lib/agenda/integrada-base";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const v = validarSemanal((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v.ok) return json({ error: v.erro }, 400);
  try { return json(await salvarSemanal(s.sess.email, v.dados)); }
  catch (e) { return json({ error: faltaAtualizarBanco(e) ? AVISO_BANCO : msg(e) }, /não encontrado/.test(msg(e)) ? 404 : 500); }
}
