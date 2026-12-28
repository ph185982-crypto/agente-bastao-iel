// Metodologia → Reuniões gravadas: tira da lista (o arquivo continua no Google Drive). Só administrador.
import { currentSession } from "@/lib/auth";
import { rotaTirarGravacao } from "@/lib/metodo/gravacoes";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return rotaTirarGravacao(await currentSession(), req, (await params).id);
}
