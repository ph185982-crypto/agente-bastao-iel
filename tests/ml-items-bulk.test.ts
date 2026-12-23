// Coleta do Mercado Livre: a leitura em lote usa GET /items/bulk (o multiget /items?ids= foi descontinuado pelo ML e
// derrubava a coleta com 403 "Resource deprecated"). Etapa 1.3, 04/12/2026.
import test from "node:test";
import assert from "node:assert/strict";
import { MercadoLivreAdapter } from "../src/lib/marketplaces/mercadolivre/adapter";

test("getListings chama /items/bulk em lotes de 20, com campos body.*, e lê o envelope {id, status_code, body}", async () => {
  const urls: URL[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input)); urls.push(u);
    const ids = (u.searchParams.get("ids") ?? "").split(",");
    const corpo = ids.map((id) => (id === "MLB404"
      ? { id, status_code: 404, body: { message: "Item not found" } }
      : { id, status_code: 200, body: { id, title: `Anúncio ${id}`, status: "active", price: 10, currency_id: "BRL", available_quantity: 1, sold_quantity: 0, permalink: "", pictures: [] } }));
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const ids = [...Array.from({ length: 21 }, (_, i) => `MLB${1000 + i}`), "MLB404"];
    const r = await new MercadoLivreAdapter().getListings("tok", ids);
    assert.equal(urls.length, 2, "22 ids = 2 chamadas de até 20");
    assert.ok(urls.every((u) => u.pathname === "/items/bulk"), "nunca o multiget descontinuado /items?ids=");
    assert.equal(urls[0].searchParams.get("ids")!.split(",").length, 20);
    const campos = urls[0].searchParams.get("attributes")!.split(",");
    assert.equal(campos[0], "status_code");
    assert.ok(campos.slice(1).every((c) => c.startsWith("body.")) && campos.includes("body.title"));
    assert.equal(r.length, 21, "o 404 fica de fora");
  } finally { globalThis.fetch = orig; }
});

test("getListings aceita também o envelope antigo {code, body}", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify([{ code: 200, body: { id: "MLB1", title: "A", status: "active", price: 1, currency_id: "BRL", available_quantity: 1, sold_quantity: 0, permalink: "", pictures: [] } }]), { status: 200 })) as typeof fetch;
  try { assert.equal((await new MercadoLivreAdapter().getListings("tok", ["MLB1"])).length, 1); }
  finally { globalThis.fetch = orig; }
});
