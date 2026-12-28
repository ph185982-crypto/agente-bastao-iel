// Agenda integrada (09/12/2026): reuniões semanais dos clientes + ligações da IA (Vendedor IA) + Google do dono.
// Puras sempre; banco opcional (TEST_DATABASE_URL). Google e Vendedor IA SEMPRE simulados (fetch falso): nenhum evento,
// convite ou e-mail real sai em teste.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import {
  caminhoDoComercial, comMeet, corpoLigacao, corpoSemanal, diaDaSemana, enderecoDaAgenda, hashLigacao, idDaOcorrencia, itemDaLigacao, juntarFontes, ocorrenciasDaSemana, ocupadosDeEventos,
  planoLigacoes, planoSemanal, proximaData, tituloLigacao, validarSemanal, type ItemAgenda, type LigacaoIA, type ReuniaoSemanal,
} from "../src/lib/agenda/integrada-base";
import { opcoesDeExcluir } from "../src/components/agenda/JanelasAgenda";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.avanteza.com.br";
const CLI = "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001";

const semanal = (o: Partial<ReuniaoSemanal> = {}): ReuniaoSemanal => ({
  id: "11111111-1111-4111-8111-111111111111", client_id: CLI, cliente: "Showman", dia_semana: 3, hora: "10:00", duracao: 45, ativo: true,
  convidar_cliente: false, contato_email: "dono@showman.com", responsavel_email: "pedro@avanteza.com.br", google_evento_id: null, google_email: null,
  sincronizado_em: null, sincronizado_hash: null, erro: null, ...o,
});
const ligacao = (o: Partial<LigacaoIA> = {}): LigacaoIA => ({
  id: "cal_1", lead_id: "lead_1", inicio: "2026-12-10T15:15:00.000Z", fim: "2026-12-10T15:45:00.000Z", status: "SCHEDULED", nome: "Marcos",
  empresa: "Padaria Pão Bom", telefone: "+5562999990000", faturamento: 85000, card: "/comercial/funil?q=5562999990000&lead=lead_1", no_google: false, meet: null, ...o,
});

test("validarSemanal: cliente, dia 1..7, HH:MM, duração 15..240; ativa e SEM convidar o cliente por padrão", () => {
  assert.equal(validarSemanal({ client_id: "x", dia_semana: 1, hora: "10:00" }).ok, false);
  assert.equal(validarSemanal({ client_id: CLI, dia_semana: 8, hora: "10:00" }).ok, false);
  assert.equal(validarSemanal({ client_id: CLI, dia_semana: 2, hora: "9h" }).ok, false);
  assert.equal(validarSemanal({ client_id: CLI, dia_semana: 2, hora: "09:00", duracao: 5 }).ok, false);
  const r = validarSemanal({ client_id: CLI, dia_semana: 2, hora: "09:00" });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.dados, { client_id: CLI, dia_semana: 2, hora: "09:00", duracao: 45, ativo: true, convidar_cliente: false });
});

test("ocorrências: uma por cliente ativo na semana vista, no dia certo; desativada não aparece", () => {
  assert.equal(diaDaSemana("2026-12-07", 3), "2026-12-09");
  const o = ocorrenciasDaSemana([semanal(), semanal({ id: "2", ativo: false }), semanal({ id: "3", dia_semana: 7, hora: "23:30", duracao: 60 })], "2026-12-07");
  assert.deepEqual(o.map((x) => [x.dia, x.inicio, x.fim, x.fonte]), [["2026-12-09", "10:00", "10:45", "cliente"], ["2026-12-13", "23:30", "23:59", "cliente"]]);
  assert.equal(o[0].titulo, "Reunião semanal — Showman");
  assert.equal(o[0].client_id, CLI);
  assert.equal(o[0].semanal_id, semanal().id);
  assert.equal(proximaData("2026-12-09", 3), "2026-12-09", "hoje mesmo, se for o dia");
  assert.equal(proximaData("2026-12-10", 3), "2026-12-16");
});

test("evento semanal no Google: recorrente (RRULE), Meet, SEM convidados por padrão; convidado só com a opção ligada", () => {
  const c = corpoSemanal(semanal(), "2026-12-07", "req") as Record<string, any>;
  assert.deepEqual(c.recurrence, ["RRULE:FREQ=WEEKLY;BYDAY=WE"]);
  assert.deepEqual(c.start, { dateTime: "2026-12-09T10:00:00", timeZone: "America/Sao_Paulo" });
  assert.deepEqual(c.end, { dateTime: "2026-12-09T10:45:00", timeZone: "America/Sao_Paulo" });
  assert.equal(c.conferenceData.createRequest.conferenceSolutionKey.type, "hangoutsMeet");
  assert.equal(c.attendees, undefined, "ninguém é convidado por padrão");
  assert.equal(c.extendedProperties.private.avz_client_id, CLI);
  const conv = corpoSemanal(semanal({ convidar_cliente: true }), "2026-12-07", "req") as Record<string, any>;
  assert.deepEqual(conv.attendees, [{ email: "dono@showman.com" }]);
  const semEmail = corpoSemanal(semanal({ convidar_cliente: true, contato_email: null }), "2026-12-07", "req") as Record<string, any>;
  assert.equal(semEmail.attendees, undefined);
});

test("ligação da IA no Google: 'Ligação: Nome – Empresa', telefone/faturamento/card na descrição, sem convidados", () => {
  assert.equal(tituloLigacao(ligacao()), "Ligação: Marcos – Padaria Pão Bom");
  assert.equal(tituloLigacao(ligacao({ empresa: null })), "Ligação: Marcos");
  const c = corpoLigacao(ligacao(), "https://app.avanteza.com.br") as Record<string, any>;
  assert.equal(c.summary, "Ligação: Marcos – Padaria Pão Bom");
  assert.match(c.description, /Telefone: \+5562999990000/);
  assert.match(c.description, /Faturamento: R\$\s?85\.000\/mês/);
  assert.match(c.description, /Card no funil: https:\/\/app\.avanteza\.com\.br\/comercial\/funil\?q=5562999990000&lead=lead_1/);
  assert.equal(c.attendees, undefined);
  assert.equal(c.conferenceData, undefined);
  assert.equal(c.extendedProperties.private.avz_ligacao_id, "cal_1");
  const i = itemDaLigacao(ligacao(), "https://app.avanteza.com.br")!;
  assert.deepEqual([i.dia, i.inicio, i.fim, i.fonte], ["2026-12-10", "12:15", "12:45", "ligacao"]);
  assert.equal(itemDaLigacao(ligacao({ status: "CANCELLED" }), ""), null);
});

test("plano de sincronização: idempotente (assinatura), edita, desativa cancela; ligações criam/atualizam/apagam e pulam as do próprio Vendedor IA", () => {
  assert.equal(planoSemanal(semanal()).acao, "criar");
  const sinc = semanal({ google_evento_id: "g1", google_email: "pedro@avanteza.com.br" });
  const hash = (s: ReuniaoSemanal) => [s.dia_semana, s.hora, s.duracao, s.cliente, s.convidar_cliente ? (s.contato_email ?? "") : ""].join("|");
  assert.equal(planoSemanal({ ...sinc, sincronizado_hash: hash(sinc) }).acao, "nada");
  assert.equal(planoSemanal({ ...sinc, sincronizado_hash: hash(sinc), hora: "11:00" }).acao, "atualizar");
  assert.equal(planoSemanal({ ...sinc, ativo: false }).acao, "apagar");
  assert.equal(planoSemanal(semanal({ ativo: false })).acao, "nada");

  const agora = new Date("2026-12-09T12:00:00Z");
  const l = ligacao();
  const acoes = (ls: LigacaoIA[], gs: Parameters<typeof planoLigacoes>[1]) => planoLigacoes(ls, gs, agora).map((p) => p.acao);
  assert.deepEqual(acoes([l], []), ["criar"]);
  assert.deepEqual(acoes([l], [{ ligacao_id: "cal_1", google_evento_id: "g9", sincronizado_hash: hashLigacao(l), cancelada: false }]), ["nada"]);
  assert.deepEqual(acoes([{ ...l, inicio: "2026-12-11T21:30:00.000Z", fim: "2026-12-11T22:00:00.000Z" }], [{ ligacao_id: "cal_1", google_evento_id: "g9", sincronizado_hash: hashLigacao(l), cancelada: false }]), ["atualizar"]);
  assert.deepEqual(acoes([{ ...l, status: "CANCELLED" }], [{ ligacao_id: "cal_1", google_evento_id: "g9", sincronizado_hash: hashLigacao(l), cancelada: false }]), ["apagar"]);
  assert.deepEqual(acoes([{ ...l, status: "CANCELLED" }], []), ["nada"]);
  assert.deepEqual(acoes([{ ...l, no_google: true }], []), ["nada"], "já está no Google pelo Vendedor IA: não duplica");
  assert.deepEqual(acoes([{ ...l, inicio: "2026-12-01T15:00:00Z", fim: "2026-12-01T15:30:00Z" }], []), ["nada"], "passado não mexe");
});

test("livre/ocupado: ignora cancelado e 'Livre'; dia inteiro ocupa o dia; junta fontes sem duplicar a cópia do Google", () => {
  const o = ocupadosDeEventos([
    { start: { dateTime: "2026-12-10T10:00:00-03:00" }, end: { dateTime: "2026-12-10T11:00:00-03:00" } },
    { status: "cancelled", start: { dateTime: "2026-12-10T12:00:00-03:00" }, end: { dateTime: "2026-12-10T13:00:00-03:00" } },
    { transparency: "transparent", start: { dateTime: "2026-12-10T14:00:00-03:00" }, end: { dateTime: "2026-12-10T15:00:00-03:00" } },
    { start: { date: "2026-12-11" }, end: { date: "2026-12-12" } },
  ]);
  assert.deepEqual(o, [
    { inicio: "2026-12-10T13:00:00.000Z", fim: "2026-12-10T14:00:00.000Z" },
    { inicio: "2026-12-11T03:00:00.000Z", fim: "2026-12-12T03:00:00.000Z" },
  ]);
  const google = [
    { id: "gsem_20261209T130000Z", titulo: "Reunião semanal — Showman", dia: "2026-12-09", inicio: "10:00", fim: "10:45", meet: "https://meet.google.com/aaa", link: "https://g/1", local: null, convidados: 0, client_id: CLI, meu: true },
    { id: "pessoal", titulo: "Dentista", dia: "2026-12-09", inicio: "08:00", fim: "09:00", meet: null, link: null, local: null, convidados: 0, client_id: null, meu: true },
  ];
  const sem = ocorrenciasDaSemana([semanal({ google_evento_id: "gsem" })], "2026-12-07");
  const j = juntarFontes(google, sem, [], new Set(["gsem"]));
  assert.deepEqual(j.map((x) => [x.titulo, x.fonte]), [["Dentista", "google"], ["Reunião semanal — Showman", "cliente"]]);
  assert.equal(j[1].meet, "https://meet.google.com/aaa", "a ocorrência herda o Meet da cópia do Google");
});

test("Agenda no menu principal: tela única em /agenda; os endereços antigos levam para lá com a semana", async () => {
  const ler = (f: string) => readFileSync(new URL(`../src/app/(equipe)/${f}/page.tsx`, import.meta.url), "utf8");
  assert.match(ler("agenda"), /<AgendaIntegrada sess=\{sess\} base="\/agenda"/);
  assert.match(ler("operacoes/agenda"), /redirect\(enderecoDaAgenda/);
  assert.match(ler("comercial"), /aba === ABA_CALENDARIO\) redirect\(enderecoDaAgenda/);
  assert.equal(enderecoDaAgenda({}), "/agenda");
  assert.equal(enderecoDaAgenda({ semana: "2026-12-28", google: "ok" }), "/agenda?semana=2026-12-28&google=ok");
  const { MODULOS_ZONA } = await import("../src/lib/comercial/zona");
  assert.equal(MODULOS_ZONA.find((m) => m.id === "com-calendario")?.caminho, "/comercial/agenda", "a tela antiga segue acessível pelo endereço");
});

test("consultoria abre a oportunidade do cliente dentro do Comercial; só caminho do Comercial é aceito", () => {
  const op = "/comercial/oportunidades?funil=f1&abrir=o1";
  const ir = (l: LigacaoIA) => new URL(itemDaLigacao(l, "https://app.avanteza.com.br")!.oportunidade!, "https://x").searchParams.get("ir");
  assert.equal(ir(ligacao({ tipo: "consultoria", oportunidade: op })), op);
  assert.equal(ir(ligacao({ oportunidade: null })), ligacao().card, "sem oportunidade ainda: o card dele no funil");
  assert.equal(itemDaLigacao(ligacao({ oportunidade: null, card: null }), "")!.oportunidade, null);
  assert.equal(caminhoDoComercial(op), op);
  for (const ruim of ["https://evil.com/comercial/funil?a=1", "//evil.com", "/comercial/../financeiro?x=1", "/financeiro?x=1", "javascript:alert(1)", undefined, ["x"]]) assert.equal(caminhoDoComercial(ruim), null, String(ruim));
});

test("excluir: cada item diz o que acontece; o que se repete oferece um dia ou todos", () => {
  const i = (o: Partial<ItemAgenda>): ItemAgenda => ({ id: "x", titulo: "T", dia: "2026-12-30", inicio: "14:00", fim: "14:45", meet: null, link: null, local: null, convidados: 0, client_id: null, meu: true, fonte: "google", ...o });
  assert.match(opcoesDeExcluir(i({ fonte: "ligacao", id: "ligacao-cal_1" })).texto, /não recebe mensagem/);
  assert.equal(opcoesDeExcluir(i({ fonte: "ligacao", id: "ligacao-cal_1" })).opcoes[0].url, "/api/agenda/consultorias/cal_1");
  assert.deepEqual(opcoesDeExcluir(i({ fonte: "cliente", client_id: CLI })).opcoes.map((o) => [o.rotulo, o.corpo]), [["Só a do dia 30/12", { client_id: CLI, dia: "2026-12-30" }], ["Todas as semanas", { client_id: CLI }]]);
  assert.deepEqual(opcoesDeExcluir(i({ serie: "s" })).opcoes.map((o) => o.url), ["/api/agenda/eventos/x", "/api/agenda/eventos/x?serie=1"]);
  assert.equal(opcoesDeExcluir(i({ meu: false })).opcoes[0].rotulo, "Tirar da minha agenda");
  assert.equal(opcoesDeExcluir(i({})).opcoes.length, 1);
});

test("rotas novas: sessão de trabalho + origem nas escritas; livre/ocupado só com chave de serviço e liberado no middleware; cron 'agenda'", () => {
  const ler = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  for (const f of ["app/api/agenda/sincronizar/route.ts", "app/api/agenda/reunioes-semanais/route.ts"]) assert.match(ler(f), /sessaoDeTrabalho\(req, \{ escrita: true \}\)/, f);
  const con = ler("app/api/agenda/consultorias/[id]/route.ts");
  assert.match(con, /sessaoDeTrabalho\(req, \{ escrita: true \}\)/);
  assert.match(con, /canUseApp\(s\.sess, "vendas"\)/);
  assert.match(ler("app/api/agenda/ocupado/route.ts"), /autorizarServico\(req, "AVANTEZA_CAPTURE_KEY"\)/);
  assert.match(ler("middleware.ts"), /\/\^\\\/api\\\/agenda\\\/ocupado\\\/\?\$\//);
  assert.match(ler("app/api/cron/[job]/route.ts"), /agenda: \(\) => sincronizarAgenda\("cron"\)/);
  assert.match(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"), /"\/api\/cron\/agenda"/);
});

// ---------- banco + Google e Vendedor IA simulados ----------
const original = globalThis.fetch;
type Chamada = { url: string; metodo: string; corpo: Record<string, any> | null };
let chamadas: Chamada[] = [];
let ligacoesVia: LigacaoIA[] = [];
let ocupadoGoogle: unknown[] = [];
let erroVia: string | null = null;
let n = 0;
function simular() {
  chamadas = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url); const metodo = init?.method ?? "GET";
    const corpo = init?.body && typeof init.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : null;
    chamadas.push({ url: u, metodo, corpo });
    const resp = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (u.includes("oauth2.googleapis.com/token")) return resp({ access_token: "ya29.teste", expires_in: 3600 });
    if (u.includes("/api/integracoes/avanteza/agenda")) return metodo === "GET" ? resp({ ligacoes: ligacoesVia }) : erroVia ? resp({ erro: erroVia }, 409) : resp({ ligacao: ligacoesVia[0] });
    if (u.includes("googleapis.com/calendar")) {
      if (metodo === "POST") return resp({ id: `gev${++n}`, hangoutLink: "https://meet.google.com/xyz-abcd-efg" });
      if (metodo === "PATCH") return resp({ id: "ok" });
      if (metodo === "DELETE") return resp(null, 204);
      return resp({ items: ocupadoGoogle });
    }
    throw new Error(`rede bloqueada no teste: ${u}`);
  }) as typeof fetch;
}
afterEach(() => { globalThis.fetch = original; });
const google = () => chamadas.filter((c) => c.url.includes("googleapis.com/calendar"));

let A = "";
before(async () => {
  if (skip) return;
  await resetSchema();
  A = await mkClient("Showman Barbearia", { slug: "showman" });
  await rawQuery("update avanteza.clients set contact_email = 'contato@showman.com' where id = $1", [A]);
  process.env.GOOGLE_CALENDAR_CLIENT_ID = "id-teste.apps.googleusercontent.com";
  process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "segredo-teste";
  process.env.ADMIN_EMAILS = "pedro@avanteza.com.br";
  const { encrypt } = await import("../src/lib/crypto");
  await rawQuery("insert into avanteza.admins (email, role, active) values ('pedro@avanteza.com.br','admin',true) on conflict do nothing");
  await rawQuery("insert into avanteza.google_agenda (user_email, google_email, refresh_token_enc) values ('pedro@avanteza.com.br','pedro@gmail.com',$1)", [encrypt("1//refresh-teste")]);
});
after(async () => { if (!skip) await closeDb(); });

test("banco: reunião semanal — salvar cria 1 evento recorrente (sem convite); 2ª sincronização não cria nada; editar atualiza; desativar cancela", { skip }, async () => {
  const ig = await import("../src/lib/agenda/integrada");
  simular();
  const r = await ig.salvarSemanal("pedro@avanteza.com.br", { client_id: A, dia_semana: 3, hora: "10:00", duracao: 45, ativo: true, convidar_cliente: false });
  assert.equal(r.sync, "criado");
  const criar = google().filter((c) => c.metodo === "POST");
  assert.equal(criar.length, 1);
  assert.match(criar[0].url, /sendUpdates=none/, "nenhum e-mail sai");
  assert.match(criar[0].url, /conferenceDataVersion=1/);
  assert.equal(criar[0].corpo!.attendees, undefined);
  assert.deepEqual(criar[0].corpo!.recurrence, ["RRULE:FREQ=WEEKLY;BYDAY=WE"]);
  assert.equal(r.semanal.google_evento_id, "gev1");
  assert.equal(r.semanal.google_email, "pedro@avanteza.com.br");

  simular(); ligacoesVia = [];
  const s1 = await ig.sincronizarAgenda("teste", { env: { AVANTEZA_CRM_KEY: "k-teste", VENDEDORIA_URL: "https://via.teste" } });
  assert.equal(s1.semanais.criado, 0);
  assert.equal(google().filter((c) => c.metodo !== "GET").length, 0, "idempotente: nada de novo no Google");

  simular();
  const ed = await ig.salvarSemanal("pedro@avanteza.com.br", { client_id: A, dia_semana: 4, hora: "15:30", duracao: 60, ativo: true, convidar_cliente: false });
  assert.equal(ed.sync, "atualizado");
  const patch = google().find((c) => c.metodo === "PATCH")!;
  assert.match(patch.url, /events\/gev1\?sendUpdates=none/);
  assert.deepEqual(patch.corpo!.recurrence, ["RRULE:FREQ=WEEKLY;BYDAY=TH"]);
  assert.equal(patch.corpo!.conferenceData, undefined, "o Meet continua o mesmo");

  simular();
  const off = await ig.salvarSemanal("pedro@avanteza.com.br", { client_id: A, dia_semana: 4, hora: "15:30", duracao: 60, ativo: false, convidar_cliente: false });
  assert.equal(off.sync, "apagado");
  assert.match(google().find((c) => c.metodo === "DELETE")!.url, /events\/gev1\?sendUpdates=none/);
  assert.equal(off.semanal.google_evento_id, null);
});

test("banco: ligações da IA → Google do dono: cria sem convidados; repetir não duplica; remarcar atualiza; cancelar apaga; a do Vendedor IA fica de fora", { skip }, async () => {
  const ig = await import("../src/lib/agenda/integrada");
  const env = { AVANTEZA_CRM_KEY: "k-teste", VENDEDORIA_URL: "https://via.teste" };
  const agora = new Date("2026-12-09T12:00:00Z");
  ligacoesVia = [ligacao(), ligacao({ id: "cal_2", lead_id: "lead_2", no_google: true })];
  simular();
  const s1 = await ig.sincronizarAgenda("teste", { env, agora });
  assert.equal(s1.dono, "pedro@avanteza.com.br");
  assert.equal(s1.ligacoes.criado, 1);
  const via = chamadas.find((c) => c.url.startsWith("https://via.teste/api/integracoes/avanteza/agenda?"))!;
  assert.ok(via, "lê as ligações pela API de serviço do Vendedor IA");
  const criada = google().find((c) => c.metodo === "POST")!;
  assert.match(criada.url, /sendUpdates=none/);
  assert.equal(criada.corpo!.summary, "Ligação: Marcos – Padaria Pão Bom");
  assert.equal(criada.corpo!.attendees, undefined);

  simular();
  const s2 = await ig.sincronizarAgenda("teste", { env, agora });
  assert.equal(s2.ligacoes.criado + s2.ligacoes.atualizado, 0);
  assert.equal(google().filter((c) => c.metodo !== "GET").length, 0, "2ª vez: nada");

  ligacoesVia = [ligacao({ inicio: "2026-12-11T21:30:00.000Z", fim: "2026-12-11T22:00:00.000Z" })];
  simular();
  assert.equal((await ig.sincronizarAgenda("teste", { env, agora })).ligacoes.atualizado, 1);
  assert.equal(google().filter((c) => c.metodo === "PATCH").length, 1);

  ligacoesVia = [ligacao({ status: "CANCELLED" })];
  simular();
  assert.equal((await ig.sincronizarAgenda("teste", { env, agora })).ligacoes.apagado, 1);
  assert.equal(google().filter((c) => c.metodo === "DELETE").length, 1);
  simular();
  assert.equal((await ig.sincronizarAgenda("teste", { env, agora })).ligacoes.apagado, 0, "cancelada uma vez só");

  const st = await ig.estadoSync();
  assert.ok(st.ultima_em, "status da última sincronização guardado");
  const aud = JSON.stringify(await rawQuery("select details from avanteza.audit_log where event like 'agenda%' or event like 'reuniao_semanal%'"));
  assert.doesNotMatch(aud, /ya29|refresh|k-teste/, "auditoria sem token nem chave");
});

test("banco: reunião semanal excluída em uma semana some só naquele dia, também depois de mudar o horário; excluir todas para a série", { skip }, async () => {
  const ig = await import("../src/lib/agenda/integrada");
  assert.equal(idDaOcorrencia("s1", "2026-12-30", "10:00"), "s1_20261230T130000Z");
  const eu = "pedro@avanteza.com.br", dia = proximaData(new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10), 3);
  simular();
  const base = { client_id: A, dia_semana: 3, hora: "10:00", duracao: 45, ativo: true, convidar_cliente: false };
  const serie = (await ig.salvarSemanal(eu, base)).semanal.google_evento_id!;
  await assert.rejects(ig.excluirSemanal(eu, A, "2026-12-31"), /não acontece/);
  simular();
  assert.equal((await ig.excluirSemanal(eu, A, dia)).sync, "apagado");
  await ig.excluirSemanal(eu, A, dia);
  assert.match(google().find((c) => c.metodo === "DELETE")!.url, new RegExp(`events/${idDaOcorrencia(serie, dia, "10:00")}\\?sendUpdates=none`));
  const s = (await ig.semanalDoCliente(A))!;
  assert.deepEqual(s.puladas, [dia], "uma vez só");
  assert.equal(s.google_evento_id, serie, "a série continua");
  const seg = new Date(Date.parse(`${dia}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
  assert.equal(ocorrenciasDaSemana([s], seg).length, 0);
  assert.equal(ocorrenciasDaSemana([s], new Date(Date.parse(`${seg}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)).length, 1);
  simular();
  await ig.salvarSemanal(eu, { ...base, hora: "11:00" });
  assert.match(google().find((c) => c.metodo === "DELETE")!.url, new RegExp(idDaOcorrencia(serie, dia, "11:00")), "mudar a série não traz de volta a semana excluída");
  simular();
  assert.equal((await ig.excluirSemanal(eu, A)).sync, "apagado");
  assert.match(google().find((c) => c.metodo === "DELETE")!.url, new RegExp(`events/${serie}\\?`));
  assert.equal((await ig.semanalDoCliente(A))!.ativo, false);
});

test("banco: editar e excluir a consultoria muda no Vendedor IA e no Google (avisa só quem tem convite); recusa vem com a frase dele", { skip }, async () => {
  const ig = await import("../src/lib/agenda/integrada");
  const env = { AVANTEZA_CRM_KEY: "k-teste", VENDEDORIA_URL: "https://via.teste" }, agora = new Date("2026-12-09T12:00:00Z");
  const c = ligacao({ id: "cal_ed", tipo: "consultoria" });
  ligacoesVia = [c]; simular();
  await ig.sincronizarAgenda("teste", { env, agora });
  ligacoesVia = [{ ...c, nome: "Marcos Lima", inicio: "2026-12-11T17:00:00.000Z", fim: "2026-12-11T17:45:00.000Z" }]; simular();
  assert.deepEqual(await ig.mudarConsultoria("pedro@avanteza.com.br", "cal_ed", { nome: "Marcos Lima", inicio: "2026-12-11T17:00:00.000Z", duracao: 45 }, { env, agora }), { google: true });
  const via = chamadas.find((x) => x.url === "https://via.teste/api/integracoes/avanteza/agenda")!;
  assert.deepEqual([via.metodo, via.corpo], ["PATCH", { id: "cal_ed", nome: "Marcos Lima", inicio: "2026-12-11T17:00:00.000Z", duracao: 45 }]);
  const p = google().filter((x) => x.metodo !== "GET");
  assert.deepEqual(p.map((x) => x.metodo), ["PATCH"], "o mesmo evento, sem criar outro");
  assert.match(p[0].url, /sendUpdates=all/);
  assert.match(p[0].corpo!.summary, /Marcos Lima/);

  erroVia = "A IA está respondendo este cliente agora"; simular();
  await assert.rejects(ig.mudarConsultoria("pedro@avanteza.com.br", "cal_ed", "excluir", { env, agora }), (e: any) => e.status === 409 && /respondendo este cliente agora\.$/.test(e.message));
  assert.equal(google().length, 0, "recusado lá: o Google não muda");
  erroVia = null;

  ligacoesVia = [{ ...c, status: "CANCELLED" }]; simular();
  assert.deepEqual(await ig.mudarConsultoria("pedro@avanteza.com.br", "cal_ed", "excluir", { env, agora }), { google: true });
  assert.equal(chamadas.find((x) => x.url.startsWith("https://via.teste"))!.metodo, "DELETE");
  assert.equal(google().filter((x) => x.metodo === "DELETE").length, 1);
  ligacoesVia = [];
});

test("banco: Vendedor IA sem chave ou fora do ar → aviso na tela, nada quebra", { skip }, async () => {
  const ig = await import("../src/lib/agenda/integrada");
  const sem = await ig.ligacoesDoVendedor(new Date(), new Date(Date.now() + 86_400_000), { env: {} });
  assert.deepEqual(sem.ligacoes, []);
  assert.match(sem.erro!, /AVANTEZA_CRM_KEY/);
  const fora = await ig.ligacoesDoVendedor(new Date(), new Date(Date.now() + 86_400_000), { env: { AVANTEZA_CRM_KEY: "k" }, fetchImpl: async () => { throw new Error("rede"); } });
  assert.deepEqual(fora.ligacoes, []);
  assert.ok(fora.erro);
  const recusa = await ig.ligacoesDoVendedor(new Date(), new Date(Date.now() + 86_400_000), { env: { AVANTEZA_CRM_KEY: "k" }, fetchImpl: async () => new Response("{}", { status: 401 }) });
  assert.match(recusa.erro!, /recusou/);
});

test("banco: GET /api/agenda/ocupado — 503 sem a variável, 401 sem/errada, 200 só com horários do Google do dono", { skip }, async () => {
  const { GET } = await import("../src/app/api/agenda/ocupado/route");
  const rq = (qs: string, chave?: string) => new Request(`https://app.avanteza.com.br/api/agenda/ocupado?${qs}`, { headers: chave ? { authorization: `Bearer ${chave}` } : {} });
  const qs = "de=2026-12-09T00:00:00Z&ate=2026-12-20T00:00:00Z";
  delete process.env.AVANTEZA_CAPTURE_KEY;
  assert.equal((await GET(rq(qs, "x"))).status, 503);
  process.env.AVANTEZA_CAPTURE_KEY = "chave-captura-teste";
  assert.equal((await GET(rq(qs))).status, 401);
  assert.equal((await GET(rq(qs, "errada"))).status, 401);
  assert.equal((await GET(rq("de=x&ate=y", "chave-captura-teste"))).status, 400);
  ocupadoGoogle = [
    { id: "a", summary: "Particular", attendees: [{ email: "x@y.com" }], start: { dateTime: "2026-12-10T10:00:00-03:00" }, end: { dateTime: "2026-12-10T11:00:00-03:00" } },
    { id: "b", transparency: "transparent", start: { dateTime: "2026-12-10T12:00:00-03:00" }, end: { dateTime: "2026-12-10T13:00:00-03:00" } },
  ];
  simular();
  const r = await GET(rq(qs, "chave-captura-teste"));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j, { ocupados: [{ inicio: "2026-12-10T13:00:00.000Z", fim: "2026-12-10T14:00:00.000Z" }] });
  assert.doesNotMatch(JSON.stringify(j), /Particular|x@y\.com/, "sem título nem participantes");
});

// ---------- Consultoria gratuita (09/12): o Vendedor IA pede o evento com Meet na hora ----------
test("consultoria: título e descrição próprios (grupo de diagnóstico); ligação antiga continua igual", () => {
  const c = ligacao({ tipo: "consultoria" });
  assert.equal(tituloLigacao(c), "Consultoria gratuita: Marcos – Padaria Pão Bom");
  assert.match(String((corpoLigacao(c, "https://app.avanteza.com.br") as Record<string, unknown>).description), /grupo de diagnóstico/);
  assert.equal(tituloLigacao(ligacao()), "Ligação: Marcos – Padaria Pão Bom");
  assert.equal(hashLigacao(c), hashLigacao(ligacao()), "a assinatura não muda com o tipo (a sincronização não recria)");
});

test("banco: POST /api/agenda/ligacoes — chave; cria com Meet sem convite; e-mail depois só acrescenta o convidado; sincronização não duplica", { skip }, async () => {
  const { POST } = await import("../src/app/api/agenda/ligacoes/route");
  const ig = await import("../src/lib/agenda/integrada");
  const corpo = { ligacao_id: "cal_c1", lead_id: "lead_c1", inicio: "2026-12-10T16:00:00.000Z", fim: "2026-12-10T16:45:00.000Z", nome: "Marcos", empresa: "Padaria Pão Bom", telefone: "+5562999990000", faturamento: 85000, card: "/comercial/funil?lead=lead_c1" };
  const rq = (b: unknown, chave?: string) => new Request("https://app.avanteza.com.br/api/agenda/ligacoes", { method: "POST", body: JSON.stringify(b), headers: { "content-type": "application/json", ...(chave ? { authorization: `Bearer ${chave}` } : {}) } });
  delete process.env.AVANTEZA_CAPTURE_KEY;
  assert.equal((await POST(rq(corpo, "x"))).status, 503);
  process.env.AVANTEZA_CAPTURE_KEY = "chave-captura-teste";
  assert.equal((await POST(rq(corpo))).status, 401);
  assert.equal((await POST(rq({ ...corpo, fim: "x" }, "chave-captura-teste"))).status, 400);

  simular();
  const r1 = await POST(rq(corpo, "chave-captura-teste"));
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { google_evento_id: `gev${n}`, meet: "https://meet.google.com/xyz-abcd-efg" });
  const criar = google().filter((c) => c.metodo === "POST");
  assert.equal(criar.length, 1);
  assert.match(criar[0].url, /conferenceDataVersion=1/, "com Meet");
  assert.ok(criar[0].corpo!.conferenceData, "pede a sala do Meet no corpo");
  assert.match(criar[0].url, /sendUpdates=none/, "sem e-mail: nenhum convite sai");
  assert.equal(criar[0].corpo!.summary, "Consultoria gratuita: Marcos – Padaria Pão Bom");
  assert.equal(criar[0].corpo!.attendees, undefined);

  simular();
  const r2 = await POST(rq({ ...corpo, convidado: "Marcos@Padaria.com" }, "chave-captura-teste"));
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).meet, "https://meet.google.com/xyz-abcd-efg", "mesmo evento, mesmo link");
  assert.equal(google().filter((c) => c.metodo === "POST").length, 0, "não cria outro");
  const patch = google().find((c) => c.metodo === "PATCH")!;
  assert.match(patch.url, /sendUpdates=all/, "o Google manda o convite");
  assert.deepEqual(patch.corpo!.attendees, [{ email: "marcos@padaria.com" }]);
  assert.equal((await POST(rq({ ...corpo, convidado: "nao-e-email" }, "chave-captura-teste"))).status, 400);

  // A sincronização de 30 em 30 min vê a mesma consultoria vinda do Vendedor IA: nada a fazer.
  ligacoesVia = [{ ...ligacao({ id: "cal_c1", lead_id: "lead_c1", inicio: corpo.inicio, fim: corpo.fim, card: corpo.card }), tipo: "consultoria" }];
  simular();
  const s = await ig.sincronizarAgenda("teste", { env: { AVANTEZA_CRM_KEY: "k-teste", VENDEDORIA_URL: "https://via.teste" }, agora: new Date("2026-12-09T12:00:00Z") });
  assert.equal(s.ligacoes.criado + s.ligacoes.atualizado, 0);
  assert.equal(google().filter((c) => c.metodo === "POST" || c.metodo === "PATCH").length, 0);

  // Sem ninguém com o Google conectado: 409 (o Vendedor IA segue sem link e avisa o Pedro).
  await rawQuery("update avanteza.admins set active = false where email = 'pedro@avanteza.com.br'");
  simular();
  assert.equal((await POST(rq({ ...corpo, ligacao_id: "cal_c2" }, "chave-captura-teste"))).status, 409);
  await rawQuery("update avanteza.admins set active = true where email = 'pedro@avanteza.com.br'");
  const aud = JSON.stringify(await rawQuery("select details from avanteza.audit_log where event like 'consultoria%'"));
  assert.doesNotMatch(aud, /padaria\.com|chave-captura/, "auditoria sem e-mail do lead nem chave");
});

test("consultoria que nasceu sem Meet é atualizada na sincronização; com Meet, fica como está", () => {
  const l = { id: "x1", lead_id: "p1", inicio: "2027-01-05T20:00:00.000Z", fim: "2027-01-05T20:45:00.000Z", status: "SCHEDULED" as const, nome: "Ana", empresa: null, telefone: null, faturamento: null, card: null, no_google: false, meet: null, tipo: "consultoria" as const };
  const g = { ligacao_id: "x1", google_evento_id: "gev1", sincronizado_hash: hashLigacao(l), cancelada: false };
  const agora = new Date("2027-01-01T12:00:00Z");
  assert.equal(planoLigacoes([l], [{ ...g, meet: null }], agora)[0].acao, "atualizar");
  assert.equal(planoLigacoes([l], [{ ...g, meet: "https://meet.google.com/abc-defg-hij" }], agora)[0].acao, "nada");
  assert.ok(comMeet({}, "x1").conferenceData);
});
