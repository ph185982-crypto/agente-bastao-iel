// Método: POST grava o progresso da própria pessoa (e-mail da sessão).
import { currentSession } from "@/lib/auth";
import { rotaProgresso } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaProgresso(await currentSession(), req, id);
}
