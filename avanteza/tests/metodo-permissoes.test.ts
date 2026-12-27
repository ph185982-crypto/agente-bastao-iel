// Metodologia: menu, busca e departamento; toda a equipe abre toda aula importada; cliente nunca; revisor só lê;
// gabarito, notas restritas e importação só administrador; cada pessoa lê e grava só o próprio progresso e as
// próprias provas (o e-mail vem da sessão, nunca do corpo). Aula fictícia; banco opcional (TEST_DATABASE_URL).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { aulaFicticia, GABARITO, RESTRITA } from "./_metodo-fixture";
import { rawQuery } from "../src/lib/db/client";
import { signSession, SESSION_COOKIE, type Session } from "../src/lib/session";
import { middleware } from "../src/middleware";
import { areasVisiveis } from "../src/lib/shell/areas";
import { departamentosVisiveis } from "../src/lib/shell/departamentos";
import { paginasDoMenu } from "../src/lib/busca/paginas";
import { importarAula } from "../src/lib/metodo/aulas";
import { aulaVisivel, lerProgresso, minhasProvas } from "../src/lib/metodo/aluno";
import { rotaGabarito, rotaImportar, rotaIniciarProva, rotaProgresso, rotaProva, rotaSlides } from "../src/lib/metodo/rotas";

const admin: Session = { email: "dono@avanteza.test", role: "admin", apps: [], name: "Dono" };
const ana: Session = { email: "ana@avanteza.test", role: "operador", apps: [], name: "Ana" };
const bia: Session = { email: "bia@avanteza.test", role: "operador", apps: [], name: "Bia" };
const revisor: Session = { email: "rev@avanteza.test", role: "reviewer", apps: [], name: "Rev" };
const membro: Session = { email: "mem@avanteza.test", role: "member", apps: [], name: "Mem" };

const BASE = "https://app.avanteza.test";
const pedido = (path: string, corpo?: unknown, metodo = corpo === undefined ? "GET" : "POST") =>
  new Request(`${BASE}${path}`, { method: metodo, headers: { "content-type": "application/json", origin: BASE, host: "app.avanteza.test" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });

test("menu: Metodologia em Operações; também na busca e no cartão do departamento", () => {
  const ops = areasVisiveis(admin).find((a) => a.label === "Operações")!;
  const hrefs = ops.abas.map((a) => a.href);
  assert.ok(hrefs.includes("/operacoes/metodo"));
  for (const s of [admin, ana, revisor, membro]) {
    assert.ok(paginasDoMenu(s).some((p) => p.href === "/operacoes/metodo" && p.titulo === "Metodologia"), `busca: ${s.role}`);
  }
  for (const s of [admin, revisor, membro]) {
    const ops2 = departamentosVisiveis(s).find((d) => d.id === "operacoes")!;
    assert.ok(ops2.modulos.some((m) => m.id === "metodo" && m.href === "/operacoes/metodo"), `departamento: ${s.role}`);
  }
  assert.deepEqual(areasVisiveis({ email: "c@x.test", role: "client", apps: [], name: "C", clientId: "x", clientIds: ["x"] }), []);
});

async function noMiddleware(path: string, s: Session | { email: string; role: "client"; clientIds: string[] }) {
  const t = "clientIds" in s
    ? await signSession(s.email, undefined, undefined, "client", { clientIds: s.clientIds })
    : await signSession(s.email, undefined, undefined, s.role, { name: s.name, apps: s.apps });
  return middleware(new NextRequest(new URL(path, BASE), { headers: { cookie: `${SESSION_COOKIE}=${t}` } }));
}

test("middleware: operador abre a lista, a aula e a API do Método; cliente nunca", async () => {
  for (const p of ["/operacoes/metodo", "/operacoes/metodo/aula-ficticia"]) assert.equal((await noMiddleware(p, ana)).headers.get("location"), null, p);
  assert.equal((await noMiddleware("/api/metodo/aulas/x/slides", ana)).status, 200, "a rota confere o papel de novo");
  const cli = { email: "cliente@x.test", role: "client" as const, clientIds: ["0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001"] };
  assert.equal(new URL((await noMiddleware("/operacoes/metodo", cli)).headers.get("location")!).pathname, "/mapa");
  assert.equal((await noMiddleware("/api/metodo/aulas/x/slides", cli)).status, 403);
});

test("rotas sem sessão: 401; cliente e sessão vazia não passam", async () => {
  const id = "00000000-0000-0000-0000-000000000000";
  assert.equal((await rotaSlides(null, pedido(`/api/metodo/aulas/${id}/slides?ids=capa`), id)).status, 401);
  assert.equal((await rotaProgresso(null, pedido("/x", { slide: "capa" }), id)).status, 401);
  assert.equal((await rotaProva(null, pedido("/x", { acao: "enviar" }), id)).status, 401);
  assert.equal((await rotaGabarito(null, pedido("/x"), id)).status, 401);
});

if (HAS_DB) {
  let aulaId = "";
  before(async () => {
    await resetSchema();
    await importarAula(admin.email, aulaFicticia());
    const [a] = await rawQuery<{ id: string }>("select id from avanteza.metodo_aulas where numero = 90");
    aulaId = a.id;
  });
  after(async () => { await closeDb(); });

  test("aula importada abre para toda a equipe, sem ninguém liberar; cliente e sessão vazia, nunca", async () => {
    const [a] = await rawQuery<{ publicada: boolean }>("select publicada from avanteza.metodo_aulas where id = $1", [aulaId]);
    assert.equal(a.publicada, false, "nem precisa da marca de publicada");
    for (const s of [admin, membro, revisor, ana]) {
      assert.ok(await aulaVisivel(s, { slug: "aula-ficticia" }), s.role);
      assert.equal((await rotaSlides(s, pedido(`/x?ids=capa`), aulaId)).status, 200, s.role);
    }
    const cliente: Session = { email: "c@x.test", role: "client", apps: [], name: "C", clientId: "x", clientIds: ["x"] };
    assert.equal(await aulaVisivel(cliente, { slug: "aula-ficticia" }), null);
    assert.equal(await aulaVisivel(null, { slug: "aula-ficticia" }), null);
    for (const r of [rotaSlides(cliente, pedido(`/x?ids=capa`), aulaId), rotaProgresso(cliente, pedido("/x", { concluir: true }), aulaId)]) assert.equal((await r).status, 403);
  });

  test("operador: a aula e os slides não trazem o gabarito nem as notas restritas; o administrador vê as notas", async () => {
    const aula = await aulaVisivel(ana, { slug: "aula-ficticia" });
    const texto = JSON.stringify(aula);
    assert.equal(texto.includes(GABARITO), false, "gabarito");
    assert.equal(texto.includes(RESTRITA), false, "notas restritas");
    assert.equal(texto.includes("<section>"), false, "a aula não leva o HTML de todos os slides");
    const r = await rotaSlides(ana, pedido(`/x?ids=capa,s2`), aulaId);
    assert.equal(r.status, 200);
    const corpo = await r.text();
    assert.equal(corpo.includes(GABARITO) || corpo.includes(RESTRITA), false);
    const { slides } = JSON.parse(corpo);
    assert.deepEqual(slides.map((s: { id: string }) => s.id), ["capa", "s2"]);
    assert.equal(slides[1].notas, null, "nota restrita fica de fora");
    assert.equal(slides[0].notas, "Fale devagar.");
    assert.match(slides[1].html, /src="data:image\/jpeg;base64,\/9j\//, "imagem embutida em data:");
    assert.doesNotMatch(slides[1].html, /\{\{img:/);
    const adm = await (await rotaSlides(admin, pedido(`/x?ids=s2`), aulaId)).json();
    assert.equal(adm.slides[0].notas, RESTRITA);
    assert.equal(adm.slides[0].restrita, true);
    const muitos = await (await rotaSlides(ana, pedido(`/x?ids=capa,s2,capa,s9,x,y`), aulaId)).json();
    assert.ok(muitos.slides.length <= 3, "no máximo 3 slides por pedido");
  });

  test("gabarito e importação: operador, revisor e membro recebem recusa; administrador lê o gabarito", async () => {
    for (const s of [ana, revisor, membro]) {
      assert.equal((await rotaGabarito(s, pedido("/x"), aulaId)).status, 403, s.role);
      assert.equal((await rotaImportar(s, pedido("/api/metodo/importar", { aula: aulaFicticia(), simular: true }))).status, 403, s.role);
    }
    const g = await (await rotaGabarito(admin, pedido("/x"), aulaId)).json();
    assert.equal(g.gabarito_md, GABARITO);
  });

  test("progresso: cada pessoa grava só o próprio (o 'pessoa' do corpo é ignorado); volta no último slide", async () => {
    let r = await rotaProgresso(ana, pedido("/x", { slide: "s2", pessoa: bia.email }), aulaId);
    assert.equal(r.status, 200);
    r = await rotaProgresso(ana, pedido("/x", { cartao: 0, item: "1", marcado: true, pessoa: bia.email }), aulaId);
    assert.equal(r.status, 200);
    assert.deepEqual((await lerProgresso(ana, aulaId)).itens_marcados, { "0": ["1"] });
    assert.equal((await lerProgresso(ana, aulaId)).ultimo_slide, "s2");
    assert.equal((await lerProgresso(bia, aulaId)).ultimo_slide, null, "a Bia não foi tocada");
    assert.equal((await rawQuery("select 1 from avanteza.metodo_progresso where pessoa = $1", [bia.email])).length, 0);
    r = await rotaProgresso(ana, pedido("/x", { cartao: 0, recomecar: true }), aulaId);
    assert.deepEqual((await lerProgresso(ana, aulaId)).itens_marcados, {}, "Começar de novo limpa o cartão");
    assert.equal((await rotaProgresso(ana, pedido("/x", { slide: "nao-existe" }), aulaId)).status, 404);
    assert.equal((await rotaProgresso(ana, pedido("/x", { cartao: 9, item: "1", marcado: true }), aulaId)).status, 404);
  });

  test("revisor só lê: não grava progresso nem abre ou envia prova", async () => {
    assert.equal((await rotaSlides(revisor, pedido(`/x?ids=capa`), aulaId)).status, 200, "lê");
    assert.equal((await rotaProgresso(revisor, pedido("/x", { slide: "capa" }), aulaId)).status, 403);
    assert.equal((await rotaIniciarProva(revisor, pedido("/x", { acao: "iniciar" }), aulaId)).status, 403);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_progresso where pessoa = $1 union all select 1 from avanteza.metodo_provas where pessoa = $1", [revisor.email])).length, 0);
  });

  test("prova: a Bia não lê nem altera a prova da Ana, mesmo com o identificador; enviada não edita", async () => {
    const r = await rotaIniciarProva(ana, pedido("/x", { acao: "iniciar" }), aulaId);
    assert.equal(r.status, 200);
    const { prova } = await r.json();
    assert.equal(prova.tentativa, 1);
    assert.deepEqual(prova.tarefas, ["T1", "T2", "T3", "T4", "T5"], "cópia das tarefas");
    assert.equal(JSON.stringify(prova).includes(GABARITO), false);
    const respostas = prova.tarefas.map((_: string, i: number) => ({ texto: `Resposta ${i + 1} da Ana`, link: "" }));

    assert.equal((await rotaProva(bia, pedido("/x", { acao: "salvar", respostas: respostas.map(() => ({ texto: "invadido", link: "" })) }), prova.id)).status, 404, "Bia não salva na prova da Ana");
    assert.equal((await rotaProva(bia, pedido("/x", { acao: "enviar" }), prova.id)).status, 409, "Bia não envia a prova da Ana");
    assert.equal((await minhasProvas(bia, aulaId)).length, 0, "Bia não vê a prova da Ana");

    assert.equal((await rotaProva(ana, pedido("/x", { acao: "salvar", respostas }), prova.id)).status, 200);
    assert.equal((await rotaProva(ana, pedido("/x", { acao: "salvar", respostas: [{ texto: "a", link: "http://inseguro.test" }, ...respostas.slice(1)] }), prova.id)).status, 400, "link só https");
    const env = await rotaProva(ana, pedido("/x", { acao: "enviar" }), prova.id);
    assert.equal(env.status, 200);
    assert.equal((await env.json()).prova.situacao, "enviada");
    assert.equal((await rotaProva(ana, pedido("/x", { acao: "salvar", respostas }), prova.id)).status, 409, "enviada não edita");
    assert.equal((await rotaIniciarProva(ana, pedido("/x", { acao: "iniciar" }), aulaId)).status, 409, "esperando correção");
    const [salva] = await rawQuery<{ respostas: { texto: string }[]; pessoa: string }>("select respostas, pessoa from avanteza.metodo_provas where id = $1", [prova.id]);
    assert.equal(salva.pessoa, ana.email);
    assert.equal(salva.respostas[0].texto, "Resposta 1 da Ana", "nada do que a Bia mandou entrou");
    const [n] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.notificacoes where tipo = 'metodo_prova_enviada' and para = 'admin'");
    assert.equal(n.n, 1, "o administrador é avisado");
  });

  test("prova: a cópia do caso fica mesmo se a aula mudar depois", async () => {
    await importarAula(admin.email, aulaFicticia({ prova: { ...aulaFicticia().prova, caso: "Caso NOVO", tarefas: ["N1", "N2", "N3", "N4", "N5"] } }));
    const [p] = await minhasProvas(ana, aulaId);
    assert.equal(p.caso, "Caso fictício.");
    assert.deepEqual(p.tarefas, ["T1", "T2", "T3", "T4", "T5"]);
    assert.equal(p.versao_conteudo, 1);
  });
}
