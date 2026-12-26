// Cofre de acessos: POST { itens: [...] } importa a lista colada e revisada em Operações → Acessos (senha cifrada, auditada).
import { importarAcessos, type DadosAcesso } from "@/lib/operacoes/acessos";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const corpo = (await req.json().catch(() => ({}))) as { itens?: DadosAcesso[] };
  try { return json(await importarAcessos(s.sess.email, corpo.itens ?? [])); } catch (e) { return json({ error: msg(e) }, 400); }
}
