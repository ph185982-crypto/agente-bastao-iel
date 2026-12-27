// Método: POST salvar ou enviar a prova (só a dona da prova).
import { currentSession } from "@/lib/auth";
import { rotaProva } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaProva(await currentSession(), req, id);
}
