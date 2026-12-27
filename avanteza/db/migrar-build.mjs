// Roda antes do `next build`. Só no deploy de PRODUÇÃO da Vercel (VERCEL_ENV=production) aplica db/schema.sql,
// que é idempotente e só acrescenta (create/alter ... if not exists). Prévias usam o mesmo banco e por isso NÃO migram.
// Se a atualização falhar, o build falha e a versão anterior continua no ar.
import { readFileSync } from "node:fs";
import { connect } from "./connect.mjs";
import { rodarAjustes } from "./ajustes.mjs";

// Prévia pedida só para CONFERIR um ajuste de dados: roda tudo numa transação desfeita e mostra as contagens.
if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_MESSAGE?.includes("[simular-ajuste]")) {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) console.log("[ajuste] simulação: a prévia não tem banco");
  else {
    const db = await connect(url);
    try { await rodarAjustes(db, { simular: true }); } catch (e) { console.log(`[ajuste] simulação falhou: ${e.message}`); }
    await db.end();
  }
}
if (process.env.VERCEL_ENV !== "production") {
  console.log(`[migrar] pulado (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"})`);
  process.exit(0);
}
const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.NEON_URL;
if (!url) {
  console.error("[migrar] falta DATABASE_URL (ou POSTGRES_URL) no build de produção");
  process.exit(1);
}
const db = await connect(url);
await db.query(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const { rows } = await db.query(
  "select (select count(*)::int from information_schema.tables where table_schema = 'avanteza') tabelas, " +
  "(select count(*)::int from information_schema.columns where table_schema = 'avanteza' and table_name = 'plan_actions' and column_name = 'attachments') anexos, " +
  "(select count(*)::int from information_schema.tables where table_schema = 'avanteza' and table_name = 'acessos') acessos",
);
console.log(`[migrar] schema aplicado: ${rows[0].tabelas} tabelas; anexos=${rows[0].anexos}; acessos=${rows[0].acessos}`);
await rodarAjustes(db);
await db.end();
