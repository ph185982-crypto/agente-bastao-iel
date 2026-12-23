// Sitemap do blog: a lista e cada post publicado (até 1.000). Público. Falha do banco = só a lista.
import { postsPublicados, blogUrl, type Post } from "@/lib/blog/posts";
import { montarSitemap, tentar } from "@/lib/blog/publico";

export const dynamic = "force-dynamic";

export async function GET() {
  const posts: Post[] = [];
  for (let pagina = 0; pagina < 10; pagina++) {
    const lote = await tentar(() => postsPublicados(100, pagina * 100), [] as Post[]);
    posts.push(...lote);
    if (lote.length < 100) break;
  }
  return new Response(montarSitemap(posts, blogUrl()), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=900" },
  });
}
