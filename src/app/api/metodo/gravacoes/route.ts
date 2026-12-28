// Metodologia → Reuniões gravadas (só administrador): GET = gravadas na agenda de quem está logado; POST = criar ou alterar.
import { currentSession } from "@/lib/auth";
import { rotaGravadasNaAgenda, rotaSalvarGravacao } from "@/lib/metodo/gravacoes";

export const dynamic = "force-dynamic";

export async function GET(req: Request) { return rotaGravadasNaAgenda(await currentSession(), req); }
export async function POST(req: Request) { return rotaSalvarGravacao(await currentSession(), req); }
