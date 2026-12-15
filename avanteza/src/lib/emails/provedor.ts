// Envio dos e-mails de MARKETING (newsletter). Separado dos alertas de propósito:
//   - remetente próprio da newsletter: `MKT_EMAIL_FROM` ou, sem ela, `REMETENTE_PADRAO` (novidades@avanteza.com.br, no
//     domínio já verificado na Resend pelos alertas). Nunca usa o endereço dos alertas (alertas@). Um subdomínio só de
//     marketing em `MKT_EMAIL_FROM` protege ainda mais a reputação dos e-mails de alerta e de acesso dos clientes;
//   - limite diário em `MKT_EMAIL_LIMITE_DIA` (padrão 100 = plano gratuito da Resend). A fila respeita esse teto.
// Só para quem se inscreveu: a política da Resend proíbe lista comprada ou raspada (conta encerrada sem aviso).
import { envOptional } from "@/lib/env";

export interface EmailMarketing {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  /** Link de descadastro com um clique (cabeçalhos List-Unsubscribe, exigidos por Gmail e Yahoo para envio em massa). */
  sairUrl?: string;
}

export interface ResultadoEnvio {
  ok: boolean;
  id?: string;
  /** true = não adianta tentar de novo este endereço (recusado pelo provedor). */
  definitivo?: boolean;
  /** true = limite do provedor atingido: parar a fila e continuar na próxima rodada. */
  limite?: boolean;
  erro?: string;
}

export type Enviador = (m: EmailMarketing) => Promise<ResultadoEnvio>;

/** Remetente da newsletter quando `MKT_EMAIL_FROM` não existe (decisão do dono, 15/12/2026: funcionar sem mais variáveis). */
export const REMETENTE_PADRAO = "Avanteza <novidades@avanteza.com.br>";

export function remetenteMarketing(env: NodeJS.ProcessEnv = process.env): string {
  return env.MKT_EMAIL_FROM && env.MKT_EMAIL_FROM.includes("@") ? env.MKT_EMAIL_FROM : REMETENTE_PADRAO;
}

export function limiteDiario(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.MKT_EMAIL_LIMITE_DIA);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 50_000) : 100;
}

/** O que falta para enviar (só nomes de variáveis). */
export function pendenciasDeEnvio(env: NodeJS.ProcessEnv = process.env): string[] {
  const falta: string[] = [];
  if (!env.RESEND_API_KEY) falta.push("RESEND_API_KEY");
  return falta;
}

export function envioLigado(env: NodeJS.ProcessEnv = process.env): boolean {
  return pendenciasDeEnvio(env).length === 0;
}

export function criarEnviadorResend(deps: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}): Enviador {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchImpl ?? fetch;
  return async (m) => {
    const from = remetenteMarketing(env);
    if (!env.RESEND_API_KEY) return { ok: false, erro: "Envio de marketing não configurado." };
    const headers: Record<string, string> = {};
    if (m.sairUrl) {
      headers["List-Unsubscribe"] = `<${m.sairUrl}>`;
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
    let res: Response;
    try {
      res = await doFetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [m.para], subject: m.assunto, html: m.html, text: m.texto, headers, ...(envOptional("MKT_EMAIL_REPLY_TO") ? { reply_to: envOptional("MKT_EMAIL_REPLY_TO") } : {}) }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      return { ok: false, erro: "Sem resposta do serviço de e-mail." };
    }
    if (res.ok) {
      const corpo = (await res.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, id: corpo?.id };
    }
    await res.text().catch(() => "");
    if (res.status === 429) return { ok: false, limite: true, erro: "Limite do serviço de e-mail atingido." };
    if (res.status === 422 || res.status === 400) return { ok: false, definitivo: true, erro: `Endereço recusado (${res.status}).` };
    if (res.status === 401 || res.status === 403) return { ok: false, limite: true, erro: `Serviço de e-mail recusou a chave ou o remetente (${res.status}).` };
    return { ok: false, erro: `Serviço de e-mail respondeu ${res.status}.` };
  };
}
