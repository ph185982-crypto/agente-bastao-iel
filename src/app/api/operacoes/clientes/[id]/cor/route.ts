// Cor da empresa nos cartões do quadro: POST { cor: <matiz da paleta> | null } (null = volta à automática).
import { salvarCorEmpresa } from "@/lib/operacoes/quadro";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const b = (await req.json().catch(() => ({}))) as { cor?: unknown };
  try {
    await salvarCorEmpresa(s.sess.email, (await params).id, b.cor == null ? null : Number(b.cor));
    return json({ ok: true });
  } catch (e) { return json({ error: msg(e) }, 400); }
}
