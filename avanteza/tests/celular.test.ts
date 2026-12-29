// App no celular (29/12/2026): barra de baixo por perfil, app instalável, altura presa à parte visível e janelas acima da barra.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import type { Session } from "../src/lib/session";
import { areasVisiveis } from "../src/lib/shell/areas";
import { barraCelular } from "../src/lib/shell/barra";

process.env.ADMIN_EMAILS = "dono@avanteza.com.br";
const dono: Session = { email: "dono@avanteza.com.br", role: "admin", apps: [], name: "Dono" };
const operador: Session = { email: "op@avanteza.com.br", role: "operador", apps: [], name: "Op" };
const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("barra do administrador: as quatro áreas do dia, na ordem", () => {
  assert.deepEqual(barraCelular(areasVisiveis(dono)).map((i) => i.label), ["Início", "Comercial", "Operações", "Agenda"]);
});

test("barra do operador: telas de Operações e a Agenda, só o que o perfil abre", () => {
  const areas = areasVisiveis(operador), barra = barraCelular(areas);
  assert.deepEqual(barra.map((i) => i.label), ["Quadro", "Clientes", "Metodologia", "Agenda"]);
  const permitidos = new Set(areas.flatMap((a) => [a.href, ...a.abas.map((x) => x.href)]));
  for (const i of barra) assert.ok(permitidos.has(i.href), i.href);
});

test("sem área nenhuma, sem barra", () => assert.deepEqual(barraCelular([]), []));

test("app instalável: abre sem as barras do navegador, com ícones que existem", () => {
  const m = JSON.parse(ler("public/marcas/app/manifest.webmanifest"));
  assert.equal(m.display, "standalone");
  assert.equal(m.scope, "/");
  for (const i of m.icons) assert.ok(existsSync(new URL(`../public${i.src}`, import.meta.url)), i.src);
  const layout = ler("src/app/layout.tsx");
  assert.match(layout, /marcas\/app\/manifest\.webmanifest/);
  assert.match(layout, /viewportFit: "cover"/);
});

test("altura: o Comercial fica preso à parte visível da tela, sem 100vh no celular", () => {
  const css = ler("src/app/globals.css");
  assert.match(css, /--alto-visivel/);
  assert.match(css, /\.shell:has\(\.com-cheio\)/);
});

test("campos com 16px no celular (sem zoom no iPhone) e animação de entrada desligada (prendia as janelas)", () => {
  assert.match(ler("src/app/celular.css"), /input, select, textarea \{ font-size: 16px; \}/);
  assert.match(ler("src/app/globals.css"), /\.main > \* \{ animation: none; \}/);
});
