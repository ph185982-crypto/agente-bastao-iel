// RSS 2.0 do blog: os 30 posts publicados mais recentes. Público. Falha do banco = feed vazio (nunca erro 500).
import { blogUrl } from "@/lib/blog/posts";
import { lerPostsDoBlog } from "@/lib/blog/leitura";
import { montarRss, tentar } from "@/lib/blog/publico";

export const dynamic = "force-dynamic";

export async function GET() {
  const posts = await tentar(() => lerPostsDoBlog(30), []);
  return new Response(montarRss(posts, blogUrl()), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=900" },
  });
}
