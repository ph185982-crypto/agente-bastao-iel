// Descadastro com um clique (RFC 8058): os provedores de e-mail chamam este endereço por POST quando a pessoa clica
// em "Cancelar inscrição" na própria caixa de entrada. Público; o token do link é a prova. Sempre responde 200
// (não revela se o token existe).
import { NextResponse, type NextRequest } from "next/server";
import { sair } from "@/lib/emails/inscritos";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  await sair(req.nextUrl.searchParams.get("t")).catch(() => false);
  return NextResponse.json({ ok: true });
}
