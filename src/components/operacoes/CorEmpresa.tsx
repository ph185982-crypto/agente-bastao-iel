"use client";
// Escolha da cor da empresa nos cartões do quadro (ficha da Carteira). Sem escolha, a cor é automática.
import { useState } from "react";
import { CORES, corDaEmpresa } from "@/lib/operacoes/quadro-base";

export function CorEmpresa({ clientId, inicial, leitura = false }: { clientId: string; inicial: number | null; leitura?: boolean }) {
  const [cor, setCor] = useState<number | null>(inicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const atual = corDaEmpresa(clientId, cor);
  async function escolher(nova: number | null) {
    const antes = cor;
    setCor(nova); setAviso(null);
    const r = await fetch(`/api/operacoes/clientes/${clientId}/cor`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cor: nova }) });
    if (!r.ok) { setCor(antes); setAviso((await r.json().catch(() => ({}))).error ?? "Não foi possível salvar a cor."); }
  }
  return (
    <div className="op-cores" role="radiogroup" aria-label="Cor da empresa no quadro">
      {CORES.map((c) => (
        <button key={c.hue} type="button" role="radio" aria-checked={atual === c.hue} aria-label={c.nome} title={c.nome} disabled={leitura}
          className={`op-cor ${atual === c.hue ? "ativa" : ""}`} style={{ ["--cor" as string]: c.hue } as React.CSSProperties} onClick={() => void escolher(c.hue)} />
      ))}
      {cor !== null && !leitura && <button type="button" className="btn btn-sm btn-ghost" onClick={() => void escolher(null)}>Automática</button>}
      {aviso && <span className="small" role="alert">{aviso}</span>}
    </div>
  );
}
