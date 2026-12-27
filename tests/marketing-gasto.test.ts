// Gasto próprio no Meta por anúncio para o Vendedor IA (custo por consultoria): GET /api/marketing/gasto.
// Puras sempre; banco opcional (TEST_DATABASE_URL). Só leitura: nenhuma chamada externa.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { montarGasto, validarPeriodoGasto, type LinhaGastoDb } from "../src/lib/marketing/gasto";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
const ler = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

const linha = (o: Partial<LinhaGastoDb>): LinhaGastoDb => ({
  ad_id: "a1", dia: "2026-12-01", gasto: 0, ad_name: null, campaign_name: null, anuncio_nome: null, anuncio_campanha: null, ...o,
});

test("validarPeriodoGasto: AAAA-MM-DD real, de <= ate, até 366 dias", () => {
  assert.deepEqual(validarPeriodoGasto("2026-12-01", "2026-12-31"), { ok: true, de: "2026-12-01", ate: "2026-12-31" });
  assert.equal(validarPeriodoGasto("2026-12-05", "2026-12-05").ok, true, "um dia só");
  for (const [de, ate] of [[null, "2026-12-01"], ["2026-12-01", null], ["", ""], ["2026-02-30", "2026-03-01"], ["2026-13-01", "2026-12-01"],
    ["01/12/2026", "2026-12-31"], ["2026-12-1", "2026-12-31"], ["2026-12-10", "2026-12-09"]] as const) {
    const r = validarPeriodoGasto(de, ate);
    assert.equal(r.ok, false, `${de}..${ate}`);
    if (!r.ok) assert.ok(r.erro.length > 5);
  }
  assert.equal(validarPeriodoGasto("2024-01-01", "2024-12-31").ok, true, "ano bissexto inteiro = 366 dias");
  assert.equal(validarPeriodoGasto("2025-01-01", "2026-01-01").ok, true, "366 dias contando os dois");
  assert.equal(validarPeriodoGasto("2025-01-01", "2026-01-02").ok, false, "367 dias");
  assert.equal(validarPeriodoGasto("2024-02-29", "2024-02-29").ok, true);
  assert.equal(validarPeriodoGasto("2025-02-29", "2025-03-01").ok, false);
});

test("montarGasto: soma por anúncio no período (inclusivo), centavos, maior gasto primeiro; nome do cadastro com fallback", () => {
  const r = montarGasto("2026-12-01", "2026-12-07", [
    linha({ ad_id: "a1", dia: "2026-12-01", gasto: 10.1, ad_name: "Velho", campaign_name: "Camp A" }),
    linha({ ad_id: "a1", dia: "2026-12-07", gasto: "20.2", ad_name: "Novo", campaign_name: "Camp A2" }),
    linha({ ad_id: "a1", dia: "2026-12-03", gasto: 0.1, ad_name: "Meio" }),
    linha({ ad_id: "a2", dia: "2026-12-02", gasto: 50, ad_name: "Do dia", anuncio_nome: "Do cadastro", anuncio_campanha: "Camp Cad" }),
    linha({ ad_id: "a3", dia: "2026-12-08", gasto: 999 }), // fora do período
    linha({ ad_id: "a1", dia: "2026-11-30", gasto: 999 }), // fora do período
  ], "2026-12-09T10:00:00.000Z");
  assert.deepEqual(r, {
    de: "2026-12-01", ate: "2026-12-07", total: 80.4,
    anuncios: [
      { ad_id: "a2", nome: "Do cadastro", campanha: "Camp Cad", gasto: 50 },
      { ad_id: "a1", nome: "Novo", campanha: "Camp A2", gasto: 30.4 },
    ],
    atualizadoEm: "2026-12-09T10:00:00.000Z",
  });
  assert.equal(montarGasto("2026-12-01", "2026-12-07", [linha({ gasto: 0.1 }), linha({ dia: "2026-12-02", gasto: 0.2 })], null).total, 0.3, "sem erro de ponto flutuante");
  assert.deepEqual(montarGasto("2026-12-01", "2026-12-07", [], null), { de: "2026-12-01", ate: "2026-12-07", total: 0, anuncios: [], atualizadoEm: null });
});

test("rota: chave de serviço AVANTEZA_CAPTURE_KEY, só leitura e liberada no middleware", () => {
  const rota = ler("app/api/marketing/gasto/route.ts");
  assert.match(rota, /autorizarServico\(req, "AVANTEZA_CAPTURE_KEY"\)/);
  assert.match(rota, /export const dynamic = "force-dynamic"/);
  assert.doesNotMatch(rota, /\b(insert|update|delete)\b/i, "só leitura");
  assert.doesNotMatch(rota, /\$\{/, "sem interpolação no SQL");
  assert.match(ler("middleware.ts"), /\/\^\\\/api\\\/marketing\\\/gasto\\\/\?\$\//);
});

before(async () => { if (!skip) await resetSchema(); });
after(async () => { if (!skip) await closeDb(); });

test("banco: GET /api/marketing/gasto — 503 sem a variável, 401 errada, 400 datas ruins, 200 soma por anúncio e total no período", { skip }, async () => {
  const { GET } = await import("../src/app/api/marketing/gasto/route");
  const rq = (qs: string, chave?: string) => new Request(`https://app.avanteza.com.br/api/marketing/gasto?${qs}`, { headers: chave ? { authorization: `Bearer ${chave}` } : {} });
  const original = process.env.AVANTEZA_CAPTURE_KEY;
  try {
    delete process.env.AVANTEZA_CAPTURE_KEY;
    assert.equal((await GET(rq("de=2026-12-01&ate=2026-12-07", "x"))).status, 503);
    process.env.AVANTEZA_CAPTURE_KEY = "chave-captura-teste";
    assert.equal((await GET(rq("de=2026-12-01&ate=2026-12-07"))).status, 401);
    assert.equal((await GET(rq("de=2026-12-01&ate=2026-12-07", "errada"))).status, 401);
    const C = "chave-captura-teste";
    for (const qs of ["", "de=2026-12-01", "de=2026-02-30&ate=2026-03-01", "de=2026-12-07&ate=2026-12-01", "de=2025-01-01&ate=2026-12-31", "de=hoje&ate=amanha"]) {
      const r = await GET(rq(qs, C));
      assert.equal(r.status, 400, qs);
      assert.match((await r.json()).error, /\w/);
    }

    const ins = "insert into avanteza.mkt_anuncio_dia (ad_id, dia, campaign_id, campaign_name, ad_name, gasto) values ($1,$2,$3,$4,$5,$6)";
    await rawQuery(ins, ["111", "2026-11-30", "c1", "Consultoria", "Vídeo 1", 500]); // antes do período
    await rawQuery(ins, ["111", "2026-12-01", "c1", "Consultoria", "Vídeo 1", 12.34]);
    await rawQuery(ins, ["111", "2026-12-07", "c1", "Consultoria", "Vídeo 1 v2", 7.66]);
    await rawQuery(ins, ["222", "2026-12-03", "c1", "Consultoria", "Carrossel", 30.005]);
    await rawQuery(ins, ["222", "2026-12-08", "c1", "Consultoria", "Carrossel", 500]); // depois do período
    await rawQuery(ins, ["333", "2026-12-04", "c2", "Remarketing", "Antigo nome", 5]);
    await rawQuery("insert into avanteza.mkt_anuncio (ad_id, ad_name, campaign_name) values ('333','Nome do cadastro','Remarketing Cad')");
    await rawQuery("update avanteza.mkt_sync set ultimo_leve = $1", ["2026-12-09T13:00:00Z"]);

    const r = await GET(rq("de=2026-12-01&ate=2026-12-07", C));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(await r.json(), {
      de: "2026-12-01", ate: "2026-12-07", total: 55.01,
      anuncios: [
        { ad_id: "222", nome: "Carrossel", campanha: "Consultoria", gasto: 30.01 },
        { ad_id: "111", nome: "Vídeo 1 v2", campanha: "Consultoria", gasto: 20 },
        { ad_id: "333", nome: "Nome do cadastro", campanha: "Remarketing Cad", gasto: 5 },
      ],
      atualizadoEm: "2026-12-09T13:00:00.000Z",
    });

    const vazio = await (await GET(rq("de=2026-01-01&ate=2026-01-31", C))).json();
    assert.deepEqual([vazio.total, vazio.anuncios], [0, []]);
    await rawQuery("update avanteza.mkt_sync set ultimo_leve = null");
    assert.equal((await (await GET(rq("de=2026-12-01&ate=2026-12-01", C))).json()).atualizadoEm, null);
  } finally {
    if (original === undefined) delete process.env.AVANTEZA_CAPTURE_KEY; else process.env.AVANTEZA_CAPTURE_KEY = original;
  }
});
