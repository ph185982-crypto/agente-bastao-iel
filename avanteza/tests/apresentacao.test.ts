// Reunião comercial: separar o HTML único em página + arquivos, quem vê e quem troca, link do conector, pedaços de vídeo e o isolamento.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import type { Session } from "../src/lib/session";
import { middleware } from "../src/middleware";
import { dividir, enviarApresentacao, hashesDaPagina } from "../src/lib/apresentacao/dividir";
import { comPonte, rotaArquivo, rotaEnviar, rotaEnviarPorLink, rotaTela } from "../src/lib/apresentacao/apresentacao";
import { assinarLinkImportacao, conferirLinkImportacao, PROPOSITO_APRESENTACAO, PROPOSITO_IMAGEM } from "../src/lib/metodo/link";
import { executarQualquer } from "../src/lib/mcp/registro";
import { areasVisiveis } from "../src/lib/shell/areas";

const dono: Session = { email: "dono@avanteza.test", role: "admin", apps: [], name: "Dono" };
const vendas: Session = { email: "v@avanteza.test", role: "member", apps: ["vendas"], name: "V" };
const semVendas: Session = { email: "s@avanteza.test", role: "member", apps: ["entregas"], name: "S" };
const b64 = (s: string) => Buffer.from(s).toString("base64");
const FOTO = "bytes de uma foto fictícia", VIDEO = "0123456789".repeat(20);
const deck = (extra = "") => `<!DOCTYPE html><html><body><main><img src="data:image/png;base64,${b64(FOTO)}"><img src="data:image/png;base64,${b64(FOTO)}"><div style="background:url(data:image/jpeg;base64,${b64(`capa${extra}`)})"></div><video src="data:video/mp4;base64,${b64(VIDEO)}"></video><img src="data:image/svg+xml;base64,${b64("<svg/>")}"></main></body></html>`;
const U = "https://app.avanteza.com.br/api/apresentacao";
const pelaTela = (sess: Session | null) => (q: string, body: BodyInit) => rotaEnviar(new Request(`${U}${q}`, { method: "POST", body, headers: { origin: "https://app.avanteza.com.br" } }), sess);

test("dividir: cada arquivo sai uma vez, a página aponta para ele pelo hash e o SVG segue embutido", async () => {
  const { html, arquivos } = await dividir(deck());
  assert.equal(arquivos.length, 3);
  assert.deepEqual(hashesDaPagina(html).sort(), arquivos.map((a) => a.hash).sort());
  assert.doesNotMatch(html, /data:(image\/(png|jpeg)|video)/);
  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.equal(Buffer.from(arquivos[0].bytes).toString(), FOTO);
  assert.match(comPonte(html), /<\/script><\/body><\/html>$/);
});

test("isolamento: a regra da apresentação vem depois da geral no next.config", async () => {
  const regras = await (await import("../next.config")).default.headers!();
  const ultima = regras.at(-1)!;
  assert.equal(ultima.source, "/api/apresentacao/tela");
  assert.match(ultima.headers[0].value, /^sandbox allow-scripts allow-popups; default-src 'none'/);
});

test("menu: Reunião comercial fica no Comercial, entre Calendário e Contratos", () => {
  const abas = areasVisiveis(dono).find((a) => a.id === "comercial")!.abas;
  assert.deepEqual(abas.slice(-3).map((a) => [a.label, a.href]), [["Calendário", "/comercial?aba=calendario"], ["Reunião comercial", "/comercial?aba=reuniao"], ["Contratos", "/comercial?aba=contratos"]]);
});

test("acesso: ver é de quem usa o Comercial; trocar é do administrador; o link é preso ao propósito", async () => {
  assert.equal((await rotaTela(null)).status, 401);
  assert.equal((await rotaTela(semVendas)).status, 403);
  assert.equal((await rotaTela({ ...vendas, role: "operador" })).status, 403);
  assert.equal((await pelaTela(null)("?parte=pagina", "x")).status, 401);
  assert.equal((await pelaTela(vendas)("?parte=pagina", "<html>")).status, 403);
  assert.equal((await rotaEnviar(new Request(`${U}?parte=pagina`, { method: "POST", body: "<html>", headers: { origin: "https://outro.test" } }), dono)).status, 403);
  assert.equal((await pelaTela(dono)("?parte=arquivo&mime=text/html", "<script>")).status, 400, "nada de HTML como arquivo");
  const link = (t?: string) => rotaEnviarPorLink(new Request(`${U}/link?parte=pagina`, { method: "POST", body: "<html>", headers: t ? { authorization: `Bearer ${t}` } : {} }), async (e) => (e === dono.email ? dono : vendas));
  assert.equal((await link()).status, 401);
  assert.equal((await link(assinarLinkImportacao(dono.email, undefined, undefined, PROPOSITO_IMAGEM).token)).status, 401, "o link das fotos não serve");
  assert.equal((await link(assinarLinkImportacao(vendas.email, undefined, undefined, PROPOSITO_APRESENTACAO).token)).status, 403);
  const passa = async (p: string) => (await middleware(new NextRequest(`https://app.avanteza.com.br${p}`))).status;
  assert.equal(await passa(`/api/apresentacao/arquivo/${"a".repeat(64)}`), 200);
  assert.equal(await passa("/api/apresentacao/tela"), 401);
  assert.equal(await passa("/api/apresentacao"), 401);
});

if (HAS_DB) {
  before(async () => { await resetSchema(); });
  after(async () => { await closeDb(); });

  test("enviar, ver, tocar em pedaços e trocar por outra versão mandando só o que mudou", async () => {
    await enviarApresentacao(deck(), "Fictícia", pelaTela(dono));
    const t = await rotaTela(vendas);
    assert.equal(t.status, 200);
    assert.match(t.headers.get("content-security-policy")!, /^sandbox allow-scripts allow-popups;/);
    assert.doesNotMatch(t.headers.get("content-security-policy")!, /allow-same-origin/);
    const video = (await dividir(deck())).arquivos.find((a) => a.mime === "video/mp4")!.hash;
    const pega = (range?: string) => rotaArquivo(new Request(U, { headers: range ? { range } : {} }), video);
    const inteiro = await pega();
    assert.equal(inteiro.status, 200); assert.equal(await inteiro.text(), VIDEO); assert.equal(inteiro.headers.get("content-type"), "video/mp4");
    assert.equal(inteiro.headers.get("vercel-cdn-cache-control"), "no-store", "vídeo fora da cache da Vercel (ela ignora o Range)");
    const pedaco = await pega("bytes=10-14");
    assert.equal(pedaco.status, 206); assert.equal(await pedaco.text(), "01234"); assert.equal(pedaco.headers.get("content-range"), "bytes 10-14/200");
    assert.equal(await (await pega("bytes=-3")).text(), "789");
    assert.equal((await pega("bytes=999-")).status, 416);
    assert.equal((await rotaArquivo(new Request(U), "f".repeat(64))).status, 404);

    const pedidos: string[] = [];
    await enviarApresentacao(deck(" nova"), "Fictícia 2", (q, b) => { pedidos.push(q.split("&")[0]); return pelaTela(dono)(q, b); });
    assert.deepEqual(pedidos, ["?parte=pagina", "?parte=arquivo", "?parte=pagina"]);
    assert.equal((await rawQuery<{ nome: string }>("select nome from avanteza.apresentacoes"))[0].nome, "Fictícia 2");
    assert.equal((await rawQuery("select 1 from avanteza.audit_log where event = 'apresentacao_trocada'")).length, 2);
  });

  test("conector: o link de importação traz também os de imagens e da apresentação, cada um com a própria chave", async () => {
    const r = (await executarQualquer("metodo_link_importacao", { email: dono.email, sessao: dono }, {})) as { autorizacao: string; outros_envios: Record<string, { autorizacao: string }> };
    const chave = (a: string) => a.slice(7);
    assert.equal(conferirLinkImportacao(chave(r.outros_envios.imagens.autorizacao), undefined, undefined, PROPOSITO_IMAGEM), dono.email);
    assert.equal(conferirLinkImportacao(chave(r.outros_envios.apresentacao.autorizacao), undefined, undefined, PROPOSITO_APRESENTACAO), dono.email);
    assert.equal(conferirLinkImportacao(chave(r.autorizacao), undefined, undefined, PROPOSITO_APRESENTACAO), null);
  });
}
