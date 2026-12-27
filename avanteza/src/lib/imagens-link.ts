// Recebe foto ou logo enviada pelo link temporário do conector do Claude: corpo = os bytes da imagem;
// ?tipo=usuario|cliente|ferramenta&ref=<id>. O link (30 min) só serve para isto e só de administrador ativo.
import { LIMITE_IMAGEM, isTipoImagem, salvarImagem } from "./imagens";
import { conferirLinkImportacao, PROPOSITO_IMAGEM } from "./metodo/link";
import type { Session } from "./session";

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

export async function receberImagemPorLink(req: Request, quem: (email: string) => Promise<Session | null>): Promise<Response> {
  const bearer = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  const email = conferirLinkImportacao(bearer, undefined, undefined, PROPOSITO_IMAGEM);
  if (!email) return json({ error: "Link inválido ou vencido. Peça um novo ao conector." }, 401);
  const sess = await quem(email).catch(() => null);
  if (!sess || sess.role !== "admin") return json({ error: "Só o administrador pode enviar imagens." }, 403);
  const q = new URL(req.url).searchParams;
  const tipo = q.get("tipo"), ref = q.get("ref") ?? "";
  if (!isTipoImagem(tipo)) return json({ error: "Informe o tipo: usuario, cliente ou ferramenta." }, 400);
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE_IMAGEM) return json({ error: "Imagem grande demais (máximo 600 KB)." }, 413);
  try { return json({ ok: true, v: await salvarImagem(sess.email, tipo, ref, new Uint8Array(await req.arrayBuffer())) }); }
  catch (e) { return json({ error: e instanceof Error ? e.message : "Não foi possível." }, 400); }
}
