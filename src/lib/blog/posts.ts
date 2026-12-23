// Posts do blog: leitura pública (só publicados) e gestão pela equipe (rascunho → publicado | descartado).
import { rawQuery } from "@/lib/db/client";
import { appUrl, envOptional } from "@/lib/env";

export type StatusPost = "rascunho" | "publicado" | "descartado";

export interface FontePost {
  nome: string;
  titulo: string;
  url: string;
}

export interface Post {
  id: string;
  slug: string;
  titulo: string;
  resumo: string;
  corpoMd: string;
  tema: string;
  fontes: FontePost[];
  status: StatusPost;
  origem: "ia" | "manual";
  modelo: string | null;
  criadoPor: string | null;
  aprovadoPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
  publicadoEm: string | null;
}

interface Linha {
  id: string; slug: string; titulo: string; resumo: string; corpo_md: string; tema: string; fontes: unknown; status: StatusPost;
  origem: "ia" | "manual"; modelo: string | null; criado_por: string | null; aprovado_por: string | null;
  criado_em: string | Date; atualizado_em: string | Date; publicado_em: string | Date | null;
}

const iso = (v: string | Date | null) => (v == null ? null : new Date(v).toISOString());
const COLS = "id, slug, titulo, resumo, corpo_md, tema, fontes, status, origem, modelo, criado_por, aprovado_por, criado_em, atualizado_em, publicado_em";

function fontesDe(v: unknown): FontePost[] {
  const arr = typeof v === "string" ? JSON.parse(v) : v;
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === "object")
    .map((f) => ({ nome: String(f.nome ?? ""), titulo: String(f.titulo ?? ""), url: String(f.url ?? "") }))
    .filter((f) => /^https:\/\//.test(f.url));
}

function paraPost(l: Linha): Post {
  return {
    id: l.id, slug: l.slug, titulo: l.titulo, resumo: l.resumo, corpoMd: l.corpo_md, tema: l.tema, fontes: fontesDe(l.fontes), status: l.status,
    origem: l.origem, modelo: l.modelo, criadoPor: l.criado_por, aprovadoPor: l.aprovado_por,
    criadoEm: iso(l.criado_em)!, atualizadoEm: iso(l.atualizado_em)!, publicadoEm: iso(l.publicado_em),
  };
}

/** Endereço público do blog. `BLOG_URL` troca para o domínio do site (ex.: https://avanteza.com.br/blog) quando a reescrita existir. */
/** Endereço público do blog. Em produção é o do site (avanteza.com.br/blog, que repassa para cá), para o Google contar
 *  os posts a favor do site; nas prévias e nos testes, o da própria Central. `BLOG_URL` vale acima de tudo. */
export const BLOG_URL_SITE = "https://avanteza.com.br/blog";
export function blogUrl(env: NodeJS.ProcessEnv = process.env): string {
  const padrao = env.VERCEL_ENV === "production" ? BLOG_URL_SITE : `${appUrl()}/blog`;
  return (envOptional("BLOG_URL") ?? padrao).replace(/\/$/, "");
}
export function urlDoPost(slug: string): string {
  return `${blogUrl()}/${slug}`;
}

export function slugDe(titulo: string): string {
  const s = titulo
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 70).replace(/-+$/g, "");
  return s || "post";
}

async function slugLivre(base: string, ignorarId?: string): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const r = await rawQuery<{ id: string }>("select id from avanteza.blog_posts where slug = $1", [slug]);
    if (!r.length || r[0].id === ignorarId) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export interface NovoPost {
  titulo: string;
  resumo: string;
  corpoMd: string;
  tema?: string;
  fontes?: FontePost[];
  origem?: "ia" | "manual";
  modelo?: string | null;
  criadoPor?: string | null;
}

export function validarPost(p: { titulo: string; resumo: string; corpoMd: string }): string | null {
  if (p.titulo.trim().length < 8) return "O título precisa de pelo menos 8 letras.";
  if (p.titulo.length > 160) return "O título passou de 160 letras.";
  if (p.resumo.length > 400) return "O resumo passou de 400 letras.";
  if (p.corpoMd.trim().length < 200) return "O texto está curto demais (mínimo de 200 letras).";
  if (p.corpoMd.length > 40_000) return "O texto passou de 40 mil letras.";
  return null;
}

export async function criarPost(p: NovoPost): Promise<Post> {
  const erro = validarPost(p);
  if (erro) throw new Error(erro);
  const slug = await slugLivre(slugDe(p.titulo));
  const [l] = await rawQuery<Linha>(
    `insert into avanteza.blog_posts (slug, titulo, resumo, corpo_md, tema, fontes, origem, modelo, criado_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning ${COLS}`,
    [slug, p.titulo.trim(), p.resumo.trim(), p.corpoMd.trim(), p.tema ?? "negocios", JSON.stringify(p.fontes ?? []), p.origem ?? "manual", p.modelo ?? null, p.criadoPor ?? null],
  );
  return paraPost(l);
}

export async function editarPost(id: string, p: { titulo: string; resumo: string; corpoMd: string }): Promise<Post | null> {
  const erro = validarPost(p);
  if (erro) throw new Error(erro);
  // O slug só muda enquanto é rascunho (depois de publicado o endereço não pode quebrar).
  const [atual] = await rawQuery<{ status: StatusPost; slug: string }>("select status, slug from avanteza.blog_posts where id = $1", [id]);
  if (!atual) return null;
  const slug = atual.status === "rascunho" ? await slugLivre(slugDe(p.titulo), id) : atual.slug;
  const [l] = await rawQuery<Linha>(
    `update avanteza.blog_posts set titulo = $2, resumo = $3, corpo_md = $4, slug = $5, atualizado_em = now() where id = $1 returning ${COLS}`,
    [id, p.titulo.trim(), p.resumo.trim(), p.corpoMd.trim(), slug],
  );
  return l ? paraPost(l) : null;
}

export async function publicarPost(id: string, por: string): Promise<Post | null> {
  const [l] = await rawQuery<Linha>(
    `update avanteza.blog_posts set status = 'publicado', aprovado_por = $2, publicado_em = coalesce(publicado_em, now()), atualizado_em = now()
     where id = $1 and status in ('rascunho','publicado') returning ${COLS}`,
    [id, por],
  );
  return l ? paraPost(l) : null;
}

/** Descartar (rascunho) ou tirar do ar (publicado). Nada é apagado: dá para voltar a rascunho. */
export async function mudarStatusPost(id: string, status: "rascunho" | "descartado"): Promise<Post | null> {
  const [l] = await rawQuery<Linha>(`update avanteza.blog_posts set status = $2, atualizado_em = now() where id = $1 returning ${COLS}`, [id, status]);
  return l ? paraPost(l) : null;
}

export async function obterPost(id: string): Promise<Post | null> {
  const r = await rawQuery<Linha>(`select ${COLS} from avanteza.blog_posts where id = $1`, [id]);
  return r[0] ? paraPost(r[0]) : null;
}

export async function listarPosts(status: StatusPost, limite = 50): Promise<Post[]> {
  const ordem = status === "publicado" ? "publicado_em desc nulls last" : "criado_em desc";
  const r = await rawQuery<Linha>(`select ${COLS} from avanteza.blog_posts where status = $1 order by ${ordem} limit $2`, [status, Math.min(Math.max(limite, 1), 200)]);
  return r.map(paraPost);
}

export async function contarPosts(): Promise<Record<StatusPost, number>> {
  const r = await rawQuery<{ status: StatusPost; n: number }>("select status, count(*)::int n from avanteza.blog_posts group by status");
  const out: Record<StatusPost, number> = { rascunho: 0, publicado: 0, descartado: 0 };
  for (const l of r) out[l.status] = l.n;
  return out;
}

// ─── Leitura pública (só publicados) ─────────────────────────────────────────

export async function postsPublicados(limite = 30, pular = 0): Promise<Post[]> {
  const r = await rawQuery<Linha>(
    `select ${COLS} from avanteza.blog_posts where status = 'publicado' order by publicado_em desc limit $1 offset $2`,
    [Math.min(Math.max(limite, 1), 100), Math.max(pular, 0)],
  );
  return r.map(paraPost);
}

export async function postPublicado(slug: string): Promise<Post | null> {
  if (!/^[a-z0-9-]{1,90}$/.test(slug)) return null;
  const r = await rawQuery<Linha>(`select ${COLS} from avanteza.blog_posts where slug = $1 and status = 'publicado'`, [slug]);
  return r[0] ? paraPost(r[0]) : null;
}
