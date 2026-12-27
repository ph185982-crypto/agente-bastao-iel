// Fotos da equipe e logos (clientes, ferramentas). GET para a equipe; POST/DELETE para quem pode trocar. `ref` "eu" = a própria foto.
import { currentSession } from "@/lib/auth";
import { canAccess, type Session } from "@/lib/session";
import { idDoUsuario } from "@/lib/motor/repo";
import { apagarImagem, isTipoImagem, lerImagem, LIMITE_IMAGEM, podeTrocarImagem, salvarImagem, type TipoImagem } from "@/lib/imagens";

export const dynamic = "force-dynamic";
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

async function abrir(params: Promise<{ tipo: string; ref: string }>): Promise<{ erro: Response } | { sess: Session; tipo: TipoImagem; ref: string; euId: string | null }> {
  const sess = await currentSession();
  if (!sess) return { erro: json({ error: "não autorizado" }, 401) };
  if (!canAccess(sess) || sess.role === "client") return { erro: json({ error: "sem acesso" }, 403) };
  const p = await params;
  if (!isTipoImagem(p.tipo)) return { erro: json({ error: "não encontrada" }, 404) };
  const euId = p.tipo === "usuario" ? await idDoUsuario(sess.email) : null;
  return { sess, tipo: p.tipo, ref: p.tipo === "usuario" && p.ref === "eu" ? euId ?? "" : p.ref, euId };
}
function origemErrada(req: Request): boolean {
  const o = req.headers.get("origin");
  if (!o) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  try { return new URL(o).host !== host; } catch { return true; }
}

export async function GET(req: Request, { params }: { params: Promise<{ tipo: string; ref: string }> }) {
  const a = await abrir(params);
  if ("erro" in a) return a.erro;
  const img = await lerImagem(a.tipo, a.ref).catch(() => null);
  if (!img) return new Response(null, { status: 404, headers: { "cache-control": "private, max-age=60" } });
  const versionada = new URL(req.url).searchParams.get("v") === img.versao;
  return new Response(new Uint8Array(img.bytes), {
    headers: {
      "content-type": img.mime, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'",
      "cache-control": versionada ? "private, max-age=31536000, immutable" : "private, max-age=300",
    },
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ tipo: string; ref: string }> }) {
  const a = await abrir(params);
  if ("erro" in a) return a.erro;
  if (origemErrada(req) || !podeTrocarImagem(a.sess, a.tipo, a.ref, a.euId)) return json({ error: "sem acesso" }, 403);
  if (Number(req.headers.get("content-length") ?? 0) > LIMITE_IMAGEM) return json({ error: "Imagem grande demais (máximo 600 KB)." }, 413);
  try { return json({ ok: true, v: await salvarImagem(a.sess.email, a.tipo, a.ref, new Uint8Array(await req.arrayBuffer())) }); }
  catch (e) { return json({ error: e instanceof Error ? e.message : "Não foi possível." }, 400); }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ tipo: string; ref: string }> }) {
  const a = await abrir(params);
  if ("erro" in a) return a.erro;
  if (origemErrada(req) || !podeTrocarImagem(a.sess, a.tipo, a.ref, a.euId)) return json({ error: "sem acesso" }, 403);
  try { await apagarImagem(a.sess.email, a.tipo, a.ref); return json({ ok: true }); }
  catch (e) { return json({ error: e instanceof Error ? e.message : "Não foi possível." }, 400); }
}
