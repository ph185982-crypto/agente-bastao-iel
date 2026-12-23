"use client";
// Método: "Liberar para a equipe" / "Recolher" de uma aula (só administrador; o servidor confere de novo).
import { useState } from "react";
import { useRouter } from "next/navigation";

export function LiberarAula({ id, titulo, publicada }: { id: string; titulo: string; publicada: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function mudar() {
    const pergunta = publicada ? `Recolher “${titulo}”? A equipe deixa de ver a aula (o progresso e as provas ficam guardados).` : `Liberar “${titulo}” para a equipe?`;
    if (!window.confirm(pergunta)) return;
    setOcupado(true); setErro(null);
    const r = await fetch(`/api/metodo/aulas/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ publicada: !publicada }) });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setErro(j.error ?? "Não foi possível."); return; }
    router.refresh();
  }

  return (
    <span className="mt-liberar">
      <button className={publicada ? "btn btn-ghost btn-sm" : "btn btn-orange btn-sm"} type="button" onClick={mudar} disabled={ocupado}>
        {ocupado ? "…" : publicada ? "Recolher" : "Liberar para a equipe"}
      </button>
      {erro && <span className="op-erro small" role="alert">{erro}</span>}
    </span>
  );
}
