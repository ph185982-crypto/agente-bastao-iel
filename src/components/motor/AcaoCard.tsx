// Cartão de uma ação do Motor (tela Hoje e aba Entregas do cliente): o que é, de quem, até quando e as ações rápidas.
// Etapa 4: o cartão é leve. Os formulários (depende do cliente, adiar, reatribuir, evidência, editar, checklist) só são
// montados no navegador quando a pessoa clica (AcaoBotoes/Checklist); equipe e fases vêm uma vez do MotorContexto.
import Link from "next/link";
import type { AcaoMotor } from "@/lib/motor/repo";
import { AcaoBotoes, type AcaoMin } from "./AcaoBotoes";
import { Checklist } from "./Checklist";
import { ROTULO_ORIGEM, ROTULO_PAPEL, ROTULO_PRIORIDADE, isPapel } from "@/lib/motor/tipos";
import { fmtDate } from "@/lib/mapa/progress";
import { addDaysStr } from "@/lib/mapa/plan";

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function prazoTexto(due: string | null, hoje: string): { txt: string; late: boolean } {
  if (!due) return { txt: "sem prazo", late: false };
  const d = diasEntre(hoje, due);
  if (d < 0) return { txt: `atrasada há ${-d} ${d === -1 ? "dia" : "dias"} (${fmtDate(due)})`, late: true };
  if (d === 0) return { txt: "vence hoje", late: false };
  if (d === 1) return { txt: "amanhã", late: false };
  return { txt: `até ${fmtDate(due)}`, late: false };
}

export function AcaoCard({ a, hoje, back, pode, linkCliente = true }: {
  a: AcaoMotor; hoje: string; back: string; pode: boolean; /** false: mostra o nome sem link (quem não abre a ficha do cliente). null: nem mostra (já está na ficha). */ linkCliente?: boolean | null;
}) {
  const p = prazoTexto(a.due_date, hoje);
  const feita = a.status === "concluida";
  const parada = a.status === "bloqueada";
  const cls = ["mt-acao", feita ? "feita" : p.late ? "atrasada" : parada ? "parada" : a.priority === 1 ? "p1" : ""].filter(Boolean).join(" ");
  const checklist = Array.isArray(a.checklist) ? a.checklist : [];
  return (
    <article className={cls} id={`a-${a.id}`}>
      <div className="topo">
        <div style={{ minWidth: 0 }}>
          {linkCliente === null ? null : linkCliente ? <Link className="cli" href={`/clientes/${a.client_id}?aba=entregas`}>{a.client_name}</Link> : <span className="cli">{a.client_name}</span>}
          <div className="tit">{a.title}</div>
        </div>
        {a.status === "em_execucao" && <span className="pill pill-orange">Em execução</span>}
        {parada && <span className="pill pill-danger">Depende do cliente</span>}
        {feita && <span className="pill pill-ok">Concluída</span>}
      </div>
      <div className="meta">
        <span className={p.late ? "late" : undefined}>{p.txt}</span>
        <span>{a.owner === "cliente" ? "com o cliente" : a.assignee_name ? `com ${a.assignee_name}` : "sem responsável"}</span>
        {isPapel(a.role) && <span>{ROTULO_PAPEL[a.role]}</span>}
        {a.estimated_min ? <span>~{a.estimated_min} min</span> : null}
      </div>
      <div className="tags">
        {a.priority === 1 && <span className="pill pill-orange">Prioridade {ROTULO_PRIORIDADE[1].toLowerCase()}</span>}
        {a.ai_generated && <span className="mt-selo" title="Criada automaticamente a partir de uma conversa. Revise, edite ou desfaça.">gerado por IA</span>}
        {a.origin !== "playbook" && !a.ai_generated && <span className="pill pill-outline">{ROTULO_ORIGEM[a.origin] ?? a.origin}</span>}
        {!a.visible_to_client && <span className="pill pill-navy">interna</span>}
        {a.evidence_url && <a className="pill pill-ok" href={a.evidence_url} target="_blank" rel="noreferrer">evidência</a>}
      </div>
      {parada && a.blocked_reason && <div className="motivo"><b>Esperando:</b> {a.blocked_reason}</div>}
      {(checklist.length > 0 || (a.done_criteria && !feita)) && (
        <Checklist id={a.id} back={back} itens={checklist} criterio={!feita ? a.done_criteria : null} pode={pode && !feita} />
      )}
      {pode && <AcaoBotoes a={minimo(a, feita, parada, hoje)} back={back} />}
    </article>
  );
}

function minimo(a: AcaoMotor, feita: boolean, parada: boolean, hoje: string): AcaoMin {
  return {
    id: a.id, title: a.title, description: a.description ?? null, due_date: a.due_date, priority: a.priority, owner: a.owner,
    phase_id: a.phase_id ?? null, visible_to_client: a.visible_to_client, assignee_id: a.assignee_id ?? null, evidence_url: a.evidence_url ?? null,
    ai_generated: Boolean(a.ai_generated), feita, parada, sugestaoAdiar: addDaysStr(a.due_date && a.due_date > hoje ? a.due_date : hoje, 1),
  };
}
