// Reunião comercial: troca da apresentação pela tela (administrador).
import { currentSession } from "@/lib/auth";
import { rotaEnviar } from "@/lib/apresentacao/apresentacao";

export const dynamic = "force-dynamic";
export async function POST(req: Request) { return rotaEnviar(req, await currentSession()); }
