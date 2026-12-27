// Guarda o resultado de uma leitura no cache de dados da Vercel, para não acordar o banco a cada visita.
// Fora do Next (testes, scripts) não há cache: lê direto. Erro nunca é guardado.
import { revalidateTag, unstable_cache } from "next/cache";

const semCache = (e: unknown) => e instanceof Error && /incrementalCache missing|static generation store missing/i.test(e.message);

export async function lerComCache<T>(chave: string[], etiqueta: string, segundos: number, ler: () => Promise<T>): Promise<T> {
  try {
    return await unstable_cache(ler, chave, { tags: [etiqueta], revalidate: segundos })();
  } catch (e) {
    if (semCache(e)) return ler();
    throw e;
  }
}

export function limparCache(etiqueta: string): void {
  try { revalidateTag(etiqueta); } catch (e) { if (!semCache(e)) throw e; }
}
