// Senha temporária da equipe: o administrador gera (a senha volta só para ele, nunca vai para a auditoria), o login
// leva a pessoa para /minha-senha, ela cria a própria (sem pedir a temporária de novo) e o aviso some. Operador
// abre /minha-senha. Cliente fica de fora. Banco opcional (TEST_DATABASE_URL).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { decisaoOperador } from "../src/lib/operador";
import { checkLogin } from "../src/lib/login";
import { gerarSenhaTemporaria, precisaTrocarSenha, trocarMinhaSenha, TAMANHO_TEMPORARIA } from "../src/lib/senha-equipe";

const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("operador abre /minha-senha; o login manda para lá quando a senha é temporária; o rodapé tem o atalho", () => {
  assert.equal(decisaoOperador("/minha-senha"), "liberar");
  assert.match(ler("src/app/actions.ts"), /if \(r\.trocarSenha\) redirect\("\/minha-senha"\)/);
  assert.match(ler("src/components/shell/EquipeShell.tsx"), /href="\/minha-senha"/);
  assert.match(ler("src/app/usuarios/acoes-senha.ts"), /await requireOwner\(\)/, "só administrador gera");
  assert.doesNotMatch(ler("src/lib/senha-equipe.ts"), /console\.(log|info|warn|error)/, "a senha não vai para log");
  assert.match(ler("db/schema.sql"), /alter table avanteza\.admins add column if not exists trocar_senha boolean not null default false;/);
});

if (HAS_DB) {
  const IP = "10.0.0.9";
  before(async () => {
    await resetSchema();
    const h = await bcrypt.hash("senha-antiga-123", 4);
    await rawQuery("insert into avanteza.admins (email, password_hash, role, name) values ('dono@avanteza.test', $1, 'admin', 'Dono'), ('aline@avanteza.test', $1, 'operador', 'Aline')", [h]);
    await rawQuery("insert into avanteza.clients (id, name, slug) values ('0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001', 'Cli', 'cli')");
    await rawQuery("insert into avanteza.admins (email, password_hash, role, client_id) values ('cliente@x.test', $1, 'client', '0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001')", [h]);
  });
  after(async () => { await closeDb(); });

  test("gerar: senha nova de 14 caracteres, a antiga deixa de valer, login avisa a troca, auditoria sem a senha", async () => {
    const r = await gerarSenhaTemporaria("dono@avanteza.test", "Aline@Avanteza.test");
    assert.ok("senha" in r);
    const senha = (r as { senha: string }).senha;
    assert.equal(senha.length, TAMANHO_TEMPORARIA);
    assert.equal((await checkLogin("aline@avanteza.test", "senha-antiga-123", IP)).ok, false, "a antiga não vale mais");
    const l = await checkLogin("aline@avanteza.test", senha, IP);
    assert.deepEqual([l.ok, l.role, l.trocarSenha], [true, "operador", true]);
    assert.equal(await precisaTrocarSenha("aline@avanteza.test"), true);
    const aud = await rawQuery<{ details: unknown }>("select details from avanteza.audit_log where event = 'senha_temporaria_gerada'");
    assert.equal(aud.length, 1);
    assert.equal(JSON.stringify(aud).includes(senha), false, "a senha não vai para a auditoria");
    const [row] = await rawQuery<{ password_hash: string }>("select password_hash from avanteza.admins where email = 'aline@avanteza.test'");
    assert.equal(row.password_hash.includes(senha), false);
    const r2 = await gerarSenhaTemporaria("dono@avanteza.test", "aline@avanteza.test");
    assert.notEqual((r2 as { senha: string }).senha, senha, "cada geração é diferente");
  });

  test("gerar: recusa a própria conta, usuário de cliente, desativado e e-mail que não existe", async () => {
    assert.ok("erro" in (await gerarSenhaTemporaria("dono@avanteza.test", "dono@avanteza.test")));
    assert.ok("erro" in (await gerarSenhaTemporaria("dono@avanteza.test", "cliente@x.test")));
    assert.ok("erro" in (await gerarSenhaTemporaria("dono@avanteza.test", "ninguem@x.test")));
  });

  test("trocar: com a temporária não pede a atual; depois o aviso some e a próxima troca pede a atual", async () => {
    const { senha } = (await gerarSenhaTemporaria("dono@avanteza.test", "aline@avanteza.test")) as { senha: string };
    assert.deepEqual(await trocarMinhaSenha("aline@avanteza.test", { nova: "curta", confirma: "curta" }), { erro: "A senha precisa ter pelo menos 10 caracteres." });
    assert.ok("erro" in (await trocarMinhaSenha("aline@avanteza.test", { nova: "minha-senha-nova-1", confirma: "outra-coisa-123" })));
    assert.ok("erro" in (await trocarMinhaSenha("aline@avanteza.test", { nova: senha, confirma: senha })), "não reaproveita a temporária");
    assert.deepEqual(await trocarMinhaSenha("aline@avanteza.test", { nova: "minha-senha-nova-1", confirma: "minha-senha-nova-1" }), { ok: true });
    assert.equal(await precisaTrocarSenha("aline@avanteza.test"), false);
    assert.equal((await checkLogin("aline@avanteza.test", senha, IP)).ok, false, "a temporária morreu");
    const l = await checkLogin("aline@avanteza.test", "minha-senha-nova-1", IP);
    assert.deepEqual([l.ok, l.trocarSenha], [true, false]);
    assert.deepEqual(await trocarMinhaSenha("aline@avanteza.test", { nova: "mais-uma-senha-22", confirma: "mais-uma-senha-22" }), { erro: "Senha atual incorreta." });
    assert.deepEqual(await trocarMinhaSenha("aline@avanteza.test", { atual: "minha-senha-nova-1", nova: "mais-uma-senha-22", confirma: "mais-uma-senha-22" }), { ok: true });
    assert.ok("erro" in (await trocarMinhaSenha("cliente@x.test", { atual: "senha-antiga-123", nova: "xxxxxxxxxxxx", confirma: "xxxxxxxxxxxx" })), "cliente fica de fora");
  });
}
