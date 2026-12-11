// Marketing → Blog: o que o motor escreveu e espera aprovação, o que está no ar, os descartados, as fontes de notícia
// e a configuração do motor. Quem enxerga o Marketing lê; publicar, tirar do ar, fontes, configuração e escrever com IA
// são só do administrador (as ações conferem de novo em ./actions.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { contarPosts, listarPosts, type Post, type StatusPost } from "@/lib/blog/posts";
import { lerConfigBlog, listarFontes, pendenciasDoMotor, FONTES_SUGERIDAS, type ConfigBlog, type Fonte } from "@/lib/blog/motor";
import { minutosDeLeitura } from "@/lib/blog/markdown";
import { dataHoraSp, dataSp } from "@/lib/blog/publico";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import {
  adicionarFonteForm, buscarNoticiasForm, criarEmailDoPostForm, escreverComIaForm, fontesSugeridasForm, ligarFonteForm, mudarStatusForm, publicarForm,
  removerFonteForm, salvarConfigForm,
} from "./actions";
import "@/components/marketing/blog-emails.css";

export const metadata: Metadata = { title: "Blog — Marketing — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ABAS = [
  { id: "aprovar", rotulo: "Para aprovar" },
  { id: "publicados", rotulo: "Publicados" },
  { id: "descartados", rotulo: "Descartados" },
  { id: "fontes", rotulo: "Fontes" },
  { id: "config", rotulo: "Configuração" },
] as const;
type AbaId = (typeof ABAS)[number]["id"];
const STATUS_DA_ABA: Partial<Record<AbaId, StatusPost>> = { aprovar: "rascunho", publicados: "publicado", descartados: "descartado" };

export default async function Blog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  const sp = await searchParams;
  const aba: AbaId = ABAS.find((a) => a.id === sp.aba)?.id ?? "aprovar";
  const gestor = podeGerirMarketing(sess);
  const escreve = podeEscreverMarketing(sess);
  const pendencias = pendenciasDoMotor();

  let falta = false;
  let contagem: Record<StatusPost, number> = { rascunho: 0, publicado: 0, descartado: 0 };
  let posts: Post[] = [], fontes: Fonte[] = [], cfg: ConfigBlog | null = null;
  try {
    contagem = await contarPosts();
    const status = STATUS_DA_ABA[aba];
    if (status) posts = await listarPosts(status, 100);
    else if (aba === "fontes") fontes = await listarFontes();
    else cfg = await lerConfigBlog();
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    falta = true;
  }
  const numero: Partial<Record<AbaId, number>> = { aprovar: contagem.rascunho, publicados: contagem.publicado, descartados: contagem.descartado };

  return (
    <>
      <Flash sp={sp} />
      <PageHeader
        title="Blog"
        actions={!falta && escreve ? (
          <div className="btn-row">
            {gestor && <form action={escreverComIaForm}><Submit className="btn btn-orange">Escrever post com IA agora</Submit></form>}
            <Link className="btn" href="/marketing/blog/novo">Novo post em branco</Link>
          </div>
        ) : undefined}
      >
        <p className="muted" style={{ marginTop: 6 }}>
          O blog público da Avanteza. O motor lê as fontes de notícia, escreve um post e deixa aqui para aprovar. <Link href="/blog" target="_blank">Abrir o blog</Link>
        </p>
      </PageHeader>

      {falta ? (
        <div className="notice" role="status" style={{ marginTop: 14 }}><b>Falta atualizar o banco.</b> As tabelas do Blog (blog_*) ainda não foram criadas neste ambiente: aplique <code>db/schema.sql</code> (o deploy de produção aplica sozinho).</div>
      ) : (
        <>
          {pendencias.length > 0 && (
            <div className="notice" role="status" style={{ marginTop: 14 }}>
              <b>O motor ainda não escreve sozinho:</b> falta a variável {pendencias.join(" e ")} na Vercel. As fontes continuam sendo lidas e dá para escrever posts à mão.
            </div>
          )}
          <div className="grid kpis mkb-kpis" style={{ marginTop: 14 }}>
            <div className="kpi"><div className="label">Para aprovar</div><div className="value">{contagem.rascunho}</div></div>
            <div className="kpi"><div className="label">Publicados</div><div className="value">{contagem.publicado}</div></div>
          </div>

          <nav className="tabs" aria-label="Seções do Blog">
            {ABAS.map((a) => (
              <Link key={a.id} href={a.id === "aprovar" ? "/marketing/blog" : `/marketing/blog?aba=${a.id}`} aria-current={a.id === aba ? "page" : undefined}>
                {a.rotulo}{numero[a.id] ? ` (${numero[a.id]})` : ""}
              </Link>
            ))}
          </nav>

          {aba === "aprovar" && <ListaPosts posts={posts} vazio="Nada para aprovar. Quando o motor escrever um post, ele aparece aqui." render={(p) => (
            <>
              <Link className="btn btn-sm" href={`/marketing/blog/${p.id}`}>Revisar</Link>
              {gestor && <form action={publicarForm}><input type="hidden" name="id" value={p.id} /><Submit className="btn btn-sm" confirm={`Publicar “${p.titulo}” no blog agora?`}>Publicar</Submit></form>}
              {escreve && <form action={mudarStatusForm}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="para" value="descartar" /><Submit className="btn btn-sm btn-ghost" confirm="Descartar este rascunho? Ele fica em Descartados e dá para trazer de volta.">Descartar</Submit></form>}
            </>
          )} />}

          {aba === "publicados" && <ListaPosts posts={posts} vazio="Nenhum post no ar ainda." render={(p) => (
            <>
              <Link className="btn btn-sm" href={`/blog/${p.slug}`} target="_blank">Ver no blog</Link>
              <Link className="btn btn-sm btn-ghost" href={`/marketing/blog/${p.id}`}>{gestor ? "Editar" : "Abrir"}</Link>
              {escreve && <form action={criarEmailDoPostForm}><input type="hidden" name="id" value={p.id} /><Submit className="btn btn-sm btn-ghost">Criar e-mail deste post</Submit></form>}
              {gestor && <form action={mudarStatusForm}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="para" value="tirar" /><Submit className="btn btn-sm btn-danger" confirm={`Tirar “${p.titulo}” do ar? O endereço para de abrir e o post volta para Para aprovar.`}>Tirar do ar</Submit></form>}
            </>
          )} />}

          {aba === "descartados" && <ListaPosts posts={posts} vazio="Nenhum post descartado." render={(p) => (
            <>
              <Link className="btn btn-sm btn-ghost" href={`/marketing/blog/${p.id}`}>Abrir</Link>
              {escreve && <form action={mudarStatusForm}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="para" value="rascunho" /><Submit className="btn btn-sm">Voltar a rascunho</Submit></form>}
            </>
          )} />}

          {aba === "fontes" && <Fontes fontes={fontes} gestor={gestor} />}
          {aba === "config" && cfg && <Configuracao cfg={cfg} gestor={gestor} />}
        </>
      )}
    </>
  );
}

function ListaPosts({ posts, vazio, render }: { posts: Post[]; vazio: string; render: (p: Post) => React.ReactNode }) {
  if (posts.length === 0) return <div className="empty" role="status" style={{ marginTop: 12 }}>{vazio}</div>;
  return (
    <ul className="mkb-lista" aria-label="Posts">
      {posts.map((p) => (
        <li key={p.id} className="card mkb-post">
          <div className="mkb-post-topo">
            <h3>{p.titulo}</h3>
            <span className={`pill ${p.origem === "ia" ? "pill-sand" : "pill-outline"}`}>{p.origem === "ia" ? "Escrito com IA" : "Escrito à mão"}</span>
          </div>
          {p.resumo && <p className="mkb-resumo">{p.resumo}</p>}
          <p className="small muted mkb-meta">
            {p.publicadoEm ? `Publicado em ${dataSp(p.publicadoEm)}` : `Criado em ${dataHoraSp(p.criadoEm)}`} · {minutosDeLeitura(p.corpoMd)} min de leitura
            {p.aprovadoPor && p.publicadoEm ? ` · aprovado por ${p.aprovadoPor === "motor" ? "publicação automática" : p.aprovadoPor}` : ""}
          </p>
          {p.fontes.length > 0 && (
            <p className="small mkb-fontes-post">
              <span className="muted">Fontes: </span>
              {p.fontes.map((f, i) => (
                <span key={f.url}>{i > 0 ? " · " : ""}<a href={f.url} target="_blank" rel="noopener nofollow" title={f.titulo}>{f.nome || f.titulo}</a></span>
              ))}
            </p>
          )}
          <div className="btn-row mkb-acoes">{render(p)}</div>
        </li>
      ))}
    </ul>
  );
}

function Fontes({ fontes, gestor }: { fontes: Fonte[]; gestor: boolean }) {
  return (
    <section aria-label="Fontes de notícia">
      <div className="row" style={{ marginTop: 12, alignItems: "flex-start" }}>
        <p className="small muted" style={{ margin: 0, flex: "1 1 320px" }}>
          O motor lê só o título e um resumo curto de cada notícia destas fontes (feed RSS). O texto do post é escrito do zero e cita a fonte.
        </p>
        {gestor && (
          <div className="btn-row">
            <form action={buscarNoticiasForm}><Submit className="btn btn-sm">Buscar notícias agora</Submit></form>
            <form action={fontesSugeridasForm}><Submit className="btn btn-sm btn-ghost">Adicionar fontes sugeridas</Submit></form>
          </div>
        )}
      </div>

      {fontes.length === 0 ? (
        <div className="empty" role="status" style={{ marginTop: 12 }}>
          Nenhuma fonte cadastrada. {gestor ? `Use “Adicionar fontes sugeridas” para começar com ${FONTES_SUGERIDAS.length} fontes brasileiras de negócios.` : "Peça a um administrador para cadastrar."}
        </div>
      ) : (
        <ul className="mkb-lista" aria-label="Fontes">
          {fontes.map((f) => (
            <li key={f.id} className="card mkb-fonte">
              <div className="mkb-post-topo">
                <h3>{f.nome}</h3>
                <span className={`pill ${f.erro && f.ativo ? "pill-danger" : f.ativo ? "pill-ok" : "pill-outline"}`}>{!f.ativo ? "Desligada" : f.erro ? "Com falha" : "Ligada"}</span>
              </div>
              <p className="small muted mkb-url">{f.url}</p>
              <p className="small muted mkb-meta">
                Assunto: {f.tema} · {f.ultimaColeta ? `última leitura em ${dataHoraSp(f.ultimaColeta)}` : "ainda não lida"}
              </p>
              {f.erro && <p className="small mkb-erro">Falha na última leitura: {f.erro}</p>}
              {gestor && (
                <div className="btn-row mkb-acoes">
                  <form action={ligarFonteForm}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="ativo" value={f.ativo ? "0" : "1"} /><Submit className="btn btn-sm">{f.ativo ? "Desligar" : "Ligar"}</Submit></form>
                  <form action={removerFonteForm}><input type="hidden" name="id" value={f.id} /><Submit className="btn btn-sm btn-ghost" confirm={`Remover a fonte “${f.nome}”? As notícias já lidas dela também saem.`}>Remover</Submit></form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {gestor && (
        <form action={adicionarFonteForm} className="card mkb-form" style={{ marginTop: 14 }}>
          <h3>Adicionar fonte</h3>
          <div className="fgrid">
            <div className="field"><label htmlFor="fonte-nome">Nome</label><input id="fonte-nome" name="nome" required minLength={2} maxLength={80} placeholder="Ex.: Agência Sebrae" /></div>
            <div className="field"><label htmlFor="fonte-url">Endereço do feed (RSS)</label><input id="fonte-url" name="url" type="url" required maxLength={500} placeholder="https://…/feed/" /></div>
            <div className="field"><label htmlFor="fonte-tema">Assunto (opcional)</label><input id="fonte-tema" name="tema" maxLength={60} placeholder="Ex.: impostos" /></div>
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}><Submit className="btn btn-sm">Adicionar fonte</Submit></div>
        </form>
      )}
    </section>
  );
}

function Configuracao({ cfg, gestor }: { cfg: ConfigBlog; gestor: boolean }) {
  return (
    <form action={salvarConfigForm} className="card mkb-form" style={{ marginTop: 12 }}>
      <h3>Como o motor trabalha</h3>
      {!gestor && <p className="small muted">Só administradores alteram a configuração.</p>}
      <fieldset className="mkb-campos" disabled={!gestor}>
        <label className="check"><input type="checkbox" name="motor_ativo" defaultChecked={cfg.motorAtivo} /> Motor ligado (lê as fontes e escreve posts todos os dias)</label>
        <div className="field mkb-curto">
          <label htmlFor="cfg-posts">Posts por dia (0 a 5)</label>
          <input id="cfg-posts" name="posts_por_dia" type="number" min={0} max={5} step={1} defaultValue={cfg.postsPorDia} required />
        </div>
        <label className="check"><input type="checkbox" name="email_ao_publicar" defaultChecked={cfg.emailAoPublicar} /> Criar o e-mail ao publicar (fica em rascunho; nada é enviado sem você agendar)</label>
        <label className="check"><input type="checkbox" name="publicar_sozinho" defaultChecked={cfg.publicarSozinho} /> Publicar sem aprovação</label>
        <div className="notice danger" role="note">
          <b>Cuidado com “Publicar sem aprovação”.</b> Ligado, o texto da IA vai para o blog público sem ninguém ler antes. A IA pode errar um número, uma data ou o sentido de uma notícia, e o erro sai com o nome da Avanteza. O recomendado é deixar desligado e aprovar cada post.
        </div>
        <div className="field">
          <label htmlFor="cfg-linha">Linha editorial (para quem o blog escreve e sobre o quê)</label>
          <textarea id="cfg-linha" name="linha_editorial" rows={6} maxLength={2000} defaultValue={cfg.linhaEditorial} />
        </div>
      </fieldset>
      {gestor && <div className="btn-row" style={{ marginTop: 14 }}><Submit className="btn">Salvar configuração</Submit></div>}
    </form>
  );
}
