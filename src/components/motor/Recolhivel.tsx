"use client";
// Seção recolhível que só MONTA o conteúdo quando aberta (o <details> comum deixa tudo no DOM mesmo fechado).
// Usada em "Atrasadas" (abre recolhida, com a contagem) e nos grupos de tarefas de mesmo título.
import { useState, type ReactNode } from "react";

export function Recolhivel({ resumo, children, aberto = false, className, id }: { resumo: ReactNode; children: ReactNode; aberto?: boolean; className?: string; id?: string }) {
  const [open, setOpen] = useState(aberto);
  return (
    <div className={["recolhivel", className, open ? "aberto" : ""].filter(Boolean).join(" ")} id={id}>
      <button type="button" className="recolhivel-topo" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true" className="seta">{open ? "▾" : "▸"}</span>{resumo}
      </button>
      {open && <div className="recolhivel-corpo">{children}</div>}
    </div>
  );
}
