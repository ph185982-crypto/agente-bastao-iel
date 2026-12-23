// Ajudantes das rotas /api/operacoes/* (quadro e cofre de acessos): sessão de quem trabalha nas entregas e mesma origem.
import { currentSession } from "@/lib/auth";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import type { Session } from "@/lib/session";

export const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

/** Sessão de administrador, membro ou operador. Revisor (só leitura) e cliente ficam de fora. */
export async function sessaoDeTrabalho(req: Request, { escrita }: { escrita: boolean }): Promise<{ sess: Session } | { erro: Response }> {
  const sess = await currentSession();
  if (!sess) return { erro: json({ error: "não autorizado" }, 401) };
  if (!podeTrabalharMotor(sess)) return { erro: json({ error: "sem acesso" }, 403) };
  if (escrita) {
    const origem = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
    if (origem && new URL(origem).host !== host) return { erro: json({ error: "origem recusada" }, 403) };
  }
  return { sess };
}

export const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível.");
