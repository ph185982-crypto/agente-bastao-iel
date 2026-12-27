"use client";
// A foto (ou logo) com o botão de trocar: a imagem é reduzida no navegador (512 px) antes de enviar.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Foto, type FotoProps } from "./Foto";

const LADO = 512;
async function reduzir(arq: File, cobrir: boolean): Promise<Blob> {
  const bmp = await createImageBitmap(arq);
  const c = document.createElement("canvas");
  if (cobrir) { // foto de pessoa: quadrado, um pouco acima do centro (rosto)
    const l = Math.min(bmp.width, bmp.height);
    c.width = c.height = Math.min(LADO, l);
    c.getContext("2d")!.drawImage(bmp, (bmp.width - l) / 2, (bmp.height - l) * 0.25, l, l, 0, 0, c.width, c.height);
  } else {
    const f = Math.min(1, LADO / Math.max(bmp.width, bmp.height));
    c.width = Math.max(1, Math.round(bmp.width * f)); c.height = Math.max(1, Math.round(bmp.height * f));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  }
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, cobrir ? "image/jpeg" : "image/webp", 0.9));
  if (!blob) throw new Error("Não deu para ler esta imagem.");
  return blob;
}

export function TrocarFoto({ rotulo, ...foto }: FotoProps & { rotulo: string }) {
  const [v, setV] = useState(foto.v);
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const router = useRouter();
  async function enviar(arq: File | undefined) {
    if (!arq) return;
    setErro(null); setIndo(true);
    try {
      const r = await fetch(`/api/imagens/${foto.tipo}/${foto.id}`, { method: "POST", body: await reduzir(arq, foto.tipo === "usuario") });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Não foi possível enviar.");
      setV(j.v); router.refresh();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível enviar."); }
    finally { setIndo(false); if (campo.current) campo.current.value = ""; }
  }
  return (
    <span className="trocar-foto">
      <button type="button" onClick={() => campo.current?.click()} disabled={indo} aria-label={rotulo} title={rotulo}>
        <Foto {...foto} v={v} /><span className="lapis" aria-hidden="true">{indo ? "…" : "✎"}</span>
      </button>
      <input ref={campo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void enviar(e.target.files?.[0])} />
      {erro && <span className="small" role="alert" style={{ color: "var(--danger)" }}>{erro}</span>}
    </span>
  );
}
