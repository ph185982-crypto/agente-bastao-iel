import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { menuEquipe } from "@/lib/shell/menu";

export const dynamic = "force-dynamic";

/** Menu da equipe para a sessão atual (etapa 6). O Comercial (Vendedor IA servido em /comercial, mesma origem) lê isto
 *  para mostrar exatamente as áreas que a pessoa vê na Central. Só rótulos, endereços e ícones; nada sensível. */
export async function GET() {
  const sess = await currentSession();
  if (!sess || sess.role === "client") return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const grupos = menuEquipe(sess).map((g) => ({
    itens: g.items.map((i) => ({ href: i.href, label: i.label, icon: i.icon })),
  }));
  return NextResponse.json({ grupos }, { headers: { "cache-control": "private, no-store" } });
}
