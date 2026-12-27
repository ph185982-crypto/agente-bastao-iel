// Operações → Quadro: as atividades da equipe em colunas (A fazer, Em andamento, Bloqueado, Concluído), no jeito do Monday.
// O "+" cria uma atividade com descrição, checklist, arquivos, responsável, prazo e empresa. Abre em "Minhas atividades".
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { spDate } from "@/lib/dates";
import { PageHeader } from "@/components/shell/GlassCard";
import { Quadro } from "@/components/operacoes/Quadro";
import { FiltroEmpresa } from "@/components/operacoes/FiltroEmpresa";
import { podeTrabalharMotor, podeVerMotor } from "@/lib/motor/acesso";
import { clientesAtivos, idDoUsuario, listarEquipe } from "@/lib/motor/repo";
import { isUuid, listarQuadro, type Atividade } from "@/lib/operacoes/quadro";
import { versoesImagens } from "@/lib/imagens";
import { Foto } from "@/components/Foto";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quadro — Operações — Avanteza" };

export default async function QuadroPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  const [equipe, empresas, euId, fotos, logos] = await Promise.all([listarEquipe(), clientesAtivos(), idDoUsuario(sess.email), versoesImagens("usuario"), versoesImagens("cliente")]);
  const resp = sp.resp === "eu" && euId ? "eu" : sp.resp === "todos" || sp.resp === "sem" || isUuid(sp.resp) ? sp.resp! : euId ? "eu" : "todos";
  const cli = isUuid(sp.cli) ? sp.cli : "";
  let itens: Atividade[] = [];
  let aviso: string | null = null;
  try {
    itens = await listarQuadro({ responsavel: resp === "eu" ? euId : resp === "todos" ? null : resp, cliente: cli || null });
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    aviso = AVISO_BANCO;
  }
  const link = (o: { resp?: string; cli?: string }) => {
    const q = new URLSearchParams();
    const r = o.resp ?? resp; const c = o.cli ?? cli;
    if (r !== "eu") q.set("resp", r);
    if (c) q.set("cli", c);
    return `/operacoes/quadro${q.size ? `?${q}` : ""}`;
  };
  const chip = (r: string, rotulo: React.ReactNode) => <Link key={r} className="chip op-chip" aria-current={resp === r ? "true" : undefined} href={link({ resp: r })}>{rotulo}</Link>;
  return (
    <div className="op-tela">
      <PageHeader title="Operações" />
      <div className="op-barra">
        <nav className="chips" aria-label="De quem" style={{ margin: 0 }}>
          {chip("todos", "Todas")}
          {equipe.map((p) => chip(p.id === euId ? "eu" : p.id, <><Foto tipo="usuario" id={p.id} nome={p.name ?? p.email} v={fotos[p.id] ?? null} tamanho={24} />{p.id === euId ? "Minhas" : (p.name ?? p.email).split(" ")[0]}</>))}
          {chip("sem", "Sem responsável")}
        </nav>
        <FiltroEmpresa valor={cli} empresas={empresas.map((c) => ({ id: c.id, nome: c.name }))} base={link({ cli: "" })} />
      </div>
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div> : (
        <Quadro
          key={`${resp}|${cli}`}
          leitura={!podeTrabalharMotor(sess)}
          inicial={itens}
          equipe={equipe.map((p) => ({ id: p.id, nome: p.name ?? p.email, v: fotos[p.id] ?? null }))}
          empresas={empresas.map((c) => ({ id: c.id, nome: c.name, cor: c.cor, v: logos[c.id] ?? null }))}
          novaAberta={sp.nova === "1"}
          euId={euId}
          filtroResp={resp}
          filtroCli={cli}
          hoje={spDate()}
        />
      )}
      {!podeTrabalharMotor(sess) && <p className="small muted" style={{ marginTop: 10 }}>Você está no modo somente leitura: as mudanças não serão salvas.</p>}
    </div>
  );
}
