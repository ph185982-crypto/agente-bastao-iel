"use client";
import { useEffect } from "react";
import { deveAtualizar, emUso, FORA_MS } from "@/lib/shell/app-vivo";

const ler = () => { try { return sessionStorage.getItem("avz-versao-central"); } catch { return null; } };

/** Mantém o app na versão publicada (regras em lib/shell/app-vivo.ts). Não desenha nada. */
export function AppVivo() {
  useEffect(() => {
    let saiu = 0;
    const conferir = async () => {
      const publicada = await fetch("/api/health", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j as { versao?: string } | null)?.versao).catch(() => null);
      const quadro = document.querySelector<HTMLIFrameElement>(".com-quadro iframe");
      let dentro: Document | null = null, caminho = "";
      try { dentro = quadro?.contentDocument ?? null; caminho = dentro ? dentro.location.pathname + dentro.location.search : ""; } catch { /* quadro de outra origem */ }
      if (!deveAtualizar({ minha: process.env.NEXT_PUBLIC_VERSAO ?? "", publicada, jaTentei: ler(), emUso: emUso(document) || (dentro !== null && emUso(dentro)) })) return;
      try { sessionStorage.setItem("avz-versao-central", publicada as string); } catch { /* sem armazenamento */ }
      // No Comercial, volta para a mesma tela do quadro (ex.: a conversa que estava aberta).
      if (caminho.startsWith("/comercial/")) window.location.replace(`/comercial?${new URLSearchParams({ aba: new URLSearchParams(window.location.search).get("aba") ?? "", ir: caminho })}`);
      else window.location.reload();
    };
    const mudou = () => {
      if (document.visibilityState === "hidden") { saiu = Date.now(); return; }
      if (saiu && Date.now() - saiu >= FORA_MS) void conferir();
      saiu = 0;
    };
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, []);
  return null;
}
