// Sitemap do blog: a lista e cada post publicado (até 1.000). Público. Falha do banco = só a lista.
import { blogUrl, type Post } from "@/lib/blog/posts";
import { lerPostsDoBlog } from "@/lib/blog/leitura";
import { montarSitemap, tentar } from "@/lib/blog/publico";

export const dynamic = "force-dynamic";

export async function GET() {
  const posts = await tentar(() => lerPostsDoBlog(1000), [] as Post[]);
  return new Response(montarSitemap(posts, blogUrl()), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=900" },
  });
}
