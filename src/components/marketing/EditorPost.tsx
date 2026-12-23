"use client";
// Editor do post do blog: título, resumo e corpo em Markdown, com a pré-visualização ao lado (ou abaixo, em tela
// estreita) usando o MESMO conversor do blog público (`markdownParaHtml`, que escapa tudo). Os erros de validação voltam
// da ação para esta tela sem perder o que foi digitado.
import { useActionState, useMemo, useState } from "react";
import { markdownParaHtml, minutosDeLeitura } from "@/lib/blog/markdown";
import { salvarPostAcao, type EstadoEditor } from "@/app/(equipe)/marketing/blog/actions";

export interface PostDoEditor {
  id: string;
  titulo: string;
  resumo: string;
  corpoMd: string;
}

export function EditorPost({ post, podeSalvar, podePublicar, podeDescartar, noAr }: {
  post: PostDoEditor | null;
  podeSalvar: boolean;
  podePublicar: boolean;
  podeDescartar: boolean;
  /** Post publicado: salvar muda o blog na hora. */
  noAr: boolean;
}) {
  const [estado, acao, pendente] = useActionState<EstadoEditor, FormData>(salvarPostAcao, null);
  const [titulo, setTitulo] = useState(post?.titulo ?? "");
  const [resumo, setResumo] = useState(post?.resumo ?? "");
  const [corpo, setCorpo] = useState(post?.corpoMd ?? "");
  const html = useMemo(() => markdownParaHtml(corpo), [corpo]);
  const minutos = useMemo(() => minutosDeLeitura(corpo), [corpo]);
  const confirmar = (pergunta: string) => (e: React.MouseEvent<HTMLButtonElement>) => { if (!window.confirm(pergunta)) e.preventDefault(); };

  return (
    <div className="mkb-editor">
      <form action={acao} className="card mkb-form mkb-editor-form">
        {/* O campo NÃO pode se chamar "id": um campo com esse nome esconde o `form.id` e o React deixa de mandar o
            botão clicado (`intencao`), ou seja, "Publicar" e "Descartar" virariam "Salvar". */}
        <input type="hidden" name="post_id" value={post?.id ?? ""} />
        <fieldset className="mkb-campos" disabled={!podeSalvar}>
          <div className="field">
            <label htmlFor="post-titulo">Título <span className="mkb-conta">{titulo.length}/160</span></label>
            <input id="post-titulo" name="titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} required placeholder="Claro e sem exagero, até 80 letras de preferência" />
          </div>
          <div className="field">
            <label htmlFor="post-resumo">Resumo <span className="mkb-conta">{resumo.length}/400</span></label>
            <textarea id="post-resumo" name="resumo" value={resumo} onChange={(e) => setResumo(e.target.value)} maxLength={400} rows={3} placeholder="1 a 2 frases. Aparece na lista do blog, no Google e no e-mail." />
          </div>
          <div className="field">
            <label htmlFor="post-corpo">Texto <span className="mkb-conta">{corpo.trim().length} letras · {minutos} min de leitura</span></label>
            <textarea id="post-corpo" name="corpo_md" className="mkb-corpo" value={corpo} onChange={(e) => setCorpo(e.target.value)} rows={22} required spellCheck />
            <p className="small muted mkb-dica">
              Formatação: <code>## Título de seção</code>, <code>**negrito**</code>, <code>*itálico*</code>, listas com <code>-</code> ou <code>1.</code>, citação com <code>&gt;</code> e link assim: <code>[texto](https://endereço)</code>.
            </p>
          </div>
        </fieldset>

        {estado?.erro && <div className="notice danger" role="alert">{estado.erro}</div>}
        {estado?.ok && !pendente && <div className="notice ok" role="status">{estado.ok}</div>}

        {podeSalvar ? (
          <div className="btn-row mkb-acoes">
            <button className={`btn${podePublicar ? "" : " btn-orange"}`} name="intencao" value="salvar" disabled={pendente}>{pendente ? "Aguarde…" : noAr ? "Salvar no blog" : "Salvar rascunho"}</button>
            {podePublicar && <button className="btn btn-orange" name="intencao" value="publicar" disabled={pendente} onClick={confirmar("Publicar este post no blog agora?")}>Publicar</button>}
            {podeDescartar && <button className="btn btn-ghost" name="intencao" value="descartar" disabled={pendente} formNoValidate onClick={confirmar("Descartar este rascunho? Ele fica em Descartados e dá para trazer de volta.")}>Descartar</button>}
          </div>
        ) : (
          <p className="small muted">Somente leitura: você não pode alterar este post.</p>
        )}
        {noAr && podeSalvar && <p className="small muted">Este post está no ar: ao salvar, a mudança aparece na hora no blog. O endereço não muda.</p>}
      </form>

      <section className="card mkb-previa" aria-label="Pré-visualização">
        <div className="eyebrow">Como vai ficar no blog</div>
        <h2 className="mkb-previa-titulo">{titulo.trim() || "Título do post"}</h2>
        {resumo.trim() && <p className="mkb-previa-lide">{resumo}</p>}
        {corpo.trim()
          ? <div className="mkb-previa-corpo" dangerouslySetInnerHTML={{ __html: html }} />
          : <p className="muted">O texto aparece aqui enquanto você escreve.</p>}
      </section>
    </div>
  );
}
