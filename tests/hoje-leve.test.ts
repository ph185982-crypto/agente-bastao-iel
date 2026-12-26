// Etapa 4: tela Hoje leve — agrupamento por título, formulários só no clique, Atrasadas recolhida e 20 por vez.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agruparPorTitulo } from "../src/lib/motor/fila";

const a = (id: string, title: string, client_id: string) => ({ id, title, client_id });

test("agrupa o mesmo título em 2+ clientes (sem caixa/acento) na posição da primeira ocorrência", () => {
  const u = agruparPorTitulo([
    a("1", "Arquivar contrato e criar a pasta do cliente no Drive", "c1"),
    a("2", "Relatório semanal", "c1"),
    a("3", "arquivar contrato e criar a pasta do cliente no drive", "c2"),
    a("4", "Relatório semanal", "c1"),
    a("5", "Arquivar contrato e criar a pasta do cliente no Drive", "c3"),
  ]);
  assert.equal(u.length, 3);
  assert.equal(u[0].tipo, "grupo");
  assert.deepEqual(u[0].tipo === "grupo" && u[0].itens.map((x) => x.id), ["1", "3", "5"]);
  assert.deepEqual(u.slice(1).map((x) => x.tipo === "uma" && x.a.id), ["2", "4"], "mesmo título no MESMO cliente não agrupa");
});

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("cartão: nenhum formulário de Adiar/Reatribuir/Evidência/Editar é montado no servidor", () => {
  const card = src("components/motor/AcaoCard.tsx");
  assert.doesNotMatch(card, /<form/, "o cartão do servidor não tem formulários");
  assert.doesNotMatch(card, /<select/);
  const botoes = src("components/motor/AcaoBotoes.tsx");
  assert.match(botoes, /^"use client";/);
  assert.match(botoes, /painel === "adiar" &&/);
  assert.match(botoes, />Concluir</);
  assert.match(botoes, />Depende do cliente</);
  assert.match(botoes, />Mais</);
});

test("Hoje: abre em Minhas, 'Para hoje' antes de 'Atrasadas' (recolhida) e 20 por vez", () => {
  const p = src("app/(equipe)/operacoes/page.tsx");
  assert.match(p, /one\(sp\.resp\) \|\| \(meuId \? "eu" : "todos"\)/);
  assert.ok(p.indexOf('titulo="Para hoje"') < p.indexOf('titulo="Atrasadas"'));
  assert.match(p, /titulo="Atrasadas" itens=\{fila\.atrasadas\} recolhida/);
  assert.match(p, /const POR_VEZ = 20;/);
});
