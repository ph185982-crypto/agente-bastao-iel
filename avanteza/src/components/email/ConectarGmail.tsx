/** Quem ainda não conectou (ou perdeu a permissão): um botão só. */
export function ConectarGmail({ eu, aviso, pode = true }: { eu: string; aviso?: string | null; pode?: boolean }) {
  return (
    <>
      {aviso && <div className="notice" role="alert" style={{ marginTop: 12 }}>{aviso}</div>}
      {pode && (
        <div className="em-conectar">
          <p>{eu}</p>
          <a className="btn btn-orange" href="/api/google/conectar?para=email">Conectar meu Gmail</a>
        </div>
      )}
    </>
  );
}
