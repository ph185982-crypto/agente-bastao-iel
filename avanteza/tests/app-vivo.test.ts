// 30/12/2026: o app no iPhone ficava dias na versão antiga. Ele se atualiza ao voltar, sem perder o que a pessoa fazia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deveAtualizar } from "../src/lib/shell/app-vivo";
import { caminhoDoComercial } from "../src/lib/agenda/integrada-base";

const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("só atualiza com versão nova, sem nada em uso e sem repetir", () => {
  const base = { minha: "a", publicada: "b", jaTentei: null, emUso: false };
  assert.equal(deveAtualizar(base), true);
  for (const x of [{ publicada: "a" }, { publicada: undefined }, { minha: "" }, { jaTentei: "b" }, { emUso: true }]) assert.equal(deveAtualizar({ ...base, ...x }), false, JSON.stringify(x));
});

test("depois de atualizar, volta para a conversa que estava aberta; endereço de fora não entra no quadro", () => {
  assert.equal(caminhoDoComercial("/comercial/conversas?id=cmy1abc"), "/comercial/conversas?id=cmy1abc");
  for (const x of ["https://exemplo.com/comercial/conversas?id=1", "//exemplo.com?x=1", "/comercial/configuracoes?id=1", "/comercial/conversas?id=<b>"]) assert.equal(caminhoDoComercial(x), null, x);
});

test("a página diz que sabe se atualizar (o quadro do Comercial confere) e a versão sai no health", () => {
  const layout = ler("src/app/layout.tsx");
  assert.match(layout, /data-app="2"/); assert.match(layout, /<AppVivo \/>/); assert.match(layout, /formatDetection: \{ telephone: false/);
  assert.match(ler("src/app/api/health/route.ts"), /versao: process\.env\.NEXT_PUBLIC_VERSAO/);
});
