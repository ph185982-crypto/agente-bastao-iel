// Quadro de Operações: GET lista (filtros ?resp=<id>|sem|todos&cli=<id>), POST cria pelo "+".
import { idDoUsuario } from "@/lib/motor/repo";
import { criarAtividade, listarQuadro, type DadosAtividade } from "@/lib/operacoes/quadro";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  const u = new URL(req.url);
  const resp = u.searchParams.get("resp");
  const responsavel = resp === "eu" ? await idDoUsuario(s.sess.email) : resp === "todos" || !resp ? null : resp;
  return json({ itens: await listarQuadro({ responsavel, cliente: u.searchParams.get("cli") }) });
}

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const d = (await req.json().catch(() => ({}))) as DadosAtividade;
  try { return json({ id: await criarAtividade(s.sess.email, d) }, 201); } catch (e) { return json({ error: msg(e) }, 400); }
}
