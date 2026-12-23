"use client";
import { useActionState, useState } from "react";
import { trocarMinhaSenhaAcao } from "./acoes";

export function FormSenha({ temporaria }: { temporaria: boolean }) {
  const [state, action, pending] = useActionState(trocarMinhaSenhaAcao, null);
  const [ver, setVer] = useState(false);
  const tipo = ver ? "text" : "password";
  return (
    <form action={action} className="card stack" style={{ maxWidth: 460 }}>
      {!temporaria && (
        <div className="field"><label htmlFor="ms-atual">Senha atual</label><input id="ms-atual" name="atual" type={tipo} autoComplete="current-password" required /></div>
      )}
      <div className="field"><label htmlFor="ms-nova">Nova senha (mínimo 10 caracteres)</label><input id="ms-nova" name="nova" type={tipo} autoComplete="new-password" minLength={10} required /></div>
      <div className="field"><label htmlFor="ms-conf">Repita a nova senha</label><input id="ms-conf" name="confirma" type={tipo} autoComplete="new-password" minLength={10} required /></div>
      <label className="check small"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar as senhas</label>
      {state?.erro && <div className="notice danger small" role="alert">{state.erro}</div>}
      <button className="btn btn-orange" disabled={pending}>{pending ? "Salvando…" : "Salvar minha senha"}</button>
    </form>
  );
}
