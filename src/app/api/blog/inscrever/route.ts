// Inscrição na newsletter pelo formulário do blog (rota pública). Proteções: campo-isca contra robô, limite por IP na
// memória da função e resposta igual para e-mail novo ou repetido. A pessoa só entra na lista depois de confirmar por e-mail.
import { NextResponse, type NextRequest } from "next/server";
import { inscrever } from "@/lib/emails/inscritos";

export const dynamic = "force-dynamic";

const JANELA_MS = 10 * 60_000;
const MAX_POR_IP = 5;
const porIp = new Map<string, number[]>();

function limitado(ip: string): boolean {
  const agora = Date.now();
  const lista = (porIp.get(ip) ?? []).filter((t) => agora - t < JANELA_MS);
  lista.push(agora);
  porIp.set(ip, lista);
  if (porIp.size > 5000) porIp.clear();
  return lista.length > MAX_POR_IP;
}

export async function POST(req: NextRequest) {
  let dados: Record<string, unknown> = {};
  const tipo = req.headers.get("content-type") ?? "";
  try {
    if (tipo.includes("application/json")) dados = (await req.json()) as Record<string, unknown>;
    else dados = Object.fromEntries((await req.formData()).entries());
  } catch {
    return NextResponse.json({ ok: false, erro: "Pedido inválido." }, { status: 400 });
  }
  // Campo-isca: gente não preenche "site"; robô preenche. Responde ok sem gravar nada.
  if (String(dados.site ?? "").trim()) return NextResponse.json({ ok: true });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "sem-ip";
  if (limitado(ip)) return NextResponse.json({ ok: false, erro: "Muitas tentativas. Espere alguns minutos." }, { status: 429 });
  try {
    const r = await inscrever({ email: dados.email, nome: dados.nome, origem: "blog" });
    if (!r.ok) return NextResponse.json(r, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, erro: "Não foi possível inscrever agora. Tente de novo em instantes." }, { status: 503 });
  }
}
