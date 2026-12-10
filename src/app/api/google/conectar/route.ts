// Agenda: começa a conexão com o Google Agenda de quem está logado (state contra CSRF num cookie de 10 minutos).
import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { randomToken } from "@/lib/crypto";
import { googleConfigurado, urlDeConexao } from "@/lib/agenda/google";

export const dynamic = "force-dynamic";
const COOKIE_ESTADO = "avz_google_state";

export async function GET(req: Request) {
  const volta = (q: string) => NextResponse.redirect(new URL(`/operacoes/agenda?google=${q}`, req.url));
  const sess = await currentSession();
  if (!sess) return NextResponse.redirect(new URL("/login?next=/operacoes/agenda", req.url));
  if (!podeTrabalharMotor(sess)) return volta("sem_acesso");
  if (!googleConfigurado()) return volta("sem_config");
  const state = randomToken(16);
  const res = NextResponse.redirect(urlDeConexao(state, sess.email));
  res.cookies.set(COOKIE_ESTADO, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google" });
  return res;
}
