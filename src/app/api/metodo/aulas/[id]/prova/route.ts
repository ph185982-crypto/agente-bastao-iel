// Método: POST { acao: "iniciar" } abre a prova da própria pessoa.
import { currentSession } from "@/lib/auth";
import { rotaIniciarProva } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaIniciarProva(await currentSession(), req, id);
}
