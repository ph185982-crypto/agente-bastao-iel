// Agenda integrada: reunião semanal de um cliente (dia, hora, duração, ativa, convidar o cliente).
// PUT { client_id, dia_semana 1..7, hora "HH:MM", duracao, ativo, convidar_cliente, equipe? [e-mails do login] } → salva e sincroniza esse cliente.
// DELETE { client_id, dia? } → exclui só a reunião do dia (AAAA-MM-DD) ou para a reunião semanal.
import { excluirSemanal, salvarSemanal } from "@/lib/agenda/integrada";
import { isData } from "@/lib/agenda/google-base";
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

export async function DELETE(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const d = (await req.json().catch(() => ({}))) as { client_id?: unknown; dia?: unknown };
  if (typeof d.client_id !== "string" || !/^[0-9a-f-]{36}$/i.test(d.client_id)) return json({ error: "Escolha o cliente." }, 400);
  if (d.dia !== undefined && !isData(d.dia)) return json({ error: "Dia inválido." }, 400);
  try { return json({ sync: (await excluirSemanal(s.sess.email, d.client_id, d.dia as string | undefined)).sync }); }
  catch (e) { return json({ error: faltaAtualizarBanco(e) ? AVISO_BANCO : msg(e) }, /não encontrada|não acontece/.test(msg(e)) ? 404 : 500); }
}
