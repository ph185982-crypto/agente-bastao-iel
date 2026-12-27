// Google: começa a conexão de quem está logado (state contra CSRF num cookie de 10 minutos). Padrão: Agenda;
// ?para=email pede a permissão do Gmail (Operações → E-mail). O state diz para qual tela voltar.
import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { randomToken } from "@/lib/crypto";
import { googleConfigurado, urlDeConexao } from "@/lib/agenda/google";
import { urlDeConexaoEmail } from "@/lib/email/conexao";

export const dynamic = "force-dynamic";
const COOKIE_ESTADO = "avz_google_state";

export async function GET(req: Request) {
  const email = new URL(req.url).searchParams.get("para") === "email";
  const tela = email ? "/operacoes/email" : "/operacoes/agenda";
  const volta = (q: string) => NextResponse.redirect(new URL(`${tela}?google=${q}`, req.url));
  const sess = await currentSession();
  if (!sess) return NextResponse.redirect(new URL(`/login?next=${tela}`, req.url));
  if (!podeTrabalharMotor(sess)) return volta("sem_acesso");
  if (!googleConfigurado()) return volta("sem_config");
  const state = email ? `email.${randomToken(16)}` : randomToken(16);
  const res = NextResponse.redirect(email ? urlDeConexaoEmail(state, sess.email) : urlDeConexao(state, sess.email));
  res.cookies.set(COOKIE_ESTADO, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google" });
  return res;
}
