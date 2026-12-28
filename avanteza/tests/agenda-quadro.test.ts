// Quadro da Agenda (28/12/2026): período (7, 14 dias e mês), horários livres e a conta de mover um item. Parte pura.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { conflitoAoMover, livresDoDia, minutosLivres, mudancaAoMover, periodoDaAgenda, rotuloMinutos } from "../src/lib/agenda/periodo-base";
import { paraEvento } from "../src/lib/agenda/google-base";
import type { ItemAgenda } from "../src/lib/agenda/integrada-base";
import { planoDeMover } from "../src/components/agenda/mover";

const HOJE = "2026-12-28"; // segunda
const i = (o: Partial<ItemAgenda> = {}): ItemAgenda => ({ id: "x", titulo: "Reunião", dia: "2026-12-29", inicio: "10:00", fim: "11:00", meet: null, link: null, local: null, convidados: 0, client_id: null, meu: true, fonte: "google", ...o });

test("período: começa na segunda; 7, 14 dias e o mês inteiro em semanas completas", () => {
  const p = periodoDaAgenda(undefined, undefined, "2026-12-30");
  assert.deepEqual([p.vista, p.dias[0], p.dias.length, p.antes, p.depois], ["7", "2026-12-28", 7, "2026-12-21", "2027-01-04"]);
  assert.equal(p.titulo, "28 de dez a 3 de jan");
  assert.equal(periodoDaAgenda("14", "2026-12-30", HOJE).dias.at(-1), "2027-01-10");
  const m = periodoDaAgenda("mes", "2027-01-15", HOJE);
  assert.deepEqual([m.titulo, m.mes, m.dias[0], m.dias.at(-1), m.dias.length % 7, m.antes, m.depois], ["Janeiro de 2027", "2027-01", "2026-12-28", "2027-01-31", 0, "2026-12-01", "2027-02-01"]);
  assert.equal(periodoDaAgenda("xx", "ontem", HOJE).dias[0], HOJE, "valor estranho cai no padrão");
});

test("horários livres: expediente de seg a sex, sem o que está marcado, sem o que já passou hoje", () => {
  const h = (l: { inicio: string; fim: string }[]) => l.map((x) => `${x.inicio}-${x.fim}`);
  assert.deepEqual(h(livresDoDia([], "2026-12-29", HOJE, "08:00")), ["09:00-12:00", "13:00-18:00"]);
  assert.deepEqual(h(livresDoDia([i(), i({ inicio: "14:00", fim: "15:30" }), i({ inicio: "14:30", fim: "15:00" })], "2026-12-29", HOJE, "08:00")), ["09:00-10:00", "11:00-12:00", "13:00-14:00", "15:30-18:00"]);
  assert.deepEqual(h(livresDoDia([i({ inicio: "09:20", fim: "12:00" })], "2026-12-29", HOJE, "08:00")), ["13:00-18:00"], "sobra de menos de 30 min não conta");
  assert.deepEqual(h(livresDoDia([], HOJE, HOJE, "14:10")), ["14:30-18:00"]);
  assert.deepEqual(livresDoDia([], "2026-12-27", HOJE, "08:00"), []);
  assert.deepEqual(livresDoDia([], "2027-01-02", HOJE, "08:00"), [], "sábado");
  const inteiro = i({ inicio: null, fim: null });
  assert.deepEqual(livresDoDia([inteiro], "2026-12-29", HOJE, "08:00"), []);
  assert.equal(livresDoDia([{ ...inteiro, livre: true }], "2026-12-29", HOJE, "08:00").length, 2, "marcado como Livre no Google não ocupa");
  const viagem = i({ dia: "2026-12-28", inicio: "16:00", fim: "10:00", ate: "2026-12-30" });
  assert.deepEqual(h(livresDoDia([viagem], "2026-12-28", HOJE, "08:00")), ["09:00-12:00", "13:00-16:00"]);
  assert.deepEqual(livresDoDia([viagem], "2026-12-29", HOJE, "08:00"), []);
  assert.deepEqual(h(livresDoDia([viagem], "2026-12-30", HOJE, "08:00")), ["10:00-12:00", "13:00-18:00"]);
  assert.deepEqual([minutosLivres([{ inicio: "09:00", fim: "10:30" }]), rotuloMinutos(90), rotuloMinutos(120)], [90, "1h30", "2 h"]);
  assert.equal(paraEvento({ id: "a", transparency: "transparent", start: { date: "2026-12-29" } })!.livre, true);
});

test("mover: anda os dias e mantém hora e duração; num horário livre, muda o começo", () => {
  assert.deepEqual(mudancaAoMover(i(), "2026-12-29", "2026-12-31"), { dias: 2, dia: "2026-12-31", inicio: "10:00", fim: "11:00", duracao: 60 });
  assert.deepEqual(mudancaAoMover(i(), "2026-12-29", "2026-12-29", "15:00"), { dias: 0, dia: "2026-12-29", inicio: "15:00", fim: "16:00", duracao: 60 });
  assert.equal(mudancaAoMover(i(), "2026-12-29", "2026-12-29"), null);
  assert.equal(mudancaAoMover(i(), "2026-12-29", "2026-12-29", "10:00"), null);
  const viagem = i({ dia: "2026-12-29", inicio: "16:00", fim: "10:00", ate: "2026-12-31" });
  assert.deepEqual(mudancaAoMover(viagem, "2026-12-30", "2027-01-01"), { dias: 2, dia: "2026-12-31", inicio: "16:00", fim: "10:00", ate: "2027-01-02", duracao: 2520 }, "pego pelo segundo dia");
  assert.deepEqual(mudancaAoMover(i({ inicio: null, fim: null, ate: "2026-12-30" }), "2026-12-29", "2026-12-30"), { dias: 1, dia: "2026-12-30", inicio: null, fim: null, ate: "2026-12-31", duracao: 0 });
  assert.equal(mudancaAoMover(i({ inicio: "23:00", fim: "00:00" }), "2026-12-29", "2026-12-30")!.duracao, 60, "até a meia-noite");
  const outro = i({ id: "y", dia: "2026-12-31", inicio: "10:30", fim: "12:00" });
  const m = mudancaAoMover(i(), "2026-12-29", "2026-12-31")!;
  assert.equal(conflitoAoMover([i(), outro], "x", m), outro);
  assert.equal(conflitoAoMover([i(), { ...outro, inicio: "11:00" }], "x", m), null, "encostar não é conflito");
});

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
test("mover: pergunta quando alguém é avisado; a chamada certa para cada tipo", async () => {
  const feitas: [string, string, Record<string, any> | null][] = [];
  const reuniao = { titulo: "Alinhamento", client_id: null, data: "2026-12-29", hora: "10:00", duracao: 60, dia_inteiro: false, dias: 1, descricao: "Pauta", convidados: ["a@x.com"], meet: true };
  globalThis.fetch = (async (u: string, o?: RequestInit) => { feitas.push([o?.method ?? "GET", u, o?.body ? JSON.parse(String(o.body)) : null]); return new Response(JSON.stringify({ reuniao, google: true, sync: "atualizado" })); }) as typeof fetch;
  const CLI = "0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001";
  const c = { podeCriar: true, equipe: [{ id: "p2", nome: "Bia", email: "bia@avanteza.com.br", convite: "bia@gmail.com", conectado: true, eu: false }], semanais: [{ id: "s", client_id: CLI, cliente: "Loja Aurora", dia_semana: 2, hora: "10:00", duracao: 60, ativo: true, convidar_cliente: true, contato_email: "dono@aurora.com", erro: null, equipe: ["bia@avanteza.com.br"] }] };
  const m = mudancaAoMover(i(), "2026-12-29", "2026-12-31")!;

  const meu = planoDeMover(i(), m, c);
  assert.equal(meu.pergunta, null, "só minha: muda na hora");
  assert.match(planoDeMover(i({ convidados: 2 }), m, c).pergunta!, /avisa os convidados/);
  assert.match(await meu.opcoes[0].fazer(), /quinta, 31\/12 às 10:00/);
  assert.deepEqual(feitas.at(-1), ["PATCH", "/api/agenda/eventos/x", { titulo: "Alinhamento", client_id: null, data: "2026-12-31", descricao: "Pauta", meet: true, convidados: "a@x.com", hora: "10:00", duracao: 60 }]);

  const con = planoDeMover(i({ id: "ligacao-cal_1", fonte: "ligacao", nome: "Cliente Teste" }), m, c);
  assert.match(con.pergunta!, /não recebe mensagem/);
  await con.opcoes[0].fazer();
  assert.deepEqual(feitas.at(-1), ["PATCH", "/api/agenda/consultorias/cal_1", { nome: "Cliente Teste", data: "2026-12-31", hora: "10:00", duracao: 60 }]);

  const sem = planoDeMover(i({ fonte: "cliente", client_id: CLI, titulo: "Reunião semanal — Loja Aurora" }), m, c);
  assert.deepEqual(sem.opcoes.map((o) => o.rotulo), ["Só esta semana", "Toda quinta às 10:00"]);
  feitas.length = 0; await sem.opcoes[0].fazer();
  assert.deepEqual(feitas.map((f) => f[0]), ["POST", "DELETE"], "cria a nova antes de tirar a antiga");
  assert.equal(feitas[0][2]!.convidados, "dono@aurora.com, bia@gmail.com");
  assert.deepEqual(feitas[1][2], { client_id: CLI, dia: "2026-12-29" });
  await sem.opcoes[1].fazer();
  assert.deepEqual([feitas.at(-1)![0], feitas.at(-1)![2]!.dia_semana, feitas.at(-1)![2]!.convidar_cliente, "equipe" in feitas.at(-1)![2]!], ["PUT", 4, true, false], "a equipe continua a mesma");
});
