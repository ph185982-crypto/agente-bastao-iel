// Marketing → E-mails: as campanhas (newsletter) e a lista de inscritos. Só recebe quem se inscreveu no blog e
// confirmou, ou quem o administrador importou declarando que a pessoa pediu. Quem enxerga o Marketing lê; enviar,
// agendar, cancelar, importar e tirar da lista são só do administrador (as ações conferem de novo em ./actions.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { ROTULO_CAMPANHA, ROTULO_INSCRITO, ROTULO_ORIGEM } from "@/lib/marketing/rotulos-email";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { listarCampanhas, saldoDoDia, type Campanha } from "@/lib/emails/campanhas";
import { contarInscritos, listarInscritos, type Inscrito, type StatusInscrito } from "@/lib/emails/inscritos";
import { PROVEDORES_EMAIL, limiteDoProvedor, pendenciasDeEnvio, provedoresDeEnvio } from "@/lib/emails/provedor";
import { tokenAviso } from "@/lib/emails/webhook";
import { appUrl, envOptional } from "@/lib/env";
import { dataHoraSp, dataSp } from "@/lib/blog/publico";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import { importarForm, removerInscritoForm } from "./actions";
import "@/components/marketing/blog-emails.css";

export const metadata: Metadata = { title: "E-mails — Marketing — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const STATUS: StatusInscrito[] = ["ativo", "pendente", "descadastrado", "devolvido", "reclamou"];
const LIMITE_LISTA = 200;

export default async function Emails({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  const sp = await searchParams;
  const aba = sp.aba === "inscritos" ? "inscritos" : "campanhas";
  const gestor = podeGerirMarketing(sess);
  const escreve = podeEscreverMarketing(sess);
  const pendencias = pendenciasDeEnvio();
  const busca = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const filtro = STATUS.find((s) => s === sp.st);

  let falta = false;
  let contagem: Record<StatusInscrito, number> = { pendente: 0, ativo: 0, descadastrado: 0, devolvido: 0, reclamou: 0 };
  let saldo: Awaited<ReturnType<typeof saldoDoDia>> = { limite: 0, enviados24h: 0, saldo: 0, provedores: [] };
  let campanhas: Campanha[] = [], inscritos: Inscrito[] = [];
  try {
    [contagem, saldo] = await Promise.all([contarInscritos(), saldoDoDia()]);
    if (aba === "campanhas") campanhas = await listarCampanhas(100);
    else inscritos = await listarInscritos({ status: filtro, busca, limite: LIMITE_LISTA });
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    falta = true;
  }
  const qs = (st?: StatusInscrito) => `/marketing/emails?aba=inscritos${st ? `&st=${st}` : ""}${busca ? `&q=${encodeURIComponent(busca)}` : ""}`;

  return (
    <>
      <Flash sp={sp} />
      <PageHeader title="E-mails" actions={!falta && escreve && aba === "campanhas" ? <Link className="btn btn-orange" href="/marketing/emails/nova">Nova campanha</Link> : undefined}>
        <p className="muted" style={{ marginTop: 6 }}>E-mails para quem se inscreveu no blog. Cada pessoa confirma a inscrição e pode sair com um clique.</p>
      </PageHeader>

      {falta ? (
        <div className="notice" role="status" style={{ marginTop: 14 }}><b>Falta atualizar o banco.</b> As tabelas dos E-mails (email_*) ainda não foram criadas neste ambiente: aplique <code>db/schema.sql</code> (o deploy de produção aplica sozinho).</div>
      ) : (
        <>
          {pendencias.length > 0 && (
            <div className="notice danger" role="status" style={{ marginTop: 14 }}>
              <b>Envio desligado:</b> falta a variável {pendencias.join(" e ")} na Vercel. Dá para escrever campanhas e juntar inscritos; nada é enviado até configurar.
            </div>
          )}
          <div className="grid kpis mkb-kpis" style={{ marginTop: 14 }}>
            <div className="kpi"><div className="label">Recebendo</div><div className="value">{contagem.ativo}</div><div className="small muted">inscritos confirmados</div></div>
            <div className="kpi"><div className="label">Cabem hoje</div><div className="value">{saldo.saldo}</div><div className="small muted">e-mails de campanha</div></div>
            <div className="kpi"><div className="label">Limite por dia</div><div className="value">{saldo.limite}</div><div className="small muted">o que passar sai nos dias seguintes</div></div>
            <div className="kpi"><div className="label">Enviados em 24 h</div><div className="value">{saldo.enviados24h}</div></div>
          </div>

          <Rodizio saldo={saldo} gestor={gestor} />

          <nav className="tabs" aria-label="Seções dos E-mails">
            <Link href="/marketing/emails" aria-current={aba === "campanhas" ? "page" : undefined}>Campanhas</Link>
            <Link href="/marketing/emails?aba=inscritos" aria-current={aba === "inscritos" ? "page" : undefined}>Inscritos</Link>
          </nav>

          {aba === "campanhas" && (campanhas.length === 0 ? (
            <div className="empty" role="status" style={{ marginTop: 12 }}>Nenhuma campanha ainda. Crie uma em “Nova campanha” ou, no Blog, use “Criar e-mail deste post”.</div>
          ) : (
            <ul className="mkb-lista" aria-label="Campanhas">
              {campanhas.map((c) => {
                const r = ROTULO_CAMPANHA[c.status];
                const n = c.numeros;
                return (
                  <li key={c.id} className="card mkb-post">
                    <div className="mkb-post-topo">
                      <h3><Link href={`/marketing/emails/${c.id}`}>{c.assunto}</Link></h3>
                      <span className={`pill ${r.pill}`}>{r.texto}</span>
                    </div>
                    <p className="small muted mkb-meta">
                      Criada em {dataSp(c.criadaEm)}
                      {c.status === "agendada" && c.agendadaPara ? ` · sai em ${dataHoraSp(c.agendadaPara)}` : ""}
                      {c.concluidaEm && c.status === "enviada" ? ` · concluída em ${dataHoraSp(c.concluidaEm)}` : ""}
                      {c.postId ? " · de um post do blog" : ""}
                    </p>
                    <dl className="mkb-numeros">
                      <div><dt>Enviados</dt><dd>{n.enviados}</dd></div>
                      <div><dt>Na fila</dt><dd>{n.fila}</dd></div>
                      <div><dt>Devolvidos</dt><dd>{n.devolvidos}</dd></div>
                      <div><dt>Reclamações</dt><dd>{n.reclamacoes}</dd></div>
                      {n.erros > 0 && <div><dt>Com erro</dt><dd>{n.erros}</dd></div>}
                    </dl>
                    {c.status === "pausada" && c.motivoPausa && <p className="small mkb-erro">Pausada: {c.motivoPausa}</p>}
                    <div className="btn-row mkb-acoes"><Link className="btn btn-sm" href={`/marketing/emails/${c.id}`}>Abrir</Link></div>
                  </li>
                );
              })}
            </ul>
          ))}

          {aba === "inscritos" && (
            <section aria-label="Inscritos">
              <div className="chips" role="navigation" aria-label="Filtrar por situação">
                <Link className="chip" href={qs()} aria-current={!filtro ? "true" : undefined}>Todos ({STATUS.reduce((t, s) => t + contagem[s], 0)})</Link>
                {STATUS.map((s) => <Link key={s} className="chip" href={qs(s)} aria-current={filtro === s ? "true" : undefined}>{ROTULO_INSCRITO[s].texto} ({contagem[s]})</Link>)}
              </div>
              <form className="mkb-busca" action="/marketing/emails" method="get" role="search">
                <input type="hidden" name="aba" value="inscritos" />
                {filtro && <input type="hidden" name="st" value={filtro} />}
                <div className="field"><label htmlFor="busca-inscrito">Buscar por e-mail ou nome</label><input id="busca-inscrito" name="q" type="search" defaultValue={busca} maxLength={80} placeholder="Ex.: maria@ ou Maria" /></div>
                <button className="btn btn-sm" type="submit">Buscar</button>
                {(busca || filtro) && <Link className="btn btn-sm btn-ghost" href="/marketing/emails?aba=inscritos">Limpar</Link>}
              </form>

              {inscritos.length === 0 ? (
                <div className="empty" role="status" style={{ marginTop: 12 }}>{busca || filtro ? "Ninguém encontrado com esse filtro." : "Ninguém na lista ainda. As inscrições chegam pelo formulário do blog."}</div>
              ) : (
                <div className="card" style={{ marginTop: 12 }}>
                  <ul className="list mkb-inscritos">
                    {inscritos.map((i) => {
                      const r = ROTULO_INSCRITO[i.status];
                      return (
                        <li key={i.id}>
                          <div className="mkb-inscrito">
                            <div className="mkb-inscrito-quem">
                              <b>{i.email}</b>
                              <span className="small muted">{i.nome ? `${i.nome} · ` : ""}{ROTULO_ORIGEM[i.origem] ?? i.origem} · desde {dataSp(i.criadoEm)}</span>
                            </div>
                            <span className={`pill ${r.pill}`}>{r.texto}</span>
                            {gestor && (i.status === "ativo" || i.status === "pendente") && (
                              <form action={removerInscritoForm}><input type="hidden" name="id" value={i.id} /><Submit className="btn btn-sm btn-ghost" confirm={`Tirar ${i.email} da lista? Essa pessoa deixa de receber os e-mails.`}>Tirar da lista</Submit></form>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {inscritos.length >= LIMITE_LISTA && <p className="small muted" style={{ margin: "12px 0 0" }}>Mostrando os {LIMITE_LISTA} mais recentes. Use a busca para achar alguém.</p>}
                </div>
              )}

              {gestor && (
                <form action={importarForm} className="card mkb-form" style={{ marginTop: 14 }}>
                  <h3>Importar e-mails</h3>
                  <p className="small muted" style={{ margin: "4px 0 0" }}>Para clientes e contatos que já pediram para receber. Cole os e-mails separados por linha, vírgula ou espaço (até 5.000 por vez).</p>
                  <div className="notice danger" role="note" style={{ marginTop: 12 }}>
                    <b>Só importe quem pediu para receber.</b> Lista comprada ou tirada da internet faz o serviço de envio encerrar a conta, e os e-mails da Avanteza param de chegar para todo mundo.
                  </div>
                  <div className="field" style={{ marginTop: 12 }}>
                    <label htmlFor="imp-lista">E-mails</label>
                    <textarea id="imp-lista" name="lista" rows={6} required placeholder={"maria@empresa.com.br\njoao@loja.com.br"} />
                  </div>
                  <label className="check" style={{ marginTop: 12 }}>
                    <input type="checkbox" name="consentimento" required /> Confirmo que estas pessoas pediram para receber e-mails da Avanteza
                  </label>
                  <div className="btn-row" style={{ marginTop: 14 }}><Submit className="btn">Importar</Submit></div>
                </form>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Rodízio de provedores gratuitos: quem está ligado, quanto ainda cabe hoje em cada um e o que falta configurar. */
function Rodizio({ saldo, gestor }: { saldo: Awaited<ReturnType<typeof saldoDoDia>>; gestor: boolean }) {
  const ligados = new Set(provedoresDeEnvio().map((p) => p.nome));
  const segredo = envOptional("SESSION_SECRET");
  return (
    <section className="card mkb-rodizio" aria-labelledby="rodizio-titulo" style={{ marginTop: 14 }}>
      <h3 id="rodizio-titulo">Serviços de envio</h3>
      <p className="small muted">Os e-mails saem pelo primeiro serviço com saldo no dia; quando ele acaba, o próximo assume. Todos no plano gratuito.</p>
      <ul className="list">
        {PROVEDORES_EMAIL.map((p) => {
          const s = saldo.provedores.find((x) => x.nome === p.nome);
          const ligado = ligados.has(p.nome);
          return (
            <li key={p.nome}>
              <div>
                <b>{p.rotulo}</b>{" "}
                <span className={`pill ${ligado ? "pill-ok" : "pill-outline"}`}>{ligado ? "Ligado" : "Desligado"}</span>
                <div className="small muted">
                  {ligado && s ? `Cabem hoje ${s.saldo} de ${s.limite} · enviados em 24 h: ${s.enviados24h}` : `Até ${limiteDoProvedor(p)} por dia. Falta ${p.chaves.join(" e ")} na Vercel.`}
                </div>
                {gestor && segredo && p.nome !== "resend" && (
                  <div className="small mkb-aviso-url">
                    Aviso de devolução (cole no painel da {p.rotulo}): <code>{`${appUrl()}/api/webhooks/email/${p.nome}?t=${tokenAviso(p.nome, segredo)}`}</code>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
