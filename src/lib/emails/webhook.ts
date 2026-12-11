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
