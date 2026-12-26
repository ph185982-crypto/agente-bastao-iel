// Estado da sincronização do Marketing (para a página saber quando há números novos e recarregar sozinha).
// Só horários e se está rodando; nada sensível.
import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { lerEstadoSync } from "@/lib/marketing/painel";

export const dynamic = "force-dynamic";

export async function GET() {
  const sess = await currentSession();
  if (!podeVerDashboards(sess)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  try {
    const e = await lerEstadoSync();
    return NextResponse.json({ ultimoLeve: e.ultimoLeve, ultimoCompleto: e.ultimoCompleto, ultimoFunil: e.ultimoFunil, rodando: e.rodando }, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "indisponível" }, { status: 503 });
  }
}
