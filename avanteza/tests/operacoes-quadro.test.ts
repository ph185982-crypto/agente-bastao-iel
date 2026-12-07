// Operações da Aline (dez/2026): quadro de atividades (A fazer / Em andamento / Bloqueado / Concluído) e cofre de acessos
// (senhas cifradas, nunca na lista, cada "ver senha" na auditoria). Puras sempre; banco opcional: TEST_DATABASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import type { Session } from "../src/lib/session";
import { COLUNAS, CORES, corDaEmpresa, validarAtividade, agruparPorColuna, nomeDoLink, type Atividade } from "../src/lib/operacoes/quadro-base";
import { validarAcesso } from "../src/lib/operacoes/acessos-base";
import { podeUsarAcessos } from "../src/lib/operacoes/acessos";
import { podeTrabalharMotor } from "../src/lib/motor/acesso";
import { faltaAtualizarBanco } from "../src/lib/operacoes/banco";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ADMIN_EMAILS = "dono@avanteza.com.br";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
const CLI = "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001";

test("colunas do quadro na ordem do pedido", () => {
  assert.deepEqual(COLUNAS.map((c) => c.rotulo), ["A fazer", "Em andamento", "Bloqueado", "Concluído"]);
  assert.deepEqual(COLUNAS.map((c) => c.status), ["planejada", "em_execucao", "bloqueada", "concluida"]);
});

test("validarAtividade: nome e empresa obrigatórios; links http; limpa checklist; padrão interno (não aparece ao cliente)", () => {
  assert.equal(validarAtividade({ title: " ", client_id: CLI }).ok, false);
  assert.equal(validarAtividade({ title: "Subir fotos", client_id: "x" }).ok, false);
  assert.equal(validarAtividade({ title: "Subir fotos", client_id: CLI, due_date: "amanhã" }).ok, false);
  assert.equal(validarAtividade({ title: "Subir fotos", client_id: CLI, status: "outra" as never }).ok, false);
  assert.equal(validarAtividade({ title: "x", client_id: CLI, attachments: [{ titulo: "", url: "javascript:alert(1)" }] }).ok, false);
  const r = validarAtividade({
    title: "  Subir fotos  ", client_id: CLI, due_date: "2026-12-10", priority: 9,
    checklist: [{ t: " Tirar fotos ", ok: false }, { t: "", ok: true }, { t: "Editar", ok: true }],
    attachments: [{ titulo: "", url: "https://drive.google.com/x" }, { titulo: "", url: "" }],
  });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.dados.title, "Subir fotos");
  assert.equal(r.dados.status, "planejada");
  assert.equal(r.dados.priority, 2);
  assert.equal(r.dados.visible_to_client, false);
  assert.deepEqual(r.dados.checklist, [{ t: "Tirar fotos", ok: false }, { t: "Editar", ok: true }]);
  assert.deepEqual(r.dados.attachments, [{ titulo: "Arquivo no Drive", url: "https://drive.google.com/x" }]);
  assert.equal(nomeDoLink("https://www.canva.com/design/1"), "canva.com");
  const muitos = Array.from({ length: 21 }, (_, i) => ({ titulo: "", url: `https://a.com/${i}` }));
  assert.equal(validarAtividade({ title: "x", client_id: CLI, attachments: muitos }).ok, false);
});

test("cor da empresa: a escolhida vale; sem escolha, sempre a mesma cor da paleta para a mesma empresa", () => {
  assert.equal(corDaEmpresa(CLI, 142), 142);
  assert.equal(corDaEmpresa(CLI, 999), corDaEmpresa(CLI), "cor fora da paleta vira a automática");
  assert.equal(corDaEmpresa(CLI), corDaEmpresa(CLI));
  assert.ok(CORES.some((c) => c.hue === corDaEmpresa(CLI)));
  const usadas = new Set(Array.from({ length: 40 }, (_, i) => corDaEmpresa(`${CLI.slice(0, -2)}${String(i).padStart(2, "0")}`)));
  assert.ok(usadas.size >= 8, "empresas diferentes ganham cores variadas");
});

test("agruparPorColuna: cada atividade na sua coluna", () => {
  const a = (id: string, status: Atividade["status"]) => ({ id, status }) as Atividade;
  const g = agruparPorColuna([a("1", "planejada"), a("2", "bloqueada"), a("3", "planejada"), a("4", "concluida")]);
  assert.deepEqual(g.planejada.map((x) => x.id), ["1", "3"]);
  assert.deepEqual(g.em_execucao, []);
  assert.deepEqual(g.bloqueada.map((x) => x.id), ["2"]);
  assert.deepEqual(g.concluida.map((x) => x.id), ["4"]);
});

test("validarAcesso: nome obrigatório, link ganha https, categoria desconhecida vira 'outro', senha vazia apaga e ausente não mexe", () => {
  assert.equal(validarAcesso({ nome: "" }).ok, false);
  assert.equal(validarAcesso({ nome: "ML", client_id: "abc" }).ok, false);
  const r = validarAcesso({ nome: " Mercado Livre ", url: "mercadolivre.com.br", categoria: "xyz", login: " loja@x.com " });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.dados.url, "https://mercadolivre.com.br");
  assert.equal(r.dados.categoria, "outro");
  assert.equal(r.dados.login, "loja@x.com");
  assert.equal(r.dados.senha, undefined, "sem senha no formulário = não mexe na guardada");
  const v = validarAcesso({ nome: "GPT", senha: "" });
  assert.ok(v.ok && v.dados.senha === "", "senha vazia = apagar");
});

test("quem usa: equipe e operador sim; revisor (só lê) e cliente do Mapa nunca", () => {
  const s = (role: Session["role"]) => ({ email: role === "admin" ? "dono@avanteza.com.br" : "a@avanteza.com.br", role, apps: [], name: "A" }) as Session;
  for (const r of ["admin", "member", "operador"] as const) { assert.ok(podeUsarAcessos(s(r)), r); assert.ok(podeTrabalharMotor(s(r)), r); }
  for (const r of ["reviewer", "client"] as const) { assert.equal(podeUsarAcessos(s(r)), false, r); assert.equal(podeTrabalharMotor(s(r)), false, r); }
  assert.equal(podeUsarAcessos(null), false);
});

test("rotas /api/operacoes: todas exigem sessão de trabalho; escrita confere a origem; a senha nunca vai na lista", () => {
  const raiz = new URL("../src/app/api/operacoes", import.meta.url).pathname;
  const rotas: string[] = [];
  const andar = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) andar(p); else if (f === "route.ts") rotas.push(p); } };
  andar(raiz);
  assert.equal(rotas.length, 6);
  for (const f of rotas) {
    const src = readFileSync(f, "utf8");
    const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|DELETE)/g)].map((m) => m[1]);
    assert.ok(handlers.length > 0, f);
    assert.equal((src.match(/sessaoDeTrabalho\(/g) ?? []).length, handlers.length, `toda função confere a sessão: ${f}`);
    for (const h of handlers.filter((x) => x !== "GET")) assert.match(src, new RegExp(`function ${h}[\\s\\S]*?escrita: true`), `${h} em ${f}`);
  }
  const lib = readFileSync(new URL("../src/lib/operacoes/acessos.ts", import.meta.url), "utf8");
  assert.match(lib, /senha_enc is not null\) as tem_senha/);
  assert.doesNotMatch(lib.match(/const COLS = [^\n]+/)?.[0] ?? "", /senha_enc,/, "a lista não seleciona a senha cifrada");
});

test("banco sem a migração vira aviso na tela (não erro 500)", () => {
  assert.ok(faltaAtualizarBanco(Object.assign(new Error("x"), { code: "42P01" })));
  assert.ok(faltaAtualizarBanco(Object.assign(new Error("x"), { code: "42703" })));
  assert.equal(faltaAtualizarBanco(new Error("outro")), false);
});

// ─── Banco local ─────────────────────────────────────────────────────────────
let A = "", B = "", ALINE = "";
before(async () => {
  if (skip) return;
  await resetSchema();
  A = await mkClient("Showman Barbearia", { slug: "showman" });
  B = await mkClient("Ladies", { slug: "ladies" });
  const [u] = await rawQuery<{ id: string }>("insert into avanteza.admins (email, role, name) values ('aline@avanteza.com.br','operador','Aline') returning id");
  ALINE = u.id;
});
after(async () => { if (!skip) await closeDb(); });

test("banco: criar, mover (bloqueado com motivo, concluído com data), marcar checklist, editar e arquivar — tudo auditado", { skip }, async () => {
  const q = await import("../src/lib/operacoes/quadro");
  const id = await q.criarAtividade("aline@avanteza.com.br", {
    title: "Cadastrar 10 anúncios", client_id: A, assignee_id: ALINE, due_date: "2026-12-10",
    checklist: [{ t: "Fotos", ok: false }, { t: "Títulos", ok: false }], attachments: [{ titulo: "Planilha", url: "https://docs.google.com/x" }],
  });
  let a = (await q.obterAtividade(id))!;
  assert.equal(a.status, "planejada");
  assert.equal(a.client_name, "Showman Barbearia");
  assert.equal(a.assignee_name, "Aline");
  assert.equal(a.attachments.length, 1);
  assert.equal(a.visible_to_client, false);

  await q.moverAtividade("aline@avanteza.com.br", id, "bloqueada", "Falta a senha do ML");
  a = (await q.obterAtividade(id))!;
  assert.equal(a.status, "bloqueada");
  assert.equal(a.blocked_reason, "Falta a senha do ML");

  await q.marcarItem("aline@avanteza.com.br", id, 1, true);
  await q.moverAtividade("aline@avanteza.com.br", id, "concluida");
  a = (await q.obterAtividade(id))!;
  assert.equal(a.status, "concluida");
  assert.equal(a.blocked_reason, null);
  assert.deepEqual(a.checklist.map((i) => i.ok), [false, true]);

  await q.editarAtividade("aline@avanteza.com.br", id, { title: "Cadastrar 12 anúncios", client_id: A, assignee_id: ALINE, status: "em_execucao" });
  a = (await q.obterAtividade(id))!;
  assert.equal(a.title, "Cadastrar 12 anúncios");
  assert.equal(a.status, "em_execucao");

  // filtros: minhas, sem responsável, por empresa
  await q.criarAtividade("dono@avanteza.com.br", { title: "Sem dono", client_id: B });
  assert.deepEqual((await q.listarQuadro({ responsavel: ALINE })).map((x) => x.title), ["Cadastrar 12 anúncios"]);
  assert.deepEqual((await q.listarQuadro({ responsavel: "sem" })).map((x) => x.title), ["Sem dono"]);
  assert.deepEqual((await q.listarQuadro({ cliente: B })).map((x) => x.title), ["Sem dono"]);

  await q.salvarCorEmpresa("aline@avanteza.com.br", A, 330);
  assert.equal((await q.obterAtividade(id))!.client_cor, 330);
  await assert.rejects(() => q.salvarCorEmpresa("aline@avanteza.com.br", A, 7), /Cor inválida/);
  await q.salvarCorEmpresa("aline@avanteza.com.br", A, null);
  assert.equal((await q.obterAtividade(id))!.client_cor, null);

  await q.arquivarAtividade("aline@avanteza.com.br", id);
  assert.ok(!(await q.listarQuadro()).some((x) => x.id === id), "arquivada sai do quadro");

  const ev = (await rawQuery<{ event: string }>("select event from avanteza.audit_log where event like 'quadro_%' order by id")).map((r) => r.event);
  for (const e of ["quadro_criada", "quadro_movida", "quadro_checklist", "quadro_editada", "quadro_arquivada"]) assert.ok(ev.includes(e), e);
});

test("banco: cofre — senha cifrada no banco, fora da lista, revelada só por pedido e com auditoria sem o valor", { skip }, async () => {
  const c = await import("../src/lib/operacoes/acessos");
  const id = await c.salvarAcesso("aline@avanteza.com.br", null, { client_id: A, categoria: "mercadolivre", nome: "Mercado Livre", url: "mercadolivre.com.br", login: "loja@showman", senha: "S3nha-Secreta!" });
  const ferramenta = await c.salvarAcesso("dono@avanteza.com.br", null, { client_id: null, categoria: "ia", nome: "ChatGPT", login: "equipe@avanteza", senha: "gpt-123" });

  const [bruto] = await rawQuery<{ senha_enc: string }>("select senha_enc from avanteza.acessos where id = $1", [id]);
  assert.ok(bruto.senha_enc && !bruto.senha_enc.includes("S3nha"), "guardada cifrada");

  const lista = await c.listarAcessos(A);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].tem_senha, true);
  assert.equal(lista[0].url, "https://mercadolivre.com.br");
  assert.ok(!JSON.stringify(lista).includes("S3nha") && !("senha_enc" in lista[0]), "a lista nunca leva a senha");
  assert.deepEqual((await c.listarAcessos(null)).map((x) => x.id), [ferramenta], "ferramentas da equipe ficam separadas dos clientes");

  assert.equal(await c.revelarSenha("aline@avanteza.com.br", id), "S3nha-Secreta!");
  const aud = await rawQuery<{ actor: string; details: unknown }>("select actor, details from avanteza.audit_log where event = 'acesso_senha_vista'");
  assert.equal(aud.length, 1);
  assert.equal(aud[0].actor, "aline@avanteza.com.br");
  assert.ok(!JSON.stringify(aud[0].details).includes("S3nha"), "a auditoria não guarda a senha");

  // editar sem senha mantém; senha "" apaga
  await c.salvarAcesso("aline@avanteza.com.br", id, { client_id: A, categoria: "mercadolivre", nome: "Mercado Livre (loja)", login: "loja@showman" });
  assert.equal(await c.revelarSenha("aline@avanteza.com.br", id), "S3nha-Secreta!");
  await c.salvarAcesso("aline@avanteza.com.br", id, { client_id: A, categoria: "mercadolivre", nome: "Mercado Livre (loja)", senha: "" });
  assert.equal((await c.listarAcessos(A))[0].tem_senha, false);

  assert.equal((await c.contarAcessos()).get(A), 1);
  await c.removerAcesso("aline@avanteza.com.br", id);
  assert.equal((await c.listarAcessos(A)).length, 0);
});
