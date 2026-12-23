// Operações → Método: a trilha de treinamento da equipe (aulas com slides, passo a passo e prova).
// Etapa 1: lista das aulas, "Importar aulas" e "Liberar para a equipe" (administrador). Aula não liberada só o
// administrador vê. O conteúdo vem dos arquivos importados pela tela (nada das aulas fica no código).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { ImportarAulas } from "@/components/operacoes/metodo/ImportarAulas";
import { LiberarAula } from "@/components/operacoes/metodo/LiberarAula";
import { podeAdministrarMetodo, podeVerMetodo } from "@/lib/metodo/acesso";
import { listarAulas, type AulaLista } from "@/lib/metodo/aulas";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";
import "@/components/operacoes/metodo/metodo.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Método — Operações — Avanteza" };

function porPlataforma(aulas: AulaLista[]): [string, AulaLista[]][] {
  const m = new Map<string, AulaLista[]>();
  for (const a of aulas) m.set(a.plataforma, [...(m.get(a.plataforma) ?? []), a]);
  return [...m.entries()];
}

export default async function Metodo() {
  const sess = await requireUser();
  if (!podeVerMetodo(sess)) redirect("/operacoes/quadro");
  const admin = podeAdministrarMetodo(sess);
  let aulas: AulaLista[] = []; let aviso: string | null = null;
  try { aulas = await listarAulas(sess); } catch (e) { if (!faltaAtualizarBanco(e)) throw e; aviso = AVISO_BANCO; }

  return (
    <div className="op-tela">
      <PageHeader title="Método">
        <p className="muted" style={{ marginTop: 6 }}>A trilha de treinamento da equipe: estude a aula, treine com o passo a passo e faça a prova.</p>
      </PageHeader>
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div> : (
        <>
          {admin && <div className="op-barra"><div className="acoes"><ImportarAulas /></div></div>}
          {!aulas.length ? (
            <div className="notice" role="status" style={{ marginTop: 14 }}>
              {admin ? "Nenhuma aula importada ainda. Use “Importar aulas” e escolha os arquivos .json das aulas." : "As aulas ainda não foram liberadas. Fale com o administrador."}
            </div>
          ) : porPlataforma(aulas).map(([plataforma, lista]) => (
            <section key={plataforma} className="mt-grupo" aria-labelledby={`mt-${lista[0].id}`}>
              <h2 id={`mt-${lista[0].id}`}>{plataforma}</h2>
              <ol className="mt-aulas">
                {lista.map((a) => (
                  <li key={a.id} className="mt-aula">
                    <span className="mt-num" aria-hidden="true">{a.numero}</span>
                    <div className="mt-info">
                      <h3>Aula {a.numero}. {a.titulo}</h3>
                      {a.objetivo && <p className="muted">{a.objetivo}</p>}
                      <p className="muted small">{a.slides} {a.slides === 1 ? "slide" : "slides"} · {a.cartoes} {a.cartoes === 1 ? "cartão" : "cartões"}{admin ? ` · versão ${a.versao_conteudo}` : ""}</p>
                    </div>
                    {admin && (
                      <div className="mt-admin">
                        <span className={a.publicada ? "mt-selo ok" : "mt-selo"}>{a.publicada ? "Liberada" : "Não liberada"}</span>
                        <LiberarAula id={a.id} titulo={a.titulo} publicada={a.publicada} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
