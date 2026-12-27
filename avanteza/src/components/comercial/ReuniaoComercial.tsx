"use client";

// Comercial › Reunião comercial: a apresentação para o cliente e, na sequência, o formulário do contrato (Vendedor IA).
// Passar da última tela abre o contrato. As duas etapas ficam montadas: voltar à apresentação não apaga o que foi digitado.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { enviarApresentacao } from "@/lib/apresentacao/dividir";
import "./reuniao.css";

const CONTRATO = "/comercial/contratos?novo=1";
type Etapa = "apresentacao" | "contrato";

export function ReuniaoComercial({ atual, podeTrocar }: { atual: { nome: string; versao: string } | null; podeTrocar: boolean }) {
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>("apresentacao");
  const [abriuContrato, setAbriuContrato] = useState(false);
  const [tela, setTela] = useState<{ n: number; total: number } | null>(null);
  const [cheia, setCheia] = useState(false);
  const [envio, setEnvio] = useState("");
  const [erro, setErro] = useState("");
  const palco = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLIFrameElement>(null);
  const contrato = useRef<HTMLIFrameElement>(null);

  const sairDaCheia = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setCheia(false);
  }, []);
  const irPara = useCallback((e: Etapa) => {
    if (e === "contrato") { sairDaCheia(); setAbriuContrato(true); }
    setEtapa(e);
    if (e === "apresentacao") setTimeout(() => deck.current?.focus(), 50);
  }, [sairDaCheia]);
  const tecla = (t: string) => deck.current?.contentWindow?.postMessage({ avz: "tecla", tecla: t }, "*");
  const avancar = () => (tela && tela.n === tela.total ? irPara("contrato") : tecla("ArrowRight"));

  // Recados da apresentação (iframe isolado): a tela atual, Esc e "passou da última".
  useEffect(() => {
    const ouvir = (m: MessageEvent) => {
      if (!deck.current || m.source !== deck.current.contentWindow) return;
      const d = m.data as { avz?: string; n?: number; total?: number } | null;
      if (d?.avz === "tela" && Number.isInteger(d.n) && Number.isInteger(d.total)) setTela({ n: d.n!, total: d.total! });
      else if (d?.avz === "fim") irPara("contrato");
      else if (d?.avz === "esc") sairDaCheia();
    };
    const mudou = () => { if (!document.fullscreenElement) setCheia(false); };
    window.addEventListener("message", ouvir);
    document.addEventListener("fullscreenchange", mudou);
    return () => { window.removeEventListener("message", ouvir); document.removeEventListener("fullscreenchange", mudou); };
  }, [irPara, sairDaCheia]);

  const apresentar = () => {
    setCheia(true); // sem tela cheia no aparelho (iPhone), a apresentação ocupa a janela inteira
    void palco.current?.requestFullscreen?.({ navigationUI: "hide" }).catch(() => undefined);
    deck.current?.focus();
  };

  // Sessão da Central venceu: o login abre na página inteira, não dentro do quadro.
  const aoCarregarContrato = () => {
    try {
      const l = contrato.current?.contentWindow?.location;
      if (l && l.pathname && l.pathname !== "blank" && !l.pathname.startsWith("/comercial") && !l.pathname.startsWith("/sso/")) window.location.assign(l.pathname + l.search);
    } catch { /* outra origem: não deveria acontecer */ }
  };

  const trocar = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setErro(""); setEnvio("Preparando…");
    try {
      await enviarApresentacao(await arquivo.text(), arquivo.name.replace(/\.html?$/i, ""), (q, corpo) => fetch(`/api/apresentacao${q}`, { method: "POST", body: corpo }),
        (feitos, total) => setEnvio(`Enviando ${feitos} de ${total}`));
      setTela(null);
      router.refresh();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível enviar."); }
    setEnvio("");
  };
  const botaoTrocar = podeTrocar && (
    <label className="btn btn-ghost btn-sm rc-trocar" aria-disabled={Boolean(envio)}>
      {envio || (atual ? "Trocar apresentação" : "Enviar apresentação")}
      <input type="file" accept=".html,text/html" className="sr-only" disabled={Boolean(envio)} onChange={(e) => { void trocar(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <div className="com-embutido">
      <div className="com-topo rc-topo">
        <h1>Reunião comercial</h1>
        <div className="rc-etapas" role="group" aria-label="Etapas da reunião">
          <button type="button" aria-pressed={etapa === "apresentacao"} onClick={() => irPara("apresentacao")}>1. Apresentação</button>
          <button type="button" aria-pressed={etapa === "contrato"} onClick={() => irPara("contrato")}>2. Contrato</button>
        </div>
      </div>
      {erro && <p className="notice danger" role="alert">{erro}</p>}

      <div className="rc-etapa" hidden={etapa !== "apresentacao"}>
        {atual ? (
          <>
            <div ref={palco} className={`com-quadro rc-palco${cheia ? " rc-cheia" : ""}`}>
              <iframe key={atual.versao} ref={deck} src={`/api/apresentacao/tela?v=${atual.versao}`} title={atual.nome} sandbox="allow-scripts allow-popups" allow="autoplay; fullscreen" />
              {cheia && <button type="button" className="btn btn-sm rc-sair" onClick={sairDaCheia}>Sair</button>}
            </div>
            <div className="rc-barra">
              <div className="rc-passos">
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Tela anterior" onClick={() => tecla("ArrowLeft")} disabled={tela?.n === 1}>←</button>
                <span className="muted" aria-live="polite">{tela ? `${tela.n} de ${tela.total}` : "Carregando…"}</span>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Próxima tela" onClick={avancar}>→</button>
              </div>
              <div className="rc-acoes">
                {botaoTrocar}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => irPara("contrato")}>Gerar contrato</button>
                <button type="button" className="btn btn-orange btn-sm" onClick={apresentar}>Apresentar em tela cheia</button>
              </div>
            </div>
          </>
        ) : (
          <div className="card rc-vazio">
            <p>Nenhuma apresentação por aqui ainda.</p>
            {botaoTrocar || <p className="muted">O administrador envia o arquivo por esta tela.</p>}
          </div>
        )}
      </div>

      {abriuContrato && (
        <div className="com-quadro" hidden={etapa !== "contrato"}>
          <iframe ref={contrato} src={CONTRATO} title="Gerar contrato" onLoad={aoCarregarContrato} allow="clipboard-write" />
        </div>
      )}
    </div>
  );
}
