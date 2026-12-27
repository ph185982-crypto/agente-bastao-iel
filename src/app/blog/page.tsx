// Blog público: lista dos posts publicados (mais novos primeiro), paginação simples por ?p= e o formulário de inscrição.
// Sem posts, ou com o banco ainda sem as tabelas, mostra "Em breve" (nunca erro 500).
import type { Metadata } from "next";
import Link from "next/link";
import { blogUrl, type Post } from "@/lib/blog/posts";
import { lerPostsDoBlog } from "@/lib/blog/leitura";
import { minutosDeLeitura } from "@/lib/blog/markdown";
import { dataPorExtenso, tentar } from "@/lib/blog/publico";
import { Inscricao } from "@/components/blog/Inscricao";

export const dynamic = "force-dynamic";

const POR_PAGINA = 10;
type SP = Promise<Record<string, string | string[] | undefined>>;

function paginaDe(v: string | string[] | undefined): number {
  const n = Number(typeof v === "string" ? v : "1");
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
}

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const p = paginaDe((await searchParams).p);
  const base = blogUrl();
  return {
    title: p > 1 ? `Página ${p}` : { absolute: "Blog da Avanteza" },
    alternates: { canonical: p > 1 ? `${base}?p=${p}` : base, types: { "application/rss+xml": `${base}/rss.xml` } },
  };
}

export default async function Blog({ searchParams }: { searchParams: SP }) {
  const pagina = paginaDe((await searchParams).p);
  // Um a mais que a página: se vier, existe página seguinte.
  const lidos = await tentar<Post[]>(() => lerPostsDoBlog(POR_PAGINA + 1, (pagina - 1) * POR_PAGINA), []);
  const posts = lidos.slice(0, POR_PAGINA);
  const temMais = lidos.length > POR_PAGINA;

  return (
    <>
      <div className="blog-abre">
        <div className="eyebrow">Blog da Avanteza</div>
        <h1>Notícias para quem tem empresa, explicadas de forma simples</h1>
        <p>Gestão, vendas, marketing, finanças e vender pela internet. Cada texto termina com o que você pode fazer na prática.</p>
      </div>

      {pagina === 1 && <Inscricao />}

      {posts.length === 0 ? (
        <div className="empty blog-vazio" role="status">
          {pagina === 1 ? (
            <>
              <h2>Em breve</h2>
              <p>Os primeiros textos estão a caminho. Deixe seu e-mail acima para receber quando saírem.</p>
            </>
          ) : (
            <>
              <h2>Não há mais textos por aqui</h2>
              <p><Link href="/blog">Voltar para os mais recentes</Link></p>
            </>
          )}
        </div>
      ) : (
        <ol className="blog-lista" aria-label="Textos publicados">
          {posts.map((p) => (
            <li key={p.id}>
              <article className="card blog-item">
                <h2><Link href={`/blog/${p.slug}`}>{p.titulo}</Link></h2>
                {p.resumo && <p>{p.resumo}</p>}
                <div className="blog-meta">
                  {p.publicadoEm && <span><time dateTime={p.publicadoEm}>{dataPorExtenso(p.publicadoEm)}</time></span>}
                  <span>{minutosDeLeitura(p.corpoMd)} min de leitura</span>
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {(pagina > 1 || temMais) && posts.length > 0 && (
        <nav className="blog-paginas" aria-label="Páginas">
          {pagina > 1 ? <Link className="btn btn-ghost" href={pagina === 2 ? "/blog" : `/blog?p=${pagina - 1}`} rel="prev">← Mais recentes</Link> : <span />}
          {temMais && <Link className="btn btn-ghost" href={`/blog?p=${pagina + 1}`} rel="next">Mais antigos →</Link>}
        </nav>
      )}

      {pagina > 1 && <Inscricao />}
    </>
  );
}
