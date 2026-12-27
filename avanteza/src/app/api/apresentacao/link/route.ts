// Reunião comercial: troca da apresentação pelo link temporário do conector do Claude (sem cookie; a rota confere o link).
import { usuarioDoMcp } from "@/lib/mcp/acesso";
import { rotaEnviarPorLink } from "@/lib/apresentacao/apresentacao";

export const dynamic = "force-dynamic";
export async function POST(req: Request) { return rotaEnviarPorLink(req, usuarioDoMcp); }
