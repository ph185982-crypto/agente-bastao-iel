// Qual driver usar para cada endereço de banco. Vale para o app (src/lib/db/client.ts) e para os scripts de db/.
//  - *.neon.tech → driver HTTP da Neon
//  - localhost   → `pg` sem TLS (desenvolvimento e testes)
//  - o resto (Supabase) → `pg` com TLS conferido (o certificado do Supabase é assinado pela CA pública dele, abaixo)
import { SUPABASE_CA } from "./supabase-ca.mjs";

const host = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } };
export const ehNeon = (url) => /(^|\.)neon\.tech$/.test(host(url));
export const ehLocal = (url) => ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host(url));

/** Opções do `pg.Pool`. O sslmode da URL sai porque, no `pg`, ele passaria por cima da CA informada aqui. */
export function opcoesPg(url) {
  if (ehLocal(url)) return { connectionString: url };
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (/^ssl/.test(k) || k === "channel_binding" || k === "pgbouncer") u.searchParams.delete(k);
  const supabase = /\.supabase\.(co|com)$/.test(host(url));
  return { connectionString: u.toString(), ssl: { rejectUnauthorized: true, ...(supabase ? { ca: SUPABASE_CA } : {}) } };
}
