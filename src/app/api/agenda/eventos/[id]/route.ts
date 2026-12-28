// Agenda: uma reunião do Google Agenda de quem está logado.
// GET abre para editar · PATCH muda (os convidados são avisados pelo Google) · DELETE ?serie=1 cancela (todos os dias da série).
import { GoogleDesconectado, cancelarReuniao, editarReuniao, lerReuniao } from "@/lib/agenda/google";
import { validarReuniao } from "@/lib/agenda/google-base";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const falha = (e: unknown) => json({ error: msg(e) }, e instanceof GoogleDesconectado ? 409 : 400);

export async function GET(req: Request, { params }: Ctx) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  try { return json({ reuniao: await lerReuniao(s.sess.email, (await params).id) }); } catch (e) { return falha(e); }
}

export async function PATCH(req: Request, { params }: Ctx) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const d = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const diaInteiro = d.dia_inteiro === true;
  const v = validarReuniao(diaInteiro ? { ...d, hora: "00:00" } : d);
  if (!v.ok) return json({ error: v.erro }, 400);
  try { return json({ evento: await editarReuniao(s.sess.email, (await params).id, v.dados, { diaInteiro }) }); } catch (e) { return falha(e); }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  try { await cancelarReuniao(s.sess.email, (await params).id, { serie: new URL(req.url).searchParams.get("serie") === "1" }); return json({ ok: true }); } catch (e) { return falha(e); }
}
