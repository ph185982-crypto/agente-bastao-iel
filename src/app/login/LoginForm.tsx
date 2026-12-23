"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { login } from "@/app/actions";
import { Logo } from "@/components/Logo";

/** Login (etapa 6): sem botão de tema (o tema segue o sistema ou a escolha feita lá dentro), senha com "mostrar" e
 *  "Esqueci minha senha" explicando como pedir uma nova (não há envio de e-mail automático). */
export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, null);
  const [ver, setVer] = useState(false);
  return (
    <div className="login-wrap">
      <div className="login-box">
        <Logo sub size={36} />
        <p className="muted" style={{ marginTop: 16 }}>Entre para ver suas tarefas de hoje.</p>
        <form action={action} className="card stack">
          <input type="hidden" name="next" value={next} />
          <div className="field"><label htmlFor="e">E-mail</label><input id="e" name="email" type="email" autoComplete="email" defaultValue={state?.email ?? ""} key={state?.email ?? "vazio"} required /></div>
          <div className="field">
            <label htmlFor="p">Senha</label>
            <div className="senha-campo">
              <input id="p" name="password" type={ver ? "text" : "password"} autoComplete="current-password" required />
              <button type="button" className="btn btn-ghost btn-sm senha-ver" aria-controls="p" aria-pressed={ver} onClick={() => setVer((v) => !v)}>
                {ver ? "Ocultar" : "Mostrar"}<span className="sr-only"> senha</span>
              </button>
            </div>
          </div>
          {state?.error && <div className="notice danger small" role="alert">{state.error}</div>}
          <button className="btn btn-orange" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
          <Link href="/login/esqueci" className="login-esqueci">Esqueci minha senha</Link>
        </form>
      </div>
    </div>
  );
}
