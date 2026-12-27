// E-mail: conexão de cada pessoa com o próprio Gmail. Usa o mesmo app do Google e o mesmo endereço de retorno da Agenda
// (/api/google/callback), pedindo só o escopo a mais. A conta do Google TEM que ser a do e-mail da sessão.
import { rawQuery } from "@/lib/db/client";
import { decrypt, encrypt } from "@/lib/crypto";
import { VARIAVEIS_GOOGLE, app, googleConfigurado, retornoGoogle } from "@/lib/agenda/google";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
/** Ler, organizar e enviar. Não apaga de vez (a lixeira do Gmail guarda 30 dias). */
export const ESCOPO_GMAIL = "https://www.googleapis.com/auth/gmail.modify";

export type TipoErro = "desconectado" | "sem_permissao" | "api_desligada" | "bloqueado" | "limite" | "nao_achou" | "invalido" | "google" | "envio_incerto";
/** Erro com mensagem pronta para a pessoa (nunca leva token nem resposta crua do Google). */
export class ErroEmail extends Error { constructor(readonly tipo: TipoErro, msg: string) { super(msg); } }
export class ContaErrada extends Error {}
export class SemEscopo extends Error {}

const semApp = () => new Error(`Falta configurar ${VARIAVEIS_GOOGLE.join(" e ")}.`);

export async function auditar(actor: string, event: string, details: Record<string, unknown> = {}) {
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,null,$3)", [event, actor, JSON.stringify(details)]);
}

export interface EstadoEmail { configurado: boolean; conectado: boolean; banco: boolean }
export async function estadoEmail(email: string): Promise<EstadoEmail> {
  try {
    const r = await rawQuery("select 1 from avanteza.email_conexao where user_email = $1", [email.toLowerCase()]);
    return { configurado: googleConfigurado(), conectado: r.length > 0, banco: true };
  } catch (e) {
    if (!faltaAtualizarBanco(e) && !/email_conexao/.test(e instanceof Error ? e.message : "")) throw e;
    return { configurado: googleConfigurado(), conectado: false, banco: false };
  }
}

export function urlDeConexaoEmail(state: string, email: string): string {
  const a = app();
  if (!a) throw semApp();
  const u = new URL(AUTH);
  for (const [k, v] of Object.entries({
    client_id: a.id, redirect_uri: retornoGoogle(), response_type: "code", scope: `openid email ${ESCOPO_GMAIL}`,
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", login_hint: email, state,
  })) u.searchParams.set(k, v);
  return u.toString();
}

export async function concluirConexaoEmail(userEmail: string, code: string): Promise<void> {
  const a = app();
  if (!a) throw semApp();
  const eu = userEmail.toLowerCase();
  const res = await fetch(TOKEN, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ code, client_id: a.id, client_secret: a.secret, redirect_uri: retornoGoogle(), grant_type: "authorization_code" }),
  });
  const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!res.ok) throw new Error(`O Google recusou a conexão (${j.error ?? res.status}).`);
  // O id_token veio direto do Google por HTTPS nesta mesma resposta: basta ler.
  let conta: { email?: string; email_verified?: boolean } = {};
  try { conta = JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8")); } catch { /* sem conta: recusa abaixo */ }
  if (!conta.email || conta.email_verified === false || conta.email.toLowerCase() !== eu) throw new ContaErrada("A conta do Google não é a do seu login.");
  if (!(j.scope ?? "").split(" ").includes(ESCOPO_GMAIL)) throw new SemEscopo("A permissão do Gmail não foi marcada.");
  if (!j.refresh_token) throw new Error("O Google não devolveu a autorização permanente.");
  await rawQuery(
    `insert into avanteza.email_conexao (user_email, google_email, refresh_token_enc) values ($1,$2,$3)
     on conflict (user_email) do update set google_email = excluded.google_email, refresh_token_enc = excluded.refresh_token_enc, atualizado_em = now()`,
    [eu, conta.email.toLowerCase(), encrypt(j.refresh_token)],
  );
  tokens.delete(eu);
  await auditar(userEmail, "email_conectado");
}

const tokens = new Map<string, { token: string; ate: number }>();
export const esquecerToken = (email: string) => { tokens.delete(email.toLowerCase()); };

export async function tokenDoGmail(userEmail: string): Promise<string> {
  const eu = userEmail.toLowerCase();
  const [r] = await rawQuery<{ refresh_token_enc: string }>("select refresh_token_enc from avanteza.email_conexao where user_email = $1 and google_email = $1", [eu]);
  if (!r) { tokens.delete(eu); throw new ErroEmail("desconectado", "Conecte seu Gmail."); }
  const c = tokens.get(eu);
  if (c && c.ate > Date.now() + 60_000) return c.token;
  const a = app();
  if (!a) throw semApp();
  const res = await fetch(TOKEN, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
    body: new URLSearchParams({ client_id: a.id, client_secret: a.secret, refresh_token: decrypt(r.refresh_token_enc), grant_type: "refresh_token" }),
  }).catch(() => { throw new ErroEmail("google", "O Google não respondeu. Tente de novo em instantes."); });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === "invalid_grant") {
      await rawQuery("delete from avanteza.email_conexao where user_email = $1", [eu]);
      tokens.delete(eu);
      throw new ErroEmail("desconectado", "A conexão com o Gmail venceu ou foi removida. Conecte de novo.");
    }
    throw new ErroEmail("google", "O Google não respondeu. Tente de novo em instantes.");
  }
  tokens.set(eu, { token: j.access_token, ate: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

/** Desliga só o E-mail. Revogar no Google derrubaria também a Agenda: se ela está ligada, a autorização só é apagada aqui. */
export async function desconectarEmail(userEmail: string): Promise<void> {
  const eu = userEmail.toLowerCase();
  const [r] = await rawQuery<{ refresh_token_enc: string }>("delete from avanteza.email_conexao where user_email = $1 returning refresh_token_enc", [eu]);
  tokens.delete(eu);
  if (!r) return;
  const agenda = await rawQuery("select 1 from avanteza.google_agenda where user_email = $1", [eu]);
  if (!agenda.length) {
    try { await fetch(REVOKE, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: decrypt(r.refresh_token_enc) }) }); } catch { /* já apagada aqui */ }
  }
  await auditar(userEmail, "email_desconectado");
}
