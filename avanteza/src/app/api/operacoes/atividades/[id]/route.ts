// Uma atividade do quadro. PATCH {op:"mover", status, motivo?} | {op:"item", indice, ok} | {op:"editar", ...dados} | {op:"arquivar"}.
import { arquivarAtividade, editarAtividade, marcarItem, moverAtividade, obterAtividade, proximaDaSerie, type DadosAtividade, type StatusQuadro } from "@/lib/operacoes/quadro";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  const a = await obterAtividade((await params).id);
  return a ? json(a) : json({ error: "Atividade não encontrada." }, 404);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { op?: string; status?: StatusQuadro; motivo?: string; indice?: number; ok?: boolean } & DadosAtividade;
  try {
    if (b.op === "mover") await moverAtividade(s.sess.email, id, b.status as StatusQuadro, b.motivo);
    else if (b.op === "item") await marcarItem(s.sess.email, id, Number(b.indice), b.ok === true);
    else if (b.op === "arquivar") await arquivarAtividade(s.sess.email, id);
    else if (b.op === "editar") await editarAtividade(s.sess.email, id, b);
    else return json({ error: "operação desconhecida" }, 400);
    const item = b.op === "arquivar" ? null : await obterAtividade(id);
    // concluiu uma que se repete: devolve também a próxima, para o quadro já mostrar
    const proxima = item?.status === "concluida" && item.repetir && b.op !== "item" ? await proximaDaSerie(id) : null;
    return json({ ok: true, item, proxima });
  } catch (e) { return json({ error: msg(e) }, 400); }
}
