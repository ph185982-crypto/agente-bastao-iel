// Revela a senha de UM acesso (botões "Copiar senha" e "Mostrar"). POST e mesma origem; cada pedido vai para a auditoria.
import { revelarSenha } from "@/lib/operacoes/acessos";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { return json({ senha: await revelarSenha(s.sess.email, (await params).id) }); } catch (e) { return json({ error: msg(e) }, 400); }
}
