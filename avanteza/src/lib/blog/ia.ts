// IA do blog e dos e-mails: gratuita primeiro, DeepSeek como reserva barata.
//
// Mesma ideia do Estúdio (backend/lib/llm.js): uma cascata de provedores no formato da API de chat da OpenAI. Primeiro os
// que têm plano gratuito (pedido do dono, 12/2026: "sem pagar API de IA"); por último o DeepSeek, que o dono já paga
// (11/12/2026: "eu pago a API DeepSeek"), cobrado por token e com o raciocínio desligado para gastar menos. Só entra na
// fila quem tem chave configurada. Na Vercel, o AI Gateway da própria Vercel entra sem chave nenhuma (token OIDC que a
// Vercel põe em cada pedido; 15/12/2026, o dono pediu para resolver "pelo conector da Vercel"), cobrado nos créditos de IA do
// time; sem crédito ele responde 402 e a cascata segue. A Anthropic e a OpenAI do resto da Central ficam de fora de propósito. Sem nenhuma
// chave, `iaGratuitaLigada()` devolve false e o motor só coleta as manchetes: os posts ficam para escrever à mão.
//
// Nunca registre a resposta de erro do provedor em log (pode ecoar chave ou conteúdo).
import { envOptional } from "../env";

export interface ProvedorGratis {
  nome: string;
  envKey: string;
  baseURL: string;
  modelos: string[];
  /** Pago por token (barato). Fica depois dos gratuitos. */
  pago?: boolean;
  /** Campos a mais no pedido (ex.: desligar o raciocínio). */
  extra?: Record<string, unknown>;
  /** Na Vercel, entra sem `envKey` usando o token OIDC do pedido (AI Gateway). */
  oidc?: boolean;
}

// Modelos medidos no Estúdio em 30/10/2026. Erro de modelo (404/400/413) cai para o próximo; 401/429/5xx pula o provedor.
export const PROVEDORES_GRATIS: ProvedorGratis[] = [
  { nome: "groq", envKey: "GROQ_API_KEY", baseURL: "https://api.groq.com/openai/v1", modelos: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"] },
  { nome: "gemini", envKey: "GEMINI_API_KEY", baseURL: "https://generativelanguage.googleapis.com/v1beta/openai", modelos: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"] },
  { nome: "cerebras", envKey: "CEREBRAS_API_KEY", baseURL: "https://api.cerebras.ai/v1", modelos: ["llama-3.3-70b", "qwen-3-32b"] },
  { nome: "openrouter", envKey: "OPENROUTER_API_KEY", baseURL: "https://openrouter.ai/api/v1", modelos: ["deepseek/deepseek-chat-v3-0324:free", "meta-llama/llama-3.3-70b-instruct:free", "google/gemma-3-27b-it:free"] },
  // Reserva barata (preço em backend/lib/gastoIa.js: US$ 0,30 por milhão de tokens de entrada e US$ 1,20 de saída no pico).
  { nome: "deepseek", envKey: "DEEPSEEK_API_KEY", baseURL: "https://api.deepseek.com", modelos: ["deepseek-flash"], pago: true, extra: { thinking: { type: "disabled" } } },
  // DeepSeek pelo AI Gateway da Vercel (US$ 0,62/0,13 por milhão de tokens de entrada em 15/12/2026). Modelos sem raciocínio
  // primeiro, para o limite de tokens ir todo para o texto.
  { nome: "vercel-gateway", envKey: "AI_GATEWAY_API_KEY", oidc: true, baseURL: "https://ai-gateway.vercel.sh/v1", modelos: ["deepseek/deepseek-v3.2", "deepseek/deepseek-v4-flash"], pago: true },
];

export const CHAVES_IA_GRATIS = PROVEDORES_GRATIS.map((p) => p.envKey);

/** Roda dentro da Vercel (lá o token OIDC chega em cada pedido). */
function naVercel(env: NodeJS.ProcessEnv): boolean {
  return env.VERCEL === "1" || Boolean(env.VERCEL_OIDC_TOKEN);
}

export function provedoresDisponiveis(env: NodeJS.ProcessEnv = process.env): ProvedorGratis[] {
  return PROVEDORES_GRATIS.filter((p) => Boolean(env[p.envKey]) || (p.oidc === true && naVercel(env)));
}

/** Token OIDC do pedido atual na Vercel (o mesmo que o pacote @vercel/oidc lê), ou da variável em desenvolvimento. */
export function tokenOidcVercel(env: NodeJS.ProcessEnv = process.env): string | null {
  const ctx = (globalThis as Record<symbol, { get?: () => { headers?: Record<string, string | undefined> } } | undefined>)[Symbol.for("@vercel/request-context")];
  return ctx?.get?.()?.headers?.["x-vercel-oidc-token"] ?? env.VERCEL_OIDC_TOKEN ?? null;
}

export function iaGratuitaLigada(env: NodeJS.ProcessEnv = process.env): boolean {
  return provedoresDisponiveis(env).length > 0;
}

export class IaIndisponivel extends Error {
  constructor(msg: string, readonly tentativas: { provedor: string; modelo: string; status: number | null }[] = []) {
    super(msg);
  }
}

/** Resumo legível das tentativas, sem chave nem corpo de resposta: "vercel-gateway: sem crédito (402)". */
export function resumoTentativas(t: IaIndisponivel["tentativas"]): string {
  const porProvedor = new Map<string, string>();
  for (const x of t) {
    const s = x.status;
    const motivo =
      s === null ? "sem chave ou token" :
      s === 0 ? "sem resposta" :
      s === 402 ? "sem crédito (402)" :
      s === 429 ? "limite atingido (429)" :
      s === 401 || s === 403 ? `acesso recusado (${s})` :
      s >= 500 ? `serviço fora (${s})` :
      s >= 200 && s < 300 ? "resposta vazia" :
      `erro ${s}`;
    porProvedor.set(x.provedor, motivo); // fica o último motivo de cada provedor
  }
  return [...porProvedor].map(([p, m]) => `${p}: ${m}`).join("; ");
}

export interface PedidoIa {
  sistema: string;
  usuario: string;
  maxTokens?: number;
  temperatura?: number;
  /** Pede objeto JSON na resposta (response_format json_object). */
  json?: boolean;
}

export interface RespostaIa {
  texto: string;
  provedor: string;
  modelo: string;
}

export interface DepsIa {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Para testes: substitui a leitura do token OIDC da Vercel. */
  tokenOidc?: () => string | null;
}

/** Só o primeiro objeto JSON do texto (alguns modelos cercam a resposta com ```json ou comentários). */
export function extrairJson(texto: string): unknown {
  const t = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const i = t.indexOf("{");
    const f = t.lastIndexOf("}");
    if (i >= 0 && f > i) return JSON.parse(t.slice(i, f + 1));
    throw new Error("A IA não devolveu JSON.");
  }
}

export async function pedirIaGratis(p: PedidoIa, deps: DepsIa = {}): Promise<RespostaIa> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchImpl ?? fetch;
  const provedores = provedoresDisponiveis(env);
  if (!provedores.length) throw new IaIndisponivel(`Nenhuma chave de IA configurada (${CHAVES_IA_GRATIS.join(", ")}).`);
  const tentativas: { provedor: string; modelo: string; status: number | null }[] = [];

  for (const prov of provedores) {
    const chave = env[prov.envKey] || (prov.oidc ? (deps.tokenOidc ?? (() => tokenOidcVercel(env)))() : null);
    if (!chave) {
      tentativas.push({ provedor: prov.nome, modelo: prov.modelos[0], status: null });
      continue; // na Vercel sem o token OIDC (opção desligada no projeto): próximo provedor
    }
    for (const modelo of prov.modelos) {
      let status: number | null = null;
      try {
        const res = await doFetch(`${prov.baseURL}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: modelo,
            messages: [{ role: "system", content: p.sistema }, { role: "user", content: p.usuario }],
            max_tokens: p.maxTokens ?? 2500,
            temperature: p.temperatura ?? 0.6,
            ...(p.json ? { response_format: { type: "json_object" } } : {}),
            ...(prov.extra ?? {}),
          }),
          signal: AbortSignal.timeout(deps.timeoutMs ?? 60_000),
        });
        status = res.status;
        if (res.ok) {
          const corpo = (await res.json()) as { choices?: { message?: { content?: string } }[] };
          const texto = corpo.choices?.[0]?.message?.content?.trim();
          if (texto) return { texto, provedor: prov.nome, modelo };
          tentativas.push({ provedor: prov.nome, modelo, status });
          continue; // resposta vazia: tenta o próximo modelo
        }
        await res.text().catch(() => ""); // esvazia o corpo sem registrar
        tentativas.push({ provedor: prov.nome, modelo, status });
        if (status === 404 || status === 400 || status === 413 || status === 422) continue; // problema do modelo
        if (status === 503 && prov.nome === "gemini") continue; // sobrecarga é por modelo
        break; // 401/402/403/429/5xx: provedor inteiro fora (402 = sem saldo/crédito), vai para o próximo
      } catch {
        tentativas.push({ provedor: prov.nome, modelo, status: status ?? 0 });
        break; // rede/tempo esgotado (status 0): próximo provedor
      }
    }
  }
  throw new IaIndisponivel("Nenhuma IA respondeu agora (limite do plano gratuito, falta de saldo ou serviço fora). Tente mais tarde.", tentativas);
}
