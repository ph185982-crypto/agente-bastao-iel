"use client";
// Senha provisória: o administrador escolhe uma ou deixa a Central gerar. No próximo login a pessoa cria a própria.
import { useActionState, useState } from "react";
import { gerarSenhaTemporariaAcao } from "./acoes-senha";

export function SenhaTemporaria({ email, pendente }: { email: string; pendente: boolean }) {
  const [state, action, pending] = useActionState(gerarSenhaTemporariaAcao, null);
  const [copiada, setCopiada] = useState(false);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <form action={action} onSubmit={(e) => { if (!confirm(`Definir uma senha provisória para ${email}? A senha atual deixa de valer.`)) e.preventDefault(); else setCopiada(false); }}>
        <input type="hidden" name="email" value={email} />
        <div className="field"><label htmlFor={`sp-${email}`}>Senha provisória</label>
          <div className="btn-row" style={{ flexWrap: "nowrap" }}>
            <input id={`sp-${email}`} name="escolhida" type="text" autoComplete="off" spellCheck={false} minLength={8} maxLength={72} placeholder="Vazio: a Central gera uma" style={{ flex: 1, minWidth: 0 }} />
            <button className="btn btn-sm" disabled={pending}>{pending ? "Salvando…" : "Definir"}</button>
          </div>
        </div>
        {pendente && !state?.senha && <span className="pill small" style={{ marginLeft: 8 }}>aguardando a troca</span>}
      </form>
      {state?.erro && <div className="notice danger small" role="alert">{state.erro}</div>}
      {state?.senha && (
        <div className="notice small" role="status">
          <div>Senha provisória (aparece só agora):</div>
          <div className="btn-row" style={{ marginTop: 6 }}>
            <code style={{ fontSize: 15, userSelect: "all" }}>{state.senha}</code>
            <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard.writeText(state.senha!).then(() => setCopiada(true))}>{copiada ? "Copiada" : "Copiar"}</button>
          </div>
          <div className="muted" style={{ marginTop: 6 }}>Ao entrar, a pessoa cria a própria senha. Antes disso, nada mais abre.</div>
        </div>
      )}
    </div>
  );
}
