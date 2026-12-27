// E-mail: desliga o Gmail de quem está logado (apaga a autorização guardada; a Agenda continua como está).
import { desconectarEmail } from "@/lib/email/conexao";
import { respostaDeErro } from "@/lib/email/api";
import { json, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { await desconectarEmail(s.sess.email); return json({ ok: true }); } catch (e) { return respostaDeErro(e); }
}
