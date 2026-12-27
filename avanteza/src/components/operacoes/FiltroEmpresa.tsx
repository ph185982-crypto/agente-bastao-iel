"use client";
// Filtro de empresa do Quadro: escolheu, já filtra (sem botão).
import { useRouter } from "next/navigation";

export function FiltroEmpresa({ valor, empresas, base }: { valor: string; empresas: { id: string; nome: string }[]; base: string }) {
  const router = useRouter();
  return (
    <select className="op-filtro" aria-label="Empresa" value={valor} onChange={(e) => router.push(e.target.value ? `${base}${base.includes("?") ? "&" : "?"}cli=${e.target.value}` : base)}>
      <option value="">Todas as empresas</option>
      {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
    </select>
  );
}
