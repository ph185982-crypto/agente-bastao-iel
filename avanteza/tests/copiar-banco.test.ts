// Cópia do banco inteiro (Neon → Supabase). Precisa de dois bancos locais descartáveis: COPIA_ORIGEM_URL e COPIA_DESTINO_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";
import { ehLocal, ehNeon, opcoesPg } from "../db/destino.mjs";
// @ts-expect-error script .mjs sem tipos
import { copiar } from "../db/copiar-banco.mjs";

test("escolha do driver: só *.neon.tech usa o da Neon; Supabase vai com TLS conferido; local sem TLS", () => {
  assert.equal(ehNeon("postgres://u:s@ep-x.sa-east-1.aws.neon.tech/db?sslmode=require"), true);
  assert.equal(ehNeon("postgres://u:s@neon.tech.exemplo.com/db"), false);
  assert.equal(ehNeon("postgres://u:s@aws-0-us-east-1.pooler.supabase.com:6543/postgres"), false);
  const o = opcoesPg("postgres://u:s%40a@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true");
  assert.equal(o.ssl?.rejectUnauthorized, true);
  assert.match(o.ssl?.ca ?? "", /BEGIN CERTIFICATE/);
  assert.doesNotMatch(o.connectionString, /sslmode|pgbouncer/);
  assert.match(o.connectionString, /s%40a@/);
  assert.equal(ehLocal("postgres://postgres@127.0.0.1:5433/x"), true);
  assert.equal(opcoesPg("postgres://postgres@127.0.0.1:5433/x").ssl, undefined);
});

const O = process.env.COPIA_ORIGEM_URL, D = process.env.COPIA_DESTINO_URL;
// Estes testes apagam o schema: só bancos locais com "test" no nome.
const deTeste = (u?: string) => !!u && ehLocal(u) && new URL(u).pathname.includes("test");
const pular = !deTeste(O) || !deTeste(D) ? "sem COPIA_ORIGEM_URL/COPIA_DESTINO_URL locais de teste" : false;
let o: pg.Client, d: pg.Client;
const linhas: string[] = [];
const roda = (modo: string, refazer = false) => copiar({ origemUrl: O, destinoUrl: D, modo, refazer, log: (m: string) => linhas.push(m) });

before(async () => {
  if (pular) return;
  o = new pg.Client(O); d = new pg.Client(D);
  await o.connect(); await d.connect();
  for (const c of [o, d]) await c.query("drop schema if exists avanteza cascade");
  await o.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  // Uma linha difícil: acento, aspas, quebra de linha, barra, nulo, json e datas com microssegundos.
  await o.query("insert into avanteza.clients (name) select 'Cliente ' || g || E' ção \"x\" \\\\ \\n{a,b}' from generate_series(1, 250) g");
  await o.query("insert into avanteza.admins (email) values ('a@teste.local'), ('b@teste.local')");
  await o.query("insert into avanteza.audit_log (actor, event, details) select 'a@teste.local', 'teste', jsonb_build_object('n', g, 't', 'é \"', 'v', null) from generate_series(1, 230) g");
  await o.query("delete from avanteza.audit_log where id > 225");
});
after(async () => { if (!pular) { await o.end(); await d.end(); } });

test("relatório não grava nada no destino", { skip: pular }, async () => {
  await roda("relatorio");
  const { rows } = await d.query("select 1 from information_schema.schemata where schema_name = 'avanteza'");
  assert.equal(rows.length, 0);
});

test("copia tudo, confere e mantém vínculos e contadores", { skip: pular }, async () => {
  const r = await roda("copiar");
  assert.deepEqual(r.erros, []);
  const n = async (c: pg.Client, q: string) => (await c.query(q)).rows[0].n;
  assert.equal(await n(d, "select count(*)::int n from avanteza.clients"), 250);
  const fk = "select count(*)::int n from pg_constraint c join pg_namespace s on s.oid = c.connamespace where s.nspname = 'avanteza' and c.contype = 'f' and c.convalidated";
  assert.equal(await n(d, fk), await n(o, fk));
  const { rows } = await d.query("insert into avanteza.audit_log (actor, event) values ('x', 'y') returning id");
  assert.ok(Number(rows[0].id) > 230, "o contador continua de onde a origem parou");
});

test("verificar acusa linha a mais e conteúdo mudado; --refazer iguala; sem ele o destino cheio é recusado", { skip: pular }, async () => {
  await d.query("update avanteza.clients set name = 'mudou' where id = (select id from avanteza.clients limit 1)");
  const r = await roda("verificar");
  assert.equal(r.erros.length, 2);
  await assert.rejects(roda("copiar"), /já tem dados/);
  await roda("copiar", true);
  assert.deepEqual((await roda("verificar")).erros, []);
});

test("coluna que só existe na origem para a cópia e o destino fica como estava", { skip: pular }, async () => {
  await o.query("alter table avanteza.clients add column so_na_origem text");
  await assert.rejects(roda("copiar", true), /so_na_origem não existe no destino/);
  assert.equal((await d.query("select count(*)::int n from avanteza.clients")).rows[0].n, 250);
  await o.query("alter table avanteza.clients drop column so_na_origem");
});

test("o destino fica fechado para os papéis públicos do Supabase (RLS em todas as tabelas)", { skip: pular }, async () => {
  const { rows } = await d.query("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'avanteza' and c.relkind = 'r' and not c.relrowsecurity");
  assert.deepEqual(rows, []);
});

test("a saída nunca mostra dados nem endereços", { skip: pular }, () => {
  assert.doesNotMatch(linhas.join("\n"), /teste\.local|Cliente|postgres:|127\.0\.0\.1/);
});
