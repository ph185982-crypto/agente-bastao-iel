// Avisos de devolução e reclamação de spam da Brevo e da Mailjet (rodízio de envio). Público no middleware
// (/api/webhooks/), protegido pelo token do endereço (derivado do SESSION_SECRET; o endereço completo aparece em
// Marketing → E-mails). Sem SESSION_SECRET responde 503.
import { NextResponse, type NextRequest } from "next/server";
import { envOptional } from "@/lib/env";
import { tokenAvisoValido, tratarAviso, type ProvedorAviso } from "@/lib/emails/webhook";

export const dynamic = "force-dynamic";

const PROVEDORES: ProvedorAviso[] = ["brevo", "mailjet"];

export async function POST(req: NextRequest, ctx: { params: Promise<{ provedor: string }> }) {
  const { provedor } = await ctx.params;
  const p = PROVEDORES.find((x) => x === provedor);
  if (!p) return NextResponse.json({ error: "provedor desconhecido" }, { status: 404 });
  const segredo = envOptional("SESSION_SECRET");
  if (!segredo) return NextResponse.json({ error: "não configurado" }, { status: 503 });
  if (!tokenAvisoValido(p, segredo, req.nextUrl.searchParams.get("t"))) return NextResponse.json({ error: "token inválido" }, { status: 401 });
  let corpo: unknown;
  try {
    corpo = JSON.parse((await req.text()).slice(0, 500_000));
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await tratarAviso(p, corpo)) });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
