// Método: importação pelo link temporário do conector do Claude (ver src/lib/metodo/link.ts). Sem cookie de sessão:
// o miolo confere o link e, no cadastro, que o e-mail ainda é administrador ativo.
import { usuarioDoMcp } from "@/lib/mcp/acesso";
import { rotaImportarPorLink } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  return rotaImportarPorLink(req, usuarioDoMcp);
}
