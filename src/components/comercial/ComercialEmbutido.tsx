"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** nativa: tela da própria Central (ex.: Calendário = Agenda integrada), desenhada pelo servidor no lugar do quadro. */
export type AbaComercial = { id: string; nome: string; caminho: string; nativa?: boolean };

/** Aba cujo caminho é o começo do endereço aberto no quadro (o mais longo vence). */
export function abaDoCaminho(abas: AbaComercial[], pathname: string): AbaComercial | undefined {
  return abas
    .filter((a) => pathname === a.caminho || pathname.startsWith(`${a.caminho}/`))
    .sort((x, y) => y.caminho.length - x.caminho.length)[0];
}

/**
 * Comercial dentro da Central: abas no topo e a tela do Vendedor IA (mesmo endereço, /comercial/*) num quadro logo
 * abaixo, sem sair do menu da Central. O Vendedor IA esconde o próprio menu quando está dentro do quadro.
 */
export function ComercialEmbutido({ abas, inicial, children }: { abas: AbaComercial[]; inicial: string; children?: ReactNode }) {
  const nativa = abas.find((a) => a.id === inicial)?.nativa === true;
  const quadro = useRef<HTMLIFrameElement>(null);
  const [ativa, setAtiva] = useState(inicial);
  const [src, setSrc] = useState(() => abas.find((a) => a.id === inicial && !a.nativa)?.caminho ?? abas.find((a) => !a.nativa)?.caminho ?? "");
  const [carregando, setCarregando] = useState(true);
  const [atual, setAtual] = useState(src);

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
    setAtual(caminho + busca);
    const a = abaDoCaminho(abas, caminho);
    if (a && a.id !== ativa) { setAtiva(a.id); marcarNaUrl(a.id); }
  };

  useEffect(() => { setCarregando(true); }, [src]);

  return (
    <div className="com-embutido">
      <div className="com-topo">
        <nav className="tabs com-abas" aria-label="Comercial">
          {abas.map((a) => (
            <a
              key={a.id}
              href={`/comercial?aba=${a.id}`}
              aria-current={a.id === ativa ? "page" : undefined}
              // Aba nativa (ou saindo dela): navegação normal, o servidor desenha a tela. Entre quadros: troca sem recarregar.
              onClick={(e) => { if (nativa || a.nativa) return; e.preventDefault(); abrir(a); }}
            >
              {a.nome}
            </a>
          ))}
        </nav>
        <a className="icon-btn com-nova-aba" href={nativa ? (abas.find((a) => a.id === inicial)?.caminho ?? "/comercial") : atual} target="_blank" rel="noopener" title="Abrir em nova aba" aria-label="Abrir em nova aba">↗</a>
      </div>
      {nativa ? <div className="com-nativa">{children}</div> : (
      <div className="com-quadro" aria-busy={carregando}>
        {carregando && <div className="com-carregando muted small" role="status">Carregando…</div>}
        <iframe
          ref={quadro}
          src={src}
          title={`Comercial — ${abas.find((a) => a.id === ativa)?.nome ?? ""}`}
          onLoad={aoCarregar}
          allow="clipboard-write; microphone; camera; autoplay"
        />
      </div>
      )}
    </div>
  );
}
