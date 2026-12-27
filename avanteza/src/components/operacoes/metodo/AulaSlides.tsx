"use client";
// Metodologia: os slides de uma aula, para estudar ou apresentar em tela cheia.
// Cada slide é um iframe isolado (sandbox="", sem script; ver src/lib/metodo/quadro.ts), e por cima fica uma camada
// transparente: teclado, toque e clique são sempre da tela, nunca do conteúdo do slide.
// O slide atual e os vizinhos já ficam prontos, para a troca não piscar. O progresso é gravado aos poucos.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ToquePonteiro } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { comandoDaTecla, documentoDoSlide, escalaDoSlide, secaoDoSlide, SLIDE_ALTURA, SLIDE_LARGURA, type Comando } from "@/lib/metodo/quadro";
import { DesfazerCheckin } from "./DesfazerCheckin";
import { fonteDosSlides } from "./fonte";

interface SlideCheio { id: string; titulo: string; html: string; notas: string | null }
interface Props {
  id: string; slug: string; numero: number; titulo: string; css: string;
  slides: { id: string; titulo: string }[]; secoes: { titulo: string; inicio: number }[];
  inicial: number; concluida: boolean; podeMarcar: boolean;
}

/** As notas vêm em texto simples, com **negrito**. */
const comNegrito = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((x, k) => (k % 2 ? <b key={k}>{x}</b> : x));

export function AulaSlides(p: Props) {
  const router = useRouter();
  const total = p.slides.length;
  const [i, setI] = useState(p.inicial);
  const [prontos, setProntos] = useState<Map<string, SlideCheio>>(new Map());
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [fonte, setFonte] = useState<string | null>(null);
  const [concluida, setConcluida] = useState(p.concluida);
  const [concluindo, setConcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [apresentando, setApresentando] = useState(false);
  const [parado, setParado] = useState(false);
  const [notas, setNotas] = useState(false);
  const [janela, setJanela] = useState<Window | null>(null);
  const quadro = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0);

  const atual = p.slides[i];
  const slide = prontos.get(atual.id);
  const ultimo = i === total - 1;
  const secao = secaoDoSlide(p.secoes.map((s) => s.inicio), i);
  const ir = useCallback((n: number) => setI(Math.min(total - 1, Math.max(0, n))), [total]);

  // ─── Conteúdo: o atual e os vizinhos ───
  const pedidos = useRef(new Set<string>());
  useEffect(() => {
    const quero = [i, i + 1, i - 1].map((n) => p.slides[n]?.id).filter((x): x is string => !!x && !pedidos.current.has(x));
    if (!quero.length) return;
    quero.forEach((x) => pedidos.current.add(x));
    setFalhou(false);
    fetch(`/api/metodo/aulas/${p.id}/slides?ids=${quero.map(encodeURIComponent).join(",")}`)
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ slides: SlideCheio[] }>; })
      .then((j) => setProntos((m) => { const n = new Map(m); for (const s of j.slides) n.set(s.id, s); return n; }))
      .catch(() => { quero.forEach((x) => pedidos.current.delete(x)); setFalhou(true); });
  }, [i, p.id, p.slides, tentativa]);

  useEffect(() => {
    let vivo = true;
    const limite = setTimeout(() => vivo && setFonte((f) => f ?? ""), 1500);
    fonteDosSlides().then((f) => { if (vivo) setFonte((x) => x ?? f); });
    return () => { vivo = false; clearTimeout(limite); };
  }, []);

  // ─── Tamanho ───
  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const medir = () => setEscala(escalaDoSlide(el.clientWidth, el.clientHeight));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // No celular as seções ficam numa linha que rola: a atual aparece sempre.
  const lista = useRef<HTMLElement>(null);
  useEffect(() => {
    const l = lista.current; const b = l?.querySelector<HTMLElement>(".atual");
    if (l && b && l.scrollWidth > l.clientWidth) l.scrollTo({ left: b.offsetLeft - l.offsetLeft - 12, behavior: "smooth" });
  }, [secao]);

  // ─── Progresso (da própria pessoa) ───
  const pendentes = useRef(new Set<string>());
  const ondeEstou = useRef(atual.id);
  const gravar = useCallback(async (saindo = false) => {
    if (!p.podeMarcar || !pendentes.current.size) return true;
    const vistos = [...pendentes.current];
    pendentes.current.clear();
    const r = await fetch(`/api/metodo/aulas/${p.id}/progresso`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slide: ondeEstou.current, vistos }), keepalive: saindo,
    }).catch(() => null);
    if (!r?.ok) vistos.forEach((x) => pendentes.current.add(x));
    return !!r?.ok;
  }, [p.id, p.podeMarcar]);
  useEffect(() => {
    ondeEstou.current = atual.id;
    pendentes.current.add(atual.id);
    const t = setTimeout(() => void gravar(), 700);
    return () => clearTimeout(t);
  }, [atual.id, gravar]);
  useEffect(() => {
    const sair = () => { if (document.visibilityState === "hidden") void gravar(true); };
    document.addEventListener("visibilitychange", sair);
    return () => { document.removeEventListener("visibilitychange", sair); void gravar(true); };
  }, [gravar]);

  // ─── Apresentação ───
  const parar = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setApresentando(false); setNotas(false);
  }, []);
  const apresentar = useCallback(() => {
    setApresentando(true);
    quadro.current?.focus({ preventScroll: true });
    // Sem tela cheia no aparelho (iPhone), a apresentação ocupa a janela inteira.
    // No celular que deixa, a tela vira para deitada.
    void quadro.current?.requestFullscreen?.({ navigationUI: "hide" })
      .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape")).catch(() => undefined);
  }, []);
  useEffect(() => {
    const mudou = () => { if (!document.fullscreenElement) { setApresentando(false); setNotas(false); } };
    document.addEventListener("fullscreenchange", mudou);
    return () => document.removeEventListener("fullscreenchange", mudou);
  }, []);
  useEffect(() => {
    if (!apresentando) return;
    const antes = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    let t: ReturnType<typeof setTimeout>;
    const mexeu = () => { setParado(false); clearTimeout(t); t = setTimeout(() => setParado(true), 2500); };
    mexeu();
    window.addEventListener("pointermove", mexeu);
    window.addEventListener("pointerdown", mexeu);
    return () => {
      document.documentElement.style.overflow = antes;
      clearTimeout(t); setParado(false);
      window.removeEventListener("pointermove", mexeu); window.removeEventListener("pointerdown", mexeu);
    };
  }, [apresentando]);

  const comando = useCallback((c: Comando) => {
    if (c === "proximo") setI((n) => Math.min(total - 1, n + 1));
    else if (c === "anterior") setI((n) => Math.max(0, n - 1));
    else if (c === "primeiro") setI(0);
    else if (c === "ultimo") setI(total - 1);
    else if (c === "notas") setNotas((x) => !x);
    else if (c === "sair") parar();
    else if (apresentando) parar(); else apresentar();
  }, [apresentando, apresentar, parar, total]);

  const tecla = useCallback((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const alvo = e.target as Element | null;
    if (alvo?.closest?.("input, textarea, select, [contenteditable], [role=dialog], [role=menu]")) return;
    if (e.key === " " && alvo?.closest?.("button, a, summary")) return;
    const c = comandoDaTecla(e, apresentando);
    if (!c) return;
    e.preventDefault();
    comando(c);
  }, [apresentando, comando]);
  useEffect(() => {
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [tecla]);

  // ─── Notas de quem apresenta: em outra janela, para não aparecerem na tela projetada ───
  function abrirNotas() {
    if (janela && !janela.closed) { janela.focus(); return; }
    const w = window.open("", "", "width=560,height=680");
    if (!w) { setNotas((x) => !x); return; }
    for (const n of document.querySelectorAll('link[rel="stylesheet"], style')) w.document.head.appendChild(w.document.importNode(n, true));
    for (const a of document.documentElement.attributes) w.document.documentElement.setAttribute(a.name, a.value);
    w.document.title = `Notas: ${p.titulo}`;
    setJanela(w);
  }
  useEffect(() => {
    if (!janela) return;
    const fim = () => setJanela(null);
    janela.document.addEventListener("keydown", tecla);
    janela.addEventListener("pagehide", fim);
    return () => { janela.document?.removeEventListener("keydown", tecla); janela.removeEventListener("pagehide", fim); };
  }, [janela, tecla]);
  useEffect(() => () => { janela?.close(); }, [janela]);

  // ─── Toque ───
  const inicio = useRef<{ x: number; y: number } | null>(null);
  function soltar(e: ToquePonteiro) {
    const a = inicio.current; inicio.current = null;
    if (!a) return;
    const dx = e.clientX - a.x; const dy = e.clientY - a.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) comando(dx < 0 ? "proximo" : "anterior");
    else if (apresentando && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const c = e.currentTarget.getBoundingClientRect();
      comando(e.clientX - c.left < c.width / 3 ? "anterior" : "proximo");
    }
  }

  // ─── Check-in ───
  async function concluir() {
    setConcluindo(true); setErro(null);
    pendentes.current.add(atual.id);
    const ok = await gravar();
    const r = ok ? await fetch(`/api/metodo/aulas/${p.id}/progresso`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ concluir: true }) }).catch(() => null) : null;
    if (!r?.ok) {
      const j = await r?.json().catch(() => ({}));
      setConcluindo(false); setErro(j?.error ?? "Não foi possível concluir. Tente de novo.");
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    router.push(`/operacoes/metodo?feita=${p.slug}`);
    router.refresh();
  }

  const documentos = useMemo(() => {
    if (fonte === null) return [];
    return [i - 1, i, i + 1].flatMap((n) => {
      const s = p.slides[n] && prontos.get(p.slides[n].id);
      return s ? [{ n, id: s.id, titulo: s.titulo, doc: documentoDoSlide({ css: p.css, html: s.html, fonte }) }] : [];
    });
  }, [i, prontos, fonte, p.css, p.slides]);

  const final = !ultimo ? null
    : p.podeMarcar && !concluida
      ? <button className="btn btn-orange btn-sm" type="button" onClick={concluir} disabled={concluindo}>{concluindo ? "Concluindo…" : "Concluir aula"}</button>
      : <Link className="btn btn-ghost btn-sm" href="/operacoes/metodo">Voltar à trilha</Link>;

  const textoNotas = comNegrito(slide?.notas?.trim() || "Sem notas neste slide.");

  return (
    <div className="mt-pagina">
      <header className="mt-topo">
        <div className="mt-topo-txt">
          <Link className="mt-voltar" href="/operacoes/metodo">← Metodologia</Link>
          <h1>{p.titulo}</h1>
          {concluida && <div className="mt-topo-feita"><span className="pill pill-ok">Aula concluída</span><DesfazerCheckin id={p.id} titulo={p.titulo} aoDesfazer={() => setConcluida(false)} /></div>}
        </div>
        <div className="btn-row">
          <button className="btn btn-ghost btn-sm" type="button" onClick={abrirNotas} aria-pressed={!!janela || (notas && !apresentando)}>Notas</button>
          <button className={ultimo && !concluida && p.podeMarcar ? "btn btn-ghost btn-sm" : "btn btn-orange btn-sm"} type="button" onClick={apresentar}>Apresentar</button>
        </div>
      </header>

      <div className="mt-corpo">
        {p.secoes.length > 0 && (
          <nav ref={lista} className="mt-secoes" aria-label="Seções da aula">
            {p.secoes.map((s, k) => (
              <button key={s.inicio} type="button" className={k === secao ? "atual" : ""} aria-current={k === secao ? "true" : undefined} onClick={() => ir(s.inicio)}>
                <span>{s.titulo}</span><span className="n">{s.inicio + 1}</span>
              </button>
            ))}
          </nav>
        )}

        <div ref={quadro} className={`mt-quadro${apresentando ? " cheia" : ""}${apresentando && parado ? " parada" : ""}`} tabIndex={-1} role="group" aria-roledescription="apresentação" aria-label={p.titulo}>
          <div className="mt-area">
            <div ref={palco} className="mt-palco">
              {documentos.map((d) => (
                <iframe
                  key={d.id} sandbox="" srcDoc={d.doc} title={`Slide ${d.n + 1}: ${d.titulo}`} tabIndex={-1} aria-hidden={d.n !== i} referrerPolicy="no-referrer"
                  className={d.n === i ? "atual" : ""} style={{ width: SLIDE_LARGURA, height: SLIDE_ALTURA, transform: `translate(-50%, -50%) scale(${escala})` }}
                />
              ))}
              {(!slide || fonte === null) && (
                <div className="mt-espera" role="status">
                  {falhou ? <button className="btn btn-sm" type="button" onClick={() => setTentativa((n) => n + 1)}>Não abriu. Tentar de novo</button> : "Abrindo o slide…"}
                </div>
              )}
              {slide && <div className="mt-toque" onPointerDown={(e) => { inicio.current = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }} onPointerUp={soltar} onPointerCancel={() => { inicio.current = null; }} />}
            </div>
            {notas && <div className="mt-notas" role="note" aria-label="Notas do slide">{textoNotas}</div>}
          </div>

          <div className="mt-avanco" aria-hidden="true"><span style={{ width: `${((i + 1) / total) * 100}%` }} /></div>
          <span className="mt-canto" aria-hidden="true">{i + 1} / {total}</span>
          <div className="mt-barra">
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => comando("anterior")} disabled={i === 0}>← Anterior</button>
            <p className="mt-conta-slide"><b aria-live="polite"><span className="sr-only">Slide </span>{i + 1} / {total}</b><span className="muted">{atual.titulo}</span></p>
            {apresentando && <button className="btn btn-ghost btn-sm" type="button" onClick={() => comando("notas")} aria-pressed={notas}>Notas</button>}
            {apresentando && <button className="btn btn-ghost btn-sm" type="button" onClick={parar}>Sair</button>}
            {final ?? <button className="btn btn-sm mt-prox" type="button" onClick={() => comando("proximo")}>Próximo →</button>}
          </div>
          {erro && <p className="op-erro small" role="alert">{erro}</p>}
        </div>
      </div>

      {janela && createPortal(
        <div className="mt-janela">
          <p className="muted"><b>{i + 1} / {total}</b> {atual.titulo}</p>
          <div className="mt-janela-txt">{textoNotas}</div>
          {p.slides[i + 1] && <p className="muted small">A seguir: {p.slides[i + 1].titulo}</p>}
          <div className="btn-row">
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => comando("anterior")} disabled={i === 0}>← Anterior</button>
            <button className="btn btn-sm" type="button" onClick={() => comando("proximo")} disabled={ultimo}>Próximo →</button>
          </div>
        </div>, janela.document.body)}
    </div>
  );
}
