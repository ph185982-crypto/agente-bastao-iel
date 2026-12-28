// Operações → Metodologia: a trilha de integração do colaborador. Todas as aulas importadas ficam abertas para toda a
// equipe; cada pessoa vê o próprio progresso e o administrador vê também quem já concluiu.
// O conteúdo vem dos arquivos importados pela tela (nada das aulas fica no código).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { marcaDe, urlMarca } from "@/lib/marcas";
import { PageHeader } from "@/components/shell/GlassCard";
import { DesfazerCheckin } from "@/components/operacoes/metodo/DesfazerCheckin";
import { Gravacoes } from "@/components/operacoes/metodo/Gravacoes";
import { ImportarAulas } from "@/components/operacoes/metodo/ImportarAulas";
import { podeAdministrarMetodo, podeEstudarMetodo, podeVerMetodo } from "@/lib/metodo/acesso";
import { conclusoesDaEquipe, proximaAula, trilhaDaPessoa, type AulaTrilha } from "@/lib/metodo/aulas";
import { listarGravacoes } from "@/lib/metodo/gravacoes";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { TZ } from "@/lib/dates";
import "@/components/operacoes/operacoes.css";
import "@/components/operacoes/metodo/metodo.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Metodologia — Operações — Avanteza" };

const dia = (d: string | Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d));
const abrir = (a: AulaTrilha) => `/operacoes/metodo/${a.slug}`;
const verbo = (a: AulaTrilha) => (a.estado === "concluida" ? "Rever" : a.estado === "andamento" ? "Continuar" : "Começar");

export default async function Metodologia({ searchParams }: { searchParams: Promise<{ feita?: string | string[] }> }) {
  const sess = await requireUser();
  if (!podeVerMetodo(sess)) redirect("/operacoes/quadro");
  const admin = podeAdministrarMetodo(sess);
  const marca = podeEstudarMetodo(sess);
  const { feita } = await searchParams;
  let trilha: AulaTrilha[] = []; let time: Awaited<ReturnType<typeof conclusoesDaEquipe>> = null; let gravacoes: Awaited<ReturnType<typeof listarGravacoes>> = []; let aviso: string | null = null;
  try { [trilha, time, gravacoes] = await Promise.all([trilhaDaPessoa(sess), conclusoesDaEquipe(sess), listarGravacoes(sess)]); }
  catch (e) { if (!faltaAtualizarBanco(e)) throw e; aviso = AVISO_BANCO; }

  const total = trilha.length;
  const prontas = trilha.filter((a) => a.estado === "concluida").length;
  const proxima = marca ? proximaAula(trilha) : null;
  const recem = marca ? trilha.find((a) => a.slug === feita && a.estado === "concluida") : undefined;

  return (
    <div className="op-tela">
      <PageHeader title="Metodologia" actions={admin && !aviso ? <ImportarAulas /> : undefined} />
      {!aviso && (admin || gravacoes.length > 0) && !total && <Gravacoes itens={gravacoes} admin={admin} />}
      {aviso ? <div className="notice" role="status">{aviso}</div>
        : !total ? <div className="empty">Nenhuma aula por aqui ainda.</div>
        : (
          <>
            {recem && (
              <div className="mt-feita" role="status">
                <span className="mt-num feita" aria-hidden="true">✓</span>
                <div><b>Aula {recem.numero} concluída</b><span className="muted">{recem.titulo}</span></div>
                <DesfazerCheckin id={recem.id} titulo={recem.titulo} />
              </div>
            )}
            {marca && (
              <section className="mt-resumo" aria-label="Seu progresso">
                <div className="mt-resumo-txt">
                  <p className="mt-conta"><b>{prontas}</b> de {total} {total === 1 ? "aula concluída" : "aulas concluídas"}</p>
                  <div className="progress" role="progressbar" aria-label="Aulas concluídas" aria-valuemin={0} aria-valuemax={total} aria-valuenow={prontas}>
                    <span style={{ width: `${Math.round((prontas / total) * 100)}%` }} />
                  </div>
                  <p className="mt-proxima">{proxima ? <>{recem ? "Próximo passo" : proxima.estado === "andamento" ? "Você parou em" : "Próxima aula"}: <b>{proxima.titulo}</b></> : <b>Trilha concluída</b>}</p>
                </div>
                {proxima && <Link className="btn btn-orange" href={abrir(proxima)}>{verbo(proxima)} aula {proxima.numero}</Link>}
              </section>
            )}
            {(admin || gravacoes.length > 0) && <Gravacoes itens={gravacoes} admin={admin} />}
            <ol className="mt-trilha" aria-label="Aulas">
              {trilha.map((a) => {
                const quem = time?.conclusoes.filter((c) => c.aula_id === a.id) ?? [];
                return (
                  <li key={a.id} className={`mt-aula ${a.estado}${a.id === proxima?.id ? " proxima" : ""}`}>
                    <span className={a.estado === "concluida" ? "mt-num feita" : "mt-num"} aria-hidden="true">{a.estado === "concluida" ? "✓" : a.numero}</span>
                    <div className="mt-cartao">
                      <div className="mt-info">
                        <h2><Link href={abrir(a)}><span className="sr-only">Aula {a.numero}: </span>{a.titulo}</Link></h2>
                        <p className="muted small mt2-plat">{marcaDe(a.plataforma) && <img src={urlMarca(marcaDe(a.plataforma)!)} alt="" width={20} height={20} /> /* eslint-disable-line @next/next/no-img-element -- desenho pequeno da pasta public */}{a.plataforma} · {a.slides} {a.slides === 1 ? "slide" : "slides"}</p>
                        {time && quem.length > 0 && (
                          <details className="mt-quem">
                            <summary>{quem.length} de {time.equipe} da equipe {quem.length === 1 ? "concluiu" : "concluíram"}</summary>
                            <ul>{quem.map((c, i) => <li key={i}>{c.nome} <span className="muted">{dia(c.concluida_em)}</span></li>)}</ul>
                          </details>
                        )}
                      </div>
                      <div className="mt-lado">
                        {marca && (a.estado === "concluida" ? <span className="pill pill-ok">Concluída em {dia(a.concluida_em!)}</span>
                          : a.estado === "andamento" ? <span className="pill pill-sand">Em andamento {a.vistos}/{a.slides}</span>
                          : <span className="pill pill-outline">Não iniciada</span>)}
                        <Link className="btn btn-ghost btn-sm" href={abrir(a)} aria-label={`${marca ? verbo(a) : "Abrir"}: ${a.titulo}`}>{marca ? verbo(a) : "Abrir"}</Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
    </div>
  );
}
