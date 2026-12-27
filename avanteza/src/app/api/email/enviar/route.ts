// E-mail: envia pela conta de quem está logado. Só é chamada no clique em Enviar; nada aqui é automático.
import { MAX_ANEXOS, MAX_ANEXOS_BYTES, MAX_ASSUNTO, MAX_DESTINATARIOS, MAX_TEXTO, emailValido, lerPessoas } from "@/lib/email/base";
import { enviarEmail } from "@/lib/email/gmail";
import { respostaDeErro } from "@/lib/email/api";
import { json, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ANEXOS_BYTES + 400_000) return json({ error: "Os anexos passam de 4 MB." }, 413);
  let f: FormData;
  try { f = await req.formData(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const campo = (n: string) => { const v = f.get(n); return typeof v === "string" ? v : ""; };
  const [para, cc, cco] = ["para", "cc", "cco"].map((n) => lerPessoas(campo(n)));
  const todos = [...para, ...cc, ...cco];
  if (!todos.length) return json({ error: "Diga para quem vai o e-mail." }, 400);
  if (todos.length > MAX_DESTINATARIOS) return json({ error: `No máximo ${MAX_DESTINATARIOS} destinatários.` }, 400);
  const ruim = todos.find((p) => !emailValido(p.email));
  if (ruim) return json({ error: `Endereço inválido: ${ruim.email.slice(0, 80)}` }, 400);
  const assunto = campo("assunto"), texto = campo("texto");
  if (assunto.length > MAX_ASSUNTO) return json({ error: "O assunto está longo demais." }, 400);
  if (texto.length > MAX_TEXTO) return json({ error: "O texto está longo demais." }, 400);
  const arquivos = f.getAll("anexos").filter((a): a is File => a instanceof File && a.size > 0);
  if (arquivos.length > MAX_ANEXOS) return json({ error: `No máximo ${MAX_ANEXOS} anexos.` }, 400);
  if (arquivos.reduce((n, a) => n + a.size, 0) > MAX_ANEXOS_BYTES) return json({ error: "Os anexos passam de 4 MB." }, 413);
  if (!texto.trim() && !arquivos.length) return json({ error: "Escreva a mensagem." }, 400);
  try {
    const anexos = await Promise.all(arquivos.map(async (a) => ({ nome: a.name, tipo: a.type, bytes: Buffer.from(await a.arrayBuffer()) })));
    return json({ ok: true, ...(await enviarEmail(s.sess.email, { para, cc, cco, assunto, texto, responder: campo("responder") || null, anexos })) });
  } catch (e) { return respostaDeErro(e); }
}
