"use client";
// Formulário de inscrição nas novidades do blog. Envia para POST /api/blog/inscrever (JSON). A resposta de sucesso é
// sempre a mesma, com e-mail novo ou repetido (não revela quem já está na lista). O campo "site" é uma isca para robô:
// fica fora da tela, fora da ordem do teclado e escondido do leitor de tela; gente não preenche.
import { useId, useState } from "react";

type Estado = { tipo: "parado" } | { tipo: "enviando" } | { tipo: "ok" } | { tipo: "erro"; texto: string };

export function Inscricao({ titulo = "Receba as novidades por e-mail", texto = "Um resumo simples do que muda para quem tem empresa. Sem enrolação." }: { titulo?: string; texto?: string }) {
  const id = useId();
  const [estado, setEstado] = useState<Estado>({ tipo: "parado" });

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (estado.tipo === "enviando") return;
    const fd = new FormData(e.currentTarget);
    setEstado({ tipo: "enviando" });
    try {
      const res = await fetch("/api/blog/inscrever", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: String(fd.get("email") ?? ""), nome: String(fd.get("nome") ?? ""), site: String(fd.get("site") ?? "") }),
      });
      const r = (await res.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (r?.ok) setEstado({ tipo: "ok" });
      else setEstado({ tipo: "erro", texto: r?.erro || "Não foi possível inscrever agora. Tente de novo em instantes." });
    } catch {
      setEstado({ tipo: "erro", texto: "Sem conexão. Confira a internet e tente de novo." });
    }
  }

  return (
    <section className="card blog-inscricao" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>{titulo}</h2>
      <p>{texto}</p>
      {estado.tipo === "ok" ? (
        <p className="notice ok blog-form-aviso" role="status">Enviamos um e-mail para você confirmar a inscrição.</p>
      ) : (
        <form className="blog-form" onSubmit={enviar}>
          <div className="blog-form-campos">
            <div className="field">
              <label htmlFor={`${id}-e`}>Seu e-mail</label>
              <input id={`${id}-e`} name="email" type="email" required maxLength={160} autoComplete="email" inputMode="email" placeholder="voce@empresa.com.br" />
            </div>
            <div className="field">
              <label htmlFor={`${id}-n`}>Seu nome <span className="blog-opcional">(opcional)</span></label>
              <input id={`${id}-n`} name="nome" type="text" maxLength={80} autoComplete="given-name" />
            </div>
          </div>
          <div className="blog-isca" aria-hidden="true">
            <label htmlFor={`${id}-s`}>Site</label>
            <input id={`${id}-s`} name="site" type="text" tabIndex={-1} autoComplete="off" />
          </div>
          <button className="btn btn-orange" type="submit" disabled={estado.tipo === "enviando"}>{estado.tipo === "enviando" ? "Enviando…" : "Quero receber"}</button>
          {estado.tipo === "erro" && <p className="notice danger blog-form-aviso" role="alert">{estado.texto}</p>}
        </form>
      )}
      <p className="blog-form-nota">Você recebe as novidades do blog e pode sair quando quiser.</p>
    </section>
  );
}
