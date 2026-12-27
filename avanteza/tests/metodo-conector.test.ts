// Método no conector do Claude: listar, importar uma aula pequena pelo texto e gerar o link temporário (30 min) para
// mandar arquivos grandes direto à Central. Mesma validação e transação da tela; só administrador; link vencido,
// adulterado ou de quem deixou de ser administrador é recusado. Aula fictícia.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { aulaFicticia, GABARITO } from "./_metodo-fixture";
import { rawQuery } from "../src/lib/db/client";
import type { Session } from "../src/lib/session";
import { middleware } from "../src/middleware";
import { TODAS_FERRAMENTAS, executarQualquer } from "../src/lib/mcp/registro";
import { ErroFerramenta, type Ator } from "../src/lib/mcp/ferramentas";
import { assinarLinkImportacao, conferirLinkImportacao, VALIDADE_LINK_S } from "../src/lib/metodo/link";
import { rotaImportarPorLink } from "../src/lib/metodo/rotas";

const dono: Session = { email: "dono@avanteza.test", role: "admin", apps: [], name: "Dono" };
const ator: Ator = { email: dono.email, sessao: dono };
const membro: Ator = { email: "mem@avanteza.test", sessao: { email: "mem@avanteza.test", role: "member", apps: [], name: "Mem" } };
const quem = async (e: string) => (e === dono.email ? dono : null);
const URL_LINK = "https://app.avanteza.com.br/api/metodo/importar-link";
const post = (corpo: string, token?: string, q = "") =>
  new Request(`${URL_LINK}${q}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: corpo });

test("conector: as 3 ferramentas do Método estão registradas; listar é leitura, importar e gerar link são escrita", () => {
  const f = (n: string) => TODAS_FERRAMENTAS.find((x) => x.nome === n)!;
  assert.equal(f("metodo_aulas").escrita, false);
  assert.equal(f("metodo_importar_aula").escrita, true);
  assert.equal(f("metodo_link_importacao").escrita, true);
  assert.ok(!TODAS_FERRAMENTAS.some((x) => x.nome.startsWith("metodo_") && /gabarito|prova|apag|exclu|liberar|public/.test(x.nome)), "nada de gabarito, prova, apagar ou liberar pelo conector");
});

test("link: assinatura presa ao propósito e ao e-mail; vence em 30 min; adulterado não passa", () => {
  const t0 = 1_800_000_000;
  const { token, expiraEm } = assinarLinkImportacao("Dono@Avanteza.test", t0);
  assert.equal(expiraEm.getTime(), (t0 + VALIDADE_LINK_S) * 1000);
  assert.equal(conferirLinkImportacao(token, t0 + 60), "dono@avanteza.test");
  assert.equal(conferirLinkImportacao(token, t0 + VALIDADE_LINK_S + 1), null, "vencido");
  const [p, s] = token.split(".");
  const outro = Buffer.from(JSON.stringify({ e: "intruso@x.test", x: t0 + 9999 })).toString("base64url");
  assert.equal(conferirLinkImportacao(`${outro}.${s}`, t0), null, "trocar o e-mail quebra a assinatura");
  assert.equal(conferirLinkImportacao(`${p}.${s}x`, t0), null);
  assert.equal(conferirLinkImportacao(token, t0, "o".repeat(40)), null, "outro segredo");
  assert.equal(conferirLinkImportacao("", t0), null);
  assert.equal(conferirLinkImportacao(`${p}.${s}.extra`, t0), null);
});

test("link: middleware deixa chegar na rota (a rota confere); sem link ou link inválido → 401; quem não é administrador → 403", async () => {
  const r = middleware(new NextRequest(new URL(URL_LINK), { method: "POST" }));
  assert.equal((await r).headers.get("location"), null);
  assert.notEqual((await r).status, 401);
  assert.equal((await rotaImportarPorLink(post("{}"), quem)).status, 401);
  assert.equal((await rotaImportarPorLink(post("{}", "lixo.lixo"), quem)).status, 401);
  const { token } = assinarLinkImportacao("ex-admin@avanteza.test");
  assert.equal((await rotaImportarPorLink(post("{}", token), quem)).status, 403, "o cadastro é conferido agora");
  const { token: ok } = assinarLinkImportacao(dono.email);
  assert.equal((await rotaImportarPorLink(post("não é json", ok), quem)).status, 400);
  const grande = new Request(URL_LINK, { method: "POST", headers: { authorization: `Bearer ${ok}`, "content-length": "5000000" }, body: "{}" });
  assert.equal((await rotaImportarPorLink(grande, quem)).status, 413);
});

test("conector: membro é recusado; o link devolvido traz endereço, cabeçalho e validade", async () => {
  await assert.rejects(executarQualquer("metodo_link_importacao", membro, {}), ErroFerramenta);
  await assert.rejects(executarQualquer("metodo_importar_aula", membro, { conteudo: "{}" }), ErroFerramenta);
  const r = (await executarQualquer("metodo_link_importacao", ator, {})) as Record<string, string | number>;
  assert.equal(r.url, URL_LINK);
  assert.match(String(r.autorizacao), /^Bearer [\w-]+\.[\w-]+$/);
  assert.equal(conferirLinkImportacao(String(r.autorizacao).slice(7)), dono.email);
  assert.equal(r.validade_min, 30);
  assert.match(String(r.exemplo), /--data-binary @aula-1\.json/);
});

test("conector: conteúdo que não é JSON ou aula com script é recusado sem gravar", async () => {
  await assert.rejects(executarQualquer("metodo_importar_aula", ator, { conteudo: "{quebrado" }), /JSON válido/);
  const ruim = aulaFicticia();
  ruim.slides[0].html = "<section><script>alert(1)</script></section>";
  const r = (await executarQualquer("metodo_importar_aula", ator, { conteudo: JSON.stringify(ruim), simular: true })) as { ok: boolean; erros?: string[] };
  assert.equal(r.ok, false);
  assert.ok(r.erros!.some((e) => /script/i.test(e)));
});

if (HAS_DB) {
  before(async () => { await resetSchema(); });
  after(async () => { await closeDb(); });

  test("conector: importar pelo texto; simular não grava; a resposta não traz o gabarito", async () => {
    const s = (await executarQualquer("metodo_importar_aula", ator, { conteudo: JSON.stringify(aulaFicticia()), simular: true })) as { ok: boolean };
    assert.equal(s.ok, true);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas")).length, 0, "simular não grava");
    const r = await executarQualquer("metodo_importar_aula", ator, { conteudo: JSON.stringify(aulaFicticia()) });
    assert.equal(JSON.stringify(r).includes(GABARITO), false);
    assert.deepEqual((r as { aula: object }).aula, { numero: 90, titulo: "Aula fictícia de teste", versao_conteudo: 1, nova: true, publicada: false });
    const lista = (await executarQualquer("metodo_aulas", ator, {})) as { total: number; aulas: Record<string, unknown>[] };
    assert.equal(lista.total, 1);
    assert.equal("publicada" in lista.aulas[0], false, "toda aula é da equipe: a marca antiga não sai na resposta");
    assert.equal(JSON.stringify(lista).includes(GABARITO), false);
    const [a] = await rawQuery<{ actor: string }>("select actor from avanteza.audit_log where event = 'metodo_aula_importada'");
    assert.equal(a.actor, dono.email);
  });

  test("link: manda o arquivo cru; simular=1 só valida; de novo atualiza a versão sem duplicar", async () => {
    const { token } = assinarLinkImportacao(dono.email);
    const arquivo = JSON.stringify(aulaFicticia({ numero: 91, slug: "aula-ficticia-2", titulo: "Segunda fictícia" }));
    const sim = await rotaImportarPorLink(post(arquivo, token, "?simular=1"), quem);
    assert.equal(sim.status, 200);
    assert.equal((await sim.json()).resumo.existente, null);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas where numero = 91")).length, 0);
    const r1 = await (await rotaImportarPorLink(post(arquivo, token), quem)).json();
    assert.deepEqual([r1.ok, r1.aula.nova, r1.aula.publicada, r1.aula.versao_conteudo], [true, true, false, 1]);
    const r2 = await (await rotaImportarPorLink(post(arquivo, token), quem)).json();
    assert.deepEqual([r2.aula.nova, r2.aula.versao_conteudo], [false, 2]);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas where numero = 91")).length, 1);
    const ruim = aulaFicticia({ numero: 92, slug: "aula-ficticia-3" });
    ruim.css = "@import url(https://fora.test/x.css);";
    const r3 = await rotaImportarPorLink(post(JSON.stringify(ruim), token), quem);
    assert.equal(r3.status, 400);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas where numero = 92")).length, 0);
  });
}
