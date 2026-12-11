// IA do blog e dos e-mails: gratuita primeiro, DeepSeek como reserva barata.
//
// Mesma ideia do Estúdio (backend/lib/llm.js): uma cascata de provedores no formato da API de chat da OpenAI. Primeiro os
// que têm plano gratuito (pedido do dono, 12/2026: "sem pagar API de IA"); por último o DeepSeek, que o dono já paga
// (11/12/2026: "eu pago a API DeepSeek"), cobrado por token e com o raciocínio desligado para gastar menos. Só entra na
// fila quem tem chave configurada. A Anthropic e a OpenAI do resto da Central ficam de fora de propósito. Sem nenhuma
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
}

// Modelos medidos no Estúdio em 30/10/2026. Erro de modelo (404/400/413) cai para o próximo; 401/429/5xx pula o provedor.
export const PROVEDORES_GRATIS: ProvedorGratis[] = [
  { nome: "groq", envKey: "GROQ_API_KEY", baseURL: "https://api.groq.com/openai/v1", modelos: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"] },
  { nome: "gemini", envKey: "GEMINI_API_KEY", baseURL: "https://generativelanguage.googleapis.com/v1beta/openai", modelos: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"] },
  { nome: "cerebras", envKey: "CEREBRAS_API_KEY", baseURL: "https://api.cerebras.ai/v1", modelos: ["llama-3.3-70b", "qwen-3-32b"] },
  { nome: "openrouter", envKey: "OPENROUTER_API_KEY", baseURL: "https://openrouter.ai/api/v1", modelos: ["deepseek/deepseek-chat-v3-0324:free", "meta-llama/llama-3.3-70b-instruct:free", "google/gemma-3-27b-it:free"] },
  // Reserva barata (preço em backend/lib/gastoIa.js: US$ 0,30 por milhão de tokens de entrada e US$ 1,20 de saída no pico).
  { nome: "deepseek", envKey: "DEEPSEEK_API_KEY", baseURL: "https://api.deepseek.com", modelos: ["deepseek-flash"], pago: true, extra: { thinking: { type: "disabled" } } },
];

export const CHAVES_IA_GRATIS = PROVEDORES_GRATIS.map((p) => p.envKey);

export function provedoresDisponiveis(env: NodeJS.ProcessEnv = process.env): ProvedorGratis[] {
  return PROVEDORES_GRATIS.filter((p) => Boolean(env[p.envKey]));
}

export function iaGratuitaLigada(env: NodeJS.ProcessEnv = process.env): boolean {
  return provedoresDisponiveis(env).length > 0;
}

export class IaIndisponivel extends Error {
  constructor(msg: string, readonly tentativas: { provedor: string; modelo: string; status: number | null }[] = []) {
    super(msg);
  }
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
    for (const modelo of prov.modelos) {
      let status: number | null = null;
      try {
        const res = await doFetch(`${prov.baseURL}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${env[prov.envKey]}`, "Content-Type": "application/json" },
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
        break; // 401/402/403/429/5xx: provedor inteiro fora (402 = DeepSeek sem saldo), vai para o próximo
      } catch {
        tentativas.push({ provedor: prov.nome, modelo, status });
        break; // rede/tempo esgotado: próximo provedor
      }
    }
  }
  throw new IaIndisponivel("Nenhuma IA respondeu agora (limite do plano gratuito, falta de saldo ou serviço fora). Tente mais tarde.", tentativas);
}
