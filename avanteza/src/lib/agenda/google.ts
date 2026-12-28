// Agenda (07/12): conexão de cada pessoa da equipe com o próprio Google Agenda (OAuth 2.0, refresh token cifrado com
// ENCRYPTION_KEY em avanteza.google_agenda) e as operações da tela: listar a semana, criar reunião (com Meet e convites)
// e cancelar. App OAuth do Google: GOOGLE_CALENDAR_CLIENT_ID / GOOGLE_CALENDAR_CLIENT_SECRET (as mesmas do Vendedor IA
// servem, com o endereço de retorno da Central cadastrado). Sem elas, a tela diz o nome das variáveis e nada quebra.
import { randomUUID } from "node:crypto";
import { rawQuery } from "@/lib/db/client";
import { decrypt, encrypt } from "@/lib/crypto";
import { appUrl, envOptional } from "@/lib/env";
import { ESCOPOS, OFFSET, corpoDaEdicao, corpoDoEvento, paraEdicao, paraEvento, type Evento, type GEvento, type Reuniao, type ReuniaoAberta } from "./google-base";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";

export const VARIAVEIS_GOOGLE = ["GOOGLE_CALENDAR_CLIENT_ID", "GOOGLE_CALENDAR_CLIENT_SECRET"] as const;

export class GoogleDesconectado extends Error {}

export function app(): { id: string; secret: string } | null {
  const id = envOptional("GOOGLE_CALENDAR_CLIENT_ID");
  const secret = envOptional("GOOGLE_CALENDAR_CLIENT_SECRET");
  return id && secret ? { id, secret } : null;
}

export const googleConfigurado = () => app() !== null;
export const retornoGoogle = () => `${appUrl()}/api/google/callback`;

async function audit(actor: string, event: string, clientId: string | null, details: Record<string, unknown> = {}) {
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,$3,$4)", [event, actor, clientId, JSON.stringify(details)]);
}

export interface EstadoGoogle { configurado: boolean; conectado: boolean; googleEmail: string | null }

export async function estadoGoogle(email: string): Promise<EstadoGoogle> {
  const r = await rawQuery<{ google_email: string | null }>("select google_email from avanteza.google_agenda where user_email = $1", [email.toLowerCase()]);
  return { configurado: googleConfigurado(), conectado: r.length > 0, googleEmail: r[0]?.google_email ?? null };
}

/** Link para a tela de permissão do Google (state contra CSRF guardado em cookie pela rota). */
export function urlDeConexao(state: string, dica?: string): string {
  const a = app();
  if (!a) throw new Error(`Falta configurar ${VARIAVEIS_GOOGLE.join(" e ")}.`);
  const u = new URL(AUTH);
  u.searchParams.set("client_id", a.id);
  u.searchParams.set("redirect_uri", retornoGoogle());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", ESCOPOS.join(" "));
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent"); // garante o refresh token
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  if (dica) u.searchParams.set("login_hint", dica);
  return u.toString();
}

/** Troca o código do retorno pelo refresh token e guarda (cifrado) para quem está logado. */
export async function concluirConexao(userEmail: string, code: string): Promise<string | null> {
  const a = app();
  if (!a) throw new Error(`Falta configurar ${VARIAVEIS_GOOGLE.join(" e ")}.`);
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: a.id, client_secret: a.secret, redirect_uri: retornoGoogle(), grant_type: "authorization_code" }),
  });
  const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!res.ok) throw new Error(`O Google recusou a conexão (${j.error ?? res.status}).`);
  if (!j.refresh_token) throw new Error("O Google não devolveu a autorização permanente. Tente conectar de novo.");
  if (j.scope && !j.scope.includes("calendar")) throw new Error("A permissão da agenda não foi marcada. Conecte de novo e marque a agenda.");
  let googleEmail: string | null = null;
  try { googleEmail = (JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8")) as { email?: string }).email ?? null; } catch { /* só informativo */ }
  await rawQuery(
    `insert into avanteza.google_agenda (user_email, google_email, refresh_token_enc) values ($1,$2,$3)
     on conflict (user_email) do update set google_email = excluded.google_email, refresh_token_enc = excluded.refresh_token_enc, atualizado_em = now()`,
    [userEmail.toLowerCase(), googleEmail, encrypt(j.refresh_token)],
  );
  tokens.delete(userEmail.toLowerCase());
  await audit(userEmail, "agenda_conectada", null, { google: googleEmail });
  return googleEmail;
}

const tokens = new Map<string, { token: string; ate: number }>();

async function tokenDeAcesso(userEmail: string): Promise<{ token: string; agenda: string }> {
  const email = userEmail.toLowerCase();
  const r = await rawQuery<{ refresh_token_enc: string; calendar_id: string }>("select refresh_token_enc, calendar_id from avanteza.google_agenda where user_email = $1", [email]);
  if (!r.length) throw new GoogleDesconectado("Conecte seu Google Agenda.");
  const agenda = r[0].calendar_id || "primary";
  const c = tokens.get(email);
  if (c && c.ate > Date.now() + 60_000) return { token: c.token, agenda };
  const a = app();
  if (!a) throw new Error(`Falta configurar ${VARIAVEIS_GOOGLE.join(" e ")}.`);
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: a.id, client_secret: a.secret, refresh_token: decrypt(r[0].refresh_token_enc), grant_type: "refresh_token" }),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === "invalid_grant") {
      // Permissão revogada ou expirada no Google: a conexão some e a tela volta a oferecer "Conectar".
      await rawQuery("delete from avanteza.google_agenda where user_email = $1", [email]);
      tokens.delete(email);
      throw new GoogleDesconectado("A conexão com o Google expirou ou foi removida. Conecte de novo.");
    }
    throw new Error(`O Google não respondeu (${j.error ?? res.status}). Tente de novo em instantes.`);
  }
  tokens.set(email, { token: j.access_token, ate: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return { token: j.access_token, agenda };
}

async function chamar<T>(userEmail: string, caminho: (agenda: string) => string, init?: RequestInit): Promise<T> {
  const { token, agenda } = await tokenDeAcesso(userEmail);
  const res = await fetch(`${API}${caminho(encodeURIComponent(agenda))}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init?.headers ?? {}) } });
  if (res.status === 204) return {} as T;
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number; errors?: { reason?: string }[] } };
  if (!res.ok) {
    const motivo = j.error?.errors?.[0]?.reason ?? "sem motivo";
    console.error(`[agenda] Google recusou ${init?.method ?? "GET"}: ${res.status} ${motivo}`); // sem título, e-mail nem token
    if (res.status === 401) { tokens.delete(userEmail.toLowerCase()); throw new Error("O Google pediu nova autorização. Tente de novo."); }
    if (res.status === 429 || /rateLimit|quota/i.test(motivo)) throw new Error("O Google está recebendo pedidos demais. Tente de novo em um minuto.");
    if (res.status === 403) throw new Error("O Google negou o acesso à agenda. Desconecte e conecte de novo, marcando a permissão da agenda.");
    if (res.status === 404 || res.status === 410) throw new Error("Esse evento não existe mais no Google Agenda.");
    throw new Error(`O Google Agenda recusou (${j.error?.message ?? res.status}).`);
  }
  return j;
}

/** Eventos entre dois dias (inclusive), já no formato da tela. */
export async function listarEventos(userEmail: string, de: string, ate: string): Promise<Evento[]> {
  const fimExclusivo = new Date(new Date(`${ate}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  const q = new URLSearchParams({ timeMin: `${de}T00:00:00${OFFSET}`, timeMax: `${fimExclusivo}T00:00:00${OFFSET}`, singleEvents: "true", orderBy: "startTime", maxResults: "2500", timeZone: "America/Sao_Paulo" });
  const j = await chamar<{ items?: unknown[] }>(userEmail, (a) => `/calendars/${a}/events?${q}`);
  return (j.items ?? []).map((g) => paraEvento(g as never)).filter((e): e is Evento => e !== null);
}

/** Cria a reunião no Google Agenda de quem está logado. Com convidados, o Google envia o convite por e-mail. */
export async function criarReuniao(userEmail: string, r: Reuniao): Promise<Evento> {
  let empresa: string | null = null;
  if (r.client_id) {
    const c = await rawQuery<{ name: string }>("select name from avanteza.clients where id = $1", [r.client_id]);
    if (!c.length) throw new Error("Empresa não encontrada.");
    empresa = c[0].name;
  }
  const q = new URLSearchParams({ sendUpdates: r.convidados.length ? "all" : "none", ...(r.meet && { conferenceDataVersion: "1" }) });
  const g = await chamar<Record<string, unknown>>(userEmail, (a) => `/calendars/${a}/events?${q}`, { method: "POST", body: JSON.stringify(corpoDoEvento(r, empresa, randomUUID())) });
  const ev = paraEvento(g as never);
  if (!ev) throw new Error("O Google não confirmou a reunião.");
  await audit(userEmail, "reuniao_criada", r.client_id, { evento: ev.id, titulo: ev.titulo, dia: r.data, hora: r.hora, convidados: r.convidados.length, meet: Boolean(ev.meet) });
  return ev;
}

async function abrirEvento(userEmail: string, eventoId: string): Promise<GEvento> {
  if (!/^[a-zA-Z0-9_-]{1,1024}$/.test(eventoId)) throw new Error("Evento inválido.");
  return chamar<GEvento>(userEmail, (a) => `/calendars/${a}/events/${encodeURIComponent(eventoId)}`);
}

/** Uma reunião com os campos que a janela de edição usa. */
export async function lerReuniao(userEmail: string, eventoId: string): Promise<ReuniaoAberta> {
  const r = paraEdicao(await abrirEvento(userEmail, eventoId));
  if (!r) throw new Error("Esse evento não existe mais no Google Agenda.");
  return r;
}

/** Edita a reunião (na que se repete, só aquele dia). Com convidados, o Google avisa a mudança. */
export async function editarReuniao(userEmail: string, eventoId: string, r: Reuniao): Promise<Evento> {
  const atual = await abrirEvento(userEmail, eventoId);
  const antes = paraEvento(atual);
  if (!antes) throw new Error("Esse evento não existe mais no Google Agenda.");
  if (!antes.meu) throw new Error("Só quem criou a reunião pode mudar. Peça a quem convidou você.");
  if (r.client_id && !(await rawQuery("select 1 from avanteza.clients where id = $1", [r.client_id])).length) throw new Error("Empresa não encontrada.");
  const corpo = corpoDaEdicao(atual, r, randomUUID());
  if (!Object.keys(corpo).length) return antes; // nada mudou
  const q = new URLSearchParams({ sendUpdates: r.convidados.length || antes.convidados ? "all" : "none", ...("conferenceData" in corpo && { conferenceDataVersion: "1" }) });
  const ev = paraEvento(await chamar<GEvento>(userEmail, (a) => `/calendars/${a}/events/${encodeURIComponent(eventoId)}?${q}`, { method: "PATCH", body: JSON.stringify(corpo) }));
  if (!ev) throw new Error("O Google não confirmou a mudança.");
  await audit(userEmail, "reuniao_editada", r.client_id, { evento: ev.id, titulo: ev.titulo, dia: ev.dia, hora: ev.inicio, convidados: r.convidados.length });
  return ev;
}

/**
 * Cancela (apaga) a reunião; com convidados, o Google avisa o cancelamento. `serie`: todos os dias da que se repete.
 * Reunião criada por outra pessoa só sai da agenda de quem pediu (ninguém é avisado).
 */
export async function cancelarReuniao(userEmail: string, eventoId: string, o: { serie?: boolean } = {}): Promise<void> {
  const g = await abrirEvento(userEmail, eventoId);
  const id = o.serie && g.recurringEventId ? g.recurringEventId : eventoId;
  const minha = paraEvento(g)?.meu ?? true;
  await chamar(userEmail, (a) => `/calendars/${a}/events/${encodeURIComponent(id)}?sendUpdates=${minha ? "all" : "none"}`, { method: "DELETE" });
  await audit(userEmail, "reuniao_cancelada", null, { evento: id });
}

// ─── Operações cruas usadas pela agenda integrada (reuniões semanais, ligações da IA e livre/ocupado) ──────────────
/** Cria um evento com o corpo pronto. sendUpdates "none": nenhum e-mail sai, salvo pedido explícito. */
export async function criarEventoBruto(userEmail: string, corpo: Record<string, unknown>, o: { meet?: boolean; avisar?: boolean } = {}): Promise<{ id: string; meet: string | null }> {
  const q = new URLSearchParams({ sendUpdates: o.avisar ? "all" : "none", ...(o.meet && { conferenceDataVersion: "1" }) });
  const g = await chamar<{ id?: string; hangoutLink?: string }>(userEmail, (a) => `/calendars/${a}/events?${q}`, { method: "POST", body: JSON.stringify(corpo) });
  if (!g.id) throw new Error("O Google não confirmou o evento.");
  return { id: g.id, meet: g.hangoutLink ?? null };
}

/** Atualiza (PATCH) um evento existente. */
export async function atualizarEventoBruto(userEmail: string, id: string, corpo: Record<string, unknown>, o: { meet?: boolean; avisar?: boolean } = {}): Promise<{ meet: string | null }> {
  const q = new URLSearchParams({ sendUpdates: o.avisar ? "all" : "none", ...(o.meet && { conferenceDataVersion: "1" }) });
  const g = await chamar<{ hangoutLink?: string }>(userEmail, (a) => `/calendars/${a}/events/${encodeURIComponent(id)}?${q}`, { method: "PATCH", body: JSON.stringify(corpo) });
  return { meet: g?.hangoutLink ?? null };
}

/** Apaga um evento; "não existe mais" conta como feito. */
export async function apagarEventoBruto(userEmail: string, id: string, o: { avisar?: boolean } = {}): Promise<void> {
  try { await chamar(userEmail, (a) => `/calendars/${a}/events/${encodeURIComponent(id)}?sendUpdates=${o.avisar ? "all" : "none"}`, { method: "DELETE" }); }
  catch (e) { if (!(e instanceof Error && /não existe mais/.test(e.message))) throw e; }
}

/** Eventos crus (instâncias) entre dois instantes ISO — base do livre/ocupado (escopo calendar.events basta). */
export async function eventosBrutos(userEmail: string, deIso: string, ateIso: string): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams({ timeMin: deIso, timeMax: ateIso, singleEvents: "true", orderBy: "startTime", maxResults: "250", timeZone: "America/Sao_Paulo" });
  const j = await chamar<{ items?: Record<string, unknown>[] }>(userEmail, (a) => `/calendars/${a}/events?${q}`);
  return j.items ?? [];
}

/** Desliga a conexão: revoga no Google (melhor esforço) e apaga o token guardado. */
export async function desconectarGoogle(userEmail: string): Promise<void> {
  const email = userEmail.toLowerCase();
  const r = await rawQuery<{ refresh_token_enc: string }>("delete from avanteza.google_agenda where user_email = $1 returning refresh_token_enc", [email]);
  tokens.delete(email);
  if (r.length) {
    // Revogar no Google derruba todas as permissões do app para a conta: se o E-mail (Operações → E-mail) ainda usa, só apaga aqui.
    const emailUsa = await rawQuery("select 1 from avanteza.email_conexao where user_email = $1", [email]).then((x) => x.length > 0).catch(() => false);
    if (!emailUsa) try { await fetch(REVOKE, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: decrypt(r[0].refresh_token_enc) }) }); } catch { /* já apagado aqui */ }
    await audit(userEmail, "agenda_desconectada", null, {});
  }
}
