// Operações → Onboarding: cada contrato assinado (evento "contrato.assinado") e o que o onboarding automático já fez —
// cliente, serviços, Kickoff, acesso ao Mapa e receita no Financeiro — com as pendências e o botão de reprocessar.
// A simulação de contrato assinado (só admin) mudou para Ajustes → Simular contrato (etapa 5).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { rawQuery } from "@/lib/db/client";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import { podeVerMotor } from "@/lib/motor/acesso";
import { listarEventos } from "@/lib/eventos/barramento";
import { reprocessarEventoForm } from "./actions";
import "@/components/motor/motor.css";
import "@/components/capturas/capturas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const metadata: Metadata = { title: "Onboarding — Operações — Avanteza" };

type SP = Record<string, string | string[] | undefined>;
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const ST_EVENTO: Record<string, { t: string; c: string }> = { processado: { t: "Concluído", c: "pill-ok" }, pendente: { t: "Pendente", c: "pill-sand" }, falhou: { t: "Falhou", c: "pill-danger" } };
const ACESSO: Record<string, string> = { criado: "Acesso criado", vinculado: "Acesso existente vinculado", sem_email: "Sem e-mail no contrato", email_da_equipe: "E-mail da equipe (crie à mão)" };
const FIN: Record<string, string> = { feito: "Receita lançada", pendente: "Receita pendente", sem_valor: "Sem valor mensal", simulacao: "Simulação (sem receita)" };

interface Onb { envelope_id: string; evento_id: string; client_id: string | null; client_name: string | null; cliente_criado: boolean; acesso_status: string | null; financeiro_status: string; financeiro_erro: string | null; pendencias: string[]; criado_em: string; kickoff: string | null }

export default async function Onboarding({ searchParams }: { searchParams: Promise<SP> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  const admin = sess.role === "admin";
  const [onbs, eventos] = await Promise.all([
    rawQuery<Onb>(
      `select o.envelope_id, o.evento_id, o.client_id, c.name as client_name, o.cliente_criado, o.acesso_status, o.financeiro_status, o.financeiro_erro, o.pendencias,
              to_char(o.criado_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as criado_em, a.due_date::text as kickoff
         from avanteza.onboardings o left join avanteza.clients c on c.id = o.client_id left join avanteza.plan_actions a on a.id = o.kickoff_action_id
        order by o.criado_em desc limit 40`,
    ),
    listarEventos(40),
  ]);
  const ev = new Map(eventos.map((e) => [e.id, e]));

  return (
    <>
      <PageHeader title="Onboarding">
        <p className="muted" style={{ margin: "6px 0 0" }}>Contrato assinado vira cliente, serviços, plano de 12 meses, reunião de início 2 dias após o contrato, acesso ao Portal do cliente e receita no Financeiro — sem duplicar nada.</p>
      </PageHeader>
      <Flash sp={sp} />

      <section className="mt-sec" aria-labelledby="contratos">
        <h2 id="contratos">Contratos assinados</h2>
        {!onbs.length && <p className="muted">Nenhum contrato recebido ainda. {admin ? <>Para testar, use <Link href="/configuracoes/simular-contrato">Ajustes → Simular contrato</Link>.</> : ""}</p>}
        <div className="mt-lista">
          {onbs.map((o) => {
            const e = ev.get(o.evento_id);
            const st = ST_EVENTO[e?.status ?? "pendente"];
            return (
              <article key={o.envelope_id} className="cp-item">
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0 }}>
                    {o.client_id ? <Link className="cli" href={`/clientes/${o.client_id}`}>{o.client_name}</Link> : <span className="cli">Cliente ainda não criado</span>}
                    <div className="small muted">Envelope {o.envelope_id} · recebido {quando(o.criado_em)}{e && e.origem === "simulacao" ? " · simulação" : ""}</div>
                  </div>
                  <span className={`pill ${st.c}`}>{st.t}</span>
                </div>
                <div className="mt-acao" style={{ border: 0, boxShadow: "none", padding: "8px 0 0", background: "transparent" }}>
                  <div className="tags">
                    <span className="pill pill-outline">{o.cliente_criado ? "Cliente novo" : o.client_id ? "Cliente existente" : "—"}</span>
                    {o.kickoff && <span className="pill pill-outline">Reunião de início {o.kickoff.split("-").reverse().join("/")}</span>}
                    <span className="pill pill-outline">{ACESSO[o.acesso_status ?? ""] ?? "Acesso pendente"}</span>
                    <span className={`pill ${o.financeiro_status === "pendente" ? "pill-danger" : "pill-outline"}`}>{FIN[o.financeiro_status] ?? o.financeiro_status}</span>
                  </div>
                </div>
                {(o.pendencias?.length > 0 || (e?.erro && e.status !== "processado")) && (
                  <ul className="ob-pend" aria-label="Pendências">
                    {(o.pendencias?.length ? o.pendencias : [e!.erro!]).map((p, i) => <li key={i}>{p}</li>)}
                    {e && e.status === "pendente" && <li className="muted">Nova tentativa automática (tentativa {e.tentativas}).</li>}
                  </ul>
                )}
                {admin && e && e.status !== "processado" && (
                  <form action={reprocessarEventoForm} style={{ marginTop: 8 }}>
                    <input type="hidden" name="id" value={e.id} />
                    <Submit className="btn btn-sm btn-ghost">Reprocessar agora</Submit>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      </section>

    </>
  );
}
