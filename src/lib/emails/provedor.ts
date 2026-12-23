// Envio dos e-mails de MARKETING (newsletter). Separado dos alertas de propósito:
//   - remetente próprio da newsletter: `MKT_EMAIL_FROM` ou, sem ela, `REMETENTE_PADRAO` (novidades@avanteza.com.br, no
//     domínio já verificado na Resend pelos alertas). Nunca usa o endereço dos alertas (alertas@). Um subdomínio só de
//     marketing em `MKT_EMAIL_FROM` protege ainda mais a reputação dos e-mails de alerta e de acesso dos clientes;
//   - RODÍZIO de provedores gratuitos (pedido do dono, 15/12/2026: "disparo maior sem pagar"): Resend (100/dia), Brevo
//     (300/dia) e Mailjet (200/dia), na ordem. Entra quem tem chave na Vercel; cada um tem o próprio teto diário
//     (`MKT_EMAIL_LIMITE_DIA`, `BREVO_LIMITE_DIA`, `MAILJET_LIMITE_DIA`) e a fila passa para o próximo quando um acaba.
// Só para quem se inscreveu: as políticas dos três proíbem lista comprada ou raspada (conta encerrada sem aviso).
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

export interface ProvedorEmail {
  nome: "resend" | "brevo" | "mailjet";
  rotulo: string;
  /** Variáveis que ligam este provedor (só nomes). */
  chaves: string[];
  limitePadrao: number;
  envLimite: string;
  criar: (env: NodeJS.ProcessEnv, doFetch: typeof fetch) => Enviador;
}

function lerLimite(env: NodeJS.ProcessEnv, nome: string, padrao: number): number {
  const n = Number(env[nome]);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 50_000) : padrao;
}

/** "Avanteza <novidades@x>" → { nome, email }. */
export function separarRemetente(from: string): { nome: string; email: string } {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { nome: m[1].replace(/^"|"$/g, ""), email: m[2].trim() } : { nome: "", email: from.trim() };
}

function cabecalhosSaida(m: EmailMarketing): Record<string, string> {
  return m.sairUrl ? { "List-Unsubscribe": `<${m.sairUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {};
}

/** Tradução comum das respostas HTTP dos provedores (o corpo de erro nunca é registrado). */
async function interpretar(res: Response, lerId: (corpo: any) => string | undefined): Promise<ResultadoEnvio> {
  if (res.ok) {
    const corpo = await res.json().catch(() => null);
    return { ok: true, id: lerId(corpo) };
  }
  const corpo = (await res.text().catch(() => "")).slice(0, 2000); // só para classificar; nunca registrado
  // Remetente/domínio ainda não verificado no provedor (Brevo e Mailjet respondem 400): o provedor sai da rodada; o
  // endereço do inscrito não tem culpa e não pode virar erro.
  if ((res.status === 400 || res.status === 403) && /sender|from|domain|remetente/i.test(corpo) && /valid|verif|authori|authenticat|not allowed|unknown/i.test(corpo)) {
    return { ok: false, limite: true, erro: "Remetente ainda não verificado neste serviço de e-mail." };
  }
  if (res.status === 429 || res.status === 402) return { ok: false, limite: true, erro: "Limite do serviço de e-mail atingido." };
  if (res.status === 422 || res.status === 400) return { ok: false, definitivo: true, erro: `Endereço recusado (${res.status}).` };
  if (res.status === 401 || res.status === 403) return { ok: false, limite: true, erro: `Serviço de e-mail recusou a chave ou o remetente (${res.status}).` };
  return { ok: false, erro: `Serviço de e-mail respondeu ${res.status}.` };
}

async function postar(doFetch: typeof fetch, url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await doFetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(20_000) });
  } catch {
    return null;
  }
}

const SEM_RESPOSTA: ResultadoEnvio = { ok: false, erro: "Sem resposta do serviço de e-mail." };

export const PROVEDORES_EMAIL: ProvedorEmail[] = [
  {
    nome: "resend", rotulo: "Resend", chaves: ["RESEND_API_KEY"], limitePadrao: 100, envLimite: "MKT_EMAIL_LIMITE_DIA",
    criar: (env, doFetch) => async (m) => {
      const replyTo = envOptional("MKT_EMAIL_REPLY_TO");
      const res = await postar(doFetch, "https://api.resend.com/emails", {
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: remetenteMarketing(env), to: [m.para], subject: m.assunto, html: m.html, text: m.texto, headers: cabecalhosSaida(m), ...(replyTo ? { reply_to: replyTo } : {}) }),
      });
      return res ? interpretar(res, (c) => c?.id) : SEM_RESPOSTA;
    },
  },
  {
    nome: "brevo", rotulo: "Brevo", chaves: ["BREVO_API_KEY"], limitePadrao: 300, envLimite: "BREVO_LIMITE_DIA",
    criar: (env, doFetch) => async (m) => {
      const de = separarRemetente(remetenteMarketing(env));
      const replyTo = envOptional("MKT_EMAIL_REPLY_TO");
      const res = await postar(doFetch, "https://api.brevo.com/v3/smtp/email", {
        headers: { "api-key": String(env.BREVO_API_KEY), "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: { name: de.nome || undefined, email: de.email }, to: [{ email: m.para }], subject: m.assunto, htmlContent: m.html, textContent: m.texto, headers: cabecalhosSaida(m), ...(replyTo ? { replyTo: { email: replyTo } } : {}) }),
      });
      return res ? interpretar(res, (c) => c?.messageId) : SEM_RESPOSTA;
    },
  },
  {
    nome: "mailjet", rotulo: "Mailjet", chaves: ["MAILJET_API_KEY", "MAILJET_SECRET_KEY"], limitePadrao: 200, envLimite: "MAILJET_LIMITE_DIA",
    criar: (env, doFetch) => async (m) => {
      const de = separarRemetente(remetenteMarketing(env));
      const replyTo = envOptional("MKT_EMAIL_REPLY_TO");
      const basic = Buffer.from(`${env.MAILJET_API_KEY}:${env.MAILJET_SECRET_KEY}`).toString("base64");
      const res = await postar(doFetch, "https://api.mailjet.com/v3.1/send", {
        headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
        body: JSON.stringify({ Messages: [{ From: { Email: de.email, Name: de.nome || undefined }, To: [{ Email: m.para }], Subject: m.assunto, HTMLPart: m.html, TextPart: m.texto, Headers: cabecalhosSaida(m), ...(replyTo ? { ReplyTo: { Email: replyTo } } : {}) }] }),
      });
      if (!res) return SEM_RESPOSTA;
      const r = await interpretar(res, (c) => {
        const id = c?.Messages?.[0]?.To?.[0]?.MessageID;
        return id === undefined || id === null ? undefined : String(id);
      });
      return r;
    },
  },
];

/** Provedores com chave configurada, na ordem do rodízio. */
export function provedoresDeEnvio(env: NodeJS.ProcessEnv = process.env): ProvedorEmail[] {
  return PROVEDORES_EMAIL.filter((p) => p.chaves.every((k) => Boolean(env[k])));
}

export function limiteDoProvedor(p: ProvedorEmail, env: NodeJS.ProcessEnv = process.env): number {
  return lerLimite(env, p.envLimite, p.limitePadrao);
}

/** Soma dos tetos diários dos provedores configurados (sem nenhum, o da Resend, para a tela mostrar o alvo). */
export function limiteDiario(env: NodeJS.ProcessEnv = process.env): number {
  const ps = provedoresDeEnvio(env);
  return ps.length ? ps.reduce((t, p) => t + limiteDoProvedor(p, env), 0) : lerLimite(env, "MKT_EMAIL_LIMITE_DIA", 100);
}

/** O que falta para enviar (só nomes de variáveis). Basta um provedor; a Resend é o padrão sugerido. */
export function pendenciasDeEnvio(env: NodeJS.ProcessEnv = process.env): string[] {
  return provedoresDeEnvio(env).length ? [] : ["RESEND_API_KEY"];
}

export function envioLigado(env: NodeJS.ProcessEnv = process.env): boolean {
  return pendenciasDeEnvio(env).length === 0;
}

export function criarEnviadorDe(nome: ProvedorEmail["nome"], deps: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}): Enviador {
  const env = deps.env ?? process.env;
  const p = PROVEDORES_EMAIL.find((x) => x.nome === nome)!;
  if (!p.chaves.every((k) => Boolean(env[k]))) return async () => ({ ok: false, erro: "Envio de marketing não configurado." });
  return p.criar(env, deps.fetchImpl ?? fetch);
}

export function criarEnviadorResend(deps: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}): Enviador {
  return criarEnviadorDe("resend", deps);
}

/**
 * Envio avulso (confirmação de inscrição, teste da campanha): tenta os provedores na ordem e passa para o próximo
 * quando um está no limite, recusa a chave ou não responde. Endereço recusado (definitivo) não é tentado de novo.
 */
export function criarEnviadorAvulso(deps: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}): Enviador {
  const env = deps.env ?? process.env;
  return async (m) => {
    const ps = provedoresDeEnvio(env);
    if (!ps.length) return { ok: false, erro: "Envio de marketing não configurado." };
    let ultimo: ResultadoEnvio = SEM_RESPOSTA;
    for (const p of ps) {
      ultimo = await p.criar(env, deps.fetchImpl ?? fetch)(m);
      if (ultimo.ok || ultimo.definitivo) return ultimo;
    }
    return ultimo;
  };
}
