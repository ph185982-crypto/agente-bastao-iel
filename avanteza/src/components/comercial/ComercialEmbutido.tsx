"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import type { AbaComercial } from "@/lib/comercial/abas";
import { EVENTO_MENU } from "@/lib/shell/evento-menu";

export type { AbaComercial };

/** Aba cujo caminho é o começo do endereço aberto no quadro (o mais longo vence). */
export function abaDoCaminho(abas: AbaComercial[], pathname: string): AbaComercial | undefined {
  return abas
    .filter((a) => pathname === a.caminho || pathname.startsWith(`${a.caminho}/`))
    .sort((x, y) => y.caminho.length - x.caminho.length)[0];
}

/**
 * Comercial dentro da Central: a tela do Vendedor IA (mesmo endereço, /comercial/*) num quadro, sem sair do menu da
 * Central e sem moldura: ocupa a tela toda ao lado do menu (28/12/2026). `ir`: tela que abre primeiro (ex.: a oportunidade vinda da Agenda). Quem troca de tela é o menu lateral: ele avisa pelo EVENTO_MENU e o quadro muda sem recarregar a página. O Vendedor IA esconde o próprio menu quando está dentro do quadro.
 */
export function ComercialEmbutido({ abas, inicial, ir, children }: { abas: AbaComercial[]; inicial: string; ir?: string | null; children?: ReactNode }) {
  const nativa = abas.find((a) => a.id === inicial)?.nativa === true;
  const quadro = useRef<HTMLIFrameElement>(null);
  const [ativa, setAtiva] = useState(inicial);
  const [src, setSrc] = useState(() => ir ?? abas.find((a) => a.id === inicial && !a.nativa)?.caminho ?? abas.find((a) => !a.nativa)?.caminho ?? "");
  const [carregando, setCarregando] = useState(true);

  const marcarNaUrl = useCallback((id: string) => {
    try { window.history.replaceState(null, "", `/comercial?aba=${encodeURIComponent(id)}`); } catch { /* sem histórico */ }
  }, []);

  const abrir = (a: AbaComercial) => {
    setAtiva(a.id);
    marcarNaUrl(a.id);
    setCarregando(true);
    // Mesmo endereço de novo (ex.: clicou na aba já aberta depois de navegar dentro dela): força recarregar.
    if (src === a.caminho && quadro.current) quadro.current.src = a.caminho;
    else setSrc(a.caminho);
  };

  const aoCarregar = () => {
    setCarregando(false);
    // A tela nova pede de novo, se precisar. Quando ela já abriu numa conversa, o pedido chegou antes deste aviso.
    let conversa = false;
    try { conversa = quadro.current?.contentDocument?.body?.dataset.chatOpen === "true"; } catch { /* outra origem */ }
    document.documentElement.toggleAttribute("data-tela-inteira", conversa);
    let caminho = "";
    let busca = "";
    try {
      caminho = quadro.current?.contentWindow?.location.pathname ?? "";
      busca = quadro.current?.contentWindow?.location.search ?? "";
    } catch { return; /* outra origem: não deveria acontecer */ }
    if (!caminho) return;
    // Sessão da Central venceu (ou um link levou para fora do Comercial): abre na página inteira, não dentro do quadro.
    if (!caminho.startsWith("/comercial") && !caminho.startsWith("/sso/")) {
      window.location.assign(caminho + busca);
      return;
    }
    const a = abaDoCaminho(abas, caminho);
    if (a && a.id !== ativa) { setAtiva(a.id); marcarNaUrl(a.id); }
  };

  useEffect(() => { setCarregando(true); }, [src]);

  // Celular: com uma conversa aberta, o Vendedor IA pede a tela inteira (somem a barra de cima e a de baixo, como no WhatsApp).
  useEffect(() => {
    const d = document.documentElement;
    const aoReceber = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== quadro.current?.contentWindow || e.data?.tipo !== "comercial:tela-inteira") return;
      d.toggleAttribute("data-tela-inteira", e.data.ligada === true);
    };
    window.addEventListener("message", aoReceber);
    return () => { window.removeEventListener("message", aoReceber); d.removeAttribute("data-tela-inteira"); };
  }, []);

  // Clique no menu lateral: entre telas do quadro troca aqui mesmo; Reunião comercial (nativa) segue a navegação normal.
  useEffect(() => {
    if (nativa) return;
    const aoEscolher = (e: Event) => {
      const [caminho, q] = String((e as CustomEvent<string>).detail).split("?");
      if (caminho !== "/comercial") return;
      const id = new URLSearchParams(q).get("aba");
      const a = id ? abas.find((x) => x.id === id) : abas[0];
      if (!a || a.nativa) return;
      e.preventDefault();
      abrir(a);
    };
    window.addEventListener(EVENTO_MENU, aoEscolher);
    return () => window.removeEventListener(EVENTO_MENU, aoEscolher);
  });

  const nome = abas.find((a) => a.id === ativa)?.nome ?? "Comercial";
  if (nativa) return <div className="com-embutido"><div className="com-nativa">{children}</div></div>;
  return (
    <div className="com-embutido com-cheio">
      <h1 className="sr-only">{nome}</h1>
      <div className="com-quadro" aria-busy={carregando}>
        {carregando && <div className="com-carregando muted small" role="status">Carregando…</div>}
        <iframe
          ref={quadro}
          src={src}
          title={`Comercial — ${nome}`}
          onLoad={aoCarregar}
          allow="clipboard-write; microphone; camera; autoplay"
        />
      </div>
    </div>
  );
}
