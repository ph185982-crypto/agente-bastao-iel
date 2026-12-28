// Etapa 5: menu de ~11 itens com abas, nomes novos, título da página igual ao nome no menu, ficha do cliente em 5 abas,
// Simular contrato só em Ajustes (admin) e fora da busca, Entregas vazia em uma linha, Regenerar plano secundário.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Session } from "../src/lib/session";
import { areasVisiveis, areaDoCaminho } from "../src/lib/shell/areas";
import { menuEquipe } from "../src/lib/shell/menu";
import { paginasDoMenu } from "../src/lib/busca/paginas";
import { semDados } from "../src/lib/entregas/vazio";

process.env.ADMIN_EMAILS = "dono@avanteza.com.br,socio@avanteza.com.br";
const dono: Session = { email: "dono@avanteza.com.br", role: "admin", apps: [], name: "Dono" };
const operador: Session = { email: "op@avanteza.com.br", role: "operador", apps: [], name: "Op" };
const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("operador: Agenda e Operações, com as telas que ele abre", () => {
  const areas = areasVisiveis(operador);
  assert.deepEqual(areas.map((a) => a.label), ["Agenda", "Operações"]);
  assert.deepEqual(areas.map((a) => a.abas.map((x) => x.href)), [
    ["/agenda"], ["/operacoes/quadro", "/operacoes/email", "/operacoes/carteira", "/operacoes/acessos", "/operacoes/metodo", "/operacoes/ferramentas"]]);
  assert.ok(!paginasDoMenu(operador).some((p) => /^\/clientes|^\/aprovacoes$|playbooks|configuracoes|entregas|onboarding|capturas/.test(p.href)));
});

test("a área e a aba do endereço: as telas fora do menu acendem a área certa", () => {
  const areas = areasVisiveis(dono);
  const onde = (p: string) => { const r = areaDoCaminho(areas, p); return r ? `${r.area.label}/${r.aba.label}` : null; };
  assert.equal(onde("/operacoes"), "Operações/Quadro");
  assert.equal(onde("/agenda"), "Agenda/Agenda");
  assert.equal(onde("/operacoes/agenda"), "Agenda/Agenda", "o endereço antigo acende a Agenda");
  assert.equal(onde("/operacoes/entregas/abc"), "Operações/Clientes");
  assert.equal(onde("/operacoes/capturas"), "Operações/Quadro");
  assert.equal(onde("/operacoes/quadro"), "Operações/Quadro");
  assert.equal(onde("/operacoes/carteira/abc"), "Operações/Clientes");
  assert.equal(onde("/operacoes/acessos"), "Operações/Acessos");
  assert.equal(onde("/operacoes/ferramentas"), "Operações/Ferramentas");
  assert.equal(onde("/operacoes/aprovacoes/1"), "Operações/Quadro");
  assert.equal(onde("/aprovacoes"), "Operações/Clientes");
  assert.equal(onde("/relatorios"), "Operações/Clientes");
  assert.equal(onde("/operacoes/relatorios/9"), "Operações/Clientes");
  assert.equal(onde("/alertas"), "Operações/Clientes");
  assert.equal(onde("/financeiro/pessoal"), "Financeiro/Visão geral");
  assert.equal(onde("/financeiro/lancamentos"), "Financeiro/Lançamentos");
  assert.equal(onde("/operacoes/playbooks"), "Operações/Quadro");
  assert.equal(onde("/operacoes/metodo/aula-x"), "Operações/Metodologia");
  assert.equal(onde("/configuracoes/simular-contrato"), "Ajustes/Simular contrato");
  assert.equal(onde("/usuarios"), "Ajustes/Usuários e acessos");
  // O menu leva as telas para o AppShell (acender o item e desenhar as telas embaixo dele)
  const hoje = menuEquipe(dono).flatMap((g) => g.items).find((i) => i.label === "Operações")!;
  assert.equal(hoje.match!.length, 6);
  assert.doesNotMatch(ler("src/components/shell/AppShell.tsx"), /className="tabs/, "27/12: nada de faixa de abas no topo das telas");
  assert.match(ler("src/components/shell/AppShell.tsx"), /className="sb-subs"/);
  assert.match(ler("src/components/shell/AppShell.tsx"), /className="sb-subs2"/, "os grupos abrem dentro do item");
});

test("nome no menu = título da página que ele abre", () => {
  const titulo: Record<string, [string, RegExp]> = {
    "Início": ["src/app/dashboards/page.tsx", /<PageHeader title="Início">/],
    "Agenda": ["src/app/(equipe)/agenda/page.tsx", /<PageHeader title="Agenda">/],
    "Operações": ["src/app/(equipe)/operacoes/quadro/page.tsx", /<PageHeader title="Operações"/],
    "Clientes": ["src/app/(painel)/clientes/page.tsx", /<h1>Clientes<\/h1>|title="Clientes"/],
    "Aprovações": ["src/app/(equipe)/operacoes/aprovacoes/page.tsx", /<PageHeader title="Aprovações">/],
    "Relatórios": ["src/app/(equipe)/operacoes/relatorios/page.tsx", /<PageHeader title="Relatórios"/],
    "Marketplaces": ["src/app/(painel)/page.tsx", /<h1>Marketplaces<\/h1>/],
    "Marketing": ["src/app/(equipe)/marketing/page.tsx", /<PageHeader title="Marketing">/],
    "Rotinas": ["src/app/(equipe)/operacoes/playbooks/page.tsx", /<PageHeader title="Rotinas">/],
    "Ajustes": ["src/app/(painel)/configuracoes/page.tsx", /Ajustes/],
  };
  for (const a of areasVisiveis(dono)) {
    if (a.label === "Comercial") { assert.match(ler("src/components/shell/PaginaDepartamento.tsx"), /<PageHeader title=\{d\.nome\}>/); continue; }
    if (a.label === "Financeiro") { assert.match(ler("src/components/financeiro/Comum.tsx"), /title="Financeiro"/); continue; }
    const [f, re] = titulo[a.label];
    assert.match(ler(f), re, `${a.label} (${f})`);
  }
  // Abas também têm o título igual: as da Aprovações/Relatórios dos marketplaces e as renomeadas
  assert.match(ler("src/app/(equipe)/operacoes/page.tsx"), /redirect\("\/operacoes\/quadro"\)/, "a tela Hoje saiu; o endereço antigo abre o Quadro");
  assert.match(ler("src/app/(equipe)/operacoes/metodo/page.tsx"), /<PageHeader title="Metodologia"/);
  assert.match(ler("src/app/(painel)/aprovacoes/page.tsx"), /<h1>Aprovações<\/h1>/);
  assert.match(ler("src/app/(painel)/relatorios/page.tsx"), /<h1>Relatórios<\/h1>/);
  assert.match(ler("src/app/(equipe)/operacoes/capturas/page.tsx"), /title="Conversas importadas"/);
  assert.match(ler("src/components/entregas/Cabecalho.tsx"), /<PageHeader title="Entregas">/);
  // Nomes antigos saíram das telas
  for (const f of ["src/lib/shell/departamentos.ts", "src/lib/apps.ts", "src/app/(painel)/page.tsx"]) {
    assert.doesNotMatch(ler(f), /"Capturas"|"Playbooks"|Funil de Entrega|Clientes e Mapa|Painel Nexo/, f);
  }
});

test("Simular contrato: só admin, em Ajustes, fora de Onboarding e da busca", () => {
  const pag = ler("src/app/(painel)/configuracoes/simular-contrato/page.tsx");
  assert.match(pag, /if \(sess\.role !== "admin"\) notFound\(\)/);
  assert.match(pag, /simularContratoForm/);
  assert.doesNotMatch(ler("src/app/(equipe)/operacoes/onboarding/page.tsx"), /simularContratoForm/);
  assert.ok(!paginasDoMenu(dono).some((p) => p.href.includes("simular")));
  const ajustes = areasVisiveis({ ...dono, role: "reviewer" }).find((a) => a.id === "ajustes")!;
  assert.ok(!ajustes.abas.some((a) => a.href.includes("simular")), "revisor não vê");
});

test("ficha do cliente em 5 abas; Regenerar plano secundário com a contagem; Entregas vazia em uma linha", () => {
  const ficha = ler("src/app/(painel)/clientes/[id]/page.tsx");
  const grupos = [...ficha.matchAll(/\{ label: "([^"]+)", secoes:/g)].map((m) => m[1]);
  assert.deepEqual(grupos, ["Resumo", "Entregas", "Plano", "Arquivos e reuniões", "Configuração"]);
  const plano = ler("src/app/(painel)/clientes/[id]/AbaMapa.tsx");
  assert.match(plano, /<Submit className="btn btn-ghost" confirm=\{aviso\}>Regenerar plano<\/Submit>/);
  assert.match(plano, /Regenerar apaga \$\{doPlano\.length\}/);
  const zeros = { entregas: 0, mrr: 0, cartoesAbertos: 0, atrasados: 0, aguardandoCliente: 0, emRisco: 0, renovacoesProximas: 0 };
  assert.equal(semDados(zeros), true);
  assert.equal(semDados({ ...zeros, cartoesAbertos: 2 }), false);
  assert.equal(semDados(undefined), false);
});

test("etapa 6: /api/shell/menu devolve o menu da sessão para o Comercial (só rótulos, endereços e ícones; 401 sem sessão)", () => {
  const rota = readFileSync(new URL("../src/app/api/shell/menu/route.ts", import.meta.url), "utf8");
  assert.match(rota, /menuEquipe\(sess\)/);
  assert.match(rota, /status: 401/);
  assert.match(rota, /sess\.role === "client"/, "cliente do portal não recebe o menu da equipe");
  assert.match(rota, /\{ href: i\.href, label: i\.label, icon: i\.icon \}/, "nada além de rótulo, endereço e ícone");
  assert.match(rota, /private, no-store/);
});
