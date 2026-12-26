"use client";
// Tela de erro (error boundary do Next.js): quando um componente quebra, a pessoa vê o que aconteceu em português e um
// botão para tentar de novo, nunca a tela de erro crua. O detalhe técnico vai só para o console/log.
import Link from "next/link";
import { useEffect } from "react";

export function ErroDaTela({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[tela] erro de componente", { mensagem: error.message, digest: error.digest, pilha: error.stack });
  }, [error]);
  return (
    <div className="login-wrap" role="alert">
      <div className="login-box" style={{ textAlign: "center" }}>
        <div className="card">
          <div className="eyebrow">Algo deu errado</div>
          <h1>Esta tela não abriu direito</h1>
          <p className="muted" style={{ margin: "10px 0 18px" }}>
            Seus dados estão salvos. Tente de novo; se continuar, avise o suporte com o código abaixo.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-orange" onClick={reset}>Tentar de novo</button>
            <Link href="/" className="btn">Voltar ao início</Link>
          </div>
          {error.digest ? <p className="small muted" style={{ marginTop: 14 }}>Código: {error.digest}</p> : null}
        </div>
      </div>
    </div>
  );
}
