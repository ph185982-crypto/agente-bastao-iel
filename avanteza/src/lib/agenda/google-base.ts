// Agenda (07/12): o Google Agenda de cada pessoa da equipe dentro de Operações. Parte pura (sem banco nem rede):
// validação da nova reunião, corpo do evento para a API do Google, leitura dos eventos e contas da semana.
// Fuso fixo de São Paulo (sem horário de verão desde 2019: -03:00).

export const FUSO = "America/Sao_Paulo";
export const OFFSET = "-03:00";
export const ESCOPOS = ["openid", "email", "https://www.googleapis.com/auth/calendar.events"];
export const DURACOES = [15, 30, 45, 60, 90, 120];

export interface Reuniao {
  titulo: string;
  data: string; // AAAA-MM-DD
  hora: string; // HH:MM
  duracao: number; // minutos
  descricao: string | null;
  convidados: string[];
  meet: boolean;
  client_id: string | null;
  dias?: number; // só em dia inteiro: quantos dias (sem horário)
}

export interface Evento {
  id: string;
  titulo: string;
  dia: string; // AAAA-MM-DD (início, no fuso de SP)
  inicio: string | null; // HH:MM (null = dia inteiro)
  fim: string | null;
  meet: string | null;
  link: string | null; // abrir no Google Agenda
  local: string | null;
  convidados: number;
  client_id: string | null;
  meu: boolean; // criado por quem está vendo (pode editar e cancelar)
  serie?: string; // evento que se repete: id da série no Google
  ate?: string; // último dia, quando passa de um dia
  privado?: true; // marcado como particular no Google
  livre?: true; // marcado como "Livre" no Google: não ocupa o horário
}

/** Reunião aberta para editar. */
export interface ReuniaoAberta {
  id: string; titulo: string; data: string; hora: string; duracao: number; dia_inteiro: boolean; dias: number;
  descricao: string; convidados: string[]; meet: boolean; client_id: string | null; repete: boolean; meu: boolean;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isData = (s: unknown): s is string => typeof s === "string" && DATA.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

const DIA_MS = 86_400_000;
const MAX_DIAS = 60;
/** Dias entre duas datas AAAA-MM-DD. */
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA_MS);
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
/** Minutos entre dois pontos do calendário (os dois em SP). */
export const minutosEntre = (deData: string, deHora: string, ateData: string, ateHora: string) => Math.round((Date.parse(`${ateData}T${ateHora}:00Z`) - Date.parse(`${deData}T${deHora}:00Z`)) / 60_000);

/** Separa e confere os e-mails dos convidados (vírgula, ponto e vírgula, espaço ou linha). */
export function lerConvidados(txt: unknown): { ok: string[]; invalidos: string[] } {
  const partes = String(txt ?? "").split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const ok = [...new Set(partes.filter((e) => EMAIL.test(e)))];
  return { ok, invalidos: partes.filter((e) => !EMAIL.test(e)) };
}

export function validarReuniao(d: Record<string, unknown>): { ok: true; dados: Reuniao } | { ok: false; erro: string } {
  const titulo = String(d.titulo ?? "").trim();
  if (!titulo) return { ok: false, erro: "Dê um nome à reunião." };
  if (!isData(d.data)) return { ok: false, erro: "Escolha a data." };
  const diaInteiro = d.dia_inteiro === true;
  const dias = Number(d.dias ?? 1);
  if (diaInteiro && (!Number.isInteger(dias) || dias < 1)) return { ok: false, erro: "O último dia precisa ser igual ou depois do primeiro." };
  const hora = diaInteiro ? "00:00" : String(d.hora ?? "");
  if (!HORA.test(hora)) return { ok: false, erro: "Escolha o horário." };
  const duracao = diaInteiro ? 30 : Number(d.duracao ?? 30);
  if (!Number.isInteger(duracao)) return { ok: false, erro: "Escolha o horário do fim." };
  if (duracao < 5) return { ok: false, erro: "O fim precisa ser depois do começo (pelo menos 5 minutos)." };
  if (duracao > MAX_DIAS * 1440 || (diaInteiro && dias > MAX_DIAS)) return { ok: false, erro: `No máximo ${MAX_DIAS} dias.` };
  const conv = lerConvidados(d.convidados);
  if (conv.invalidos.length) return { ok: false, erro: `E-mail inválido: ${conv.invalidos[0]}` };
  if (conv.ok.length > 50) return { ok: false, erro: "No máximo 50 convidados." };
  const cli = d.client_id ? String(d.client_id) : "";
  if (cli && !UUID.test(cli)) return { ok: false, erro: "Empresa inválida." };
  const descricao = String(d.descricao ?? "").trim().slice(0, 4000) || null;
  return { ok: true, dados: { titulo: titulo.slice(0, 200), data: d.data, hora, duracao, descricao, convidados: conv.ok, meet: d.meet !== false, client_id: cli || null, ...(diaInteiro && { dias }) } };
}

/** "AAAA-MM-DD" + "HH:MM" + minutos → data e hora locais do fim (conta sem fuso, os dois lados em SP). */
export function somarMinutos(data: string, hora: string, min: number): { data: string; hora: string } {
  const t = new Date(`${data}T${hora}:00Z`).getTime() + min * 60_000;
  const iso = new Date(t).toISOString();
  return { data: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

/** Começo e fim no formato do Google (no dia inteiro, o fim é o dia seguinte ao último). */
function quando(r: Reuniao): { start: Record<string, unknown>; end: Record<string, unknown> } {
  if (r.dias) return { start: { date: r.data }, end: { date: somarDias(r.data, r.dias) } };
  const fim = somarMinutos(r.data, r.hora, r.duracao);
  return { start: { dateTime: `${r.data}T${r.hora}:00`, timeZone: FUSO }, end: { dateTime: `${fim.data}T${fim.hora}:00`, timeZone: FUSO } };
}

/** Corpo do evento para POST /calendars/{id}/events (com Meet quando pedido; empresa guardada nas propriedades privadas). */
export function corpoDoEvento(r: Reuniao, empresa: string | null, requestId: string): Record<string, unknown> {
  const corpo: Record<string, unknown> = {
    summary: empresa && !r.titulo.toLowerCase().includes(empresa.toLowerCase()) ? `${r.titulo} — ${empresa}` : r.titulo,
    ...quando(r),
    reminders: { useDefault: true },
  };
  if (r.descricao) corpo.description = r.descricao;
  if (r.convidados.length) corpo.attendees = r.convidados.map((email) => ({ email }));
  if (r.meet) corpo.conferenceData = { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } };
  if (r.client_id) corpo.extendedProperties = { private: { avz_client_id: r.client_id } };
  return corpo;
}

/** Hora e dia no fuso de SP a partir do dateTime do Google (que pode vir com outro deslocamento). */
function local(dt: string): { dia: string; hora: string } {
  const d = new Date(dt);
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { dia: `${v("year")}-${v("month")}-${v("day")}`, hora: `${v("hour")}:${v("minute")}` };
}

export type GEvento = {
  id?: string; status?: string; visibility?: string; transparency?: string; summary?: string; description?: string; recurringEventId?: string; htmlLink?: string; hangoutLink?: string; location?: string;
  start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string };
  attendees?: { email?: string; self?: boolean; organizer?: boolean; resource?: boolean }[]; organizer?: { self?: boolean }; creator?: { self?: boolean };
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  extendedProperties?: { private?: Record<string, string> };
};

/** Evento do Google → o que a tela mostra. Cancelados ficam de fora (null). */
export function paraEvento(g: GEvento): Evento | null {
  if (!g.id || g.status === "cancelled") return null;
  const meet = g.hangoutLink ?? g.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri ?? null;
  const base = {
    id: g.id, titulo: g.summary?.trim() || "(sem título)", meet, link: g.htmlLink ?? null, local: g.location ?? null,
    convidados: Array.isArray(g.attendees) ? g.attendees.length : 0,
    client_id: g.extendedProperties?.private?.avz_client_id || null,
    meu: Boolean(g.organizer?.self ?? g.creator?.self),
    ...(g.recurringEventId && { serie: g.recurringEventId }),
    ...((g.visibility === "private" || g.visibility === "confidential") && { privado: true as const }),
    ...(g.transparency === "transparent" && { livre: true as const }),
  };
  if (g.start?.dateTime) {
    const i = local(g.start.dateTime);
    const f = g.end?.dateTime ? local(g.end.dateTime) : null;
    // Terminar à meia-noite ainda é o mesmo dia.
    const ultimo = g.end?.dateTime ? local(new Date(Date.parse(g.end.dateTime) - 1).toISOString()).dia : i.dia;
    return { ...base, dia: i.dia, inicio: i.hora, fim: f?.hora ?? null, ...(ultimo > i.dia && { ate: ultimo }) };
  }
  if (g.start?.date) {
    const ultimo = g.end?.date ? somarDias(g.end.date, -1) : g.start.date;
    return { ...base, dia: g.start.date, inicio: null, fim: null, ...(ultimo > g.start.date && { ate: ultimo }) };
  }
  return null;
}

/** Quem foi convidado, sem o dono da agenda, o organizador e as salas. */
const convidadosDe = (g: GEvento) => (g.attendees ?? []).filter((a) => a.email && !a.self && !a.organizer && !a.resource);

/** Evento do Google → campos da janela "Editar reunião". */
export function paraEdicao(g: GEvento): ReuniaoAberta | null {
  const e = paraEvento(g);
  if (!e) return null;
  const ini = g.start?.dateTime, fim = g.end?.dateTime;
  return {
    id: e.id, titulo: g.summary?.trim() ?? "", data: e.dia, hora: e.inicio ?? "", dia_inteiro: !e.inicio, dias: e.inicio ? 1 : diasEntre(e.dia, e.ate ?? e.dia) + 1,
    duracao: ini && fim ? Math.round((Date.parse(fim) - Date.parse(ini)) / 60_000) : 30,
    descricao: g.description ?? "", convidados: convidadosDe(g).map((a) => a.email!.toLowerCase()), meet: Boolean(e.meet),
    client_id: e.client_id, repete: Boolean(e.serie), meu: e.meu,
  };
}

/**
 * Corpo do PATCH da edição: SÓ o que mudou (mudar o dia não reenvia convidados, Meet nem empresa, e o Google não tem o que
 * recusar além do horário). Quem já respondeu ao convite continua com a resposta e o Meet que existe é mantido.
 */
export function corpoDaEdicao(g: GEvento, r: Reuniao, requestId: string): Record<string, unknown> {
  const a = paraEdicao(g)!;
  const mudouQuando = r.data !== a.data || Boolean(r.dias) !== a.dia_inteiro || (r.dias ? r.dias !== a.dias : r.hora !== a.hora || r.duracao !== a.duracao);
  const q = quando(r);
  // Trocar entre "com horário" e "dia inteiro" exige apagar o formato antigo.
  const limpa = Boolean(r.dias) === a.dia_inteiro ? {} : r.dias ? { dateTime: null, timeZone: null } : { date: null };
  const antes = convidadosDe(g);
  const fixos = (g.attendees ?? []).filter((x) => !antes.includes(x));
  const mudouConvidados = r.convidados.length !== a.convidados.length || r.convidados.some((e) => !a.convidados.includes(e));
  return {
    ...(r.titulo !== a.titulo && { summary: r.titulo }),
    ...((r.descricao ?? "") !== a.descricao.trim() && { description: r.descricao ?? "" }),
    ...(mudouQuando && { start: { ...q.start, ...limpa }, end: { ...q.end, ...limpa } }),
    ...(mudouConvidados && { attendees: [...fixos, ...r.convidados.map((email) => antes.find((x) => x.email!.toLowerCase() === email) ?? { email })] }),
    ...(r.meet && !a.meet && { conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } }),
    ...(!r.meet && a.meet && { conferenceData: null }),
    ...(r.client_id !== a.client_id && { extendedProperties: { private: { avz_client_id: r.client_id ?? "" } } }),
  };
}

/** Segunda-feira da semana de `dia`. */
export function segundaDa(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // seg=0 … dom=6
  return new Date(d.getTime() - dow * 86_400_000).toISOString().slice(0, 10);
}

export function diasDaSemana(segunda: string): string[] {
  return Array.from({ length: 7 }, (_, i) => new Date(new Date(`${segunda}T12:00:00Z`).getTime() + i * 86_400_000).toISOString().slice(0, 10));
}

/** Eventos agrupados por dia (dia inteiro primeiro, depois por horário). */
export function porDia(eventos: Evento[], dias: string[]): Record<string, Evento[]> {
  const m: Record<string, Evento[]> = Object.fromEntries(dias.map((d) => [d, []]));
  for (const e of eventos) if (m[e.dia]) m[e.dia].push(e);
  for (const d of dias) m[d].sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? "") || a.titulo.localeCompare(b.titulo, "pt-BR"));
  return m;
}
