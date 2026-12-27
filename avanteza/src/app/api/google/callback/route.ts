// Volta do Google (Agenda e E-mail). Confere o state, guarda a autorização (cifrada) e devolve para a tela que pediu.
import { NextResponse, type NextRequest } from "next/server";
import { currentSession } from "@/lib/auth";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { safeEqual } from "@/lib/crypto";
import { concluirConexao } from "@/lib/agenda/google";
import { ContaErrada, SemEscopo, concluirConexaoEmail } from "@/lib/email/conexao";

export const dynamic = "force-dynamic";
const COOKIE_ESTADO = "avz_google_state";

export async function GET(req: NextRequest) {
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const email = state.startsWith("email."); // só escolhe a tela; quem vale é a conferência do state inteiro abaixo
  const tela = email ? "/operacoes/email" : "/operacoes/agenda";
  const volta = (q: string) => {
    const r = NextResponse.redirect(new URL(`${tela}?google=${q}`, req.url));
    r.cookies.set(COOKIE_ESTADO, "", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 0, path: "/api/google" });
    return r;
  };
  const sess = await currentSession();
  if (!sess) return NextResponse.redirect(new URL(`/login?next=${tela}`, req.url));
  if (!podeTrabalharMotor(sess)) return volta("sem_acesso");
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return volta("negado");
  const guardado = req.cookies.get(COOKIE_ESTADO)?.value ?? "";
  if (!state || !guardado || !safeEqual(state, guardado)) return volta("expirou");
  const code = p.get("code");
  if (!code) return volta("erro");
  try {
    if (email) await concluirConexaoEmail(sess.email, code);
    else await concluirConexao(sess.email, code);
    return volta("ok");
  } catch (e) {
    if (e instanceof ContaErrada) return volta("conta");
    if (e instanceof SemEscopo) return volta("sem_escopo");
    console.error("[google] conexão com o Google falhou:", e instanceof Error ? e.message : e);
    return volta("erro");
  }
}
