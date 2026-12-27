"use client";
// "Gerar senha temporária": a senha aparece uma vez, só aqui. No próximo login a pessoa cria a própria.
import { useActionState, useState } from "react";
import { gerarSenhaTemporariaAcao } from "./acoes-senha";

export function SenhaTemporaria({ email, pendente }: { email: string; pendente: boolean }) {
  const [state, action, pending] = useActionState(gerarSenhaTemporariaAcao, null);
  const [copiada, setCopiada] = useState(false);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <form action={action} onSubmit={(e) => { if (!confirm(`Gerar uma senha temporária para ${email}? A senha atual deixa de valer.`)) e.preventDefault(); else setCopiada(false); }}>
        <input type="hidden" name="email" value={email} />
        <button className="btn btn-sm btn-ghost" disabled={pending}>{pending ? "Gerando…" : "Gerar senha temporária"}</button>
        {pendente && !state?.senha && <span className="pill small" style={{ marginLeft: 8 }}>aguardando a troca</span>}
      </form>
      {state?.erro && <div className="notice danger small" role="alert">{state.erro}</div>}
      {state?.senha && (
        <div className="notice small" role="status">
          <div>Senha temporária (aparece só agora):</div>
          <div className="btn-row" style={{ marginTop: 6 }}>
            <code style={{ fontSize: 15, userSelect: "all" }}>{state.senha}</code>
            <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard.writeText(state.senha!).then(() => setCopiada(true))}>{copiada ? "Copiada" : "Copiar"}</button>
          </div>
          <div className="muted" style={{ marginTop: 6 }}>Passe para a pessoa por um canal seguro. Ao entrar, ela vai criar a própria senha.</div>
        </div>
      )}
    </div>
  );
}
