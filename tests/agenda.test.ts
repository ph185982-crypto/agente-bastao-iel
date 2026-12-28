// Agenda (07/12): Google Agenda de cada pessoa da equipe em Operações. Puras sempre; banco opcional (TEST_DATABASE_URL).
// O Google é sempre simulado (fetch falso): nenhum convite ou evento real é criado em teste.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { corpoDaEdicao, corpoDoEvento, diasDaSemana, lerConvidados, paraEdicao, paraEvento, porDia, segundaDa, somarMinutos, validarReuniao } from "../src/lib/agenda/google-base";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.avanteza.com.br";
const CLI = "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001";

test("validarReuniao: nome, data, hora e e-mails conferidos; Meet ligado por padrão", () => {
  assert.equal(validarReuniao({ titulo: " ", data: "2026-12-10", hora: "10:00" }).ok, false);
  assert.equal(validarReuniao({ titulo: "Resultados", data: "10/12", hora: "10:00" }).ok, false);
  assert.equal(validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "25:00" }).ok, false);
  assert.equal(validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "10:00", duracao: 0 }).ok, false);
  assert.equal(validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "10:00", client_id: "x" }).ok, false);
  const ruim = validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "10:00", convidados: "ana@x.com, nao-e-email" });
  assert.ok(!ruim.ok && /nao-e-email/.test(ruim.erro));
  const r = validarReuniao({ titulo: "  Resultados  ", data: "2026-12-10", hora: "09:30", duracao: 45, convidados: "Ana@X.com; ana@x.com\nbia@y.com.br", client_id: CLI });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.dados, { titulo: "Resultados", data: "2026-12-10", hora: "09:30", duracao: 45, descricao: null, convidados: ["ana@x.com", "bia@y.com.br"], meet: true, client_id: CLI });
  assert.deepEqual(lerConvidados(""), { ok: [], invalidos: [] });
});

test("corpo do evento: horário de SP, fim pela duração (vira o dia), Meet, convidados e empresa", () => {
  assert.deepEqual(somarMinutos("2026-12-10", "23:30", 60), { data: "2026-12-11", hora: "00:30" });
  const r = validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "09:30", duracao: 90, convidados: "ana@x.com", client_id: CLI });
  assert.ok(r.ok);
  if (!r.ok) return;
  const c = corpoDoEvento(r.dados, "Showman", "req-1") as Record<string, any>;
  assert.equal(c.summary, "Resultados — Showman");
  assert.deepEqual(c.start, { dateTime: "2026-12-10T09:30:00", timeZone: "America/Sao_Paulo" });
  assert.deepEqual(c.end, { dateTime: "2026-12-10T11:00:00", timeZone: "America/Sao_Paulo" });
  assert.deepEqual(c.attendees, [{ email: "ana@x.com" }]);
  assert.equal(c.conferenceData.createRequest.conferenceSolutionKey.type, "hangoutsMeet");
  assert.equal(c.extendedProperties.private.avz_client_id, CLI);
  const semMeet = corpoDoEvento({ ...r.dados, meet: false, convidados: [], client_id: null, titulo: "Reunião Showman" }, "Showman", "x") as Record<string, any>;
  assert.equal(semMeet.summary, "Reunião Showman", "não repete a empresa que já está no nome");
  assert.equal(semMeet.conferenceData, undefined);
  assert.equal(semMeet.attendees, undefined);
});

test("editar reunião: quem já respondeu continua com a resposta, o Meet fica, dia inteiro mantém os dias", () => {
  const g = { id: "e1", summary: "Kickoff", description: "Pauta", start: { dateTime: "2026-12-10T13:00:00Z" }, end: { dateTime: "2026-12-10T13:50:00Z" }, hangoutLink: "https://meet.google.com/aaa", recurringEventId: "serie1",
    organizer: { self: true }, attendees: [{ email: "eu@x.com", self: true, organizer: true }, { email: "Ana@x.com", responseStatus: "accepted" }, { email: "bia@x.com" }] };
  const e = paraEdicao(g)!;
  assert.deepEqual([e.titulo, e.data, e.hora, e.duracao, e.convidados, e.meet, e.repete, e.descricao, e.meu], ["Kickoff", "2026-12-10", "10:00", 50, ["ana@x.com", "bia@x.com"], true, true, "Pauta", true]);
  const r = { titulo: "Kickoff 2", data: "2026-12-11", hora: "09:00", duracao: 50, descricao: null, convidados: ["ana@x.com", "novo@x.com"], meet: true, client_id: null };
  const c = corpoDaEdicao(g, r, "x") as Record<string, any>;
  assert.deepEqual(c.attendees, [g.attendees[0], g.attendees[1], { email: "novo@x.com" }]);
  assert.equal(c.conferenceData, undefined, "o Meet que existe não é recriado");
  assert.equal(c.start.dateTime, "2026-12-11T09:00:00");
  assert.equal(c.end.dateTime, "2026-12-11T09:50:00");
  assert.equal((corpoDaEdicao(g, { ...r, meet: false }, "x") as any).conferenceData, null);
  const dias = { id: "d", start: { date: "2026-12-10" }, end: { date: "2026-12-13" } };
  assert.equal(paraEdicao(dias)!.dia_inteiro, true);
  const d = corpoDaEdicao(dias, { ...r, convidados: [], meet: false, data: "2026-12-31", dias: 3 }, "x") as Record<string, any>;
  assert.deepEqual([d.start.date, d.end.date, d.attendees], ["2026-12-31", "2027-01-03", undefined]);
});

test("mudar só o dia manda só o horário; período longo, de vários dias e dia inteiro", () => {
  const g = { id: "e2", summary: "Compras", start: { dateTime: "2026-12-28T13:00:00Z" }, end: { dateTime: "2026-12-28T15:00:00Z" }, hangoutLink: "https://meet.google.com/aaa", organizer: { self: true }, attendees: [{ email: "bia@x.com", responseStatus: "needsAction" }] };
  const base = { titulo: "Compras", hora: "10:00", duracao: 120, descricao: "", convidados: "bia@x.com", meet: true };
  const ler = (d: Record<string, unknown>) => { const v = validarReuniao({ ...base, ...d }); assert.ok(v.ok, JSON.stringify(v)); return v.dados; };
  const editar = (d: Record<string, unknown>) => corpoDaEdicao(g, ler(d), "x") as Record<string, any>;
  assert.deepEqual(editar({ data: "2026-12-28" }), {}, "nada mudou, nada vai");
  assert.deepEqual(editar({ data: "2026-12-30" }), { start: { dateTime: "2026-12-30T10:00:00", timeZone: "America/Sao_Paulo" }, end: { dateTime: "2026-12-30T12:00:00", timeZone: "America/Sao_Paulo" } });
  assert.equal(editar({ data: "2026-12-30", duracao: 600 }).end.dateTime, "2026-12-30T20:00:00", "10 horas");
  assert.equal(editar({ data: "2026-12-30", duracao: 32 * 60 }).end.dateTime, "2026-12-31T18:00:00", "passa de um dia");
  assert.deepEqual(editar({ data: "2026-12-30", dia_inteiro: true, dias: 2 }), { start: { date: "2026-12-30", dateTime: null, timeZone: null }, end: { date: "2027-01-01", dateTime: null, timeZone: null } });
  const inteiro = { id: "d", start: { date: "2026-12-10" }, end: { date: "2026-12-13" }, organizer: { self: true } };
  assert.deepEqual([paraEdicao(inteiro)!.dias, paraEvento(inteiro)!.ate], [3, "2026-12-12"]);
  assert.deepEqual((corpoDaEdicao(inteiro, ler({ titulo: "Compras", data: "2026-12-10", convidados: "", meet: false }), "x") as any).start, { dateTime: "2026-12-10T10:00:00", timeZone: "America/Sao_Paulo", date: null });
  assert.equal(paraEvento({ id: "a", start: { dateTime: "2026-12-30T13:00:00Z" }, end: { dateTime: "2026-12-31T21:00:00Z" } })!.ate, "2026-12-31");
  assert.equal(paraEvento({ id: "a", start: { dateTime: "2026-12-30T13:00:00Z" }, end: { dateTime: "2026-12-31T03:00:00Z" } })!.ate, undefined, "até meia-noite é o mesmo dia");
  assert.deepEqual((corpoDoEvento(ler({ data: "2026-12-30", dia_inteiro: true, dias: 1 }), null, "x") as any).end, { date: "2026-12-31" });
  for (const ruim of [{ duracao: -60 }, { duracao: "x" }, { dia_inteiro: true, dias: 0 }, { duracao: 61 * 1440 }]) assert.equal(validarReuniao({ ...base, data: "2026-12-30", ...ruim }).ok, false);
});

test("eventos do Google → tela: fuso de SP, dia inteiro, Meet, cancelados fora; semana de segunda a domingo", () => {
  const e = paraEvento({ id: "abc123", summary: "Kickoff", start: { dateTime: "2026-12-10T13:00:00Z" }, end: { dateTime: "2026-12-10T14:00:00Z" }, hangoutLink: "https://meet.google.com/aaa-bbbb-ccc", attendees: [{}, {}], organizer: { self: true } });
  assert.deepEqual({ dia: e!.dia, inicio: e!.inicio, fim: e!.fim, meet: e!.meet, convidados: e!.convidados, meu: e!.meu }, { dia: "2026-12-10", inicio: "10:00", fim: "11:00", meet: "https://meet.google.com/aaa-bbbb-ccc", convidados: 2, meu: true });
  const noite = paraEvento({ id: "n1", start: { dateTime: "2026-12-11T01:30:00Z" } });
  assert.equal(noite!.dia, "2026-12-10", "22:30 em SP ainda é o dia 10");
  assert.equal(noite!.titulo, "(sem título)");
  assert.equal(paraEvento({ id: "d1", start: { date: "2026-12-12" } })!.inicio, null);
  assert.equal(paraEvento({ id: "c1", status: "cancelled", start: { date: "2026-12-12" } }), null);
  assert.equal(segundaDa("2026-12-07"), "2026-12-07");
  assert.equal(segundaDa("2026-12-13"), "2026-12-07");
  assert.deepEqual(diasDaSemana("2026-12-07"), ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  const g = porDia([e!, paraEvento({ id: "cedo", summary: "Café", start: { dateTime: "2026-12-10T11:00:00Z" } })!], diasDaSemana("2026-12-07"));
  assert.deepEqual(g["2026-12-10"].map((x) => x.titulo), ["Café", "Kickoff"]);
});

test("rotas da Agenda: sessão de trabalho em todas; escrita confere a origem; Calendário de entregas mantido fora do menu", () => {
  const ler = (f: string) => readFileSync(new URL(`../src/app/${f}`, import.meta.url), "utf8");
  for (const f of ["api/agenda/eventos/route.ts", "api/agenda/eventos/[id]/route.ts", "api/google/desconectar/route.ts"]) {
    const src = ler(f);
    const handlers = [...src.matchAll(/export async function (GET|POST|PATCH|DELETE)/g)].map((m) => m[1]);
    assert.equal((src.match(/sessaoDeTrabalho\(/g) ?? []).length, handlers.length, f);
    for (const h of handlers.filter((x) => x !== "GET")) assert.match(src, new RegExp(`function ${h}[\\s\\S]*?escrita: true`), `${h} em ${f}`);
  }
  for (const f of ["api/google/conectar/route.ts", "api/google/callback/route.ts"]) {
    const src = ler(f);
    assert.match(src, /currentSession\(\)/, f);
    assert.match(src, /podeTrabalharMotor\(sess\)/, f);
  }
  assert.match(ler("api/google/callback/route.ts"), /safeEqual\(state, guardado\)/, "state conferido contra o cookie");
  assert.ok(readFileSync(new URL("../src/app/(equipe)/operacoes/calendario/page.tsx", import.meta.url)), "a rota antiga continua");
});

// ---------- banco + Google simulado ----------
const original = globalThis.fetch;
type Chamada = { url: string; init?: RequestInit };
let chamadas: Chamada[] = [];
function simularGoogle(respostas: (c: Chamada) => { status?: number; body?: unknown }) {
  chamadas = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const c = { url: String(url), init };
    chamadas.push(c);
    const r = respostas(c);
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}
afterEach(() => { globalThis.fetch = original; });

let A = "";
before(async () => {
  if (skip) return;
  await resetSchema();
  A = await mkClient("Showman Barbearia", { slug: "showman" });
});
after(async () => { if (!skip) await closeDb(); });

test("banco: sem as variáveis do app Google, a tela sabe e não quebra", { skip }, async () => {
  delete process.env.GOOGLE_CALENDAR_CLIENT_ID; delete process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const g = await import("../src/lib/agenda/google");
  assert.deepEqual(await g.estadoGoogle("aline@avanteza.com.br"), { configurado: false, conectado: false, googleEmail: null });
  assert.throws(() => g.urlDeConexao("s"), /GOOGLE_CALENDAR_CLIENT_ID e GOOGLE_CALENDAR_CLIENT_SECRET/);
});

test("banco: conectar (token cifrado), listar a semana, criar com Meet e convite, cancelar, desconectar — tudo auditado", { skip }, async () => {
  process.env.GOOGLE_CALENDAR_CLIENT_ID = "id-teste.apps.googleusercontent.com";
  process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "segredo-teste";
  const g = await import("../src/lib/agenda/google");
  const u = new URL(g.urlDeConexao("estado-1", "aline@avanteza.com.br"));
  assert.equal(u.searchParams.get("redirect_uri"), "https://app.avanteza.com.br/api/google/callback");
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.match(u.searchParams.get("scope")!, /calendar\.events/);
  assert.equal(u.searchParams.get("state"), "estado-1");

  const idToken = `x.${Buffer.from(JSON.stringify({ email: "aline.google@gmail.com" })).toString("base64url")}.y`;
  simularGoogle((c) => c.url.includes("oauth2.googleapis.com/token")
    ? { body: { refresh_token: "1//refresh-secreto", id_token: idToken, scope: "openid email https://www.googleapis.com/auth/calendar.events" } } : { status: 500 });
  assert.equal(await g.concluirConexao("Aline@avanteza.com.br", "codigo"), "aline.google@gmail.com");
  const [linha] = await rawQuery<{ refresh_token_enc: string; google_email: string }>("select refresh_token_enc, google_email from avanteza.google_agenda where user_email = 'aline@avanteza.com.br'");
  assert.ok(linha.refresh_token_enc.startsWith("v1:") && !linha.refresh_token_enc.includes("refresh-secreto"), "token guardado cifrado");
  assert.deepEqual(await g.estadoGoogle("aline@avanteza.com.br"), { configurado: true, conectado: true, googleEmail: "aline.google@gmail.com" });

  simularGoogle((c) => {
    if (c.url.includes("/token")) return { body: { access_token: "ya29.acesso", expires_in: 3600 } };
    if (c.init?.method === "POST") return { body: { id: "evt12345", summary: JSON.parse(String(c.init.body)).summary, start: { dateTime: "2026-12-10T13:00:00Z" }, end: { dateTime: "2026-12-10T13:30:00Z" }, hangoutLink: "https://meet.google.com/abc-defg-hij", attendees: [{ email: "cliente@showman.com" }], organizer: { self: true }, extendedProperties: { private: { avz_client_id: A } } } };
    if (c.init?.method === "DELETE") return { status: 204 };
    return { body: { items: [{ id: "evt1", summary: "Reunião", start: { dateTime: "2026-12-08T17:00:00Z" } }, { id: "evt2", status: "cancelled" }] } };
  });
  const evs = await g.listarEventos("aline@avanteza.com.br", "2026-12-07", "2026-12-13");
  assert.deepEqual(evs.map((e) => [e.id, e.dia, e.inicio]), [["evt1", "2026-12-08", "14:00"]]);
  const lista = chamadas.find((c) => c.url.includes("/events?"))!;
  assert.equal((lista.init!.headers as Record<string, string>).authorization, "Bearer ya29.acesso");
  assert.match(lista.url, /timeMin=2026-12-07T00%3A00%3A00-03%3A00/);
  assert.match(lista.url, /timeMax=2026-12-14T00%3A00%3A00-03%3A00/);

  const r = validarReuniao({ titulo: "Resultados", data: "2026-12-10", hora: "10:00", convidados: "cliente@showman.com", client_id: A });
  assert.ok(r.ok);
  if (!r.ok) return;
  const ev = await g.criarReuniao("aline@avanteza.com.br", r.dados);
  assert.equal(ev.meet, "https://meet.google.com/abc-defg-hij");
  assert.equal(ev.titulo, "Resultados — Showman Barbearia");
  const criar = chamadas.find((c) => c.init?.method === "POST" && c.url.includes("/events"))!;
  assert.match(criar.url, /sendUpdates=all/);
  assert.match(criar.url, /conferenceDataVersion=1/);
  assert.equal(chamadas.filter((c) => c.url.includes("/token")).length, 1, "o token de acesso fica em cache");

  // Editar: PATCH só com o horário, convidados avisados; se o Google recusar, a frase chega à tela.
  const aberta = { id: "evt12345", summary: "Resultados", start: { dateTime: "2026-12-10T13:00:00Z" }, end: { dateTime: "2026-12-10T13:30:00Z" }, hangoutLink: "https://meet.google.com/abc", attendees: [{ email: "cliente@showman.com" }], organizer: { self: true }, extendedProperties: { private: { avz_client_id: A } } };
  let recusa = false;
  simularGoogle((c) => c.init?.method === "PATCH" ? (recusa ? { status: 400, body: { error: { message: "Invalid", errors: [{ reason: "invalid" }] } } } : { body: { ...aberta, ...JSON.parse(String(c.init.body)) } }) : c.init?.method === "DELETE" ? { status: 204 } : { body: aberta });
  const mudada = await g.editarReuniao("aline@avanteza.com.br", "evt12345", { ...r.dados, data: "2026-12-11", duracao: 300 });
  const patch = chamadas.find((c) => c.init?.method === "PATCH")!;
  assert.deepEqual(Object.keys(JSON.parse(String(patch.init!.body))), ["start", "end"]);
  assert.match(patch.url, /sendUpdates=all/);
  assert.equal(mudada.dia, "2026-12-11");
  recusa = true;
  await assert.rejects(() => g.editarReuniao("aline@avanteza.com.br", "evt12345", { ...r.dados, data: "2026-12-12" }), /recusou \(Invalid\)/);

  await g.cancelarReuniao("aline@avanteza.com.br", "evt12345");
  assert.match(chamadas.at(-1)!.url, /events\/evt12345\?sendUpdates=all/);
  await assert.rejects(() => g.cancelarReuniao("aline@avanteza.com.br", "../x"), /Evento inválido/);

  await g.desconectarGoogle("aline@avanteza.com.br");
  assert.match(chamadas.at(-1)!.url, /oauth2\.googleapis\.com\/revoke/);
  assert.equal((await g.estadoGoogle("aline@avanteza.com.br")).conectado, false);
  await assert.rejects(() => g.listarEventos("aline@avanteza.com.br", "2026-12-07", "2026-12-13"), g.GoogleDesconectado);

  const aud = await rawQuery<{ event: string; details: Record<string, unknown> }>("select event, details from avanteza.audit_log where actor ilike 'aline@avanteza.com.br' and event in ('agenda_conectada','reuniao_criada','reuniao_cancelada','agenda_desconectada') order by created_at");
  assert.deepEqual(aud.map((a) => a.event), ["agenda_conectada", "reuniao_criada", "reuniao_cancelada", "agenda_desconectada"]);
  assert.doesNotMatch(JSON.stringify(aud), /refresh|ya29|segredo/, "a auditoria nunca guarda token");
});

test("banco: autorização revogada no Google (invalid_grant) apaga a conexão e pede para conectar de novo", { skip }, async () => {
  const g = await import("../src/lib/agenda/google");
  simularGoogle(() => ({ body: { refresh_token: "1//outro", scope: "https://www.googleapis.com/auth/calendar.events" } }));
  await g.concluirConexao("bia@avanteza.com.br", "c");
  simularGoogle((c) => (c.url.includes("/token") ? { status: 400, body: { error: "invalid_grant" } } : { body: {} }));
  await assert.rejects(() => g.listarEventos("bia@avanteza.com.br", "2026-12-07", "2026-12-13"), g.GoogleDesconectado);
  assert.equal((await g.estadoGoogle("bia@avanteza.com.br")).conectado, false);
  simularGoogle(() => ({ body: { refresh_token: "1//x", scope: "openid email" } }));
  await assert.rejects(() => g.concluirConexao("bia@avanteza.com.br", "c"), /permissão da agenda/);
});
