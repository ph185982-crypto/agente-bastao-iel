// Blog público da Avanteza (sem login; o middleware libera /blog/*). Casca própria, sem o menu da equipe: marca que
// leva ao site, link do Blog, botão de tema e rodapé. As páginas leem o banco com `tentar()` (src/lib/blog/publico.ts):
// se as tabelas ainda não existirem, aparece o estado vazio em vez de erro.
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { blogUrl } from "@/lib/blog/posts";
import "./blog.css";

const SITE = "https://avanteza.com.br";

export function generateMetadata(): Metadata {
  const base = blogUrl();
  return {
    title: { default: "Blog da Avanteza", template: "%s · Blog da Avanteza" },
    description: "Notícias para quem tem empresa, explicadas de forma simples: gestão, vendas, marketing, finanças e vender pela internet.",
    // O resto da Central não aparece no Google; o blog aparece.
    robots: { index: true, follow: true },
    alternates: { canonical: base, types: { "application/rss+xml": `${base}/rss.xml` } },
    openGraph: { type: "website", siteName: "Blog da Avanteza", locale: "pt_BR", url: base, title: "Blog da Avanteza" },
  };
}

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="blog">
      <header className="blog-topo">
        <div className="blog-coluna">
          <a className="blog-marca" href={SITE} aria-label="Avanteza: ir para o site"><Logo /></a>
          <nav className="blog-nav" aria-label="Blog">
            <Link href="/blog">Blog</Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main className="blog-main blog-coluna">{children}</main>
      <footer className="blog-rodape">
        <div className="blog-coluna">
          <span>© {new Date().getFullYear()} Avanteza · Consultoria e Estratégia</span>
          <nav aria-label="Rodapé">
            <a href={SITE}>Site da Avanteza</a>
            <Link href="/blog">Blog</Link>
            <a href="/blog/rss.xml">RSS</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
