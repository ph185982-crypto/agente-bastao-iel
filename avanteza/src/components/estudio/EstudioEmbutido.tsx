"use client";
// Estúdio dentro da Central (mesmo endereço, /estudio/*, num quadro). Sem login nem menu próprios: a sessão é a da Central e
// quem troca de tela é o menu lateral, por mensagem, sem recarregar o quadro (não perde o que está sendo editado).
import { useCallback, useEffect, useRef, useState } from "react";
import { EVENTO_MENU } from "@/lib/shell/evento-menu";
import { CAMINHO_CONTEUDO, abaEstudio, hrefEstudio } from "@/lib/estudio/abas";

export function EstudioEmbutido({ inicial, extra }: { inicial: string; extra?: string }) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const [ativa, setAtiva] = useState(inicial);
  const [src] = useState(() => `/estudio?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(extra)), tab: inicial })}`);
  const [carregando, setCarregando] = useState(true);

  const marcar = useCallback((id: string) => {
    setAtiva(id);
    try { window.history.replaceState(null, "", hrefEstudio(id)); } catch { /* sem histórico */ }
  }, []);

  useEffect(() => {
    const aoEscolher = (e: Event) => {
      const [caminho, q] = String((e as CustomEvent<string>).detail).split("?");
      if (caminho !== CAMINHO_CONTEUDO) return;
      const aba = abaEstudio(new URLSearchParams(q).get("aba") ?? undefined);
      if (!aba) return;
      e.preventDefault();
      quadro.current?.contentWindow?.postMessage({ tipo: "estudio:abrir-aba", aba: aba.id }, window.location.origin);
      marcar(aba.id);
    };
    const aoReceber = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== quadro.current?.contentWindow || e.data?.tipo !== "estudio:aba") return;
      if (abaEstudio(e.data.aba)) marcar(e.data.aba);
    };
    window.addEventListener(EVENTO_MENU, aoEscolher);
    window.addEventListener("message", aoReceber);
    return () => { window.removeEventListener(EVENTO_MENU, aoEscolher); window.removeEventListener("message", aoReceber); };
  }, [marcar]);

  return (
    <div className="com-embutido">
      <div className="com-topo"><h1>{abaEstudio(ativa)?.nome ?? "Conteúdo"}</h1></div>
      <div className="com-quadro" aria-busy={carregando}>
        {carregando && <div className="com-carregando muted small" role="status">Carregando…</div>}
        <iframe ref={quadro} src={src} title="Conteúdo" onLoad={() => setCarregando(false)} allow="clipboard-write; microphone; camera; autoplay; fullscreen" />
      </div>
    </div>
  );
}
