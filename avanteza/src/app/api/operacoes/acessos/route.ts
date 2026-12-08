// Cofre de acessos: GET ?cli=<id> (ou sem cli = ferramentas da equipe), POST cria. A lista nunca traz a senha.
import { listarAcessos, salvarAcesso, type DadosAcesso } from "@/lib/operacoes/acessos";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  return json({ itens: await listarAcessos(new URL(req.url).searchParams.get("cli") || null) });
}

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const d = (await req.json().catch(() => ({}))) as DadosAcesso;
  try { return json({ id: await salvarAcesso(s.sess.email, null, d) }, 201); } catch (e) { return json({ error: msg(e) }, 400); }
}
