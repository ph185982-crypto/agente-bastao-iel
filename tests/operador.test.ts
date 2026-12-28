// Etapa 3 (+ Operações da Aline, dez/2026): perfil Operador (só Operações e Aprovações), bloqueio no servidor e Pessoal só para o dono da conta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";

process.env.SESSION_SECRET = "s".repeat(40);
process.env.ADMIN_EMAILS = "dono@avanteza.com.br, socio@avanteza.com.br";
delete process.env.DONO_EMAIL;

import { signSession, verifySessionFull, canUseApp, emailDoDono, isDono, SESSION_COOKIE } from "../src/lib/session";
import { decisaoOperador, destinoOperador } from "../src/lib/operador";
import { menuEquipe } from "../src/lib/shell/menu";
import { podeVerPessoal } from "../src/lib/financeiro/acesso";
import { podeTrabalharMotor, podeVerMotor } from "../src/lib/motor/acesso";
import { gruposPermitidos } from "../src/lib/busca/acesso";
import { acoesRapidas, paginasDoMenu } from "../src/lib/busca/paginas";
import { destinoPadrao } from "../src/lib/dashboards/nav";
import { middleware } from "../src/middleware";

const op = { email: "ana@avanteza.com.br", role: "operador" as const, apps: ["financeiro", "vendas", "marketplaces"], name: "Ana" };
const dono = { email: "dono@avanteza.com.br", role: "admin" as const, apps: [], name: "Pedro" };
const socio = { email: "socio@avanteza.com.br", role: "admin" as const, apps: [], name: "Sócio" };

test("sessão de operador é assinada e lida com o papel certo (não vira administrador)", async () => {
  const t = await signSession(op.email, undefined, undefined, "operador", { name: "Ana" });
  const s = await verifySessionFull(t);
  assert.equal(s?.role, "operador");
});

test("menu do operador: Agenda e Operações (Quadro, Clientes, Acessos, Metodologia, Ferramentas)", () => {
  const itens = menuEquipe(op).flatMap((g) => g.items.map((i) => i.label));
  assert.deepEqual(itens, ["Agenda", "Operações"]);
  const paginas = paginasDoMenu(op).map((p) => p.href);
  assert.deepEqual(paginas, ["/agenda", "/operacoes/quadro", "/operacoes/email", "/operacoes/carteira", "/operacoes/acessos", "/operacoes/metodo", "/operacoes/ferramentas"], "a busca rápida também só oferece essas telas");
  assert.deepEqual(acoesRapidas(op), [], "nem 'Simular contrato' nem 'Importar conversa'");
});

test("operador: trabalha nas tarefas, busca clientes/ações/aprovações, nunca aplicativos nem Comercial", () => {
  assert.ok(podeVerMotor(op) && podeTrabalharMotor(op));
  for (const app of ["marketplaces", "vendas", "financeiro", "conteudo"]) assert.equal(canUseApp(op, app), false, app);
  assert.deepEqual([...gruposPermitidos(op)].sort(), ["acoes", "aprovacoes", "clientes"]);
  assert.equal(podeVerPessoal(op), false);
});

test("rotas do operador: liberadas, tela inicial e negadas", () => {
  const uuid = "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001";
  for (const p of ["/operacoes", "/operacoes/quadro", "/agenda", "/operacoes/agenda", "/operacoes/calendario", "/api/agenda/eventos", "/api/agenda/eventos/abc123", "/api/google/conectar", "/api/google/callback", "/api/google/desconectar", "/operacoes/carteira", `/operacoes/carteira/${uuid}`, "/operacoes/ferramentas", "/operacoes/acessos", "/api/operacoes/acessos/importar",
    "/operacoes/aprovacoes", "/api/operacoes/atividades", `/api/operacoes/acessos/${uuid}/senha`, "/api/busca", "/api/notificacoes", "/sem-acesso", "/operacoes/metodo", "/operacoes/metodo/aula-ficticia", "/api/metodo/aulas/x/prova", "/api/metodo/importar",
    "/operacoes/email", "/api/email/conversas", "/api/email/conversas/18c0ffee00a1", "/api/email/anexo", "/api/email/enviar", "/api/email/desconectar"]) assert.equal(decisaoOperador(p.split("?")[0]), "liberar", p);
  for (const p of ["/", "/central", "/dashboards"]) assert.equal(decisaoOperador(p), "inicio", p);
  for (const p of ["/financeiro", "/financeiro/pessoal", "/comercial", "/comercial/oportunidades", "/configuracoes", "/usuarios", "/auditoria",
    "/clientes", "/clientes/abc", "/mapa", "/operacoes/carteira/abc", "/operacoes/onboarding", "/operacoes/playbooks", "/operacoes/entregas", "/operacoes/capturas", "/marketing", "/aprovacoes", "/alertas", "/relatorios", "/api/mcp/x", "/api/eventos/x", "/operacoes/metodo/a/b", "/operacoes/metodo/../financeiro", "/agenda/x", "/api/agenda/consultorias/cal_1",
    "/operacoes/email/outra-pessoa", "/api/email", "/api/email/caixas", "/api/email/conversas/x/y", "/api/email/conversas/../enviar", "/marketing/emails"]) {
    assert.equal(decisaoOperador(p), "negar", p);
  }
  assert.equal(destinoOperador(""), "/operacoes/quadro");
  assert.equal(destinoOperador("/financeiro/pessoal"), "/operacoes/quadro");
  assert.equal(destinoOperador("//evil.com"), "/operacoes/quadro");
  assert.equal(destinoOperador("/clientes/x?aba=plano"), "/operacoes/quadro", "a ficha antiga de clientes não é mais dela");
  assert.equal(destinoOperador(`/operacoes/carteira/${uuid}`), `/operacoes/carteira/${uuid}`);
  assert.equal(destinoPadrao("operador"), "/operacoes/quadro");
});

async function pedir(path: string, sess: { email: string; role: "admin" | "operador"; apps: string[]; name: string } = op) {
  const t = await signSession(sess.email, undefined, undefined, sess.role, { name: sess.name, apps: sess.apps });
  const req = new NextRequest(new URL(path, "https://app.avanteza.com.br"), { headers: { cookie: `${SESSION_COOKIE}=${t}` } });
  return middleware(req);
}

test("middleware: endereço direto fora do perfil devolve 'sem acesso' (página) e 403 (API)", async () => {
  for (const p of ["/financeiro/pessoal", "/usuarios", "/configuracoes", "/operacoes/onboarding", "/comercial/oportunidades", "/auditoria", "/clientes/abc", "/mapa"]) {
    const r = await pedir(p);
    assert.equal(r.status, 307, p);
    assert.equal(new URL(r.headers.get("location")!).pathname, "/sem-acesso", p);
  }
  const api = await pedir("/api/capturas/x");
  assert.equal(api.status, 403);
  assert.equal((await api.json()).error, "sem acesso");
  const inicio = await pedir("/central");
  assert.equal(new URL(inicio.headers.get("location")!).pathname, "/operacoes/quadro");
  for (const p of ["/operacoes", "/operacoes/quadro", "/operacoes/carteira", "/operacoes/ferramentas", "/operacoes/aprovacoes", "/operacoes/metodo", "/operacoes/metodo/aula-ficticia"]) assert.equal((await pedir(p)).headers.get("location"), null, p);
  // administrador continua passando
  assert.equal((await pedir("/financeiro/pessoal", dono)).headers.get("location"), null);
});

test("Finanças pessoais: só o dono da conta (primeiro de ADMIN_EMAILS ou DONO_EMAIL), não qualquer administrador", () => {
  assert.equal(emailDoDono(), "dono@avanteza.com.br");
  assert.equal(podeVerPessoal(dono), true);
  assert.equal(podeVerPessoal(socio), false, "outro administrador não vê o Pessoal");
  const hrefsMenu = (s: Parameters<typeof menuEquipe>[0]) => menuEquipe(s).flatMap((g) => g.items).flatMap((i) => [i.href, ...(i.match ?? []).map((a) => a.href)]);
  assert.ok(!hrefsMenu(socio).includes("/financeiro/pessoal"), "nem no menu (nem como aba)");
  assert.ok(hrefsMenu(dono).includes("/financeiro/pessoal"));
  process.env.DONO_EMAIL = "socio@avanteza.com.br";
  try {
    assert.equal(isDono("socio@avanteza.com.br"), true);
    assert.equal(podeVerPessoal(dono), false);
  } finally { delete process.env.DONO_EMAIL; }
  // 27/12: a conta do dono na equipe também é a do dono, desde que esteja entre os administradores permitidos
  assert.equal(isDono("pedro@avanteza.com.br"), false, "fora de ADMIN_EMAILS, não");
  const lista = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = `${lista}, pedro@avanteza.com.br`;
  try { assert.equal(isDono("Pedro@avanteza.com.br"), true); assert.equal(podeVerPessoal(socio), false); } finally { process.env.ADMIN_EMAILS = lista; }
  process.env.DONO_EMAIL = "fora@lista.com";
  try { assert.equal(isDono("fora@lista.com"), false, "DONO_EMAIL fora de ADMIN_EMAILS não vira dono"); } finally { delete process.env.DONO_EMAIL; }
});

test("o recado sobre ADMIN_EMAILS saiu da tela e está na documentação; o papel existe no banco e no cadastro", () => {
  const tela = readFileSync(new URL("../src/app/usuarios/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(tela, /ADMIN_EMAILS/);
  assert.match(tela, /operador: "Operador/);
  assert.match(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /ADMIN_EMAILS[\s\S]*Operador/);
  assert.match(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"), /admins_role_check check \(role in \('admin','member','reviewer','operador','client'\)\)/);
  assert.match(readFileSync(new URL("../src/lib/login.ts", import.meta.url), "utf8"), /"operador" \? "operador"/);
});
