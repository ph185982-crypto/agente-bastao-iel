// Webhook da Resend: devoluções e reclamações de spam. Público no middleware (/api/webhooks/), protegido pela
// assinatura do próprio provedor. Sem RESEND_WEBHOOK_SECRET responde 503 (nada é aceito sem conferir a assinatura).
import { NextResponse, type NextRequest } from "next/server";
import { envOptional } from "@/lib/env";
import { assinaturaValida, tratarEvento, type EventoResend } from "@/lib/emails/webhook";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const segredo = envOptional("RESEND_WEBHOOK_SECRET");
  if (!segredo) return NextResponse.json({ error: "RESEND_WEBHOOK_SECRET não configurado" }, { status: 503 });
  const corpo = (await req.text()).slice(0, 200_000);
  const ok = assinaturaValida(segredo, { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), assinatura: req.headers.get("svix-signature") }, corpo);
  if (!ok) return NextResponse.json({ error: "assinatura inválida" }, { status: 401 });
  let ev: EventoResend;
  try {
    ev = JSON.parse(corpo) as EventoResend;
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }
  try {
    const r = await tratarEvento(ev);
    return NextResponse.json({ ok: true, ...r });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
