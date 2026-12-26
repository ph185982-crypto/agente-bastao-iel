// Método: GET ?ids= devolve o slide atual e os vizinhos (quem vê a aula).
import { currentSession } from "@/lib/auth";
import { rotaSlides } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaSlides(await currentSession(), req, id);
}
