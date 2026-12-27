// Leitura pública do blog, com cache: visitas e robôs não acordam o banco. Publicar, editar ou tirar do ar limpa o
// cache na hora (limparBlog); fora isso ele se renova 1×/dia.
import { lerComCache, limparCache } from "@/lib/cache-dados";
import { postPublicado, postsPublicados, type Post } from "./posts";

const DIA = 24 * 60 * 60;

/** Endereços publicados, do mais novo ao mais antigo (até 1.000). Também barra slug inventado sem ir ao banco. */
async function slugs(): Promise<string[]> {
  return lerComCache(["blog-slugs"], "blog", DIA, async () => {
    const out: string[] = [];
    for (let p = 0; p < 10; p++) {
      const lote = await postsPublicados(100, p * 100);
      out.push(...lote.map((x) => x.slug));
      if (lote.length < 100) break;
    }
    return out;
  });
}

export async function lerPostDoBlog(slug: string): Promise<Post | null> {
  if (!(await slugs()).includes(slug)) return null;
  return lerComCache(["blog-post", slug], "blog", DIA, () => postPublicado(slug));
}

export async function lerPostsDoBlog(limite: number, pular = 0): Promise<Post[]> {
  const alvo = (await slugs()).slice(pular, pular + limite);
  const posts = await Promise.all(alvo.map((s) => lerPostDoBlog(s)));
  return posts.filter((p): p is Post => p !== null);
}

export const limparBlog = () => limparCache("blog");
