// Operações → Quadro: as atividades da equipe em colunas (A fazer, Em andamento, Bloqueado, Concluído), no jeito do Monday.
// O "+" cria uma atividade com descrição, checklist, arquivos, responsável, prazo e empresa. Abre em "Minhas atividades".
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { spDate } from "@/lib/dates";
import { PageHeader } from "@/components/shell/GlassCard";
import { Quadro } from "@/components/operacoes/Quadro";
import { podeTrabalharMotor, podeVerMotor } from "@/lib/motor/acesso";
import { clientesAtivos, idDoUsuario, listarEquipe } from "@/lib/motor/repo";
import { isUuid, listarQuadro, type Atividade } from "@/lib/operacoes/quadro";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quadro — Operações — Avanteza" };

export default async function QuadroPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  const [equipe, empresas, euId] = await Promise.all([listarEquipe(), clientesAtivos(), idDoUsuario(sess.email)]);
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
  const chip = (r: string, rotulo: string) => <Link key={r} className="chip" aria-current={resp === r ? "true" : undefined} href={link({ resp: r })}>{rotulo}</Link>;
  return (
    <div className="op-tela">
      <PageHeader title="Operações">
        <p className="muted" style={{ marginTop: 6 }}>Quadro de atividades. Arraste o cartão entre as colunas ou abra para editar.</p>
      </PageHeader>
      <div className="op-barra">
        <nav className="chips" aria-label="De quem" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {euId && chip("eu", "Minhas")}
          {chip("todos", "Todas")}
          {chip("sem", "Sem responsável")}
        </nav>
        <form method="get" action="/operacoes/quadro" className="op-barra" style={{ marginTop: 0, flex: 1 }}>
          <div className="field">
            <label htmlFor="f-cli">Empresa</label>
            <select id="f-cli" name="cli" defaultValue={cli}>
              <option value="">Todas as empresas</option>
              {empresas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field" style={{ maxWidth: 220 }}>
            <label htmlFor="f-resp">Pessoa</label>
            <select id="f-resp" name="resp" defaultValue={resp}>
              {euId && <option value="eu">Minhas</option>}
              <option value="todos">Todas</option>
              <option value="sem">Sem responsável</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.name ?? p.email}</option>)}
            </select>
          </div>
          <button className="btn" type="submit">Filtrar</button>
        </form>
      </div>
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div> : (
        <Quadro
          key={`${resp}|${cli}`}
          leitura={!podeTrabalharMotor(sess)}
          inicial={itens}
          equipe={equipe.map((p) => ({ id: p.id, nome: p.name ?? p.email }))}
          empresas={empresas.map((c) => ({ id: c.id, nome: c.name }))}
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
