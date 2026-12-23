// Método → Importar aulas (só administrador): POST { aula, simular? }, um arquivo por requisição.
import { currentSession } from "@/lib/auth";
import { rotaImportar } from "@/lib/metodo/rotas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  return rotaImportar(await currentSession(), req);
}
