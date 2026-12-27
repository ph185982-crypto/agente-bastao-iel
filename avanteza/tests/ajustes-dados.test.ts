// Ajuste de dados de 27/12 (pedido do dono): só ficam as tarefas da operação, dois usuários na equipe, nada é apagado,
// roda uma vez, a simulação não grava e o dono nunca fica trancado do lado de fora.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
// @ts-expect-error módulo .mjs sem tipos
import { rodarAjustes, mascara } from "../db/ajustes.mjs";
// @ts-expect-error módulo .mjs sem tipos
import { connect } from "../db/connect.mjs";
import { gerarParaTodos } from "../src/lib/motor/repo";
import { gerarRelatoriosDaSemana } from "../src/lib/relatorios/gerar";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
const D = "pedro@avanteza.com.br", O = "aline@avanteza.com.br";
let db: { query: (q: string, p?: unknown[]) => Promise<{ rows: any[] }>; end: () => Promise<void> };
const linhas: string[] = [];
const log = (m: string) => { linhas.push(m); };
const abertas = async () => (await rawQuery<{ title: string; assignee: string | null; arq: boolean }>("select a.title, u.email assignee, a.archived_at is not null arq from avanteza.plan_actions a left join avanteza.admins u on u.id = a.assignee_id order by a.title"));

before(async () => {
  if (!HAS_DB) return;
  await resetSchema();
  db = await connect(process.env.TEST_DATABASE_URL);
  await rawQuery("insert into avanteza.admins (email, name, role, password_hash) values ($1,'Dono','admin','x'), ($2,'Operação','operador','x'), ('antigo@exemplo.com','Antigo','admin','x')", [D, O]);
  const c = await mkClient("Loja Fictícia");
  await rawQuery("insert into avanteza.admins (email, name, role, password_hash, client_id) values ('cli@exemplo.com','Cliente','client','x',$1)", [c]);
  const plano = (await rawQuery<{ id: string }>("insert into avanteza.action_plans (client_id) values ($1) returning id", [c]).catch(() => [] as { id: string }[]))[0]?.id ?? null;
  const nova = (t: string, st: string, quem: string | null) => rawQuery(
    `insert into avanteza.plan_actions (client_id, title, status, assignee_id${plano ? ", plan_id" : ""}) values ($1,$2,$3,(select id from avanteza.admins where email = $4)${plano ? ", $5" : ""})`, plano ? [c, t, st, quem, plano] : [c, t, st, quem]);
  await nova("1 da operação", "planejada", O);
  await nova("2 do dono", "planejada", D);
  await nova("3 sem ninguém", "planejada", null);
  await nova("4 em andamento sem ninguém", "em_execucao", null);
  await nova("5 concluída do dono", "concluida", D);
  await rawQuery("update avanteza.clients set manager_id = (select id from avanteza.admins where email = 'antigo@exemplo.com') where id = $1", [c]);
});
after(async () => { if (HAS_DB) { await db.end(); await closeDb(); } });

test("simulação mostra as contagens e não grava nada; o log não tem e-mail inteiro", { skip }, async () => {
  await rodarAjustes(db, { simular: true, log });
  assert.ok(linhas.some((l) => l.includes('"arquivadas":2') && l.includes("SIMULAÇÃO")), linhas.join("\n"));
  assert.ok(!linhas.some((l) => l.includes("antigo@") || l.includes(O)));
  assert.equal(mascara("antigo@exemplo.com"), "an***@exemplo.com");
  assert.ok((await abertas()).every((a) => !a.arq));
  assert.equal((await rawQuery("select 1 from avanteza.admins where active")).length, 4);
});

test("aplica uma vez: a em andamento vai para a operação, o resto arquiva, concluída fica; só dois usuários da equipe; login de cliente intocado", { skip }, async () => {
  await rodarAjustes(db, { log });
  const a = await abertas();
  assert.deepEqual(a.map((x) => [x.title.slice(0, 1), x.assignee, x.arq]), [["1", O, false], ["2", D, true], ["3", null, true], ["4", O, false], ["5", D, false]]);
  assert.deepEqual((await rawQuery<{ email: string }>("select email from avanteza.admins where active order by email")).map((u) => u.email), [O, "cli@exemplo.com", D]);
  assert.equal((await rawQuery<{ email: string }>("select u.email from avanteza.clients c join avanteza.admins u on u.id = c.manager_id"))[0].email, D, "a conta do desligado passa para o dono");
  await rawQuery("update avanteza.plan_actions set archived_at = null where title like '2%'");
  await rodarAjustes(db, { log });
  assert.equal((await abertas()).find((x) => x.title.startsWith("2"))!.arq, false, "segunda vez não faz nada");
});

test("sem a conta do dono pronta para entrar, ninguém é desligado", { skip }, async () => {
  await rawQuery("delete from avanteza.ajustes");
  await rawQuery("update avanteza.admins set active = true");
  await rawQuery("update avanteza.admins set password_hash = null where email = $1", [D]);
  await rodarAjustes(db, { log });
  assert.equal((await rawQuery("select 1 from avanteza.admins where active")).length, 4);
});

test("rotinas e relatório semanal não criam mais nada sozinhos (settings.geracao_automatica)", { skip }, async () => {
  assert.deepEqual((await gerarParaTodos("2026-12-28")).pausado, true);
  assert.equal((await gerarRelatoriosDaSemana("2026-12-28")).clientes, 0);
});
