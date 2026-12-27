"use client";
// Caixa de e-mail: lista + leitura no computador, uma de cada vez no celular. O que está aberto fica no endereço
// (?pasta, ?q, ?c), então o Voltar do navegador e do celular funciona.
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shell/GlassCard";
import { CAIXAS, dataCurta, lerCaixa, type Acao, type Conversa, type ResumoConversa } from "@/lib/email/base";
import { ErroApi, api } from "./api";
import { ConectarGmail } from "./ConectarGmail";
import { Escrever, type Rascunho } from "./Escrever";
import { Leitura } from "./Leitura";

type Lista = { conversas: ResumoConversa[]; proxima: string | null; naoLidas: number | null };
const FEITO: Partial<Record<Acao, { txt: string; desfazer: Acao }>> = {
  arquivar: { txt: "Conversa arquivada.", desfazer: "desarquivar" }, desarquivar: { txt: "Conversa de volta na Entrada.", desfazer: "arquivar" },
  lixeira: { txt: "Conversa na lixeira.", desfazer: "restaurar" }, restaurar: { txt: "Conversa restaurada.", desfazer: "lixeira" },
};
const mandar = (id: string, acao: Acao) => api(`/api/email/conversas/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao }) });

export function CaixaEmail({ eu, aviso }: { eu: string; aviso: string | null }) {
  const sp = useSearchParams();
  const pasta = lerCaixa(sp.get("pasta")), q = sp.get("q") ?? "", c = sp.get("c");
  const [lista, setLista] = useState<Lista | null>(null);
  const [naoLidas, setNaoLidas] = useState(0);
  const [conversa, setConversa] = useState<Conversa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [reconectar, setReconectar] = useState<string | null>(null);
  const [recado, setRecado] = useState<{ txt: string; desfazer?: () => void } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [escrever, setEscrever] = useState<Rascunho | null>(null);
  const pedido = useRef(0);

  const ir = useCallback((m: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    p.delete("google");
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
    window.history.pushState(null, "", `/operacoes/email${p.size ? `?${p}` : ""}`);
  }, []);
  const falhou = useCallback((e: unknown) => {
    const m = e instanceof Error ? e.message : "Não foi possível.";
    if (e instanceof ErroApi && (e.tipo === "desconectado" || e.tipo === "sem_permissao")) setReconectar(m); else setErro(m);
  }, []);

  const carregar = useCallback(async (pagina?: string) => {
    const n = ++pedido.current;
    setCarregando(true);
    try {
      const p = new URLSearchParams({ pasta, ...(q && { q }), ...(pagina && { pagina }) });
      const l = await api<Lista>(`/api/email/conversas?${p}`);
      if (n !== pedido.current) return; // a pessoa já trocou de caixa
      setLista((a) => (pagina && a ? { ...l, conversas: [...a.conversas, ...l.conversas.filter((x) => !a.conversas.some((y) => y.id === x.id))] } : l));
      if (l.naoLidas !== null) setNaoLidas(l.naoLidas);
      setErro(null);
    } catch (e) { if (n === pedido.current) falhou(e); }
    if (n === pedido.current) setCarregando(false);
  }, [pasta, q, falhou]);

  useEffect(() => { setLista(null); void carregar(); }, [carregar]);
  // E-mail novo aparece sozinho: ao voltar para a aba e a cada 2 minutos com ela à vista.
  useEffect(() => {
    const ver = () => { if (document.visibilityState === "visible" && !document.querySelector(".em-escrever")) void carregar(); };
    const t = window.setInterval(ver, 120_000);
    document.addEventListener("visibilitychange", ver);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", ver); };
  }, [carregar]);

  const marcar = useCallback((id: string, naoLida: boolean) => setLista((l) => l && { ...l, conversas: l.conversas.map((x) => (x.id === id ? { ...x, naoLida } : x)) }), []);
  const abrir = useCallback(async (id: string, vale: () => boolean) => {
    try {
      const r = await api<Conversa>(`/api/email/conversas/${encodeURIComponent(id)}`);
      if (!vale()) return;
      setConversa(r); setErro(null);
      if (r.naoLida) { await mandar(id, "lida"); marcar(id, false); if (r.naEntrada) setNaoLidas((n) => Math.max(0, n - 1)); }
    } catch (e) { if (vale()) falhou(e); }
  }, [falhou, marcar]);
  useEffect(() => {
    setConversa(null);
    if (!c) return;
    let vivo = true;
    void abrir(c, () => vivo);
    return () => { vivo = false; };
  }, [c, abrir]);

  async function agir(acao: Acao) {
    if (!conversa) return;
    const { id, naEntrada } = conversa;
    setOcupado(true);
    try {
      await mandar(id, acao);
      if (acao === "nao_lida") { marcar(id, true); if (naEntrada) setNaoLidas((n) => n + 1); }
      const f = FEITO[acao];
      setRecado(f ? { txt: f.txt, desfazer: async () => { setRecado(null); try { await mandar(id, f.desfazer); if (acao === "lixeira" && naEntrada) await mandar(id, "desarquivar"); void carregar(); } catch (e) { falhou(e); } } } : null);
      ir({ c: null });
      if (f) void carregar();
    } catch (e) { falhou(e); }
    setOcupado(false);
  }

  const abrirEscrita = (r: Rascunho) => { setRecado(null); setEscrever(r); };

  async function desconectar() {
    if (!window.confirm("Desconectar seu Gmail da Central? Seus e-mails continuam no Gmail.")) return;
    try { await api("/api/email/desconectar", { method: "POST" }); window.location.assign("/operacoes/email"); } catch (e) { falhou(e); }
  }

  if (reconectar) return <><PageHeader title="E-mail" /><ConectarGmail eu={eu} aviso={reconectar} /></>;
  return (
    <div className="em" data-lendo={c ? "1" : undefined}>
      <PageHeader title="E-mail" actions={<button type="button" className="btn btn-orange" onClick={() => abrirEscrita({ titulo: "Novo e-mail", para: "", cc: "", assunto: "", responder: null })}>Novo e-mail</button>}>
        <p className="em-conta small muted">{eu} · <button type="button" onClick={desconectar}>Desconectar</button></p>
      </PageHeader>
      <div className="em-topo">
        <nav className="tabs" aria-label="Pastas">
          {CAIXAS.map((x) => (
            <a key={x.id} href={x.id === "entrada" ? "/operacoes/email" : `/operacoes/email?pasta=${x.id}`} aria-current={x.id === pasta ? "page" : undefined}
              onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); setRecado(null); ir({ pasta: x.id === "entrada" ? null : x.id, c: null }); }}>
              {x.nome}{x.id === "entrada" && naoLidas > 0 ? ` (${naoLidas})` : ""}
            </a>
          ))}
        </nav>
        <form className="em-busca" role="search" key={q} onSubmit={(e) => { e.preventDefault(); ir({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() || null, c: null }); }}>
          <input name="q" type="search" aria-label="Buscar e-mail" placeholder="Buscar" defaultValue={q} maxLength={300} enterKeyHint="search" />
          {q && <button type="button" className="btn btn-ghost btn-sm" onClick={() => ir({ q: null, c: null })}>Limpar</button>}
        </form>
        <button type="button" className="btn btn-ghost btn-sm" disabled={carregando} onClick={() => void carregar()}>{carregando ? "Atualizando…" : "Atualizar"}</button>
      </div>
      {aviso && sp.get("google") && <div className="notice" role="alert">{aviso}</div>}
      {erro && <div className="notice" role="alert">{erro}</div>}
      {recado && <div className="notice ok em-recado" role="status"><span>{recado.txt}</span>{recado.desfazer && <button type="button" className="btn btn-ghost btn-sm" onClick={recado.desfazer}>Desfazer</button>}</div>}
      <div className="em-grade">
        <div className="em-lista">
          {!lista ? (!erro && <p className="em-vazio muted" role="status">Carregando…</p>)
            : !lista.conversas.length && !lista.proxima ? <p className="em-vazio muted">{q ? "Nada encontrado." : "Nenhuma conversa aqui."}</p>
              : (
                <ul>
                  {lista.conversas.map((x) => (
                    <li key={x.id}>
                      <button type="button" data-nova={x.naoLida || undefined} aria-current={x.id === c ? "true" : undefined} onClick={() => { setRecado(null); if (x.id !== c) ir({ c: x.id }); }}>
                        <span className="l1"><span className="quem">{x.quem || "(sem remetente)"}{x.mensagens > 1 && <span className="n"> {x.mensagens}</span>}</span><time>{dataCurta(x.data)}</time></span>
                        <span className="assunto">{x.naoLida && <span className="sr-only">Não lida: </span>}{x.assunto}</span>
                        <span className="trecho">{x.trecho}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          {lista?.proxima && <button type="button" className="btn btn-ghost btn-sm em-mais" disabled={carregando} onClick={() => void carregar(lista.proxima!)}>Carregar mais</button>}
        </div>
        <div className="em-painel">
          {conversa ? <Leitura key={conversa.id} c={conversa} eu={eu} ocupado={ocupado} agir={agir} voltar={() => ir({ c: null })} responder={abrirEscrita} />
            : c ? <div className="em-vazio"><button type="button" className="btn btn-ghost btn-sm em-voltar" onClick={() => ir({ c: null })}>Voltar</button>{!erro && <p className="muted" role="status">Abrindo…</p>}</div>
              : <p className="em-vazio muted">Nenhuma conversa aberta.</p>}
        </div>
      </div>
      {escrever && <Escrever inicio={escrever} fechar={() => setEscrever(null)} enviado={() => { setEscrever(null); setRecado({ txt: "E-mail enviado." }); void carregar(); if (c) void abrir(c, () => true); }} />}
    </div>
  );
}
