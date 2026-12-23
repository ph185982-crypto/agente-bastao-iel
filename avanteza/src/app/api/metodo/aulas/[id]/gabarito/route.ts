// Método: GET do gabarito, só administrador.
import { currentSession } from "@/lib/auth";
import { rotaGabarito } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return rotaGabarito(await currentSession(), req, id);
}
