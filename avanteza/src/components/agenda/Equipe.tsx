"use client";
// Agendas da equipe: escolher de quem ver a semana e pôr colegas numa reunião.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { COOKIE_AGENDAS, type PessoaAgenda } from "@/lib/agenda/equipe-base";
import { Foto } from "@/components/Foto";
import { TrocarFoto } from "@/components/TrocarFoto";

/** De quem ver a agenda: a foto liga e desliga cada pessoa. A escolha fica guardada neste navegador. Sem foto, dá para colocar ali mesmo. */
export function EscolherAgendas({ equipe, escolhidas, admin }: { equipe: PessoaAgenda[]; escolhidas: string[]; admin: boolean }) {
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
    <div className="agn-pessoas" role="group" aria-label="De quem ver a agenda" aria-busy={indo}>
      {equipe.map((p) => {
        const foto = { tipo: "usuario" as const, id: p.id, nome: p.nome, v: p.foto ?? null, tamanho: 48 };
        const trocar = !p.foto && (p.eu || admin);
        return (
          <div key={p.id} className={`agn-pessoa${ids.includes(p.id) ? " ligada" : ""}`}>
            {trocar && <TrocarFoto {...foto} rotulo={`Colocar a foto de ${p.nome}`} />}
            <button type="button" aria-pressed={ids.includes(p.id)} aria-label={`Agenda de ${p.nome}${p.eu ? " (você)" : ""}`} onClick={() => alternar(p.id)}>
              {!trocar && <Foto {...foto} />}
              <span className="nome">{p.nome}<small>{p.eu ? "Você" : p.conectado ? "Equipe" : "Sem Google"}</small></span>
              <span className="marca" aria-hidden="true" />
            </button>
          </div>
        );
      })}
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
