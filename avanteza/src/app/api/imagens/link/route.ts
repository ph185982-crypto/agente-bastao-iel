// Envio de foto ou logo pelo link temporário do conector do Claude (só administrador; 30 min). Sem cookie: confere a
// assinatura e, no cadastro, que o e-mail ainda é administrador ativo. Só grava imagem; não lê nada.
import { usuarioDoMcp } from "@/lib/mcp/acesso";
import { receberImagemPorLink } from "@/lib/imagens-link";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return receberImagemPorLink(req, usuarioDoMcp);
}
