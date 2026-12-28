// Clientes → cancelar ou reativar o cadastro: POST { acao: "cancelar", motivo? } | { acao: "reativar" }. Só administrador.
import { cancelarCliente, reativarCliente } from "@/lib/operacoes/cancelar-cliente";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  if (s.sess.role !== "admin") return json({ error: "Só o administrador pode cancelar ou reativar um cliente." }, 403);
  const b = (await req.json().catch(() => ({}))) as { acao?: unknown; motivo?: unknown };
  const { id } = await params;
  try {
    if (b.acao === "cancelar") return json({ ok: true, ...(await cancelarCliente(s.sess.email, id, String(b.motivo ?? ""))) });
    if (b.acao === "reativar") return json({ ok: true, ...(await reativarCliente(s.sess.email, id)) });
    return json({ error: "Pedido inválido." }, 400);
  } catch (e) { return json({ error: msg(e) }, 400); }
}
