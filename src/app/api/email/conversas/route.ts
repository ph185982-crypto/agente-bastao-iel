// E-mail: conversas da caixa de quem está logado (nunca de outra pessoa: a caixa é o e-mail da sessão).
import { lerCaixa } from "@/lib/email/base";
import { listarConversas } from "@/lib/email/gmail";
import { respostaDeErro } from "@/lib/email/api";
import { json, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  const p = new URL(req.url).searchParams;
  try { return json(await listarConversas(s.sess.email, { caixa: lerCaixa(p.get("pasta")), busca: p.get("q") ?? "", pagina: p.get("pagina") ?? "" })); }
  catch (e) { return respostaDeErro(e); }
}
