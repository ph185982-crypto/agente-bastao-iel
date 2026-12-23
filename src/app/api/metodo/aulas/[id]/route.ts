// Método: PATCH { publicada } libera a aula para a equipe ou recolhe (só administrador).
import { currentSession } from "@/lib/auth";
import { rotaPublicar } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaPublicar(await currentSession(), req, id);
}
