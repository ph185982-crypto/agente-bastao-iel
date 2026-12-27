// Método: link temporário de importação, gerado pelo conector do Claude (só administrador). O arquivo da aula vai
// direto para a Central (curl/código), sem passar pelo texto da conversa — as aulas têm até ~2 MB de imagens.
// Credencial curta (30 min), presa ao e-mail de quem pediu e a este único propósito; a rota confere de novo, no banco,
// que o e-mail ainda é administrador ativo. Só importa (a aula nova entra NÃO liberada); não lê nada.
import { createHmac, timingSafeEqual } from "node:crypto";

export const VALIDADE_LINK_S = 30 * 60;
const PROPOSITO = "metodo-importar.v1.";
/** Mesmo mecanismo, outro propósito: enviar fotos e logos (src/lib/imagens.ts). Um link nunca serve para o outro. */
export const PROPOSITO_IMAGEM = "imagem-enviar.v1.";
/** Trocar a apresentação da Reunião comercial (src/lib/apresentacao). */
export const PROPOSITO_APRESENTACAO = "apresentacao-enviar.v1.";

const b64 = (b: Buffer) => b.toString("base64url");
function segredo(s?: string): string {
  const v = s ?? process.env.SESSION_SECRET;
  if (!v || v.length < 32) throw new Error("SESSION_SECRET não configurado");
  return v;
}
const assinatura = (payload: string, s: string | undefined, proposito: string) => b64(createHmac("sha256", segredo(s)).update(proposito + payload).digest());

export function assinarLinkImportacao(email: string, agoraS = Math.floor(Date.now() / 1000), s?: string, proposito = PROPOSITO): { token: string; expiraEm: Date } {
  const x = agoraS + VALIDADE_LINK_S;
  const payload = b64(Buffer.from(JSON.stringify({ e: email.trim().toLowerCase(), x })));
  return { token: `${payload}.${assinatura(payload, s, proposito)}`, expiraEm: new Date(x * 1000) };
}

/** E-mail de quem gerou o link, ou null (assinatura errada, outro propósito, vencido ou malformado). */
export function conferirLinkImportacao(token: string | null | undefined, agoraS = Math.floor(Date.now() / 1000), s?: string, proposito = PROPOSITO): string | null {
  if (!token || token.length > 600) return null;
  const [payload, sig, ...resto] = token.split(".");
  if (!payload || !sig || resto.length) return null;
  try {
    const esperado = Buffer.from(assinatura(payload, s, proposito));
    const recebido = Buffer.from(sig);
    if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { e?: unknown; x?: unknown };
    if (typeof d.e !== "string" || !d.e.includes("@") || typeof d.x !== "number" || d.x < agoraS) return null;
    return d.e;
  } catch {
    return null;
  }
}
