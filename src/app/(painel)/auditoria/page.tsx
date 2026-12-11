import { userDb } from "@/lib/db";
import { dt } from "@/lib/format";
import { rotuloAutor, rotuloEvento } from "@/lib/rotulos/auditoria";

export default async function Auditoria() {
  const db = await userDb();
  const { data } = await db.from("audit_log").select("*, clients(name)").order("created_at", { ascending: false }).limit(200);
  return (
    <>
      <div className="page-head"><div><div className="eyebrow">Rastreabilidade</div><h1>Auditoria</h1></div></div>
      <div className="card" style={{ marginTop: 12 }}>
        {(data ?? []).length === 0 && <div className="empty">Sem eventos.</div>}
        <ul className="timeline">
          {(data ?? []).map((e: any) => (
            <li key={e.id}>
              <strong>{rotuloEvento(e.event)}</strong> <span className="small muted">{dt(e.created_at)} · {rotuloAutor(e.actor)}{e.details?.via === "claude" ? " pelo Claude" : ""}{e.clients?.name ? ` · ${e.clients.name}` : ""}</span>
              {(e.before_state || e.after_state || e.details) && (
                <details>
                  <summary className="small">Detalhes técnicos</summary>
                  <div className="grid two small" style={{ marginTop: 6 }}>
                    {e.before_state && <div><div className="muted">Antes</div><pre className="mono" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(e.before_state, null, 1)}</pre></div>}
                    {e.after_state && <div><div className="muted">Depois</div><pre className="mono" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(e.after_state, null, 1)}</pre></div>}
                    {e.details && <div><div className="muted">Detalhes</div><pre className="mono" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(e.details, null, 1)}</pre></div>}
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
