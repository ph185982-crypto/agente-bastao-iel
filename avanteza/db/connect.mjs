// Conexão para os scripts de banco (apply, seed, migrar-build). Neon usa o driver dela; o resto usa `pg` (db/destino.mjs).
import { ehLocal, ehNeon, opcoesPg } from "./destino.mjs";
export const isLocalUrl = ehLocal;

export async function connect(url = process.env.DATABASE_URL ?? process.env.NEON_URL) {
  if (!url) throw new Error("Defina DATABASE_URL");
  const pool = ehNeon(url)
    ? new (await import("@neondatabase/serverless")).Pool({ connectionString: url })
    : new (await import("pg")).default.Pool(opcoesPg(url));
  return { query: (t, p) => pool.query(t, p), end: () => pool.end(), local: ehLocal(url) };
}
