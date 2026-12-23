// Marketing → Blog → editor do post (ou "novo"): título, resumo, corpo em Markdown com pré-visualização, fontes da
// notícia (somente leitura) e os botões Salvar, Publicar e Descartar. As permissões são conferidas de novo na ação.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { obterPost, type Post, type StatusPost } from "@/lib/blog/posts";
import { dataHoraSp } from "@/lib/blog/publico";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { EditorPost } from "@/components/marketing/EditorPost";
import "@/components/marketing/blog-emails.css";

export const metadata: Metadata = { title: "Post do blog — Marketing — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ROTULO: Record<StatusPost, { texto: string; pill: string }> = {
  rascunho: { texto: "Para aprovar", pill: "pill-sand" },
  publicado: { texto: "No ar", pill: "pill-ok" },
  descartado: { texto: "Descartado", pill: "pill-outline" },
};

export default async function EditorDoPost({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const novo = id === "novo";
  const gestor = podeGerirMarketing(sess);
  const escreve = podeEscreverMarketing(sess);
  if (novo && !escreve) redirect("/marketing/blog?erro=" + encodeURIComponent("Seu acesso ao Blog é só de leitura."));

  let post: Post | null = null;
  if (!novo) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
    try {
      post = await obterPost(id);
    } catch (e) {
      if (!faltaAtualizarBanco(e)) throw e;
      redirect("/marketing/blog");
    }
    if (!post) notFound();
  }
  const status = post?.status ?? "rascunho";
  const r = ROTULO[status];
  const voltar = status === "publicado" ? "/marketing/blog?aba=publicados" : status === "descartado" ? "/marketing/blog?aba=descartados" : "/marketing/blog";

  return (
    <>
      <Flash sp={sp} />
      <PageHeader
        eyebrow="Blog"
        title={novo ? "Novo post" : "Revisar post"}
        actions={<div className="btn-row">
          {post?.status === "publicado" && <Link className="btn btn-sm" href={`/blog/${post.slug}`} target="_blank">Ver no blog</Link>}
          <Link className="btn btn-sm btn-ghost" href={voltar}>Voltar para a lista</Link>
        </div>}
      >
        {post && (
          <p className="small muted mkb-meta" style={{ marginTop: 8 }}>
            <span className={`pill ${r.pill}`}>{r.texto}</span>{" "}
            <span className={`pill ${post.origem === "ia" ? "pill-sand" : "pill-outline"}`}>{post.origem === "ia" ? "Escrito com IA" : "Escrito à mão"}</span>{" "}
            Criado em {dataHoraSp(post.criadoEm)}{post.criadoPor && post.criadoPor !== "motor" ? ` por ${post.criadoPor}` : post.criadoPor === "motor" ? " pelo motor" : ""}
            {post.publicadoEm ? ` · publicado em ${dataHoraSp(post.publicadoEm)}` : ""}
          </p>
        )}
      </PageHeader>

      {post?.status === "descartado" && <div className="notice" role="status" style={{ marginTop: 12 }}>Este post está nos descartados. Para mexer nele, use “Voltar a rascunho” na lista.</div>}
      {post?.origem === "ia" && post.status === "rascunho" && (
        <div className="notice" role="note" style={{ marginTop: 12 }}>
          <b>Leia antes de publicar.</b> O texto foi escrito por IA a partir das manchetes abaixo. Confira números, datas e nomes nas fontes.
        </div>
      )}

      <EditorPost
        post={post ? { id: post.id, titulo: post.titulo, resumo: post.resumo, corpoMd: post.corpoMd } : null}
        podeSalvar={escreve && status !== "descartado" && (status !== "publicado" || gestor)}
        podePublicar={gestor && status === "rascunho"}
        podeDescartar={escreve && Boolean(post) && status === "rascunho"}
        noAr={status === "publicado"}
      />

      {post && (
        <section className="card mkb-form" style={{ marginTop: 14 }} aria-labelledby="fontes-do-post">
          <h3 id="fontes-do-post">Fontes da notícia</h3>
          {post.fontes.length === 0 ? (
            <p className="small muted" style={{ margin: "6px 0 0" }}>Este post não tem fontes ligadas (foi escrito à mão).</p>
          ) : (
            <ul className="mkb-fontes-lista">
              {post.fontes.map((f) => (
                <li key={f.url}>
                  <a href={f.url} target="_blank" rel="noopener nofollow">{f.titulo || f.url}</a>
                  {f.nome && <span className="muted"> · {f.nome}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="small muted" style={{ margin: "10px 0 0" }}>As fontes aparecem no fim do post, com link. Elas vêm das manchetes que o motor usou e não são editadas aqui.</p>
        </section>
      )}
    </>
  );
}
