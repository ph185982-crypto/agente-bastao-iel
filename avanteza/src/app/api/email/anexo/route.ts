// E-mail: baixa um anexo da própria caixa. Sempre como download, nunca aberto dentro da Central.
import { baixarAnexo } from "@/lib/email/gmail";
import { nomeNoCabecalho } from "@/lib/email/mime";
import { respostaDeErro } from "@/lib/email/api";
import { sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  const p = new URL(req.url).searchParams;
  try {
    const a = await baixarAnexo(s.sess.email, p.get("mensagem") ?? "", p.get("parte") ?? "");
    // Em pedaços: a Vercel corta respostas inteiras acima de 4,5 MB, mas não as enviadas em fluxo.
    let i = 0;
    const fluxo = new ReadableStream<Uint8Array>({
      pull(c) {
        if (i >= a.bytes.length) return c.close();
        c.enqueue(new Uint8Array(a.bytes.subarray(i, i + 262_144))); i += 262_144;
      },
    });
    return new Response(fluxo, { headers: {
      "content-type": "application/octet-stream", "content-disposition": `attachment; ${nomeNoCabecalho(a.nome)}`,
      "x-content-type-options": "nosniff", "cache-control": "no-store",
    } });
  } catch (e) { return respostaDeErro(e); }
}
