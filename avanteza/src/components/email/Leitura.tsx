"use client";
// Leitura de uma conversa: a mensagem mais nova aberta e as outras recolhidas. O HTML do e-mail só aparece dentro de um
// iframe sandbox sem script e sem a origem da Central (documentoDoEmail).
import { useMemo, useState } from "react";
import {
  QUADRO_SANDBOX, assuntoDaResposta, dataCurta, dataLonga, destinatariosDaResposta, documentoDoEmail, escreverPessoas, mostrarPessoa, tamanho,
  type Acao, type Conversa, type Mensagem,
} from "@/lib/email/base";
import type { Rascunho } from "./Escrever";

function Texto({ t }: { t: string }) {
  return (
    <div className="em-texto">
      {t.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g).map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow">{p}</a> : p))}
    </div>
  );
}

function Corpo({ m }: { m: Mensagem }) {
  const [imagens, setImagens] = useState(false);
  const doc = useMemo(() => (m.html === null ? "" : documentoDoEmail(m.html, imagens)), [m.html, imagens]);
  return (
    <div className="em-corpo">
      <div className="em-para small muted">
        {m.de.nome && <span>{m.de.email}</span>}
        {m.para.length > 0 && <span>Para: {m.para.map(mostrarPessoa).join(", ")}</span>}
        {m.cc.length > 0 && <span>Cc: {m.cc.map(mostrarPessoa).join(", ")}</span>}
        <span>{dataLonga(m.data)}</span>
      </div>
      {m.anexos.length > 0 && (
        <ul className="em-anexos">
          {m.anexos.map((a) => (
            <li key={a.parte}><a className="nome" href={`/api/email/anexo?mensagem=${m.id}&parte=${encodeURIComponent(a.parte)}`}>{a.nome}</a><span className="muted small">{tamanho(a.tamanho)}</span></li>
          ))}
        </ul>
      )}
      {m.imagens && !imagens && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImagens(true)}>Mostrar imagens</button>}
      {m.html !== null
        ? <iframe key={String(imagens)} className="em-quadro" title={`Mensagem de ${mostrarPessoa(m.de)}`} sandbox={QUADRO_SANDBOX} referrerPolicy="no-referrer" srcDoc={doc} />
        : <Texto t={m.texto} />}
      {m.grande && <p className="notice">Mensagem grande demais para abrir inteira aqui. Abra no Gmail.</p>}
    </div>
  );
}

export function Leitura({ c, eu, ocupado, agir, voltar, responder }: { c: Conversa; eu: string; ocupado: boolean; agir: (a: Acao) => void; voltar: () => void; responder: (r: Rascunho) => void }) {
  const enviaveis = c.mensagens.filter((m) => !m.rascunho);
  const ultima = enviaveis[enviaveis.length - 1] ?? c.mensagens[c.mensagens.length - 1];
  const [aberta, setAberta] = useState<string | null>(ultima.id);
  const alvo = enviaveis.find((m) => m.id === aberta) ?? enviaveis[enviaveis.length - 1];
  const todos = alvo ? destinatariosDaResposta(alvo, eu, true) : null;
  const abrirResposta = (geral: boolean) => {
    if (!alvo) return;
    const d = destinatariosDaResposta(alvo, eu, geral);
    responder({ titulo: geral ? "Responder a todos" : "Responder", para: escreverPessoas(d.para), cc: escreverPessoas(d.cc), assunto: assuntoDaResposta(c.assunto === "(sem assunto)" ? "" : c.assunto), responder: alvo.id });
  };
  return (
    <article className="em-leitura" aria-label={c.assunto}>
      <div className="em-acoes">
        <button type="button" className="btn btn-ghost btn-sm em-voltar" onClick={voltar}>Voltar</button>
        {alvo && <button type="button" className="btn btn-sm" onClick={() => abrirResposta(false)}>Responder</button>}
        {todos && todos.para.length + todos.cc.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => abrirResposta(true)}>Responder a todos</button>}
        <span className="em-vao" />
        {c.naLixeira
          ? <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => agir("restaurar")}>Restaurar</button>
          : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => agir(c.naEntrada ? "arquivar" : "desarquivar")}>{c.naEntrada ? "Arquivar" : "Mover para Entrada"}</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => agir("nao_lida")}>Não lida</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={() => agir("lixeira")}>Lixeira</button>
            </>
          )}
      </div>
      <h2>{c.assunto}</h2>
      <ol className="em-mensagens">
        {c.mensagens.map((m) => (
          <li key={m.id} data-aberta={m.id === aberta || undefined}>
            <button type="button" className="em-cab" aria-expanded={m.id === aberta} onClick={() => setAberta(m.id === aberta ? null : m.id)}>
              <b>{m.de.email === eu.toLowerCase() ? "eu" : mostrarPessoa(m.de)}</b>
              {m.rascunho && <span className="pill pill-outline">Rascunho</span>}
              {m.id !== aberta && <span className="trecho muted">{m.trecho}</span>}
              <time className="muted small">{dataCurta(m.data)}</time>
            </button>
            {m.id === aberta && <Corpo m={m} />}
          </li>
        ))}
      </ol>
    </article>
  );
}
