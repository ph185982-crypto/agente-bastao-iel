// Sair da lista (link do rodapé dos e-mails, ?t=token). Abrir a página NÃO descadastra: mostra a pergunta e um botão;
// o botão envia o formulário (server action em ./actions.ts) e só então a pessoa sai.
import type { Metadata } from "next";
import Link from "next/link";
import { Submit } from "@/components/Submit";
import { sairDaLista } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sair da lista", robots: { index: false } };

export default async function Sair({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const t = typeof sp.t === "string" ? sp.t : "";
  const feito = typeof sp.feito === "string" ? sp.feito : "";
  const tokenValido = /^[\w-]{16,80}$/.test(t);

  if (feito === "1") {
    return (
      <div className="card blog-recado" role="status">
        <h1>Pronto, você não recebe mais nossos e-mails.</h1>
        <p>Se mudar de ideia, é só se inscrever de novo no blog.</p>
        <div className="btn-row"><Link className="btn" href="/blog">Ir para o blog</Link></div>
      </div>
    );
  }
  if (feito === "0" || !tokenValido) {
    return (
      <div className="card blog-recado" role="status">
        <h1>Link inválido ou vencido</h1>
        <p>Não conseguimos achar a sua inscrição por este link. Use o link “Sair da lista” do e-mail mais recente que você recebeu.</p>
        <div className="btn-row"><Link className="btn" href="/blog">Ir para o blog</Link></div>
      </div>
    );
  }
  return (
    <div className="card blog-recado">
      <h1>Quer sair da lista?</h1>
      <p>Você deixa de receber os e-mails do blog da Avanteza. Vale na hora e você pode voltar quando quiser.</p>
      <form action={sairDaLista}>
        <input type="hidden" name="t" value={t} />
        <div className="btn-row">
          <Submit className="btn btn-orange">Sair da lista</Submit>
          <Link className="btn btn-ghost" href="/blog">Continuar recebendo</Link>
        </div>
      </form>
    </div>
  );
}
