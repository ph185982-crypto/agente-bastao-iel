// Método: o miolo das rotas /api/metodo/*. Recebe a sessão já lida (a rota só busca o cookie), para que os
// testes confiram as permissões sem servidor. Toda escrita confere a mesma origem.
import type { Session } from "@/lib/session";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { podeAdministrarMetodo } from "./acesso";
import { importarAula, publicarAula, simularImportacao } from "./aulas";
import { conferirLinkImportacao } from "./link";

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível.");

/** Maior arquivo aceito por requisição (a Vercel corta em 4,5 MB). */
export const LIMITE_BYTES = 4_400_000;

function mesmaOrigem(req: Request): boolean {
  const origem = req.headers.get("origin");
  if (!origem) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  try { return new URL(origem).host === host; } catch { return false; }
}

function soAdmin(sess: Session | null, req: Request): Response | null {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeAdministrarMetodo(sess)) return json({ error: "Só o administrador pode fazer isto." }, 403);
  if (!mesmaOrigem(req)) return json({ error: "origem recusada" }, 403);
  return null;
}

function erroDeBanco(e: unknown): Response {
  if (faltaAtualizarBanco(e)) return json({ error: AVISO_BANCO }, 503);
  return json({ error: msg(e) }, 400);
}

/** POST { aula, simular? }: uma aula por requisição. simular = só valida e mostra o resumo. */
export async function rotaImportar(sess: Session | null, req: Request): Promise<Response> {
  const negado = soAdmin(sess, req);
  if (negado) return negado;
  const tam = Number(req.headers.get("content-length") ?? 0);
  if (tam > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  const corpo = (await req.json().catch(() => null)) as { aula?: unknown; simular?: boolean } | null;
  if (!corpo || typeof corpo !== "object" || !corpo.aula) return json({ error: "Envie o conteúdo do arquivo da aula." }, 400);
  try {
    if (corpo.simular) {
      const r = await simularImportacao(corpo.aula);
      return r.ok ? json({ ok: true, resumo: r.resumo }) : json({ ok: false, erros: r.erros }, 422);
    }
    return json({ ok: true, aula: await importarAula(sess!.email, corpo.aula) });
  } catch (e) {
    return erroDeBanco(e);
  }
}

/** PATCH { publicada }: liberar para a equipe ou recolher. */
export async function rotaPublicar(sess: Session | null, req: Request, id: string): Promise<Response> {
  const negado = soAdmin(sess, req);
  if (negado) return negado;
  const corpo = (await req.json().catch(() => null)) as { publicada?: unknown } | null;
  if (typeof corpo?.publicada !== "boolean") return json({ error: "Informe se a aula fica liberada." }, 400);
  try {
    const a = await publicarAula(sess!.email, id, corpo.publicada);
    return a ? json({ ok: true, aula: a }) : json({ error: "Aula não encontrada." }, 404);
  } catch (e) {
    return erroDeBanco(e);
  }
}

/** POST do arquivo da aula (o JSON cru, como está no arquivo) com "Authorization: Bearer <link do conector>".
 *  ?simular=1 só valida. Sem cookie: quem autoriza é o link (30 min) + o cadastro de administrador ativo, conferido agora. */
export async function rotaImportarPorLink(req: Request, quem: (email: string) => Promise<Session | null>): Promise<Response> {
  const bearer = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  const email = conferirLinkImportacao(bearer);
  if (!email) return json({ error: "Link de importação inválido ou vencido. Peça um novo ao conector." }, 401);
  const sess = await quem(email).catch(() => null);
  if (!sess || !podeAdministrarMetodo(sess)) return json({ error: "Só o administrador pode importar aulas." }, 403);
  const tam = Number(req.headers.get("content-length") ?? 0);
  if (tam > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  const texto = await req.text().catch(() => "");
  if (texto.length > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  let aula: unknown;
  try { aula = JSON.parse(texto); } catch { return json({ error: "O arquivo não é um JSON válido." }, 400); }
  try {
    if (new URL(req.url).searchParams.get("simular") === "1") {
      const r = await simularImportacao(aula);
      return r.ok ? json({ ok: true, resumo: r.resumo }) : json({ ok: false, erros: r.erros }, 422);
    }
    return json({ ok: true, aula: await importarAula(sess.email, aula) });
  } catch (e) {
    return erroDeBanco(e);
  }
}
