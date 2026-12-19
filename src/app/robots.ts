// robots.txt da Central: só o blog é público; o resto é o sistema interno (pede login) e fica fora do Google.
// O endereço oficial do blog é avanteza.com.br/blog (o site repassa para cá); o sitemap aponta para lá.
import type { MetadataRoute } from "next";
import { BLOG_URL_SITE } from "@/lib/blog/posts";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/blog", "/_next/static/"], disallow: "/" }],
    sitemap: `${BLOG_URL_SITE}/sitemap.xml`,
  };
}
