/** Chamada às rotas da Agenda: devolve o JSON ou lança a frase de erro que a rota escreveu. */
export async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível.");
  return j;
}
export const frase = (e: unknown, padrao: string) => (e instanceof Error ? e.message : padrao);
