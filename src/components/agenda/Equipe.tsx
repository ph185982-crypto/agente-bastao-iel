"use client";
// Agendas da equipe: escolher de quem ver a semana e pôr colegas numa reunião.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { COOKIE_AGENDAS, type PessoaAgenda } from "@/lib/agenda/equipe-base";

/** "Agendas": liga e desliga cada pessoa. A escolha fica guardada neste navegador. */
export function EscolherAgendas({ equipe, escolhidas }: { equipe: PessoaAgenda[]; escolhidas: string[] }) {
  const router = useRouter();
  const [ids, setIds] = useState(escolhidas);
  const [indo, comecar] = useTransition();
  function alternar(id: string) {
    const novo = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    if (!novo.length) return; // sempre fica pelo menos uma
    setIds(novo);
    const valor = novo.map((x) => (equipe.find((p) => p.id === x)?.eu ? "eu" : x)).join(".");
    document.cookie = `${COOKIE_AGENDAS}=${valor}; path=/; max-age=31536000; samesite=lax`;
    comecar(() => router.refresh());
  }
  return (
    <div className="ag-quem" role="group" aria-label="Agendas que aparecem na semana" aria-busy={indo}>
      <span className="small muted">Agendas</span>
      {equipe.map((p) => (
        <button key={p.id} type="button" className={`ag-pessoa${p.eu ? "" : " outra"}`} aria-pressed={ids.includes(p.id)} onClick={() => alternar(p.id)}>
          <span className="marca" aria-hidden="true" />{p.eu ? "Minha" : p.nome}
        </button>
      ))}
      {indo && <span className="small muted" role="status">Abrindo…</span>}
    </div>
  );
}

/** Pessoas da equipe para colocar na reunião. */
export function EquipeNaReuniao({ equipe, ids, mudar, children }: { equipe: PessoaAgenda[]; ids: string[]; mudar: (ids: string[]) => void; children?: React.ReactNode }) {
  if (!equipe.length) return null;
  return (
    <div className="field" role="group" aria-label="Equipe na reunião">
      <span className="ag-rotulo">Equipe na reunião</span>
      <div className="ag-quem dentro">
        {equipe.map((p) => (
          <button key={p.id} type="button" className="ag-pessoa outra" aria-pressed={ids.includes(p.id)} title={p.convite}
            onClick={() => mudar(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id])}>
            <span className="marca" aria-hidden="true" />{p.eu ? "Eu" : p.nome}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
