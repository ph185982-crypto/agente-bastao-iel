"use client";
// Janela de escrever: e-mail novo ou resposta. Só sai no clique em Enviar.
import { useRef, useState } from "react";
import { MAX_ANEXOS, MAX_ANEXOS_BYTES, MAX_ASSUNTO, MAX_TEXTO, tamanho } from "@/lib/email/base";
import { api } from "./api";

export interface Rascunho { titulo: string; para: string; cc: string; assunto: string; responder: string | null }

export function Escrever({ inicio, fechar, enviado }: { inicio: Rascunho; fechar: () => void; enviado: () => void }) {
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [copias, setCopias] = useState(Boolean(inicio.cc));
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const enviando = useRef(false); // trava o segundo clique antes de a tela redesenhar
  const entrada = useRef<HTMLInputElement>(null);

  const sair = () => { if (!enviando.current && (!(texto.trim() || arquivos.length) || window.confirm("Descartar este e-mail?"))) fechar(); };

  function anexar(l: FileList | null) {
    const todos = [...arquivos, ...Array.from(l ?? [])];
    if (entrada.current) entrada.current.value = "";
    if (todos.length > MAX_ANEXOS) return setErro(`No máximo ${MAX_ANEXOS} anexos.`);
    if (todos.reduce((n, a) => n + a.size, 0) > MAX_ANEXOS_BYTES) return setErro("Os anexos passam de 4 MB. Mande o link do Drive.");
    setErro(null); setArquivos(todos);
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando.current) return;
    const f = new FormData(e.currentTarget);
    f.delete("anexos");
    for (const a of arquivos) f.append("anexos", a, a.name);
    if (inicio.responder) f.set("responder", inicio.responder);
    if (!String(f.get("assunto") ?? "").trim() && !window.confirm("Enviar sem assunto?")) return;
    enviando.current = true; setOcupado(true); setErro(null);
    try { await api("/api/email/enviar", { method: "POST", body: f }); enviado(); }
    catch (x) { setErro(x instanceof Error ? x.message : "Não foi possível."); setOcupado(false); enviando.current = false; }
  }

  return (
    <div className="op-fundo" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); sair(); } }}>
      <form className="op-janela em-escrever" role="dialog" aria-modal="true" aria-label={inicio.titulo} onSubmit={enviar}>
        <div className="topo"><h2>{inicio.titulo}</h2><button type="button" className="op-x" aria-label="Fechar" onClick={sair}>✕</button></div>
        <div className="em-linha">
          <label htmlFor="em-para">Para</label>
          <input id="em-para" name="para" type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={inicio.para} autoFocus={!inicio.para} />
          {!copias && <button type="button" className="em-cc" onClick={() => setCopias(true)}>Cc e Cco</button>}
        </div>
        {copias && (
          <>
            <div className="em-linha"><label htmlFor="em-cc">Cc</label><input id="em-cc" name="cc" type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={inicio.cc} /></div>
            <div className="em-linha"><label htmlFor="em-cco">Cco</label><input id="em-cco" name="cco" type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} /></div>
          </>
        )}
        <div className="em-linha"><label htmlFor="em-assunto">Assunto</label><input id="em-assunto" name="assunto" type="text" maxLength={MAX_ASSUNTO} defaultValue={inicio.assunto} /></div>
        <textarea name="texto" aria-label="Mensagem" rows={10} maxLength={MAX_TEXTO} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus={Boolean(inicio.para)} />
        {arquivos.length > 0 && (
          <ul className="em-anexos">
            {arquivos.map((a, i) => (
              <li key={`${a.name}-${i}`}><span className="nome">{a.name}</span><span className="muted small">{tamanho(a.size)}</span>
                <button type="button" className="op-x" aria-label={`Tirar ${a.name}`} onClick={() => setArquivos(arquivos.filter((_, k) => k !== i))}>✕</button></li>
            ))}
          </ul>
        )}
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        <div className="op-rodape">
          <button className="btn btn-orange" disabled={ocupado}>{ocupado ? "Enviando…" : "Enviar"}</button>
          <button type="button" className="btn btn-ghost" disabled={ocupado} onClick={() => entrada.current?.click()}>Anexar</button>
          <input ref={entrada} type="file" name="anexos" multiple hidden onChange={(e) => anexar(e.target.files)} />
        </div>
      </form>
    </div>
  );
}
