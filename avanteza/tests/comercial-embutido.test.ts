// Comercial dentro da Central: telas no menu lateral, Conversas primeiro, e a Central pode emoldurar as próprias páginas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { abaDoCaminho } from "../src/components/comercial/ComercialEmbutido";

const abas = [
  { id: "conversas", nome: "Conversas", caminho: "/comercial/conversas" },
  { id: "funil", nome: "Funil", caminho: "/comercial/funil" },
  { id: "contatos", nome: "Contatos", caminho: "/comercial/contatos" },
];

test("a aba acompanha a tela aberta dentro do quadro", () => {
  assert.equal(abaDoCaminho(abas, "/comercial/conversas")?.id, "conversas");
  assert.equal(abaDoCaminho(abas, "/comercial/contatos/123")?.id, "contatos");
  assert.equal(abaDoCaminho(abas, "/comercial/funilx"), undefined);
  assert.equal(abaDoCaminho(abas, "/comercial/contratos"), undefined);
});

test("Comercial abre em Conversas e as telas ficam no menu lateral", () => {
  const page = readFileSync(new URL("../src/app/(equipe)/comercial/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(readFileSync(new URL("../src/components/comercial/ComercialEmbutido.tsx", import.meta.url), "utf8"), /className="tabs/);
  assert.match(page, /<ComercialEmbutido/);
  assert.match(page, /PaginaDepartamento id="comercial"/); // volta aos cartões se a zona for desligada
});

test("funil único: uma aba 'Funil' no lugar de 'Leads (SDR)' e 'Oportunidades'", async () => {
  const { MODULOS_ZONA } = await import("../src/lib/comercial/zona");
  const ids = MODULOS_ZONA.map((m) => m.id);
  assert.ok(ids.includes("com-funil"));
  assert.ok(!ids.includes("com-leads") && !ids.includes("com-oportunidades"));
  assert.equal(MODULOS_ZONA.find((m) => m.id === "com-funil")?.caminho, "/comercial/funil");
  const page = readFileSync(new URL("../src/app/(equipe)/comercial/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /com-leads|com-oportunidades|com-tarefas/);
});

test("abas finais: Conversas, Funil, Contatos, Reunião comercial, Contratos (Tarefas só por link)", async () => {
  const { MODULOS_ZONA } = await import("../src/lib/comercial/zona");
  const { ORDEM_ABAS } = await import("../src/lib/comercial/abas");
  assert.deepEqual(ORDEM_ABAS, ["com-conversas", "com-funil", "com-contatos", "com-reuniao", "com-contratos"]);
  const ordem = ["com-conversas", "com-funil", "com-contatos", "com-reuniao", "com-contratos"];
  assert.deepEqual(MODULOS_ZONA.map((m) => m.id).sort(), [...ordem, "com-calendario"].sort(), "o Calendário só por link (28/12: a Agenda foi para o menu principal)");
  assert.deepEqual(MODULOS_ZONA.filter((m) => ordem.includes(m.id)).map((m) => m.nome).sort(), ["Contatos", "Contratos", "Conversas", "Funil", "Reunião comercial"]);
});

test("só a própria Central emoldura suas páginas (nada de DENY, que bloqueava o quadro)", () => {
  const cfg = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(cfg, /"X-Frame-Options", value: "SAMEORIGIN"/);
  assert.match(cfg, /frame-ancestors 'self'/);
  assert.doesNotMatch(cfg, /value: "DENY"/);
});

test("Comercial ocupa a tela toda: sem barra de título, borda nem cantos em volta do quadro", () => {
  const tela = readFileSync(new URL("../src/components/comercial/ComercialEmbutido.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(tela, /com-embutido com-cheio/);
  assert.doesNotMatch(tela, /com-topo/);
  assert.match(css, /\.main:has\(\.com-cheio\) \{ padding: 0; \}/);
  assert.match(css, /\.com-cheio \.com-quadro \{ border: 0; border-radius: 0; box-shadow: none;/);
});
