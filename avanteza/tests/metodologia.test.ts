// Metodologia (trilha de integração): estado de cada aula, próxima aula, check-in e desfazer (só da própria pessoa),
// quem da equipe concluiu (só administrador) e o documento isolado de cada slide. Aulas FICTÍCIAS; banco opcional.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { aulaFicticia, GABARITO, RESTRITA } from "./_metodo-fixture";
import { rawQuery } from "../src/lib/db/client";
import type { Session } from "../src/lib/session";
import { conclusoesDaEquipe, importarAula, proximaAula, trilhaDaPessoa, type AulaTrilha } from "../src/lib/metodo/aulas";
import { lerProgresso } from "../src/lib/metodo/aluno";
import { rotaProgresso } from "../src/lib/metodo/rotas";
import { comandoDaTecla, documentoDoSlide, escalaDoSlide, POLITICA_SLIDE, secaoDoSlide, slideInicial } from "../src/lib/metodo/quadro";

const admin: Session = { email: "dono@avanteza.test", role: "admin", apps: [], name: "Dono" };
const ana: Session = { email: "ana@avanteza.test", role: "operador", apps: [], name: "Ana" };
const bia: Session = { email: "bia@avanteza.test", role: "member", apps: [], name: "Bia" };
const revisor: Session = { email: "rev@avanteza.test", role: "reviewer", apps: [], name: "Rev" };
const cliente: Session = { email: "c@x.test", role: "client", apps: [], name: "C", clientId: "x", clientIds: ["x"] };

const BASE = "https://app.avanteza.test";
const pedido = (corpo: unknown, origem = BASE) =>
  new Request(`${BASE}/x`, { method: "POST", headers: { "content-type": "application/json", origin: origem, host: "app.avanteza.test" }, body: JSON.stringify(corpo) });
const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("slide isolado: sem script, sem endereço de fora e sem jeito de fechar o estilo", () => {
  const d = documentoDoSlide({ css: "p{color:red}</style><script>x()</script>", html: "<section><p>Oi</p></section>", fonte: "@font-face{font-family:'Manrope'}" });
  assert.ok(d.includes(`content="${POLITICA_SLIDE}"`));
  assert.match(POLITICA_SLIDE, /default-src 'none'/);
  assert.doesNotMatch(POLITICA_SLIDE, /script-src|https?:|\*/, "nada além de estilo, imagem e fonte embutidos");
  assert.equal(d.match(/<\/style>/gi)!.length, 1, "o CSS da aula não fecha a etiqueta");
  assert.ok(d.indexOf("Content-Security-Policy") < d.indexOf("<style>"), "a trava vem antes do conteúdo");
  const tela = ler("src/components/operacoes/metodo/AulaSlides.tsx");
  assert.match(tela, /sandbox="" srcDoc=/, "iframe sem nenhuma permissão");
  assert.doesNotMatch(tela, /allow-scripts|allow-same-origin|dangerouslySetInnerHTML/);
});

test("aula: retoma onde parou, seção do slide, escala e teclas", () => {
  assert.equal(slideInicial(["a", "b", "c"], "b", false), 1);
  assert.equal(slideInicial(["a", "b", "c"], "saiu", false), 0);
  assert.equal(slideInicial(["a", "b", "c"], "c", true), 0, "aula concluída recomeça do início");
  assert.deepEqual([0, 1, 2, 5].map((i) => secaoDoSlide([1, 3], i)), [-1, 0, 0, 1]);
  assert.equal(escalaDoSlide(960, 1000), 0.5);
  assert.equal(escalaDoSlide(4000, 540), 0.5);
  assert.equal(escalaDoSlide(0, 0), 0);
  const t = (key: string, ap: boolean, shiftKey = false) => comandoDaTecla({ key, shiftKey }, ap);
  assert.deepEqual([t("ArrowRight", false), t("ArrowLeft", false), t(" ", false), t("Escape", false)], ["proximo", "anterior", null, null], "fora da apresentação, espaço rola a página");
  assert.deepEqual([t(" ", true), t(" ", true, true), t("PageDown", true), t("Escape", true), t("n", true), t("End", true)], ["proximo", "anterior", "proximo", "sair", "notas", "ultimo"]);
});

test("próxima aula: a que está em andamento (a mais recente); senão a primeira que falta; tudo pronto = nenhuma", () => {
  const a = (numero: number, estado: AulaTrilha["estado"], atualizado_em: string | null = null) => ({ numero, estado, atualizado_em }) as AulaTrilha;
  assert.equal(proximaAula([a(1, "concluida"), a(2, "nova"), a(3, "nova")])?.numero, 2);
  assert.equal(proximaAula([a(1, "nova"), a(2, "andamento", "2026-12-01T10:00:00Z"), a(3, "andamento", "2026-12-02T10:00:00Z")])?.numero, 3);
  assert.equal(proximaAula([a(1, "concluida")]), null);
  assert.equal(proximaAula([]), null);
});

test("telas: prova, gabarito, níveis e 'liberar' não aparecem; a página da aula não manda a prova ao navegador", () => {
  const lista = ler("src/app/(equipe)/operacoes/metodo/page.tsx"); const aula = ler("src/app/(equipe)/operacoes/metodo/[slug]/page.tsx");
  for (const s of [lista, ler("src/components/operacoes/metodo/AulaSlides.tsx"), ler("src/components/operacoes/metodo/ImportarAulas.tsx")]) {
    assert.doesNotMatch(s.replace(/^\s*\/\/.*$/gm, ""), /prova|gabarito|n[ií]vel|liberad|liberar/i);
  }
  assert.doesNotMatch(aula, /aula\.(prova|cartoes)|\{\.\.\.aula\}|aula=\{/);
  assert.match(lista, /if \(!podeVerMetodo\(sess\)\) redirect/); assert.match(aula, /if \(!podeVerMetodo\(sess\)\) redirect/);
});

if (HAS_DB) {
  const id: Record<number, string> = {};
  before(async () => {
    await resetSchema();
    for (const n of [90, 91, 92]) {
      await importarAula(admin.email, aulaFicticia({ numero: n, slug: `aula-ficticia-${n}`, titulo: `Aula fictícia ${n}` }));
      id[n] = (await rawQuery<{ id: string }>("select id from avanteza.metodo_aulas where numero = $1", [n]))[0].id;
    }
    for (const [email, role, name] of [["dono@avanteza.test", "admin", "Dono"], ["ana@avanteza.test", "operador", "Ana"], ["bia@avanteza.test", "member", "Bia"], ["rev@avanteza.test", "reviewer", "Rev"]]) {
      await rawQuery("insert into avanteza.admins (email, role, name) values ($1, $2, $3) on conflict (email) do update set role = excluded.role, name = excluded.name, active = true", [email, role, name]);
    }
  });
  after(async () => { await closeDb(); });
  const estados = async (s: Session) => (await trilhaDaPessoa(s)).map((a) => a.estado);

  test("trilha: a equipe toda vê as aulas em ordem, cada um com o próprio estado; cliente não vê nada", async () => {
    for (const s of [admin, ana, bia, revisor]) assert.deepEqual((await trilhaDaPessoa(s)).map((a) => a.numero), [90, 91, 92], s.role);
    assert.deepEqual(await trilhaDaPessoa(cliente), []);
    assert.equal((await rotaProgresso(ana, pedido({ slide: "capa" }), id[90])).status, 200);
    const t = await trilhaDaPessoa(ana);
    assert.deepEqual([t[0].estado, t[0].vistos, t[0].slides], ["andamento", 1, 2]);
    assert.deepEqual(await estados(bia), ["nova", "nova", "nova"], "o progresso da Ana é só da Ana");
    assert.equal(JSON.stringify(t).includes(GABARITO) || JSON.stringify(t).includes(RESTRITA), false);
  });

  test("progresso: junta os slides vistos de uma vez, sem repetir, e ignora slide que não existe", async () => {
    assert.equal((await rotaProgresso(bia, pedido({ slide: "s2", vistos: ["capa", "s2", "capa", "inventado", 7] }), id[91])).status, 200);
    assert.deepEqual((await lerProgresso(bia, id[91])).slides_vistos, ["capa", "s2"]);
    await Promise.all(["capa", "s2", "capa", "s2"].map((slide) => rotaProgresso(bia, pedido({ slide }), id[92])));
    assert.deepEqual([...(await lerProgresso(bia, id[92])).slides_vistos].sort(), ["capa", "s2"], "pedidos ao mesmo tempo não se apagam");
  });

  test("check-in: só depois do último slide; guarda a data, não muda ao repetir e dá para desfazer", async () => {
    assert.equal((await rotaProgresso(ana, pedido({ concluir: true }), id[91])).status, 409, "nem começou");
    assert.equal((await rotaProgresso(ana, pedido({ concluir: true }), id[90])).status, 409, "falta o último slide");
    await rotaProgresso(ana, pedido({ slide: "s2" }), id[90]);
    const r = await rotaProgresso(ana, pedido({ concluir: true, pessoa: bia.email }), id[90]);
    assert.equal(r.status, 200);
    const quando = (await r.json()).progresso.concluida_em;
    assert.ok(quando);
    assert.deepEqual(await estados(ana), ["concluida", "nova", "nova"]);
    assert.deepEqual((await estados(bia))[0], "nova", "o 'pessoa' do corpo é ignorado");
    assert.equal(proximaAula(await trilhaDaPessoa(ana))?.numero, 91);
    assert.equal((await (await rotaProgresso(ana, pedido({ concluir: true }), id[90])).json()).progresso.concluida_em, quando, "a data do primeiro check-in fica");
    await rotaProgresso(ana, pedido({ slide: "capa" }), id[90]);
    assert.equal((await estados(ana))[0], "concluida", "rever a aula não desfaz");
    await importarAula(admin.email, aulaFicticia({ numero: 90, slug: "aula-ficticia-90", titulo: "Aula fictícia 90" }));
    assert.equal((await estados(ana))[0], "concluida", "atualizar o conteúdo mantém o check-in");
    assert.equal((await rotaProgresso(ana, pedido({ concluir: false }), id[90])).status, 200);
    const depois = (await trilhaDaPessoa(ana))[0];
    assert.deepEqual([depois.estado, depois.vistos, depois.concluida_em], ["andamento", 2, null], "desfazer guarda os slides vistos");
    assert.equal((await rotaProgresso(ana, pedido({ concluir: false }), id[92])).status, 200, "desfazer o que não existe não grava nada");
    assert.equal((await rawQuery("select 1 from avanteza.metodo_progresso where pessoa = $1 and aula_id = $2", [ana.email, id[92]])).length, 0);
  });

  test("check-in: revisor só lê, sem sessão 401, outra origem e aula inexistente recusadas", async () => {
    assert.equal((await rotaProgresso(revisor, pedido({ concluir: true }), id[90])).status, 403);
    assert.equal((await rotaProgresso(null, pedido({ concluir: true }), id[90])).status, 401);
    assert.equal((await rotaProgresso(ana, pedido({ concluir: true }, "https://outro.test"), id[90])).status, 403);
    assert.equal((await rotaProgresso(ana, pedido({ concluir: true }), "00000000-0000-0000-0000-000000000000")).status, 404);
    assert.equal((await rotaProgresso(ana, pedido({ concluir: true }), "x")).status, 404);
  });

  test("quem concluiu: só o administrador vê; conta quem estuda e está ativo", async () => {
    await rotaProgresso(ana, pedido({ concluir: true }), id[90]);
    await rotaProgresso(bia, pedido({ concluir: true }), id[91]);
    for (const s of [ana, bia, revisor, cliente]) assert.equal(await conclusoesDaEquipe(s), null, s.role);
    const t = (await conclusoesDaEquipe(admin))!;
    assert.equal(t.equipe, 3, "revisor não entra na conta");
    assert.deepEqual(t.conclusoes.map((c) => [c.aula_id, c.nome]), [[id[90], "Ana"], [id[91], "Bia"]]);
    await rawQuery("update avanteza.admins set active = false where email = $1", [bia.email]);
    assert.deepEqual((await conclusoesDaEquipe(admin))!.conclusoes.map((c) => c.nome), ["Ana"]);
  });

  test("banco: o arquivo do banco pode rodar de novo sem perder check-in", async () => {
    await rawQuery("alter table avanteza.metodo_progresso add column if not exists concluida_em timestamptz");
    assert.ok((await lerProgresso(ana, id[90])).concluida_em);
    assert.match(ler("db/schema.sql"), /alter table avanteza\.metodo_progresso add column if not exists concluida_em timestamptz;/);
  });
}
