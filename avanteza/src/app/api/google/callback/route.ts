// Agenda: volta do Google. Confere o state, guarda a autorização (cifrada) e devolve para a tela da Agenda.
import { NextResponse, type NextRequest } from "next/server";
import { currentSession } from "@/lib/auth";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { safeEqual } from "@/lib/crypto";
import { concluirConexao } from "@/lib/agenda/google";

export const dynamic = "force-dynamic";
const COOKIE_ESTADO = "avz_google_state";

export async function GET(req: NextRequest) {
  const volta = (q: string) => {
    const r = NextResponse.redirect(new URL(`/operacoes/agenda?google=${q}`, req.url));
    r.cookies.set(COOKIE_ESTADO, "", { httpOnly: true, secure: true, sameSite: "lax", maxAge: 0, path: "/api/google" });
    return r;
  };
  const sess = await currentSession();
  if (!sess) return NextResponse.redirect(new URL("/login?next=/operacoes/agenda", req.url));
  if (!podeTrabalharMotor(sess)) return volta("sem_acesso");
  const p = req.nextUrl.searchParams;
  if (p.get("error")) return volta("negado");
  const state = p.get("state") ?? "";
  const guardado = req.cookies.get(COOKIE_ESTADO)?.value ?? "";
  if (!state || !guardado || !safeEqual(state, guardado)) return volta("expirou");
  const code = p.get("code");
  if (!code) return volta("erro");
  try {
    await concluirConexao(sess.email, code);
    return volta("ok");
  } catch (e) {
    console.error("[agenda] conexão com o Google falhou:", e instanceof Error ? e.message : e);
    return volta("erro");
  }
}
