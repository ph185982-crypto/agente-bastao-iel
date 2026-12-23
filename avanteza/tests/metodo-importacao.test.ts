// Método, etapa 1: formato do arquivo (zod), recusa de HTML/CSS perigoso, importação em transação (reimportar não
// duplica nem apaga progresso e provas), liberação e permissões das rotas. Usa só uma aula FICTÍCIA criada aqui
// (nenhum conteúdo real das aulas entra no git). Banco opcional (TEST_DATABASE_URL, Postgres local descartável).
import { test, before, after } from "node:test";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
import assert from "node:assert/strict";
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { problemasDeSeguranca, validarAula, type AulaArquivo } from "../src/lib/metodo/formato";
import { importarAula, listarAulas, publicarAula, simularImportacao } from "../src/lib/metodo/aulas";
import { rotaImportar, rotaPublicar } from "../src/lib/metodo/rotas";
import { faltaAtualizarBanco } from "../src/lib/operacoes/banco";
import type { Session } from "../src/lib/session";

const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const GABARITO = "GABARITO-FICTICIO-resposta-certa-42";
const RESTRITA = "NOTA-RESTRITA-FICTICIA";

function aulaFicticia(o: Partial<AulaArquivo> = {}): AulaArquivo {
  return {
    versao: 1, numero: 90, slug: "aula-ficticia", titulo: "Aula fictícia de teste", plataforma: "Loja Teste", objetivo: "Testar a importação.",
    conferido_em: "2026-12-01",
    css: "section { font-family: 'Manrope', sans-serif; width: 1920px; height: 1080px; } .x { background: url({{img:foto}}); }",
    secoes: [{ titulo: "Começo", primeiro_slide: "capa" }, { titulo: "Meio", primeiro_slide: "s2" }],
    slides: [
      { id: "capa", titulo: "Capa", html: "<section><h1>Aula fictícia</h1><p>Veja em https://exemplo.test (só texto)</p></section>", notas: "Fale devagar.", notas_restritas: false },
      { id: "s2", titulo: "Imagem", html: '<section><img src="{{img:foto}}" alt="tela"><img src="{{img:icone}}" alt=""></section>', notas: RESTRITA, notas_restritas: true },
    ],
    imagens: { foto: { tipo: "image/jpeg", largura: 1, altura: 1, base64: JPEG }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } },
    cartoes_introducao: "Use os cartões **toda semana**.",
    cartoes: [{ titulo: "Tarefa A", corpo_md: "1. Abrir a tela\n2. Conferir\n- [ ] Marcar o item" }],
    prova: { tempo_min: 30, instrucao: "Responda.", caso: "Caso fictício.", tarefas: ["T1", "T2", "T3", "T4", "T5"], pontos_por_tarefa: 2, minimo: 8, regra: "Sem consultar." },
    gabarito_md: GABARITO,
    ...o,
  };
}

const admin: Session = { email: "dono@avanteza.test", role: "admin", apps: [], name: "Dono" };
const operador: Session = { email: "ana@avanteza.test", role: "operador", apps: [], name: "Ana" };
const revisor: Session = { email: "rev@avanteza.test", role: "reviewer", apps: [], name: "Rev" };
const membro: Session = { email: "mem@avanteza.test", role: "member", apps: ["marketplaces"], name: "Mem" };

function req(corpo: unknown, origem = "https://app.avanteza.test", metodo = "POST") {
  return new Request("https://app.avanteza.test/api/metodo/importar", {
    method: metodo, headers: { "content-type": "application/json", origin: origem, host: "app.avanteza.test" }, body: JSON.stringify(corpo),
  });
}

// ─── Formato e segurança (sem banco) ─────────────────────────────────────────

test("Método: a aula fictícia passa na validação (texto visível com site não é endereço externo)", () => {
  const r = validarAula(aulaFicticia());
  assert.ok(r.ok, r.ok ? "" : r.erros.join("; "));
});

test("Método: recusa script, evento, javascript:, iframe, object, form, @import e endereço externo no HTML e no CSS", () => {
  const casos: [string, Partial<AulaArquivo>][] = [
    ["script", { slides: [{ id: "capa", titulo: "", html: "<section><script>alert(1)</script></section>", notas: "", notas_restritas: false }] }],
    ["evento", { slides: [{ id: "capa", titulo: "", html: '<section><img src="{{img:foto}}" onerror="alert(1)"></section>', notas: "", notas_restritas: false }] }],
    ["evento sem aspas", { slides: [{ id: "capa", titulo: "", html: "<section><div onclick=x()>a</div></section>", notas: "", notas_restritas: false }] }],
    ["javascript:", { slides: [{ id: "capa", titulo: "", html: '<section><a href="javascript:alert(1)">a</a></section>', notas: "", notas_restritas: false }] }],
    ["javascript: disfarçado", { slides: [{ id: "capa", titulo: "", html: '<section><a href="jav&#x61;script:alert(1)">a</a></section>', notas: "", notas_restritas: false }] }],
    ["iframe", { slides: [{ id: "capa", titulo: "", html: '<section><iframe src="{{img:foto}}"></iframe></section>', notas: "", notas_restritas: false }] }],
    ["object", { slides: [{ id: "capa", titulo: "", html: "<section><object data=\"x\"></object></section>", notas: "", notas_restritas: false }] }],
    ["form", { slides: [{ id: "capa", titulo: "", html: "<section><form><input></form></section>", notas: "", notas_restritas: false }] }],
    ["img externa", { slides: [{ id: "capa", titulo: "", html: '<section><img src="https://rastreador.test/p.gif"></section>', notas: "", notas_restritas: false }] }],
    ["img externa sem protocolo", { slides: [{ id: "capa", titulo: "", html: "<section><img src=//rastreador.test/p.gif></section>", notas: "", notas_restritas: false }] }],
    ["style com url externa", { slides: [{ id: "capa", titulo: "", html: '<section style="background:url(https://x.test/a.png)">a</section>', notas: "", notas_restritas: false }] }],
    ["link de folha externa", { slides: [{ id: "capa", titulo: "", html: '<section><link rel="stylesheet" href="https://x.test/a.css"></section>', notas: "", notas_restritas: false }] }],
    ["@import no CSS", { css: "@import url('https://fonts.test/manrope.css');" }],
    ["url externa no CSS", { css: "section { background: url(https://x.test/fundo.jpg); }" }],
    ["fonte externa no CSS", { css: "@font-face { font-family: X; src: url('//cdn.test/x.woff2'); }" }],
    ["data: que não é imagem", { slides: [{ id: "capa", titulo: "", html: '<section><a href="data:text/html;base64,PHNjcmlwdD4=">a</a></section>', notas: "", notas_restritas: false }] }],
  ];
  for (const [nome, o] of casos) {
    const base = aulaFicticia(o);
    if (o.slides) base.secoes = [{ titulo: "Começo", primeiro_slide: "capa" }];
    const r = validarAula(base);
    assert.equal(r.ok, false, `deveria recusar: ${nome}`);
  }
  assert.deepEqual(problemasDeSeguranca("section { color: red; }", "CSS"), []);
});

test("Método: imagem só JPEG ou PNG, e o conteúdo precisa bater com o tipo", () => {
  const gif = validarAula(aulaFicticia({ imagens: { foto: { tipo: "image/gif", largura: 1, altura: 1, base64: "R0lGODlhAQABAAAAACw=" }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } } }));
  assert.equal(gif.ok, false);
  const falsa = validarAula(aulaFicticia({ imagens: { foto: { tipo: "image/jpeg", largura: 1, altura: 1, base64: PNG }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } } }));
  assert.equal(falsa.ok, false, "PNG declarado como JPEG");
  const svg = validarAula(aulaFicticia({ imagens: { foto: { tipo: "image/svg+xml", largura: 1, altura: 1, base64: "PHN2Zz4=" }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } } }));
  assert.equal(svg.ok, false);
});

test("Método: formato errado é recusado (versão, 5 tarefas, imagem que falta, seção para slide inexistente)", () => {
  assert.equal(validarAula({ ...aulaFicticia(), versao: 2 }).ok, false);
  assert.equal(validarAula(aulaFicticia({ prova: { ...aulaFicticia().prova, tarefas: ["só uma"] } })).ok, false);
  assert.equal(validarAula(aulaFicticia({ imagens: { foto: { tipo: "image/jpeg", largura: 1, altura: 1, base64: JPEG } } })).ok, false, "{{img:icone}} sem a imagem");
  assert.equal(validarAula(aulaFicticia({ secoes: [{ titulo: "X", primeiro_slide: "nao-existe" }] })).ok, false);
  assert.equal(validarAula(null).ok, false);
});

test("Método: a rota de importação recusa quem não é administrador (operador, revisor, membro) e sem sessão", async () => {
  assert.equal((await rotaImportar(null, req({ aula: aulaFicticia() }))).status, 401);
  for (const s of [operador, revisor, membro]) {
    assert.equal((await rotaImportar(s, req({ aula: aulaFicticia(), simular: true }))).status, 403, s.role);
    assert.equal((await rotaPublicar(s, req({ publicada: true }, undefined, "PATCH"), "00000000-0000-0000-0000-000000000000")).status, 403, s.role);
  }
  assert.equal((await rotaImportar(admin, req({ aula: aulaFicticia() }, "https://outro-site.test"))).status, 403, "outra origem");
});

test("Método: a tela avisa (sem quebrar) quando o banco ainda não tem as tabelas novas", () => {
  assert.ok(faltaAtualizarBanco(Object.assign(new Error('relation "avanteza.metodo_aulas" does not exist'), { code: "42P01" })));
  assert.ok(faltaAtualizarBanco(Object.assign(new Error('relation "avanteza.metodo_progresso" does not exist'), { code: "42P01" })));
});

// ─── Banco (Postgres local descartável) ──────────────────────────────────────

if (HAS_DB) {
  before(async () => { await resetSchema(); });
  after(async () => { await closeDb(); });

  test("Método no banco: simular não grava; importar grava aula, gabarito separado, imagens e auditoria", async () => {
    const s = await simularImportacao(aulaFicticia());
    assert.ok(s.ok);
    if (s.ok) assert.deepEqual([s.resumo.slides, s.resumo.imagens, s.resumo.existente], [2, 2, null]);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas")).length, 0, "simulação não grava");

    const r = await rotaImportar(admin, req({ aula: aulaFicticia() }));
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.deepEqual([j.aula.nova, j.aula.versao_conteudo, j.aula.publicada], [true, 1, false], "entra como não publicada");
    const [a] = await rawQuery<{ id: string; slides: unknown[]; prova: { tarefas: string[] } }>("select id, slides, prova from avanteza.metodo_aulas where numero = 90");
    assert.equal(a.slides.length, 2);
    assert.equal(JSON.stringify(a).includes(GABARITO), false, "o gabarito não fica na tabela das aulas");
    const [g] = await rawQuery<{ gabarito_md: string }>("select gabarito_md from avanteza.metodo_gabaritos where aula_id = $1", [a.id]);
    assert.equal(g.gabarito_md, GABARITO);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_imagens where aula_id = $1", [a.id])).length, 2);
    const log = await rawQuery<{ details: Record<string, unknown> }>("select details from avanteza.audit_log where event = 'metodo_aula_importada'");
    assert.equal(log.length, 1);
    assert.equal(JSON.stringify(log).includes(GABARITO) || JSON.stringify(log).includes("Caso fictício"), false, "a auditoria não leva conteúdo");
  });

  test("Método no banco: importar de novo atualiza, sobe a versão e não apaga progresso nem provas", async () => {
    const [a] = await rawQuery<{ id: string }>("select id from avanteza.metodo_aulas where numero = 90");
    await rawQuery("insert into avanteza.metodo_progresso (pessoa, aula_id, ultimo_slide, slides_vistos) values ($1,$2,'s2','{capa,s2}')", [operador.email, a.id]);
    await rawQuery("insert into avanteza.metodo_provas (pessoa, aula_id, tentativa, versao_conteudo, caso, tarefas, respostas, situacao, enviada_em) values ($1,$2,1,1,'Caso fictício.','[\"T1\"]','[]','enviada',now())", [operador.email, a.id]);
    const nova = aulaFicticia({ titulo: "Aula fictícia (revisada)", imagens: { foto: { tipo: "image/jpeg", largura: 1, altura: 1, base64: JPEG }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } }, gabarito_md: "GABARITO-NOVO" });
    const r = await importarAula(admin.email, nova);
    assert.deepEqual([r.nova, r.versao_conteudo], [false, 2]);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas")).length, 1, "não duplica");
    const [x] = await rawQuery<{ id: string; titulo: string }>("select id, titulo from avanteza.metodo_aulas where numero = 90");
    assert.deepEqual([x.id, x.titulo], [a.id, "Aula fictícia (revisada)"], "mesma aula, conteúdo novo");
    assert.equal((await rawQuery("select 1 from avanteza.metodo_progresso where aula_id = $1", [a.id])).length, 1, "progresso fica");
    const provas = await rawQuery<{ caso: string; versao_conteudo: number }>("select caso, versao_conteudo from avanteza.metodo_provas where aula_id = $1", [a.id]);
    assert.deepEqual(provas.map((p) => [p.caso, p.versao_conteudo]), [["Caso fictício.", 1]], "a prova guarda o caso que a pessoa respondeu");
    assert.equal((await rawQuery("select 1 from avanteza.metodo_gabaritos")).length, 1);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_imagens where aula_id = $1", [a.id])).length, 2, "imagens trocadas, sem duplicar");
  });

  test("Método no banco: endereço (slug) de outra aula é recusado e nada é gravado pela metade", async () => {
    const s = await simularImportacao(aulaFicticia({ numero: 91 }));
    assert.ok(s.ok && s.resumo.conflito, "a prévia avisa do conflito");
    await assert.rejects(() => importarAula(admin.email, aulaFicticia({ numero: 91 })), /já é da aula 90/);
    assert.equal((await rawQuery("select 1 from avanteza.metodo_aulas where numero = 91")).length, 0);
  });

  test("Método no banco: aula não liberada só aparece para o administrador; liberar registra na auditoria", async () => {
    assert.equal((await listarAulas(operador)).length, 0);
    assert.equal((await listarAulas(revisor)).length, 0);
    const lista = await listarAulas(admin);
    assert.equal(lista.length, 1);
    assert.equal(JSON.stringify(lista).includes(GABARITO) || JSON.stringify(lista).includes(RESTRITA), false, "a lista não traz gabarito nem notas");

    const r = await rotaPublicar(admin, req({ publicada: true }, undefined, "PATCH"), lista[0].id);
    assert.equal(r.status, 200);
    assert.equal((await listarAulas(operador)).length, 1, "liberada, a equipe vê");
    assert.equal((await rawQuery("select 1 from avanteza.audit_log where event = 'metodo_aula_liberada'")).length, 1);

    const reimp = await importarAula(admin.email, aulaFicticia());
    assert.equal(reimp.publicada, true, "reimportar mantém liberada");
    await publicarAula(admin.email, lista[0].id, false);
    assert.equal((await listarAulas(operador)).length, 0, "recolhida some para a equipe");
    assert.equal((await rotaPublicar(admin, req({ publicada: "sim" }, undefined, "PATCH"), lista[0].id)).status, 400);
    assert.equal((await rotaPublicar(admin, req({ publicada: true }, undefined, "PATCH"), "00000000-0000-0000-0000-000000000000")).status, 404);
  });
}

test("Método: toda rota de /api/metodo passa pelo miolo com a sessão (que confere papel e origem)", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const raiz = new URL("../src/app/api/metodo", import.meta.url).pathname;
  const rotas: string[] = [];
  const andar = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) andar(p); else if (f === "route.ts") rotas.push(p); } };
  andar(raiz);
  assert.ok(rotas.length >= 2);
  for (const f of rotas) {
    const src = readFileSync(f, "utf8");
    const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|PUT|DELETE)/g)].length;
    assert.ok(handlers > 0, f);
    assert.equal((src.match(/return rota[A-Z]\w*\(await currentSession\(\)/g) ?? []).length, handlers, `toda função usa o miolo com a sessão: ${f}`);
  }
});
