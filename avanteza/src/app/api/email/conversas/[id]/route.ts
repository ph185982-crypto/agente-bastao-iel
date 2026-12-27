// E-mail: abre uma conversa da própria caixa e organiza (arquivar, lida, lixeira e o inverso de cada uma).
import { ACOES, type Acao } from "@/lib/email/base";
import { abrirConversa, agirNaConversa } from "@/lib/email/gmail";
import { respostaDeErro } from "@/lib/email/api";
import { json, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  try { return json(await abrirConversa(s.sess.email, (await params).id)); } catch (e) { return respostaDeErro(e); }
}

export async function POST(req: Request, { params }: Ctx) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const { acao } = (await req.json().catch(() => ({}))) as { acao?: string };
  if (!ACOES.includes(acao as Acao)) return json({ error: "Ação inválida." }, 400);
  try { await agirNaConversa(s.sess.email, (await params).id, acao as Acao); return json({ ok: true }); } catch (e) { return respostaDeErro(e); }
}
