export class ErroApi extends Error { constructor(msg: string, readonly tipo?: string) { super(msg); } }

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init).catch(() => { throw new ErroApi("Sem conexão. Tente de novo."); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(j.error ?? (r.status === 413 ? "Os anexos passam de 4 MB." : "Não foi possível."), j.tipo);
  return j as T;
}
