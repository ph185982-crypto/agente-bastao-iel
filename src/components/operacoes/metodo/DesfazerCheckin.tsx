"use client";
// Metodologia: desfaz o check-in da própria pessoa numa aula (os slides vistos ficam).
import { useState } from "react";
import { useRouter } from "next/navigation";

export function DesfazerCheckin({ id, titulo, aoDesfazer }: { id: string; titulo: string; aoDesfazer?: () => void }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function desfazer() {
    setOcupado(true); setErro(null);
    const r = await fetch(`/api/metodo/aulas/${id}/progresso`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ concluir: false }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setOcupado(false);
    if (!r?.ok) { setErro(j?.error ?? "Não foi possível desfazer."); return; }
    aoDesfazer?.();
    router.refresh();
  }
  return (
    <span className="mt-desfazer">
      <button className="btn btn-ghost btn-sm" type="button" onClick={desfazer} disabled={ocupado} aria-label={`Desfazer a conclusão de ${titulo}`}>{ocupado ? "Desfazendo…" : "Desfazer"}</button>
      {erro && <span className="op-erro small" role="alert">{erro}</span>}
    </span>
  );
}
