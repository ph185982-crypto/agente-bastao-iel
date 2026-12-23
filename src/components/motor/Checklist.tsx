"use client";
// Checklist do cartão: os itens (cada um é um formulário) só são montados quando a pessoa abre.
import { useState } from "react";
import { acaoRapidaForm } from "@/app/(equipe)/operacoes/motor-actions";

export function Checklist({ id, back, itens, criterio, pode }: { id: string; back: string; itens: { t: string; ok: boolean }[]; criterio: string | null; pode: boolean }) {
  const feitos = itens.filter((c) => c.ok).length;
  const [open, setOpen] = useState(feitos > 0 && feitos < itens.length);
  return (
    <div className="mini chk-det">
      <button type="button" className="chk-topo" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{itens.length > 0 ? `Checklist ${feitos}/${itens.length}` : "Critério de pronto"}</button>
      {open && (
        <>
          {itens.length > 0 && (
            <ul className="chk">
              {itens.map((c, i) => (
                <li key={i} className={c.ok ? "ok" : undefined}>
                  {pode ? (
                    <form action={acaoRapidaForm}>
                      <input type="hidden" name="id" value={id} /><input type="hidden" name="tipo" value="checklist" /><input type="hidden" name="back" value={back} />
                      <input type="hidden" name="indice" value={i} /><input type="hidden" name="ok" value={c.ok ? "0" : "1"} /><input type="hidden" name="anchor" value={`a-${id}`} />
                      <button aria-pressed={c.ok}><span className="box">{c.ok ? "✓" : ""}</span><span>{c.t}</span></button>
                    </form>
                  ) : (<span style={{ display: "inline-flex", gap: 8 }}><span className="box">{c.ok ? "✓" : ""}</span><span>{c.t}</span></span>)}
                </li>
              ))}
            </ul>
          )}
          {criterio && <div className="small muted" style={{ marginTop: 6 }}>Pronto quando: {criterio}</div>}
        </>
      )}
    </div>
  );
}
