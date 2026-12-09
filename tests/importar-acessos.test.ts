// Operações → Acessos: "Importar lista" (texto colado → acessos para conferir) e importação em lote no cofre.
// Só dados inventados: nenhum login ou senha real entra no repositório.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { adivinharCategoria, adivinharEmpresa, lerListaDeAcessos } from "../src/lib/operacoes/importar-acessos";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");

const EMPRESAS = [
  { id: "00000000-0000-4000-8000-000000000001", nome: "Lumiar" },
  { id: "00000000-0000-4000-8000-000000000002", nome: "Torre Jeans" },
  { id: "00000000-0000-4000-8000-000000000003", nome: "Serenidade" },
  { id: "00000000-0000-4000-8000-000000000004", nome: "Bartoletti Professional" },
  { id: "00000000-0000-4000-8000-000000000005", nome: "Barbaman" },
  { id: "00000000-0000-4000-8000-000000000006", nome: "ACME" },
];

// Mesmo formato da lista que a equipe usa (WhatsApp), com valores fictícios.
const LISTA = `ACESSOS PARA A EQUIPE DE OPERAÇÕES
Fulana -

*App | Painel*
Usuária comum

E-mail: fulana@exemplo.test
senha: 00000000000

----------------------------------------

*ChatGPT*
equipe123@exemplo.test
senha: xyz12

----------------------------------------

Cliente Um - Shopee

*Lumiar - Shopee*
**lumiar@exemplo.test*
abc123@_

*Torre Jeans - Shopee*
torre123@exemplo.test
torre999

*Serenidade Jeans*
Login: 11111111111
Senha: @Teste1234

----------------------------------------

Bartolli:

*Mercado Livre Empresa*
contato@exemplo.test
Senha : 123456
Número cadastrado 11999999999
CNPJ 00000000000000

*Shopee Empresa*
loja@exemplo.test
Senha Teste9876

*TikTok Shop Empresa*
1199999-9999
Senha Teste4321@
Senha 6 dígitos 654321

----------------------------------------

*ACME - Instagram | LinkedIn INPI*

Instagram | Linkedin
E-mail: acme@exemplo.test
Senha: #Acme12
INPI senha de acesso Inpi2026

----------------------------------------

*Barba Man - | Instagram*

Instagram
e-mail: barba.man12@exemplo.test
senha: 123456789x`;

test("lê a lista no formato da equipe: título entre asteriscos, login e senha (com e sem rótulo), resto em observação", () => {
  const itens = lerListaDeAcessos(LISTA, EMPRESAS);
  assert.deepEqual(itens.map((i) => i.nome), [
    "App | Painel", "ChatGPT", "Lumiar - Shopee", "Torre Jeans - Shopee", "Serenidade Jeans",
    "Mercado Livre Empresa", "Shopee Empresa", "TikTok Shop Empresa", "ACME - Instagram | LinkedIn INPI", "Barba Man - | Instagram",
  ]);
  const por = Object.fromEntries(itens.map((i) => [i.nome, i]));
  assert.deepEqual([por["App | Painel"].login, por["App | Painel"].senha, por["App | Painel"].notas], ["fulana@exemplo.test", "00000000000", "Usuária comum"]);
  assert.deepEqual([por["ChatGPT"].login, por["ChatGPT"].senha], ["equipe123@exemplo.test", "xyz12"]);
  assert.deepEqual([por["Lumiar - Shopee"].login, por["Lumiar - Shopee"].senha], ["lumiar@exemplo.test", "abc123@_"], "e-mail com asteriscos quebrados e senha solta");
  assert.deepEqual([por["Torre Jeans - Shopee"].login, por["Torre Jeans - Shopee"].senha], ["torre123@exemplo.test", "torre999"]);
  assert.deepEqual([por["Serenidade Jeans"].login, por["Serenidade Jeans"].senha], ["11111111111", "@Teste1234"]);
  const ml = por["Mercado Livre Empresa"];
  assert.deepEqual([ml.login, ml.senha, ml.categoria], ["contato@exemplo.test", "123456", "mercadolivre"]);
  assert.equal(ml.notas, "Número cadastrado 11999999999\nCNPJ 00000000000000", "telefone e CNPJ ficam em observação");
  assert.deepEqual([por["Shopee Empresa"].senha, por["Shopee Empresa"].categoria], ["Teste9876", "shopee"]);
  const tt = por["TikTok Shop Empresa"];
  assert.deepEqual([tt.login, tt.senha, tt.notas, tt.categoria], ["1199999-9999", "Teste4321@", "Senha 6 dígitos 654321", "tiktok"]);
  const acme = por["ACME - Instagram | LinkedIn INPI"];
  assert.deepEqual([acme.login, acme.senha, acme.categoria], ["acme@exemplo.test", "#Acme12", "instagram"]);
  assert.equal(acme.notas, "Instagram | Linkedin\nINPI senha de acesso Inpi2026");
  const barba = por["Barba Man - | Instagram"];
  assert.deepEqual([barba.login, barba.senha, barba.notas], ["barba.man12@exemplo.test", "123456789x", "Instagram"]);
});

test("sugere a empresa pelo título ou pela seção (nome sem espaço, apelido) e deixa sem empresa o que é da equipe", () => {
  const por = Object.fromEntries(lerListaDeAcessos(LISTA, EMPRESAS).map((i) => [i.nome, i.client_id]));
  const id = (n: string) => EMPRESAS.find((e) => e.nome === n)!.id;
  assert.equal(por["App | Painel"], null);
  assert.equal(por["ChatGPT"], null);
  assert.equal(por["Lumiar - Shopee"], id("Lumiar"));
  assert.equal(por["Torre Jeans - Shopee"], id("Torre Jeans"));
  assert.equal(por["Serenidade Jeans"], id("Serenidade"), "“Jeans” sozinho não junta duas lojas");
  for (const n of ["Mercado Livre Empresa", "Shopee Empresa", "TikTok Shop Empresa"]) assert.equal(por[n], id("Bartoletti Professional"), `${n}: apelido da seção`);
  assert.equal(por["ACME - Instagram | LinkedIn INPI"], id("ACME"));
  assert.equal(por["Barba Man - | Instagram"], id("Barbaman"), "“Barba Man” = Barbaman");
  assert.equal(adivinharEmpresa("Loja Desconhecida - Shopee", EMPRESAS), null);
  assert.equal(adivinharCategoria("ChatGPT"), "ia");
  assert.equal(adivinharCategoria("App | Painel"), "outro");
});

test("texto sem nada de acesso não inventa itens; o texto colado nunca é enviado inteiro ao servidor", () => {
  assert.deepEqual(lerListaDeAcessos("", EMPRESAS), []);
  assert.deepEqual(lerListaDeAcessos("Bom dia!\n-----\nSegue a lista amanhã", EMPRESAS), []);
  const tela = readFileSync(new URL("../src/components/operacoes/ImportarAcessos.tsx", import.meta.url), "utf8");
  assert.match(tela, /setTexto\(""\)/, "apaga o texto colado depois de separar");
  assert.doesNotMatch(tela, /JSON\.stringify\(\{[^}]*texto/, "só os itens conferidos vão para a API");
  assert.match(tela, /type=\{mostrar \? "text" : "password"\}/, "senhas escondidas na conferência");
});

before(async () => { if (HAS_DB) await resetSchema(); });
after(async () => { if (HAS_DB) await closeDb(); });

test("banco: importação em lote cifra as senhas, pula repetidos, aponta erros por linha e audita sem o valor", { skip }, async () => {
  const c = await import("../src/lib/operacoes/acessos");
  const loja = await mkClient("Loja Teste");
  await mkClient("Inativa Teste", { active: false });
  const r = await c.importarAcessos("aline@avanteza.com.br", [
    { client_id: null, categoria: "ia", nome: "ChatGPT", login: "equipe@exemplo.test", senha: "Segredo-1" },
    { client_id: loja, categoria: "shopee", nome: "Shopee", login: "loja@exemplo.test", senha: "Segredo-2", notas: "CNPJ fictício" },
    { client_id: loja, categoria: "shopee", nome: "", login: "x" },
    { client_id: "00000000-0000-4000-8000-00000000ffff", nome: "Sem dono" },
  ]);
  assert.equal(r.criados, 2);
  assert.equal(r.repetidos, 0);
  assert.deepEqual(r.erros.map((e) => e.indice), [2, 3]);

  const deNovo = await c.importarAcessos("aline@avanteza.com.br", [{ client_id: loja, categoria: "shopee", nome: "SHOPEE", login: "LOJA@exemplo.test", senha: "outra" }]);
  assert.deepEqual([deNovo.criados, deNovo.repetidos], [0, 1], "colar a mesma lista de novo não duplica");

  const brutos = await rawQuery<{ senha_enc: string }>("select senha_enc from avanteza.acessos");
  assert.ok(brutos.every((b) => b.senha_enc && !b.senha_enc.includes("Segredo")), "senhas cifradas");
  const todos = await c.listarTodosAcessos();
  assert.equal(todos.length, 2);
  assert.equal(todos[0].client_id, null, "ferramentas da equipe primeiro");
  assert.ok(!JSON.stringify(todos).includes("Segredo"));
  assert.deepEqual((await c.empresasDoCofre()).map((e) => e.nome), ["Loja Teste"], "só empresas ativas");
  const aud = await rawQuery<{ details: unknown }>("select details from avanteza.audit_log where event = 'acesso_criado'");
  assert.equal(aud.length, 2);
  assert.ok(!JSON.stringify(aud).includes("Segredo"), "auditoria sem a senha");

  await assert.rejects(c.importarAcessos("a@b", []), /Nada para importar/);
  await assert.rejects(c.importarAcessos("a@b", Array.from({ length: 101 }, () => ({ nome: "x" }))), /No máximo 100/);
});
