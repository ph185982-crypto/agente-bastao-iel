// Reunião comercial: a página da apresentação, para o iframe isolado (só quem usa o Comercial).
import { currentSession } from "@/lib/auth";
import { rotaTela } from "@/lib/apresentacao/apresentacao";

export const dynamic = "force-dynamic";
export async function GET() { return rotaTela(await currentSession()); }
