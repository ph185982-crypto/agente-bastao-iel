// Webhook da Resend (assinado no padrão Svix): devolução e reclamação de spam tiram a pessoa da lista na hora.
// Segredo em `RESEND_WEBHOOK_SECRET` ("whsec_…", copiado do painel da Resend ao cadastrar o webhook). Sem ele: 503.
import { createHmac, timingSafeEqual } from "node:crypto";
import { marcarProblema } from "./inscritos";
import { conferirFreios } from "./campanhas";

export const TOLERANCIA_S = 5 * 60;

/** Confere a assinatura Svix: HMAC-SHA256 de "id.timestamp.corpo" com o segredo (base64 depois de "whsec_"). */
export function assinaturaValida(segredo: string, h: { id: string | null; timestamp: string | null; assinatura: string | null }, corpo: string, agoraS = Math.floor(Date.now() / 1000)): boolean {
  if (!h.id || !h.timestamp || !h.assinatura) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(agoraS - ts) > TOLERANCIA_S) return false;
  let chave: Buffer;
  try {
    chave = Buffer.from(segredo.replace(/^whsec_/, ""), "base64");
  } catch {
    return false;
  }
  if (!chave.length) return false;
  const esperado = createHmac("sha256", chave).update(`${h.id}.${h.timestamp}.${corpo}`).digest();
  for (const parte of h.assinatura.split(" ")) {
    const [versao, b64] = parte.split(",");
    if (versao !== "v1" || !b64) continue;
    const recebida = Buffer.from(b64, "base64");
    if (recebida.length === esperado.length && timingSafeEqual(recebida, esperado)) return true;
  }
  return false;
}

export interface EventoResend {
  type?: string;
  data?: { email_id?: string; to?: string[] | string; bounce?: { type?: string } };
}

/** Trata um evento já autenticado. Só devolução DEFINITIVA e reclamação mexem na lista. */
export async function tratarEvento(ev: EventoResend): Promise<{ tratado: boolean; tipo?: string; afetados?: number }> {
  const tipo = ev.type ?? "";
  const para = Array.isArray(ev.data?.to) ? ev.data!.to : ev.data?.to ? [ev.data.to] : [];
  let marca: "devolvido" | "reclamou" | null = null;
  if (tipo === "email.complained") marca = "reclamou";
  else if (tipo === "email.bounced") {
    const t = String(ev.data?.bounce?.type ?? "").toLowerCase();
    // Devolução temporária (caixa cheia, servidor fora) não tira ninguém da lista.
    marca = t && !/permanent|hard/.test(t) ? null : "devolvido";
  }
  if (!marca) return { tratado: false, tipo };
  let afetados = 0;
  for (const e of para.slice(0, 5)) if (await marcarProblema(e, marca, ev.data?.email_id ?? null)) afetados++;
  if (afetados) await conferirFreios();
  return { tratado: true, tipo, afetados };
}

// ─── Brevo e Mailjet (rodízio de provedores, 15/12/2026) ─────────────────────────────────────────────────────────
// Nenhum dos dois assina o aviso como a Resend; o endereço leva um token derivado do SESSION_SECRET (sem variável nova).
// O endereço completo aparece em Marketing → E-mails para colar no painel de cada provedor.

export type ProvedorAviso = "brevo" | "mailjet";

export function tokenAviso(provedor: ProvedorAviso, segredo: string): string {
  return createHmac("sha256", segredo).update(`aviso-email:${provedor}`).digest("base64url").slice(0, 32);
}

export function tokenAvisoValido(provedor: ProvedorAviso, segredo: string | undefined, recebido: string | null): boolean {
  if (!segredo || !recebido) return false;
  const a = Buffer.from(tokenAviso(provedor, segredo));
  const b = Buffer.from(recebido);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Traduz um aviso da Brevo ou da Mailjet em devolução definitiva/reclamação. Outros eventos são ignorados. */
export function marcaDoAviso(provedor: ProvedorAviso, ev: Record<string, unknown>): { email: string; marca: "devolvido" | "reclamou"; id: string | null } | null {
  const email = typeof ev.email === "string" ? ev.email : null;
  if (!email) return null;
  const evento = String(ev.event ?? "").toLowerCase();
  if (provedor === "brevo") {
    const id = typeof ev["message-id"] === "string" ? (ev["message-id"] as string) : null;
    if (evento === "spam" || evento === "complaint") return { email, marca: "reclamou", id };
    if (evento === "hard_bounce" || evento === "hardbounce" || evento === "invalid_email") return { email, marca: "devolvido", id };
    return null;
  }
  const id = ev.MessageID !== undefined && ev.MessageID !== null ? String(ev.MessageID) : null;
  if (evento === "spam") return { email, marca: "reclamou", id };
  if (evento === "bounce" && ev.hard_bounce === true) return { email, marca: "devolvido", id };
  return null;
}

export async function tratarAviso(provedor: ProvedorAviso, corpo: unknown): Promise<{ tratados: number }> {
  const eventos = (Array.isArray(corpo) ? corpo : [corpo]).slice(0, 200).filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object");
  let tratados = 0;
  for (const ev of eventos) {
    const m = marcaDoAviso(provedor, ev);
    if (m && (await marcarProblema(m.email, m.marca, m.id))) tratados++;
  }
  if (tratados) await conferirFreios();
  return { tratados };
}
