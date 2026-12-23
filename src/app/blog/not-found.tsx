import Link from "next/link";

export default function TextoNaoEncontrado() {
  return (
    <div className="card blog-recado">
      <h1>Texto não encontrado</h1>
      <p>O endereço mudou ou o texto saiu do ar.</p>
      <div className="btn-row"><Link className="btn btn-orange" href="/blog">Ver todos os textos</Link></div>
    </div>
  );
}
