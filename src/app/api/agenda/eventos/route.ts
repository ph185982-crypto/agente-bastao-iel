// Agenda: GET ?de=AAAA-MM-DD&ate=AAAA-MM-DD lista os eventos do Google Agenda de quem está logado;
// POST cria uma reunião (com Meet e convites) nessa agenda.
import { GoogleDesconectado, criarReuniao, listarEventos } from "@/lib/agenda/google";
import { isData, validarReuniao } from "@/lib/agenda/google-base";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: false });
  if ("erro" in s) return s.erro;
  const u = new URL(req.url);
  const de = u.searchParams.get("de"); const ate = u.searchParams.get("ate");
  if (!isData(de) || !isData(ate) || ate < de) return json({ error: "Período inválido." }, 400);
  if (Date.parse(ate) - Date.parse(de) > 62 * 86_400_000) return json({ error: "Período longo demais (máx. 2 meses)." }, 400);
  try { return json({ eventos: await listarEventos(s.sess.email, de, ate) }); }
  catch (e) { return json({ error: msg(e), desconectado: e instanceof GoogleDesconectado }, e instanceof GoogleDesconectado ? 409 : 502); }
}

export async function POST(req: Request) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  const v = validarReuniao((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v.ok) return json({ error: v.erro }, 400);
  try { return json({ evento: await criarReuniao(s.sess.email, v.dados) }); }
  catch (e) { return json({ error: msg(e), desconectado: e instanceof GoogleDesconectado }, e instanceof GoogleDesconectado ? 409 : 502); }
}
