// 27/12/2026 (pedido do dono): Início só com os resultados; sem faixa de seleções no topo; as telas e ferramentas de cada
// área ficam no menu lateral, embaixo da área escolhida, onde são usadas (ex.: Conteúdo no Marketing).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { Session } from "../src/lib/session";
import { menuEquipe } from "../src/lib/shell/menu";
import { areasVisiveis, areaDoCaminho } from "../src/lib/shell/areas";
import { paginasDoMenu } from "../src/lib/busca/paginas";

(globalThis as { React?: unknown }).React = React; // o tsx compila o JSX no modo clássico
process.env.ADMIN_EMAILS = "dono@avanteza.com.br";
const dono: Session = { email: "dono@avanteza.com.br", role: "admin", apps: [], name: "Dono" };
const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const telas = (s: Session, area: string) => menuEquipe(s).flatMap((g) => g.items).find((i) => i.label === area)?.match?.map((a) => a.label);
/** Menu desenhado num endereço: [itens embaixo da área, item aceso]. */
async function menu(path: string, busca = "", s = dono) {
  const { AppShell } = await import("../src/components/shell/AppShell");
  const html = renderToStaticMarkup(createElement(PathnameContext.Provider, { value: path },
    createElement(SearchParamsContext.Provider, { value: new URLSearchParams(busca) as never }, createElement(AppShell, { groups: menuEquipe(s), children: "conteudo" }))));
  const itens = [...html.matchAll(/<a[^>]*class="sb-sub [^>]*>.*?<\/a>/g)].map((m) => ({ nome: m[0].replace(/<svg.*?<\/svg>|<[^>]+>/g, ""), href: m[0].match(/href="([^"]+)"/)![1], aceso: /aria-current="page"/.test(m[0]) }));
  return { html, nomes: itens.map((i) => i.nome), aceso: itens.filter((i) => i.aceso).map((i) => i.nome), itens };
}

test("Início: só os dashboards de resultado, sem telas embaixo nem 'Todas as ferramentas'", async () => {
  assert.deepEqual(telas(dono, "Início"), ["Início"]);
  assert.deepEqual((await menu("/dashboards")).nomes, []);
  const pag = ler("src/app/dashboards/page.tsx");
  assert.doesNotMatch(pag, /EntregasEmRisco|motor/);
  for (const s of ["SecaoComercial", "SecaoFinanceiro", "SecaoPrevistos", "ResumoMarketing"]) assert.match(pag, new RegExp(`<${s} `));
});

test("cada ferramenta na área em que é usada: Conteúdo e Site no Marketing, telas do Vendedor IA no Comercial", async () => {
  const grupos = [...new Set(menuEquipe(dono).flatMap((g) => g.items).find((i) => i.label === "Marketing")!.match!.map((a) => a.grupo ?? a.label))];
  assert.deepEqual(grupos, ["Campanhas", "Conteúdo", "Blog", "E-mails", "Site"]);
  assert.deepEqual(telas(dono, "Comercial"), ["Conversas", "Funil", "Contatos", "Calendário", "Reunião comercial", "Contratos"]);
  const m = await menu("/marketing/blog/1");
  assert.deepEqual(m.aceso, ["Blog"]);
  assert.equal(m.itens.find((i) => i.nome === "Conteúdo")!.href, "/marketing/conteudo?aba=central", "dentro da Central, sem sair para outro aplicativo");
  assert.deepEqual(telas({ ...dono, email: "m@x.com", role: "member", apps: ["vendas"] }, "Marketing"), undefined, "sem acesso, não aparece");
  assert.ok(!telas({ ...dono, email: "r@x.com", role: "reviewer" }, "Financeiro")!.includes("Orçamentos"), "Pessoal só o dono");
});

test("as telas aparecem embaixo da área aberta; grupo abre só quando está em uso; nada no topo do conteúdo", async () => {
  const op = await menu("/alertas");
  assert.deepEqual(op.nomes, ["Quadro", "Agenda", "E-mail", "Clientes", "Acessos", "Metodologia", "Ferramentas"], "27/12: só o que a equipe usa");
  assert.deepEqual(op.aceso, ["Clientes"], "tela fora do menu acende o item onde ela foi parar");
  const est = await menu("/marketing/conteudo", "aba=radar");
  assert.deepEqual(est.aceso, ["Radar"]);
  assert.ok(est.nomes.includes("Aprovar") && est.nomes.includes("Vídeos"));
  assert.match(op.html, /<main class="main">conteudo<\/main>/);
  assert.deepEqual((await menu("/operacoes/carteira/abc")).aceso, ["Clientes"]);
});

test("Comercial: a tela acesa segue o ?aba= do endereço; sem ele, Conversas", async () => {
  assert.deepEqual((await menu("/comercial")).aceso, ["Conversas"]);
  assert.deepEqual((await menu("/comercial", "aba=funil")).aceso, ["Funil"]);
  assert.deepEqual((await menu("/comercial", "aba=conversas")).aceso, ["Conversas"]);
  assert.equal(areaDoCaminho(areasVisiveis(dono), "/comercial", "aba=contratos")?.aba.label, "Contratos");
});

test("Financeiro: o mês escolhido segue ao trocar de tela", async () => {
  const f = await menu("/financeiro/dre", "mes=2026-11&q=x");
  assert.deepEqual(f.aceso, ["DRE"]);
  assert.equal(f.itens.find((i) => i.nome === "Lançamentos")!.href, "/financeiro/lancamentos?mes=2026-11");
  assert.ok(f.nomes.includes("Pessoal") && !f.nomes.includes("Orçamentos"));
  assert.ok((await menu("/financeiro/pessoal")).nomes.includes("Orçamentos"));
});

test("busca: sem telas repetidas do Comercial e as telas do Estúdio abrem dentro da Central", async () => {
  const p = paginasDoMenu(dono);
  assert.equal(p.filter((x) => x.titulo === "Funil").length, 1);
  assert.ok(!p.some((x) => x.href === "/estudio"), "o Estúdio só abre dentro da Central");
  assert.equal(p.find((x) => x.href === "/marketing/conteudo?aba=videos")?.titulo, "Vídeos");
});
