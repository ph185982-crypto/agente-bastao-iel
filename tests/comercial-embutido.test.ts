// Comercial dentro da Central: abas no topo, Conversas primeiro, e a Central pode emoldurar as próprias páginas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { abaDoCaminho } from "../src/components/comercial/ComercialEmbutido";

const abas = [
  { id: "conversas", nome: "Conversas", caminho: "/comercial/conversas" },
  { id: "leads", nome: "Leads (SDR)", caminho: "/comercial/leads" },
  { id: "oportunidades", nome: "Oportunidades", caminho: "/comercial/oportunidades" },
];

test("a aba acompanha a tela aberta dentro do quadro", () => {
  assert.equal(abaDoCaminho(abas, "/comercial/conversas")?.id, "conversas");
  assert.equal(abaDoCaminho(abas, "/comercial/oportunidades/123")?.id, "oportunidades");
  assert.equal(abaDoCaminho(abas, "/comercial/leadsx"), undefined);
  assert.equal(abaDoCaminho(abas, "/comercial/contratos"), undefined);
});

test("Comercial abre em Conversas e as abas ficam no topo", () => {
  const page = readFileSync(new URL("../src/app/(equipe)/comercial/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const ORDEM_ABAS = \["com-conversas"/);
  assert.match(page, /<ComercialEmbutido/);
  assert.match(page, /PaginaDepartamento id="comercial"/); // volta aos cartões se a zona for desligada
});

test("só a própria Central emoldura suas páginas (nada de DENY, que bloqueava o quadro)", () => {
  const cfg = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(cfg, /"X-Frame-Options", value: "SAMEORIGIN"/);
  assert.match(cfg, /frame-ancestors 'self'/);
  assert.doesNotMatch(cfg, /value: "DENY"/);
});
