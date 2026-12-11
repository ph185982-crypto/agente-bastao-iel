// Um acesso do cofre: PATCH edita (senha só muda se vier no corpo), DELETE remove.
import { removerAcesso, salvarAcesso, type DadosAcesso } from "@/lib/operacoes/acessos";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const d = (await req.json().catch(() => ({}))) as DadosAcesso;
  try { await salvarAcesso(s.sess.email, (await params).id, d); return json({ ok: true }); } catch (e) { return json({ error: msg(e) }, 400); }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { await removerAcesso(s.sess.email, (await params).id); return json({ ok: true }); } catch (e) { return json({ error: msg(e) }, 400); }
}
