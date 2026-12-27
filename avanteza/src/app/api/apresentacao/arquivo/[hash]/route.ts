// Reunião comercial: foto, vídeo ou fonte da apresentação pelo SHA-256 (o iframe isolado não manda o cookie da sessão).
import { rotaArquivo } from "@/lib/apresentacao/apresentacao";

export const dynamic = "force-dynamic";
export async function GET(req: Request, { params }: { params: Promise<{ hash: string }> }) { return rotaArquivo(req, (await params).hash); }
