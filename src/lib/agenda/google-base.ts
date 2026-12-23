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
  meu: boolean; // criado por quem está vendo (pode cancelar)
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isData = (s: unknown): s is string => typeof s === "string" && DATA.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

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
  const hora = String(d.hora ?? "");
  if (!HORA.test(hora)) return { ok: false, erro: "Escolha o horário." };
  const duracao = Number(d.duracao ?? 30);
  if (!Number.isInteger(duracao) || duracao < 5 || duracao > 480) return { ok: false, erro: "Duração inválida." };
  const conv = lerConvidados(d.convidados);
  if (conv.invalidos.length) return { ok: false, erro: `E-mail inválido: ${conv.invalidos[0]}` };
  if (conv.ok.length > 50) return { ok: false, erro: "No máximo 50 convidados." };
  const cli = d.client_id ? String(d.client_id) : "";
  if (cli && !UUID.test(cli)) return { ok: false, erro: "Empresa inválida." };
  const descricao = String(d.descricao ?? "").trim().slice(0, 4000) || null;
  return { ok: true, dados: { titulo: titulo.slice(0, 200), data: d.data, hora, duracao, descricao, convidados: conv.ok, meet: d.meet !== false, client_id: cli || null } };
}

/** "AAAA-MM-DD" + "HH:MM" + minutos → data e hora locais do fim (conta sem fuso, os dois lados em SP). */
export function somarMinutos(data: string, hora: string, min: number): { data: string; hora: string } {
  const t = new Date(`${data}T${hora}:00Z`).getTime() + min * 60_000;
  const iso = new Date(t).toISOString();
  return { data: iso.slice(0, 10), hora: iso.slice(11, 16) };
}

/** Corpo do evento para POST /calendars/{id}/events (com Meet quando pedido; empresa guardada nas propriedades privadas). */
export function corpoDoEvento(r: Reuniao, empresa: string | null, requestId: string): Record<string, unknown> {
  const fim = somarMinutos(r.data, r.hora, r.duracao);
  const corpo: Record<string, unknown> = {
    summary: empresa && !r.titulo.toLowerCase().includes(empresa.toLowerCase()) ? `${r.titulo} — ${empresa}` : r.titulo,
    start: { dateTime: `${r.data}T${r.hora}:00`, timeZone: FUSO },
    end: { dateTime: `${fim.data}T${fim.hora}:00`, timeZone: FUSO },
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

type GEvento = {
  id?: string; status?: string; summary?: string; htmlLink?: string; hangoutLink?: string; location?: string;
  start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string };
  attendees?: unknown[]; organizer?: { self?: boolean }; creator?: { self?: boolean };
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
    client_id: g.extendedProperties?.private?.avz_client_id ?? null,
    meu: Boolean(g.organizer?.self ?? g.creator?.self),
  };
  if (g.start?.dateTime) {
    const i = local(g.start.dateTime);
    const f = g.end?.dateTime ? local(g.end.dateTime) : null;
    return { ...base, dia: i.dia, inicio: i.hora, fim: f?.hora ?? null };
  }
  if (g.start?.date) return { ...base, dia: g.start.date, inicio: null, fim: null };
  return null;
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
