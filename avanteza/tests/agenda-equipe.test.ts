// Agendas da equipe (28/12/2026): ver a de outra pessoa (só consulta) e pôr colegas na reunião. Google sempre simulado.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { agendasEscolhidas, juntarAgendas, juntarConvidados, semanaisDe, separarConvidados, soConsulta, type PessoaAgenda } from "../src/lib/agenda/equipe-base";
import { paraEvento, type Evento } from "../src/lib/agenda/google-base";
import { corpoSemanal, hashSemanal, ocorrenciasDaSemana, validarSemanal, type ReuniaoSemanal } from "../src/lib/agenda/integrada-base";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.avanteza.com.br";
const eu: PessoaAgenda = { id: "p1", nome: "Rui", email: "rui@avanteza.com.br", convite: "rui@gmail.com", conectado: true, eu: true };
const bia: PessoaAgenda = { id: "p2", nome: "Bia", email: "bia@avanteza.com.br", convite: "bia@gmail.com", conectado: true, eu: false };
const ev = (o: Partial<Evento> = {}): Evento => ({ id: "e1", titulo: "Reunião", dia: "2026-12-28", inicio: "10:00", fim: "10:30", meet: "https://meet.google.com/a", link: "https://calendar.google.com/x", local: "Sala 1", convidados: 2, client_id: "c1", meu: true, serie: "s", ...o });
const semanal = (o: Partial<ReuniaoSemanal> = {}): ReuniaoSemanal => ({
  id: "11111111-1111-4111-8111-111111111111", client_id: "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001", cliente: "Loja Aurora", dia_semana: 3, hora: "10:00", duracao: 45, ativo: true,
  convidar_cliente: false, contato_email: "dono@aurora.com", responsavel_email: eu.email, google_evento_id: null, google_email: null, sincronizado_em: null, sincronizado_hash: null, erro: null, ...o,
});

test("agendas escolhidas: a própria por padrão; ids estranhos não entram", () => {
  const e = [bia, eu];
  assert.deepEqual(agendasEscolhidas(undefined, e), [eu]);
  assert.deepEqual(agendasEscolhidas("xyz.p9", e), [eu]);
  assert.deepEqual(agendasEscolhidas("p2", e), [bia]);
  assert.deepEqual(agendasEscolhidas("eu.p2", e), [bia, eu]);
  assert.deepEqual(agendasEscolhidas("p1", e), [eu], "o próprio id não vale: cai no padrão");
});

test("agenda de outra pessoa é só consulta; o que é particular no Google vira 'Ocupado'", () => {
  assert.deepEqual(soConsulta(ev(), "Bia"), { id: "e1", titulo: "Reunião", dia: "2026-12-28", inicio: "10:00", fim: "10:30", meet: "https://meet.google.com/a", link: null, local: "Sala 1", convidados: 2, client_id: "c1", meu: false, donos: ["Bia"] });
  const g = { id: "e2", summary: "Consulta médica", location: "Clínica", visibility: "private", hangoutLink: "https://meet.google.com/z", start: { dateTime: "2026-12-28T10:00:00-03:00" }, end: { dateTime: "2026-12-28T11:00:00-03:00" }, organizer: { self: true } };
  const p = paraEvento(g)!;
  assert.equal(p.titulo, "Consulta médica", "para a dona aparece normal");
  const v = JSON.stringify(soConsulta(p, "Bia"));
  assert.match(v, /Ocupado/); assert.doesNotMatch(v, /médica|Clínica|meet\.google/);
});

test("a mesma reunião nas duas agendas aparece uma vez, com os dois nomes, e continua editável por quem vê", () => {
  const j = juntarAgendas([{ pessoa: bia, eventos: [ev({ meu: false }), ev({ id: "b" })] }, { pessoa: eu, eventos: [ev(), ev({ id: "r1", dia: "2026-12-29" })] }]);
  assert.deepEqual(j.map((e) => [e.id, e.meu, e.donos]), [["e1", true, ["Você", "Bia"]], ["r1", true, undefined], ["b", false, ["Bia"]]]);
});

test("reuniões semanais: com a minha agenda, todas; só com a da Bia, as dela e as que ela participa", () => {
  const l = [semanal({ id: "1" }), semanal({ id: "2", responsavel_email: bia.email }), semanal({ id: "3", equipe: [bia.email] })];
  assert.equal(semanaisDe(l, [eu, bia]).length, 3);
  assert.deepEqual(semanaisDe(l, [bia]).map((s) => s.id), ["2", "3"]);
});

test("equipe nos convidados: marca quem já está, não repete o e-mail e mantém o endereço que já foi convidado", () => {
  const equipe = [bia];
  assert.deepEqual(separarConvidados(["bia@avanteza.com.br", "cliente@x.com"], equipe), { ids: ["p2"], resto: ["cliente@x.com"] });
  assert.equal(juntarConvidados("cliente@x.com", ["p2"], equipe), "cliente@x.com, bia@gmail.com");
  assert.equal(juntarConvidados("", ["p2"], equipe, ["bia@avanteza.com.br"]), "bia@avanteza.com.br");
  assert.equal(juntarConvidados(" ", [], equipe, ["bia@avanteza.com.br"]), "");
});

test("reunião semanal com a equipe: convida, muda a assinatura e não mexe nas que já existem", () => {
  assert.equal(hashSemanal(semanal()), "3|10:00|45|Loja Aurora|", "assinatura de quem não tem equipe continua igual");
  const s = semanal({ equipe_convites: ["bia@gmail.com"] });
  assert.notEqual(hashSemanal(s), hashSemanal(semanal()));
  assert.deepEqual(corpoSemanal(s, "2026-12-28", "r").attendees, [{ email: "bia@gmail.com" }]);
  assert.deepEqual(corpoSemanal({ ...s, convidar_cliente: true }, "2026-12-28", "r").attendees, [{ email: "dono@aurora.com" }, { email: "bia@gmail.com" }]);
  assert.equal(ocorrenciasDaSemana([s], "2026-12-28")[0].convidados, 1);
  const base = { client_id: s.client_id, dia_semana: 3, hora: "10:00" };
  assert.equal(validarSemanal({ ...base, equipe: "bia" }).ok, false);
  const v = validarSemanal({ ...base, equipe: [" Bia@Avanteza.com.br "] });
  assert.ok(v.ok && v.dados.equipe![0] === bia.email);
});

const original = globalThis.fetch;
let feitas: { metodo: string; url: string; corpo: Record<string, any> | null }[] = [];
afterEach(() => { globalThis.fetch = original; feitas = []; });
let A = "";
before(async () => {
  if (skip) return;
  await resetSchema();
  A = await mkClient("Loja Aurora", { slug: "aurora" });
  process.env.GOOGLE_CALENDAR_CLIENT_ID = "id-teste"; process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "segredo-teste";
  const { encrypt } = await import("../src/lib/crypto");
  await rawQuery("insert into avanteza.admins (email, name, role, active) values ('rui@avanteza.com.br','Rui Teste','admin',true), ('Bia@avanteza.com.br','Bia Teste','operador',true), ('ze@avanteza.com.br','Zé','member',false), ('rev@avanteza.com.br','Rê','reviewer',true)");
  await rawQuery("insert into avanteza.google_agenda (user_email, google_email, refresh_token_enc) values ('rui@avanteza.com.br','rui@gmail.com',$1)", [encrypt("r")]);
});
after(async () => { if (!skip) await closeDb(); });

test("banco: equipe da agenda e reunião semanal com colega (convite, tirar, quem não existe)", { skip }, async () => {
  const { equipeDaAgenda } = await import("../src/lib/agenda/equipe");
  const { salvarSemanal, sincronizarAgenda, idsSincronizados } = await import("../src/lib/agenda/integrada");
  const e = await equipeDaAgenda("RUI@avanteza.com.br");
  assert.deepEqual(e.map((p) => [p.nome, p.email, p.convite, p.conectado, p.eu]), [["Bia", "bia@avanteza.com.br", "bia@avanteza.com.br", false, false], ["Rui", "rui@avanteza.com.br", "rui@gmail.com", true, true]]);

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url), metodo = init?.method ?? "GET";
    const r = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes("oauth2.googleapis.com/token")) return r({ access_token: "x", expires_in: 3600 });
    if (!u.includes("googleapis.com/calendar")) return r({ ligacoes: [] });
    feitas.push({ metodo, url: u, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return r({ id: "g1" });
  }) as typeof fetch;
  const d = { client_id: A, dia_semana: 3, hora: "10:00", duracao: 45, ativo: true, convidar_cliente: false };
  const ator = "rui@avanteza.com.br";
  assert.equal((await salvarSemanal(ator, { ...d, equipe: ["bia@avanteza.com.br", ator] })).sync, "criado");
  assert.deepEqual(feitas[0].corpo!.attendees, [{ email: "bia@avanteza.com.br" }], "o responsável não convida a si mesmo");
  assert.match(feitas[0].url, /sendUpdates=all/);
  // sem o campo (ficha do cliente), a equipe fica; a sincronização seguinte não muda nada
  assert.deepEqual((await salvarSemanal(ator, d)).semanal.equipe, ["bia@avanteza.com.br", ator]);
  feitas = []; await sincronizarAgenda("teste"); assert.equal(feitas.length, 0);
  assert.equal((await salvarSemanal(ator, { ...d, equipe: [] })).sync, "atualizado");
  assert.deepEqual(feitas.at(-1)!.corpo!.attendees, []);
  await assert.rejects(salvarSemanal(ator, { ...d, equipe: ["ze@avanteza.com.br"] }), /não encontrada/);

  await rawQuery("insert into avanteza.agenda_ligacao (ligacao_id, google_evento_id) values ('l1','gl1')");
  assert.deepEqual([...(await idsSincronizados())].sort(), ["g1", "gl1"]);
  assert.deepEqual([...(await idsSincronizados(false))], ["g1"], "sem o Comercial, a consultoria aparece pela cópia do Google");
});
