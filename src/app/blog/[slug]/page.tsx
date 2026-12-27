// Post do blog (público). O corpo é Markdown convertido por `markdownParaHtml`, que escapa tudo antes (HTML digitado
// vira texto). As fontes da notícia ficam em lista própria, com link que não passa reputação (nofollow).
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { urlDoPost, blogUrl } from "@/lib/blog/posts";
import { lerPostDoBlog } from "@/lib/blog/leitura";
import { markdownParaHtml, minutosDeLeitura } from "@/lib/blog/markdown";
import { dataPorExtenso, tentar } from "@/lib/blog/publico";
import { Inscricao } from "@/components/blog/Inscricao";

export const dynamic = "force-dynamic";

// A mesma leitura serve ao título da aba (generateMetadata) e à página. Falha do banco = post não encontrado.
const lerPost = cache((slug: string) => tentar(() => lerPostDoBlog(slug), null));

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const post = await lerPost(slug);
  if (!post) return { title: "Texto não encontrado", robots: { index: false } };
  const url = urlDoPost(post.slug);
  return {
    title: post.titulo,
    description: post.resumo || undefined,
    alternates: { canonical: url },
    openGraph: {
      type: "article", url, title: post.titulo, description: post.resumo || undefined, siteName: "Blog da Avanteza", locale: "pt_BR",
      publishedTime: post.publicadoEm ?? undefined, modifiedTime: post.atualizadoEm,
    },
    twitter: { card: "summary", title: post.titulo, description: post.resumo || undefined },
  };
}

export default async function PostDoBlog({ params }: { params: Params }) {
  const { slug } = await params;
  const post = await lerPost(slug);
  if (!post) notFound();
  const url = urlDoPost(post.slug);
  const dados = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.titulo,
    description: post.resumo || undefined,
    datePublished: post.publicadoEm ?? undefined,
    dateModified: post.atualizadoEm,
    inLanguage: "pt-BR",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
    author: { "@type": "Organization", name: "Avanteza", url: "https://avanteza.com.br" },
    publisher: { "@type": "Organization", name: "Avanteza", url: "https://avanteza.com.br" },
    isPartOf: { "@type": "Blog", name: "Blog da Avanteza", url: blogUrl() },
  };

  return (
    <>
      {/* "<" escapado: o texto do post não consegue fechar a tag <script>. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(dados).replace(/</g, "\\u003c") }} />
      <article className="blog-post">
        <Link className="blog-volta" href="/blog"><span aria-hidden="true">←</span> Todos os textos</Link>
        <h1>{post.titulo}</h1>
        {post.resumo && <p className="blog-lide">{post.resumo}</p>}
        <div className="blog-meta">
          {post.publicadoEm && <span><time dateTime={post.publicadoEm}>{dataPorExtenso(post.publicadoEm)}</time></span>}
          <span>{minutosDeLeitura(post.corpoMd)} min de leitura</span>
        </div>

        <div className="blog-corpo" dangerouslySetInnerHTML={{ __html: markdownParaHtml(post.corpoMd) }} />

        {post.fontes.length > 0 && (
          <aside className="card blog-fontes" aria-labelledby="fontes-t">
            <h2 id="fontes-t">Fontes</h2>
            <ul>
              {post.fontes.map((f) => (
                <li key={f.url}>
                  <a href={f.url} rel="noopener nofollow" target="_blank">{f.titulo || f.nome || f.url}</a>
                  {f.nome && f.titulo ? <span className="muted"> · {f.nome}</span> : null}
                </li>
              ))}
            </ul>
          </aside>
        )}
        {post.origem === "ia" && (
          <p className="blog-ia">
            {/* "motor" = publicado sozinho (chave ligada pelo dono): ninguém revisou, então o aviso não diz que revisou. */}
            {post.aprovadoPor && post.aprovadoPor !== "motor" ? "Texto escrito com apoio de IA e revisado pela equipe Avanteza." : "Texto escrito com apoio de IA, a partir das fontes acima."}
          </p>
        )}
      </article>

      <aside className="card blog-chamada" aria-labelledby="chamada-t">
        <div>
          <h2 id="chamada-t">Quer ajuda para pôr isso em prática?</h2>
          <p>A Avanteza cuida das vendas pela internet e do marketing da sua empresa, com plano e acompanhamento.</p>
        </div>
        <a className="btn" href="https://avanteza.com.br">Conhecer a Avanteza</a>
      </aside>

      <Inscricao titulo="Gostou? Receba os próximos por e-mail" />
    </>
  );
}
