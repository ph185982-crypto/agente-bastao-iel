// Etapa 2.3: tarefa nunca nasce sem responsável.
//  - Guarda estática: todo INSERT em plan_actions no código grava assignee_id.
//  - Banco local (TEST_DATABASE_URL): plano, playbooks, reunião, conversa importada e tela manual nascem com responsável;
//    pela tela, cliente sem responsável pela conta é recusado pedindo a escolha; na automação, cai no dono com aviso no sino.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ZodType } from "zod";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { generatePlanFor } from "../src/lib/mapa/admin";
import { saveMeetingActions } from "../src/lib/mapa/meetings";
import * as motor from "../src/lib/motor/repo";
import { ingestCaptura } from "../src/lib/motor/capturas";
import { ErroSemResponsavel, idDoDono, responsavelAutomatico, responsavelObrigatorio } from "../src/lib/motor/responsavel";
import type { AiProvider } from "../src/lib/ai/provider";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ADMIN_EMAILS = "dono@avanteza.com.br";
const HOJE = "2026-12-04";

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? arquivos(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

test("guarda: todo INSERT em plan_actions no código grava assignee_id", () => {
  const raiz = new URL("../src", import.meta.url).pathname;
  const faltando: string[] = [];
  let achados = 0;
  for (const f of arquivos(raiz)) {
    const s = readFileSync(f, "utf8");
    const re = /into avanteza\.plan_actions|from\("plan_actions"\)\s*\.insert\(/g;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      achados++;
      const trecho = s.slice(Math.max(0, m.index - 600), m.index + 900); // a linha pode ser montada logo antes (ex.: rows)
      if (!/assignee_id/.test(trecho)) faltando.push(`${f.slice(raiz.length)}:${s.slice(0, m.index).split("\n").length}`);
    }
  }
  assert.ok(achados >= 8, `esperava achar os pontos de criação (achou ${achados})`);
  assert.deepEqual(faltando, [], "criação de tarefa sem responsável");
});

class FakeAi implements AiProvider {
  readonly name = "falso";
  constructor(private out: unknown) {}
  enabled() { return true; }
  async analyze(): Promise<any> { throw new Error("não usado"); }
  async extract<T>(_s: string, _c: string, _schema: ZodType<T>) {
    return { output: this.out as T, provider: "falso", model: "falso-1", usage: {} };
  }
}

let comGerente = "", semGerente = "", donoId = "", anaId = "";
const semResp = async (clientId: string) =>
  Number((await rawQuery<{ n: number }>("select count(*)::int n from avanteza.plan_actions where client_id = $1 and assignee_id is null", [clientId]))[0].n);

before(async () => {
  if (skip) return;
  await resetSchema();
  await rawQuery("insert into avanteza.admins (email, role, name) values ('dono@avanteza.com.br','admin','Pedro'), ('ana@avanteza.com.br','member','Ana')");
  donoId = (await idDoDono())!;
  anaId = (await rawQuery<{ id: string }>("select id from avanteza.admins where email = 'ana@avanteza.com.br'"))[0].id;
  comGerente = await mkClient("Loja Com Gerente", { kind: "marketplace", start: "2026-11-02" });
  semGerente = await mkClient("Loja Sem Gerente", { kind: "midia", start: "2026-11-02" });
  await rawQuery("update avanteza.clients set manager_id = $2 where id = $1", [comGerente, anaId]);
  await motor.semearCatalogo();
});
after(async () => { if (!skip) await closeDb(); });

test("dono = primeiro administrador ativo de ADMIN_EMAILS; responsável automático: preferido → gerente → dono", { skip }, async () => {
  assert.ok(donoId);
  assert.deepEqual(await responsavelAutomatico(comGerente), { id: anaId, caiuNoDono: false });
  assert.deepEqual(await responsavelAutomatico(semGerente), { id: donoId, caiuNoDono: true });
  assert.deepEqual(await responsavelAutomatico(semGerente, anaId), { id: anaId, caiuNoDono: false });
  assert.equal(await responsavelObrigatorio(comGerente), anaId);
  await assert.rejects(responsavelObrigatorio(semGerente), ErroSemResponsavel);
});

test("plano pela tela: sem responsável pela conta é recusado (nada é gravado); com gerente, toda ação nasce com ele", { skip }, async () => {
  await assert.rejects(generatePlanFor(semGerente, { exigirResponsavel: true }), /responsável/);
  assert.equal(Number((await rawQuery<{ n: number }>("select count(*)::int n from avanteza.plan_phases where client_id = $1", [semGerente]))[0].n), 0);
  const r = await generatePlanFor(comGerente, { exigirResponsavel: true });
  assert.ok(r.actions > 0);
  assert.equal(await semResp(comGerente), 0);
  const [{ n }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.plan_actions where client_id = $1 and assignee_id <> $2", [comGerente, anaId]);
  assert.equal(Number(n), 0, "todas com o responsável pela conta");
});

test("automação (playbooks): cliente sem gerente → tarefas vão para o dono e o sino avisa; pela tela, pede a escolha", { skip }, async () => {
  await assert.rejects(motor.aplicarPlaybooks(semGerente, { hoje: HOJE, actor: "dono@avanteza.com.br", exigirResponsavel: true }), ErroSemResponsavel);
  const r = await motor.aplicarPlaybooks(semGerente, { hoje: HOJE, actor: "rotina" });
  assert.ok((r.gravado?.criadas ?? 0) > 0);
  assert.equal(await semResp(semGerente), 0, "nenhuma tarefa sem responsável");
  const avisos = await rawQuery<{ tipo: string; link: string }>("select tipo, link from avanteza.notificacoes where client_id = $1 and tipo = 'cliente_sem_responsavel'", [semGerente]);
  assert.equal(avisos.length, 1, "um aviso por cliente e dia");
  assert.match(avisos[0].link, /aba=entregas/);
  const r2 = await motor.aplicarPlaybooks(comGerente, { hoje: HOJE, actor: "rotina" });
  assert.ok(r2.gravado);
  assert.equal(await semResp(comGerente), 0);
});

test("reunião e conversa importada: até as tarefas que dependem do cliente têm alguém da equipe acompanhando", { skip }, async () => {
  const [m] = await rawQuery<{ id: string }>("insert into avanteza.meetings (client_id, title, held_at, status) values ($1,'Reunião','2026-12-03T10:00:00Z','analisada') returning id", [comGerente]);
  const n = await saveMeetingActions(comGerente, m.id, "2026-12-03T10:00:00Z", [
    { titulo: "Mandar fotos", responsavel: "cliente", prazo: "2026-12-10" },
    { titulo: "Subir campanha", responsavel: "avanteza" },
  ]);
  assert.equal(n, 2);
  const ai = new FakeAi({ resumo: "x", acoes: [
    { titulo: "Cliente envia a planilha", descricao: null, responsavel: "cliente", prazo: "2026-12-08" },
    { titulo: "Ajustar preços", descricao: null, responsavel: "avanteza", prazo: null },
  ] });
  const r = await ingestCaptura({ origem: "whatsapp_max", clientId: semGerente, autor: "Pedro", texto: "combinados da semana" }, { provider: ai, hoje: HOJE });
  assert.equal(r.status, "processada");
  assert.equal(r.acoesCriadas, 2);
  assert.equal(await semResp(comGerente), 0);
  assert.equal(await semResp(semGerente), 0);
  const [{ n: doDono }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.plan_actions where client_id = $1 and origin = 'captura' and assignee_id = $2", [semGerente, donoId]);
  assert.equal(Number(doDono), 2);
});

test("no fim: nenhuma tarefa no banco sem responsável", { skip }, async () => {
  const [{ n }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.plan_actions where assignee_id is null");
  assert.equal(Number(n), 0);
});

test("lista de pessoas (filtros e responsável): só admin, membro e operador ativos; revisor, cliente e desativado ficam fora", { skip }, async () => {
  await rawQuery(
    `insert into avanteza.admins (email, role, name, active) values
       ('aline@avanteza.com.br','operador','Aline',true),
       ('shopee-review@avanteza.com.br','reviewer',null,true),
       ('antigo@avanteza.com.br','admin','Pedro Martins',false)`,
  );
  const nomes = (await motor.listarEquipe()).map((p) => p.name ?? p.email);
  assert.deepEqual(nomes, ["Aline", "Ana", "Pedro"]);
  await rawQuery("delete from avanteza.admins where email in ('aline@avanteza.com.br','shopee-review@avanteza.com.br','antigo@avanteza.com.br')");
});
