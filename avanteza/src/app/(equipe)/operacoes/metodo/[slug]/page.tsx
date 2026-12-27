// Operações → Metodologia → aula: os slides, para estudar ou apresentar. Vai para o navegador só o necessário
// (estilo, títulos e seções); os slides chegam aos poucos pela API. Prova e gabarito não saem do servidor.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { AulaSlides } from "@/components/operacoes/metodo/AulaSlides";
import { podeEstudarMetodo, podeVerMetodo } from "@/lib/metodo/acesso";
import { aulaVisivel, lerProgresso, type AulaVista, type Progresso } from "@/lib/metodo/aluno";
import { slideInicial } from "@/lib/metodo/quadro";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";
import "@/components/operacoes/metodo/metodo.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Aula — Metodologia — Avanteza" };

export default async function Aula({ params }: { params: Promise<{ slug: string }> }) {
  const sess = await requireUser();
  if (!podeVerMetodo(sess)) redirect("/operacoes/quadro");
  const { slug } = await params;
  let aula: AulaVista | null = null; let progresso: Progresso | null = null;
  try {
    aula = await aulaVisivel(sess, { slug });
    if (aula) progresso = await lerProgresso(sess, aula.id);
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    return <div className="op-tela"><div className="notice" role="status">{AVISO_BANCO}</div></div>;
  }
  if (!aula || !progresso) notFound();
  const ids = aula.slides.map((s) => s.id);
  const secoes = aula.secoes.map((s) => ({ titulo: s.titulo, inicio: ids.indexOf(s.primeiro_slide) })).filter((s) => s.inicio >= 0).sort((a, b) => a.inicio - b.inicio);
  return (
    <div className="op-tela">
      <AulaSlides
        id={aula.id} slug={aula.slug} numero={aula.numero} titulo={aula.titulo} css={aula.css} slides={aula.slides} secoes={secoes}
        inicial={slideInicial(ids, progresso.ultimo_slide, !!progresso.concluida_em)} concluida={!!progresso.concluida_em} podeMarcar={podeEstudarMetodo(sess)}
      />
    </div>
  );
}
