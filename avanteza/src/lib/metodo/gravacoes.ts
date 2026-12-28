// Metodologia → Reuniões gravadas: banco e as rotas (a sessão chega pronta, para os testes conferirem as permissões).
import { rawQuery } from "@/lib/db/client";
import type { Session } from "@/lib/session";
import { eventosBrutos } from "@/lib/agenda/google";
import { podeAdministrarMetodo, podeVerMetodo } from "./acesso";
import { gravadasNaAgenda, validarGravacao, type DadosGravacao, type Gravacao } from "./gravacoes-base";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, titulo, dia::text as dia, video_id, anotacoes_id";
const DIAS_ATRAS = 14;

export async function listarGravacoes(sess: Session): Promise<Gravacao[]> {
  if (!podeVerMetodo(sess)) return [];
  return rawQuery<Gravacao>(`select ${COLS} from avanteza.metodo_gravacoes order by dia desc, criada_em desc`);
}

const auditar = (ator: string, event: string, details: Record<string, unknown>) =>
  rawQuery("insert into avanteza.audit_log (event, actor, details) values ($1,$2,$3)", [event, ator, JSON.stringify(details)]);

/** Guarda uma reunião nova ou altera (com id): por exemplo, para pôr o vídeo que só ficou pronto depois. */
export async function salvarGravacao(ator: string, d: DadosGravacao, id?: string | null): Promise<Gravacao | null> {
  if (id && !UUID.test(id)) return null;
  const v = [d.titulo, d.dia, d.video_id, d.anotacoes_id];
  const [g] = id
    ? await rawQuery<Gravacao>(`update avanteza.metodo_gravacoes set titulo = $1, dia = $2, video_id = $3, anotacoes_id = $4 where id = $5 returning ${COLS}`, [...v, id])
    : await rawQuery<Gravacao>(`insert into avanteza.metodo_gravacoes (titulo, dia, video_id, anotacoes_id, criada_por) values ($1,$2,$3,$4,$5) returning ${COLS}`, [...v, ator]);
  if (g) await auditar(ator, id ? "metodo_gravacao_alterada" : "metodo_gravacao_criada", { id: g.id, titulo: g.titulo });
  return g ?? null;
}

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });

export function negarNaoAdmin(sess: Session | null, req: Request): Response | null {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeAdministrarMetodo(sess)) return json({ error: "Só o administrador pode fazer isto." }, 403);
  const origem = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  let igual = !origem;
  try { igual ||= new URL(origem!).host === host; } catch { /* origem inválida */ }
  return igual ? null : json({ error: "origem recusada" }, 403);
}

/** GET: reuniões da própria agenda, dos últimos dias, que o Meet gravou (para escolher com um toque). */
export async function rotaGravadasNaAgenda(sess: Session | null, req: Request): Promise<Response> {
  const negado = negarNaoAdmin(sess, req);
  if (negado) return negado;
  const agora = Date.now();
  try { return json({ reunioes: gravadasNaAgenda(await eventosBrutos(sess!.email, new Date(agora - DIAS_ATRAS * 86_400_000).toISOString(), new Date(agora).toISOString())).slice(0, 8) }); }
  catch { return json({ reunioes: [] }); } // sem Google conectado: a janela continua funcionando com os links
}

/** POST { id?, titulo, dia, video, anotacoes }: cria ou altera. */
export async function gravarPedido(ator: string, corpo: Record<string, unknown> | null): Promise<Response> {
  const v = validarGravacao(corpo ?? {});
  if (!v.ok) return json({ error: v.erro }, 400);
  const g = await salvarGravacao(ator, v.dados, typeof corpo?.id === "string" ? corpo.id : null);
  return g ? json({ ok: true, gravacao: g }) : json({ error: "Reunião não encontrada." }, 404);
}
export async function rotaSalvarGravacao(sess: Session | null, req: Request): Promise<Response> {
  return negarNaoAdmin(sess, req) ?? gravarPedido(sess!.email, (await req.json().catch(() => null)) as Record<string, unknown> | null);
}

/** DELETE: tira da Metodologia. O arquivo continua no Google Drive. */
export async function rotaTirarGravacao(sess: Session | null, req: Request, id: string): Promise<Response> {
  const negado = negarNaoAdmin(sess, req);
  if (negado) return negado;
  const [g] = UUID.test(id) ? await rawQuery<Gravacao>(`delete from avanteza.metodo_gravacoes where id = $1 returning ${COLS}`, [id]) : [];
  if (!g) return json({ error: "Reunião não encontrada." }, 404);
  await auditar(sess!.email, "metodo_gravacao_tirada", { ...g });
  return json({ ok: true });
}
