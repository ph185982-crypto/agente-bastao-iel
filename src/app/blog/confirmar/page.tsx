// Confirmação da inscrição (link do e-mail, ?t=token). Só quem clica no link vira "ativo".
import type { Metadata } from "next";
import Link from "next/link";
import { confirmar } from "@/lib/emails/inscritos";
import { tentar } from "@/lib/blog/publico";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirmar inscrição", robots: { index: false } };

export default async function Confirmar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = (await searchParams).t;
  const ok = typeof t === "string" && t ? await tentar(() => confirmar(t), false) : false;
  return (
    <div className="card blog-recado" role="status">
      {ok ? (
        <>
          <h1>Inscrição confirmada</h1>
          <p>Pronto. Você vai receber as novidades do blog da Avanteza neste e-mail. Dá para sair quando quiser, pelo link no fim de cada mensagem.</p>
        </>
      ) : (
        <>
          <h1>Link inválido ou vencido</h1>
          <p>Não conseguimos confirmar por este link. Faça a inscrição de novo no blog e use o e-mail mais recente que enviamos.</p>
        </>
      )}
      <div className="btn-row"><Link className="btn btn-orange" href="/blog">Ir para o blog</Link></div>
    </div>
  );
}
