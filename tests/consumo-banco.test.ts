// O banco grátis tem cota de horas ligado (estourou em 23/12/2026 e derrubou a Central). Estes testes são a trava:
// rotina fora da janela, consulta em tela parada ou aviso de marketplace que acorda o banco à toa reprovam aqui.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { decidirRotina, nivelDe, medirConsumo, consumoDoMes, HORAS_DO_PLANO, ECONOMIA, AVISO } from "../src/lib/consumo-banco";
import { deveConsultar } from "../src/components/shell/consulta-periodica";
import { spDate, addDays } from "../src/lib/dates";

const skip = HAS_DB ? false : "defina TEST_DATABASE_URL";
const crons = (JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] }).crons;
const lista = (campo: string, max: number) => campo.split(",").flatMap((p) => {
  const [faixa, passo] = p.split("/");
  const [a, b] = faixa === "*" ? [0, max] : faixa.split("-").map(Number);
  const fim = b ?? (passo ? max : a);
  return Array.from({ length: Math.floor((fim - a) / Number(passo ?? 1)) + 1 }, (_, i) => a + i * Number(passo ?? 1));
});

test("trava: toda rotina começa nos 6 primeiros minutos da hora e nunca entre 23h e 6h (Brasília)", () => {
  assert.ok(crons.length >= 10);
  for (const c of crons) {
    const [min, hora] = c.schedule.split(" ");
    for (const m of lista(min, 59)) assert.ok(m <= 6, `${c.path}: minuto ${m} acorda o banco fora da janela`);
    for (const h of lista(hora, 23)) assert.ok(h <= 1 || h >= 9, `${c.path}: ${h}h UTC é madrugada em Brasília`);
  }
  // Mesmo com 15 min ligado por janela, as rotinas sozinhas ficam abaixo de 1/3 da cota do mês.
  const janelas = new Set(crons.flatMap((c) => lista(c.schedule.split(" ")[1], 23)));
  assert.ok((janelas.size * 15 * 31) / 60 < HORAS_DO_PLANO / 3, `${janelas.size} janelas por dia`);
});

test("nenhuma rotina sumiu: toda rotina agendada existe na rota", () => {
  const rota = readFileSync(new URL("../src/app/api/cron/[job]/route.ts", import.meta.url), "utf8");
  for (const c of crons) assert.match(rota, new RegExp(`(^|\\s)"?${c.path.split("/").pop()}"?: `, "m"), c.path);
  assert.match(rota, /eventos: await processarPendentes/, "os eventos entre sistemas seguem na rotina rápida");
});

test("níveis e modo econômico: diárias sempre; essenciais em 3 horários; o resto para", () => {
  assert.equal(nivelDe(0), "normal");
  assert.equal(nivelDe(HORAS_DO_PLANO * 60 * AVISO), "aviso");
  assert.equal(nivelDe(HORAS_DO_PLANO * 60 * ECONOMIA), "economia");
  const as = (h: number) => new Date(Date.UTC(2026, 11, 26, h, 1));
  for (const n of ["normal", "aviso"] as const) assert.equal(decidirRotina("marketing", n, as(15)), true);
  assert.equal(decidirRotina("collect", "economia", as(16)), true);
  assert.equal(decidirRotina("collect", "economia", as(15)), false);
  for (const h of [10, 15, 16]) assert.equal(decidirRotina("marketing", "economia", as(h)), false);
  assert.equal(decidirRotina("entregas", "economia", as(9)), true);
});

test("tela aberta: só consulta visível, em uso e depois do intervalo", () => {
  const b = { visivel: true, agora: 10_000_000, ultimoUso: 9_990_000, ultimaConsulta: 9_000_000, intervalo: 600_000 };
  assert.equal(deveConsultar(b), true);
  assert.equal(deveConsultar({ ...b, visivel: false }), false);
  assert.equal(deveConsultar({ ...b, ultimoUso: 9_000_000 }), false, "ninguém mexe há mais de 5 min");
  assert.equal(deveConsultar({ ...b, ultimaConsulta: 9_800_000 }), false);
  // Nenhuma outra tela consulta o servidor por conta própria.
  const src = new URL("../src/", import.meta.url).pathname;
  const comRelogio = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && /setInterval\(/.test(readFileSync(src + f, "utf8"))).sort();
  for (const f of comRelogio) if (!f.endsWith("consulta-periodica.ts")) {
    const s = readFileSync(src + f, "utf8");
    for (const m of s.matchAll(/setInterval\(([\s\S]*?),\s*[\d_]+\s*(?:\*\s*[\d_]+)?\)/g)) assert.doesNotMatch(m[1], /fetch\(|carregar\(|router\.refresh/, f);
  }
});

test("aviso do marketplace: só pergunta grava; pedido, anúncio e o resto respondem ok sem tocar no banco", async () => {
  const { valeAcordarOBanco, enqueueWebhook } = await import("../src/lib/webhook-intake"); // depois do before(): o endereço do ML é lido no import
  assert.equal(valeAcordarOBanco("questions"), true);
  const antes = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://x@127.0.0.1:1/nao_existe_test"; // qualquer consulta falharia
  try {
    for (const topic of ["orders_v2", "items", "messages", "shipments", "payments", "price_suggestion"])
      assert.equal(await enqueueWebhook("mercadolivre", { topic, resource: "/x/1", externalUserId: "1", raw: {} }), true, topic);
  } finally { process.env.DATABASE_URL = antes; }
});

test("blog público lê do cache: nenhuma página consulta os posts direto", () => {
  for (const f of ["page.tsx", "[slug]/page.tsx", "rss.xml/route.ts", "sitemap.xml/route.ts"])
    assert.doesNotMatch(readFileSync(new URL(`../src/app/blog/${f}`, import.meta.url), "utf8"), /postsPublicados|postPublicado\(/, f);
  const acoes = readFileSync(new URL("../src/app/(equipe)/marketing/blog/actions.ts", import.meta.url), "utf8");
  assert.equal(acoes.match(/limparBlog\(\);/g)?.length, 4, "publicar, publicar pela IA, tirar do ar e editar limpam o cache");
});

// ─── Com banco ───────────────────────────────────────────────────────────────
let servidor: http.Server;
const pedidosPedidos: string[] = [];
before(async () => {
  process.env.ML_API_BASE = "http://127.0.0.1:1"; // nunca a API real
  if (!HAS_DB) return;
  await resetSchema();
  servidor = http.createServer((req, res) => {
    const u = new URL(req.url!, "http://x");
    const manda = (b: unknown, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
    if (u.pathname === "/users/77") return manda({ id: 77, nickname: "LOJA", site_id: "MLB", seller_reputation: {} });
    if (u.pathname === "/users/77/items/search") return manda({ results: [] });
    if (u.pathname === "/users/77/items_visits") return manda({ total_visits: 40 });
    if (u.pathname === "/questions/search") return manda({ questions: [], total: 0 });
    if (u.pathname === "/orders/search") {
      const de = u.searchParams.get("order.date_created.from")!.slice(0, 10);
      pedidosPedidos.push(de);
      const todos = [0, 3, 3, 4].map((d, i) => ({ id: 900 + i, status: "paid", total_amount: 100, currency_id: "BRL", order_items: [{ quantity: 1 }], date_created: `${addDays(spDate(), -d)}T12:00:00.000-03:00` }));
      const r = todos.filter((o) => o.date_created.slice(0, 10) >= de);
      return manda({ results: r, paging: { total: r.length } });
    }
    manda({ message: "sem rota" }, 404);
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", () => r()));
  process.env.ML_API_BASE = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
});
after(async () => { servidor?.close(); if (HAS_DB) await closeDb(); });

test("medição: soma o tempo ligado, conta uma vez só em paralelo e avisa uma vez por nível", { skip }, async () => {
  assert.equal((await medirConsumo())?.minutos, 0, "a 1ª medição do mês só marca o início");
  await rawQuery("update avanteza.consumo_banco set medido_em = medido_em - interval '30 minutes', ligado_desde = pg_postmaster_start_time()");
  const [ini] = await rawQuery<{ min: number }>("select extract(epoch from now() - pg_postmaster_start_time()) / 60 as min");
  await Promise.all([medirConsumo(), medirConsumo(), medirConsumo()]);
  const { minutos } = await consumoDoMes();
  const esperado = Math.min(30, Number(ini.min));
  assert.ok(Math.abs(minutos - esperado) < 1, `${minutos} min (esperado ~${esperado})`);
  await rawQuery("update avanteza.consumo_banco set ligado_desde = ligado_desde - interval '1 day'"); // o banco dormiu e acordou
  assert.ok(Math.abs((await medirConsumo())!.minutos - minutos - 5) < 1, "religou: soma os 5 min que a sessão anterior ficou esperando");

  await rawQuery("update avanteza.consumo_banco set minutos = $1", [HORAS_DO_PLANO * 60 * ECONOMIA]);
  assert.equal((await medirConsumo())!.nivel, "economia");
  await medirConsumo();
  const n = await rawQuery<{ titulo: string }>("select titulo from avanteza.notificacoes where tipo = 'consumo_banco'");
  assert.deepEqual(n.map((x) => x.titulo), ["Banco em modo econômico"]);
});

test("rotina no modo econômico é pulada sem gravar nada; sem a tabela, tudo roda normal", { skip }, async () => {
  const { runJob } = await import("../src/lib/cron");
  let rodou = 0;
  const conta = async () => { rodou++; return {}; };
  const linhas = async () => (await rawQuery<{ n: number }>("select count(*)::int n from avanteza.job_runs"))[0].n;
  const antes = await linhas();
  assert.match((await (await runJob("marketing", conta)).json()).pulado, /econômico/);
  assert.equal(rodou, 0); assert.equal(await linhas(), antes);
  await rawQuery("alter table avanteza.consumo_banco rename to consumo_fora");
  assert.equal((await (await runJob("marketing", conta)).json()).ok, true);
  assert.equal(rodou, 1);
  await rawQuery("alter table avanteza.consumo_fora rename to consumo_banco");
  await rawQuery("delete from avanteza.consumo_banco");
});

test("coleta depois de dias parada: relê a semana, recupera vendas e visitas, não mexe em dia que já tem retrato", { skip }, async () => {
  const { encrypt } = await import("../src/lib/crypto");
  const { collectBatch } = await import("../src/lib/collector");
  const c = await mkClient("Loja parada");
  const hoje = spDate();
  const [a] = await rawQuery<{ id: string }>(
    `insert into avanteza.marketplace_accounts (client_id, marketplace, external_user_id, nickname, access_token_enc, refresh_token_enc, token_expires_at, last_collected_at)
     values ($1, 'mercadolivre', '77', 'x', $2, $2, now() + interval '5 hours', now() - interval '3 days') returning id`, [c, encrypt("T")]);
  await rawQuery("insert into avanteza.daily_snapshots (account_id, snapshot_date, orders_count, revenue, active_listings) values ($1, $2, 9, 999, 12)", [a.id, addDays(hoje, -4)]);
  const [r] = await collectBatch(50_000, a.id);
  assert.ok(r.ok, r.error);
  const dia = async (n: number) => (await rawQuery<{ orders_count: number; revenue: number; visits: number; active_listings: number | null }>("select orders_count, revenue, visits, active_listings from avanteza.daily_snapshots where account_id = $1 and snapshot_date = $2", [a.id, addDays(hoje, -n)]))[0];
  assert.deepEqual(await dia(3), { orders_count: 2, revenue: 200, visits: 40, active_listings: null });
  assert.equal((await dia(4)).revenue, 999, "dia com retrato não muda");
  assert.equal((await rawQuery("select 1 from avanteza.orders where account_id = $1", [a.id])).length, 4);
  await collectBatch(50_000, a.id);
  assert.deepEqual(pedidosPedidos, [addDays(hoje, -7), addDays(hoje, -1)], "a 2ª coleta do dia volta a ler só ontem e hoje");
});
