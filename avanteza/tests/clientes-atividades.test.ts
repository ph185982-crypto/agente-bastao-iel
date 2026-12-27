// Dez/2026: fotos e logos no banco, atividades que se repetem e internas, tela Clientes, senha provisória. Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { signSession, SESSION_COOKIE, type Session } from "../src/lib/session";
import { middleware } from "../src/middleware";
import { apagarImagem, lerImagem, LIMITE_IMAGEM, podeTrocarImagem, salvarImagem, tipoDaImagem, versoesImagens } from "../src/lib/imagens";
import { receberImagemPorLink } from "../src/lib/imagens-link";
import { assinarLinkImportacao, PROPOSITO_IMAGEM } from "../src/lib/metodo/link";
import { diaDaSemana, lerRepetir, primeiraData, proximaData, textoRepetir } from "../src/lib/operacoes/repeticao";
import { validarAtividade, INTERNA } from "../src/lib/operacoes/quadro-base";
import { arquivarAtividade, criarAtividade, criarProxima, listarQuadro, moverAtividade, obterAtividade } from "../src/lib/operacoes/quadro";
import { juntarCanais, listarClientes, NOME_MARCA } from "../src/lib/operacoes/clientes";
import { marcaDe, urlMarca } from "../src/lib/marcas";
import { gerarSenhaTemporaria, precisaTrocarSenha, trocarMinhaSenha } from "../src/lib/senha-equipe";
import { checkLogin } from "../src/lib/login";
import { executarQualquer } from "../src/lib/mcp/registro";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const s = (role: Session["role"], email = `${role}@avanteza.test`) => ({ email, role, apps: [], name: role }) as Session;

test("imagem: só PNG, JPG e WebP pelos bytes; SVG e HTML não passam", () => {
  assert.equal(tipoDaImagem(PNG), "image/png");
  assert.equal(tipoDaImagem(Buffer.from("RIFF0000WEBPVP8 0000")), "image/webp");
  assert.equal(tipoDaImagem(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  assert.equal(tipoDaImagem(Buffer.from("<html><script>1</script></html>")), null);
});

test("quem troca: a própria foto; as dos outros só o administrador; logos quem trabalha; cliente e revisor não", () => {
  assert.equal(podeTrocarImagem(s("operador"), "usuario", "a", "a"), true);
  assert.equal(podeTrocarImagem(s("operador"), "usuario", "b", "a"), false);
  assert.equal(podeTrocarImagem(s("operador"), "usuario", "b", null), false);
  assert.equal(podeTrocarImagem(s("admin"), "usuario", "b", "a"), true);
  assert.equal(podeTrocarImagem(s("operador"), "cliente", "b", "a"), true);
  for (const r of ["client", "reviewer"] as const) assert.equal(podeTrocarImagem(s(r), "cliente", "b", "a"), false, r);
});

test("marcas: pelo nome, pelo link e pelo tipo; todo desenho citado existe em public/marcas", () => {
  assert.equal(marcaDe("GPT da Avanteza"), "chatgpt");
  assert.equal(marcaDe("Claude"), "claude");
  assert.equal(marcaDe("Pasta do time", "https://drive.google.com/x"), "googledrive");
  assert.equal(marcaDe("Conta da loja", null, "shopee"), "shopee");
  assert.equal(marcaDe("Sistema interno", "https://exemplo.test"), null);
  const ids = [...readFileSync(new URL("../src/lib/marcas.ts", import.meta.url), "utf8").matchAll(/\["([a-z]+)", \//g)].map((m) => m[1]);
  assert.ok(ids.length > 30);
  for (const id of [...ids, ...Object.keys(NOME_MARCA)]) assert.ok(existsSync(new URL(`../public${urlMarca(id)}`, import.meta.url)), id);
});

test("canais do cliente: junta contas, fontes e acessos sem repetir; problema ganha de conectado", () => {
  assert.deepEqual(juntarCanais([{ marketplace: "mercadolivre", ok: true }, { marketplace: "mercadolivre", ok: false }], [{ marca: "meta", estado: "ligado" as never }, { marca: "google", estado: "sem-fonte" }], ["shopee", "mercadolivre", "drive"])
    .map((c) => `${c.marca}:${c.estado}`), ["mercadolivre:problema", "shopee:manual", "meta:conectado"]);
});

test("repetição: regras aceitas, próxima data e texto", () => {
  assert.equal(lerRepetir({ cada: "semana", dias: [] }), null);
  assert.equal(lerRepetir({ cada: "ano" }), null);
  assert.deepEqual(lerRepetir({ cada: "semana", dias: [5, 1, 1, 9], intervalo: 7 }), { cada: "semana", dias: [1, 5], intervalo: 1 });
  assert.equal(diaDaSemana("2026-12-28"), 1);
  const uteis = { cada: "semana" as const, dias: [1, 2, 3, 4, 5], intervalo: 1 as const };
  assert.equal(proximaData(uteis, "2026-12-25", "2026-12-25"), "2026-12-28");
  assert.equal(proximaData({ cada: "semana", dias: [1], intervalo: 2 }, "2026-12-28", "2026-12-28"), "2027-01-11");
  assert.equal(proximaData({ cada: "mes", dia: 31 }, "2027-01-31", "2027-01-31"), "2027-02-28");
  assert.equal(proximaData({ cada: "semana", dias: [1], intervalo: 1 }, "2026-11-02", "2026-12-29"), "2027-01-04", "atrasou: pula para a próxima de hoje em diante");
  assert.equal(primeiraData({ cada: "semana", dias: [1], intervalo: 1 }, "2026-12-28"), "2026-12-28");
  assert.equal(textoRepetir(uteis), "Dias úteis");
});

test("validar: empresa nula = interna; repetir exige prazo; empresa vazia continua recusada", () => {
  assert.equal(validarAtividade({ title: "x", client_id: null }).ok, true);
  assert.equal(validarAtividade({ title: "x", client_id: "" }).ok, false);
  assert.equal(validarAtividade({ title: "x", client_id: null, repetir: { cada: "mes", dia: 5 } }).ok, false);
});

test("senha provisória: o login com ela só abre /minha-senha; as APIs recusam", async () => {
  const ck = await signSession("aline@avanteza.test", undefined, undefined, "operador", { trocarSenha: true });
  const vai = (p: string, t: string) => middleware(new NextRequest(`https://app.avanteza.test${p}`, { headers: { cookie: `${SESSION_COOKIE}=${t}` } }));
  assert.match((await vai("/operacoes/quadro", ck)).headers.get("location") ?? "", /\/minha-senha$/);
  assert.equal((await vai("/api/operacoes/atividades", ck)).status, 403);
  assert.equal((await vai("/minha-senha", ck)).headers.get("location"), null);
});

if (HAS_DB) {
  let cli = "", pessoa = "", dono = "";
  const PROV = "provis-8"; // fictícia
  before(async () => {
    await resetSchema();
    const h = await bcrypt.hash("senha-antiga-123", 4);
    const u = await rawQuery<{ id: string; email: string }>("insert into avanteza.admins (email, password_hash, role, name) values ('dono@avanteza.test', $1, 'admin', 'Dono'), ('aline@avanteza.test', $1, 'operador', 'Aline') returning id, email", [h]);
    dono = u.find((x) => x.email.startsWith("dono"))!.id; pessoa = u.find((x) => x.email.startsWith("aline"))!.id;
    cli = (await rawQuery<{ id: string }>("insert into avanteza.clients (name, slug) values ('Loja Fictícia', 'loja-ficticia') returning id"))[0].id;
  });
  after(async () => { await closeDb(); });

  test("imagem no banco: salva, troca a versão, lê, apaga; recusa grande, formato e referência estranha", async () => {
    const v = await salvarImagem("dono@avanteza.test", "cliente", cli, PNG);
    assert.equal((await versoesImagens("cliente"))[cli], v);
    assert.deepEqual((await lerImagem("cliente", cli))!.bytes, PNG);
    await assert.rejects(salvarImagem("x", "cliente", cli, Buffer.from("<svg>aaaaaaaaaaaaaaaa</svg>")), /PNG, JPG ou WebP/);
    await assert.rejects(salvarImagem("x", "cliente", cli, Buffer.alloc(LIMITE_IMAGEM + 1)), /grande demais/);
    await assert.rejects(salvarImagem("x", "usuario", cli, PNG), /Não encontrado/);
    await apagarImagem("dono@avanteza.test", "cliente", cli);
    assert.equal(await lerImagem("cliente", cli), null);
  });

  test("link do conector: vale para administrador; link do Método não serve; sem link é 401", async () => {
    const quem = async (e: string) => (e === "dono@avanteza.test" ? s("admin", e) : e === "aline@avanteza.test" ? s("operador", e) : null);
    const manda = (t?: string) => receberImagemPorLink(new Request(`https://a.test/api/imagens/link?tipo=usuario&ref=${pessoa}`, { method: "POST", headers: t ? { authorization: `Bearer ${t}` } : {}, body: PNG }), quem);
    const link = (e: string, p?: string) => assinarLinkImportacao(e, undefined, undefined, p).token;
    assert.equal((await manda()).status, 401);
    assert.equal((await manda(link("dono@avanteza.test"))).status, 401, "o link de importar aula não envia imagem");
    assert.equal((await manda(link("aline@avanteza.test", PROPOSITO_IMAGEM))).status, 403);
    assert.equal((await manda(link("dono@avanteza.test", PROPOSITO_IMAGEM))).status, 200);
    assert.ok((await versoesImagens("usuario"))[pessoa]);
  });

  test("atividade que se repete: concluir cria uma única próxima, com o checklist zerado; reabrir e concluir não duplica; arquivar para", async () => {
    const id = await criarAtividade("aline@avanteza.test", { title: "Conferir pedidos", client_id: cli, assignee_id: pessoa, due_date: "2026-12-28", status: "planejada", priority: 2, checklist: [{ t: "Abrir", ok: true }], repetir: { cada: "semana", dias: [1], intervalo: 1 } } as never);
    await moverAtividade("aline@avanteza.test", id, "concluida");
    const abertas = async () => (await listarQuadro({ cliente: cli })).filter((a) => a.title === "Conferir pedidos" && a.status !== "concluida");
    let p = await abertas();
    assert.equal(p.length, 1);
    assert.equal(diaDaSemana(p[0].due_date!), 1);
    assert.ok(p[0].due_date! > "2026-12-28");
    assert.deepEqual(p[0].checklist, [{ t: "Abrir", ok: false }]);
    assert.equal(p[0].assignee_id, pessoa);
    await moverAtividade("aline@avanteza.test", id, "planejada");
    await moverAtividade("aline@avanteza.test", id, "concluida");
    assert.equal(await criarProxima(id), null);
    p = await abertas();
    assert.equal(p.length, 1);
    await arquivarAtividade("aline@avanteza.test", p[0].id);
    assert.equal((await abertas()).length, 0);
  });

  test("atividade interna: sem cliente, aparece no quadro e o conector cria com 'Avanteza'", async () => {
    const id = await criarAtividade("dono@avanteza.test", { title: "Interna", client_id: null, assignee_id: dono, status: "planejada" } as never);
    assert.equal((await obterAtividade(id))!.client_name, INTERNA);
    await moverAtividade("dono@avanteza.test", id, "concluida");
    await executarQualquer("criar_tarefa", { email: "dono@avanteza.test", sessao: s("admin", "dono@avanteza.test") }, { cliente: "Avanteza", titulo: "Pelo conector", responsavel_email: "dono@avanteza.test" });
    assert.ok((await listarQuadro({ responsavel: dono })).some((a) => a.title === "Pelo conector" && a.client_id === null));
  });

  test("lista de clientes: logo, canais, vendas e andamento de cada um", async () => {
    const c = (await listarClientes("2026-12-27")).find((x) => x.id === cli)!;
    assert.equal(c.nome, "Loja Fictícia");
    assert.equal(c.logo, null);
    assert.equal(c.vendas, null, "sem marketplace conectado não inventa zero");
  });

  test("senha provisória escolhida: 8 caracteres valem, menos não; obriga a criar a própria e a nova segue a regra de 10", async () => {
    assert.ok("erro" in (await gerarSenhaTemporaria("dono@avanteza.test", "aline@avanteza.test", "curta")));
    assert.deepEqual(await gerarSenhaTemporaria("dono@avanteza.test", "aline@avanteza.test", PROV), { senha: PROV });
    const l = await checkLogin("aline@avanteza.test", PROV, "10.0.0.7");
    assert.deepEqual([l.ok, l.trocarSenha], [true, true]);
    assert.ok("erro" in (await trocarMinhaSenha("aline@avanteza.test", { nova: "123456789", confirma: "123456789" })));
    assert.ok("ok" in (await trocarMinhaSenha("aline@avanteza.test", { nova: "minha-senha-nova-1", confirma: "minha-senha-nova-1" })));
    assert.equal(await precisaTrocarSenha("aline@avanteza.test"), false);
    const aud = JSON.stringify(await rawQuery("select details from avanteza.audit_log"));
    assert.equal(aud.includes(PROV), false);
  });
}
