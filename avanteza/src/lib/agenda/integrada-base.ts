// Agenda integrada (09/12/2026): a semana do Google Agenda + reuniões semanais de cada cliente + ligações que a IA (Júlia)
// marcou no Vendedor IA, numa tela só (/agenda, no menu principal). Parte pura: sem banco nem rede.
// Fuso fixo de São Paulo (-03:00, sem horário de verão).
import { FUSO, OFFSET, somarMinutos, type Evento } from "./google-base";

export type Fonte = "google" | "cliente" | "ligacao";

/** Item da tela: evento do Google, ocorrência da reunião semanal de um cliente ou ligação marcada pela IA. */
export interface ItemAgenda extends Evento {
  fonte: Fonte;
  /** Reunião semanal: id da configuração (para editar). */
  semanal_id?: string | null;
  /** Ligação: card do funil no Comercial e dados do lead. */
  card?: string | null;
  telefone?: string | null;
  /** Consultoria: oportunidade do cliente dentro do Comercial da Central (sem oportunidade ainda: o card dele no funil). */
  oportunidade?: string | null;
  /** Consultoria: nome do cliente (para editar) e se é consultoria ou ligação. */
  nome?: string;
  tipo?: "consultoria" | "ligacao";
  /** Já está no Google (evento sincronizado): a cópia do Google não aparece de novo. */
  google_id?: string | null;
  /** De quem é, quando não é só de quem está vendo. */
  donos?: string[];
}

export const DIAS_SEMANA = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"] as const;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RRULE_DIA = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

export interface ReuniaoSemanal {
  id: string;
  client_id: string;
  cliente: string;
  dia_semana: number; // 1 = segunda … 7 = domingo (ISO)
  hora: string; // HH:MM
  duracao: number; // minutos
  ativo: boolean;
  convidar_cliente: boolean;
  contato_email: string | null;
  responsavel_email: string | null;
  google_evento_id: string | null;
  google_email: string | null;
  sincronizado_em: string | null;
  sincronizado_hash: string | null;
  erro: string | null;
  /** Dias (AAAA-MM-DD) em que a reunião não acontece. */
  puladas?: string[];
  /** Pessoas da equipe na reunião (e-mail do login) e o e-mail do convite de cada uma, sem o responsável. */
  equipe?: string[];
  equipe_convites?: string[];
}

/** Quem o Google convida: o cliente (se ligado e com e-mail) e a equipe. */
export const convidadosDaSemanal = (s: Pick<ReuniaoSemanal, "convidar_cliente" | "contato_email" | "equipe_convites">): string[] =>
  [...(s.convidar_cliente && s.contato_email ? [s.contato_email] : []), ...(s.equipe_convites ?? [])];

export interface DadosSemanal { client_id: string; dia_semana: number; hora: string; duracao: number; ativo: boolean; convidar_cliente: boolean; equipe?: string[] }

export function validarSemanal(d: Record<string, unknown>): { ok: true; dados: DadosSemanal } | { ok: false; erro: string } {
  const client_id = String(d.client_id ?? "");
  if (!UUID.test(client_id)) return { ok: false, erro: "Escolha o cliente." };
  const dia = Number(d.dia_semana);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) return { ok: false, erro: "Escolha o dia da semana." };
  const hora = String(d.hora ?? "");
  if (!HORA.test(hora)) return { ok: false, erro: "Escolha o horário." };
  const duracao = Number(d.duracao ?? 45);
  if (!Number.isInteger(duracao) || duracao < 15 || duracao > 240) return { ok: false, erro: "Duração entre 15 min e 4 h." };
  if (d.equipe !== undefined && (!Array.isArray(d.equipe) || d.equipe.length > 20 || d.equipe.some((e) => typeof e !== "string"))) return { ok: false, erro: "Equipe inválida." };
  const equipe = (d.equipe as string[] | undefined)?.map((e) => e.trim().toLowerCase());
  return { ok: true, dados: { client_id, dia_semana: dia, hora, duracao, ativo: d.ativo !== false, convidar_cliente: d.convidar_cliente === true, ...(equipe && { equipe }) } };
}

/** Dia (AAAA-MM-DD) da semana que começa em `segunda` para o dia ISO 1..7. */
export const diaDaSemana = (segunda: string, diaIso: number) =>
  new Date(new Date(`${segunda}T12:00:00Z`).getTime() + (diaIso - 1) * 86_400_000).toISOString().slice(0, 10);

/** Ocorrências das reuniões semanais ativas na semana vista (uma por cliente). */
export function ocorrenciasDaSemana(semanais: ReuniaoSemanal[], segunda: string): ItemAgenda[] {
  return semanais.filter((s) => s.ativo && !s.puladas?.includes(diaDaSemana(segunda, s.dia_semana))).map((s) => {
    const dia = diaDaSemana(segunda, s.dia_semana);
    const fim = somarMinutos(dia, s.hora, s.duracao);
    return {
      id: `semanal-${s.id}-${dia}`, titulo: `Reunião semanal — ${s.cliente}`, dia, inicio: s.hora, fim: fim.data === dia ? fim.hora : "23:59",
      meet: null, link: null, local: null, convidados: convidadosDaSemanal(s).length, client_id: s.client_id, meu: false,
      fonte: "cliente", semanal_id: s.id, google_id: s.google_evento_id,
    };
  });
}

/** Primeira data (>= hoje) que cai no dia da semana pedido: início do evento recorrente no Google. */
export function proximaData(hoje: string, diaIso: number): string {
  const d = new Date(`${hoje}T12:00:00Z`);
  const atual = ((d.getUTCDay() + 6) % 7) + 1;
  const falta = (diaIso - atual + 7) % 7;
  return new Date(d.getTime() + falta * 86_400_000).toISOString().slice(0, 10);
}

/** Assinatura do que vai para o Google: muda → o evento é atualizado; igual → nada a fazer (idempotente). */
export function hashSemanal(s: Pick<ReuniaoSemanal, "dia_semana" | "hora" | "duracao" | "cliente" | "convidar_cliente" | "contato_email" | "equipe_convites">): string {
  return [s.dia_semana, s.hora, s.duracao, s.cliente, s.convidar_cliente ? (s.contato_email ?? "") : "", ...(s.equipe_convites ?? [])].join("|");
}

/** Evento recorrente semanal no Google (com Meet; convidado só se "convidar o cliente" estiver ligado e houver e-mail). */
export function corpoSemanal(s: ReuniaoSemanal, hoje: string, requestId: string): Record<string, unknown> {
  const dia = proximaData(hoje, s.dia_semana);
  const fim = somarMinutos(dia, s.hora, s.duracao);
  const corpo: Record<string, unknown> = {
    summary: `Reunião semanal — ${s.cliente}`,
    description: "Reunião semanal com o cliente. Criada pela Central Avanteza (Agenda); mude o dia e o horário por lá.",
    start: { dateTime: `${dia}T${s.hora}:00`, timeZone: FUSO },
    end: { dateTime: `${fim.data}T${fim.hora}:00`, timeZone: FUSO },
    recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${RRULE_DIA[s.dia_semana - 1]}`],
    reminders: { useDefault: true },
    conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
    extendedProperties: { private: { avz_client_id: s.client_id, avz_semanal_id: s.id } },
  };
  const conv = convidadosDaSemanal(s);
  if (conv.length) corpo.attendees = conv.map((email) => ({ email }));
  return corpo;
}

// ─── Ligações marcadas pela IA (vindas do Vendedor IA) ──────────────────────────────────────────────────────────────
export interface LigacaoIA {
  id: string; // id do compromisso no Vendedor IA
  lead_id: string;
  inicio: string; // ISO
  fim: string; // ISO
  status: "SCHEDULED" | "CANCELLED" | "COMPLETED";
  nome: string;
  empresa: string | null;
  telefone: string | null;
  faturamento: number | null;
  card: string | null; // caminho do card no Comercial (/comercial/funil?lead=…)
  oportunidade?: string | null; // caminho da oportunidade (/comercial/oportunidades?funil=…&abrir=…)
  no_google: boolean; // o próprio Vendedor IA já pôs no Google (não duplicar)
  meet: string | null;
  /** consultoria gratuita (09/12: videochamada de 45 min, com Meet) ou ligação (as antigas). */
  tipo?: "consultoria" | "ligacao";
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

function localDe(iso: string): { dia: string; hora: string } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { dia: `${v("year")}-${v("month")}-${v("day")}`, hora: `${v("hour")}:${v("minute")}` };
}

export const tituloLigacao = (l: Pick<LigacaoIA, "nome" | "empresa" | "tipo">) =>
  `${l.tipo === "consultoria" ? "Consultoria gratuita" : "Ligação"}: ${l.nome}${l.empresa ? ` – ${l.empresa}` : ""}`;

/** /agenda com a semana e o aviso do Google que vieram no endereço antigo. */
export function enderecoDaAgenda(sp: { semana?: string; google?: string }): string {
  const q = new URLSearchParams({ ...(sp.semana && { semana: sp.semana }), ...(sp.google && { google: sp.google }) }).toString();
  return q ? `/agenda?${q}` : "/agenda";
}

/** Tela do Comercial aberta dentro da Central, com o menu (o quadro de /comercial). */
export const noComercial = (caminho: string) => `/comercial?${new URLSearchParams({ aba: "funil", ir: caminho })}`;

/** Endereço aceito em `ir`: só a oportunidade ou o card do funil, no próprio Comercial. */
export const caminhoDoComercial = (ir: unknown): string | null =>
  typeof ir === "string" && ir.length <= 300 && /^\/comercial\/(oportunidades|funil|conversas)\?[\w=&%.+-]+$/.test(ir) ? ir : null;

/** Nome da ocorrência de um evento semanal no Google (id da série + início em UTC). */
export const idDaOcorrencia = (serie: string, dia: string, hora: string) =>
  `${serie}_${new Date(`${dia}T${hora}:00${OFFSET}`).toISOString().replace(/[-:]|\.\d{3}/g, "")}`;

export function itemDaLigacao(l: LigacaoIA, central: string): ItemAgenda | null {
  if (l.status === "CANCELLED") return null;
  const i = localDe(l.inicio); const f = localDe(l.fim);
  return {
    id: `ligacao-${l.id}`, titulo: tituloLigacao(l), dia: i.dia, inicio: i.hora, fim: f.dia === i.dia ? f.hora : null,
    meet: l.meet, link: null, local: null, convidados: 0, client_id: null, meu: false, fonte: "ligacao",
    card: l.card ? `${central}${l.card}` : null, telefone: l.telefone, nome: l.nome, tipo: l.tipo ?? "ligacao",
    oportunidade: l.oportunidade || l.card ? noComercial((l.oportunidade || l.card)!) : null,
  };
}

/**
 * Evento da ligação/consultoria no Google do dono, dados do lead na descrição. Sem convidados (nenhum e-mail sai), salvo a
 * consultoria com e-mail do lead (convite; só em marcarConsultoriaNoGoogle, nunca na sincronização).
 */
export function corpoLigacao(l: LigacaoIA, central: string): Record<string, unknown> {
  const linhas = [
    l.tipo === "consultoria"
      ? "Consultoria gratuita marcada pela IA (Vendedor IA). Depois dela: adicionar o cliente ao grupo de diagnóstico."
      : "Ligação marcada pela IA (Vendedor IA).",
    l.telefone ? `Telefone: ${l.telefone}` : null,
    l.empresa ? `Empresa: ${l.empresa}` : null,
    l.faturamento ? `Faturamento: ${brl(l.faturamento)}/mês` : null,
    l.card ? `Card no funil: ${central}${l.card}` : null,
  ].filter(Boolean);
  return {
    summary: tituloLigacao(l),
    description: linhas.join("\n"),
    start: { dateTime: new Date(l.inicio).toISOString(), timeZone: FUSO },
    end: { dateTime: new Date(l.fim).toISOString(), timeZone: FUSO },
    reminders: { useDefault: true },
    extendedProperties: { private: { avz_ligacao_id: l.id, avz_lead_id: l.lead_id } },
  };
}

/** Pedido de sala do Meet. Sem isto o Google ignora `conferenceDataVersion=1` e o evento nasce sem link. */
export const comMeet = (corpo: Record<string, unknown>, ligacaoId: string): Record<string, unknown> => ({
  ...corpo,
  conferenceData: { createRequest: { requestId: `avz-${ligacaoId}`, conferenceSolutionKey: { type: "hangoutsMeet" } } },
});

export const hashLigacao = (l: LigacaoIA) => [l.inicio, l.fim, l.nome, l.empresa ?? "", l.telefone ?? "", l.faturamento ?? ""].join("|");

// ─── Sincronização (plano puro: o que criar, atualizar ou apagar no Google) ─────────────────────────────────────────
export type Passo<T> =
  | { acao: "criar"; item: T }
  | { acao: "atualizar"; item: T; googleId: string }
  | { acao: "apagar"; item: T; googleId: string }
  | { acao: "nada"; item: T };

export function planoSemanal(s: ReuniaoSemanal): Passo<ReuniaoSemanal> {
  const hash = hashSemanal(s);
  if (!s.ativo) return s.google_evento_id ? { acao: "apagar", item: s, googleId: s.google_evento_id } : { acao: "nada", item: s };
  if (!s.google_evento_id) return { acao: "criar", item: s };
  if (s.sincronizado_hash !== hash) return { acao: "atualizar", item: s, googleId: s.google_evento_id };
  return { acao: "nada", item: s };
}

export interface LigacaoGuardada { ligacao_id: string; google_evento_id: string | null; sincronizado_hash: string | null; cancelada: boolean; meet?: string | null }

/** Ligações: cria as novas, atualiza as remarcadas e apaga as canceladas. As que o Vendedor IA já pôs no Google ficam de fora. */
export function planoLigacoes(ligacoes: LigacaoIA[], guardadas: LigacaoGuardada[], agora: Date): Passo<LigacaoIA>[] {
  const g = new Map(guardadas.map((x) => [x.ligacao_id, x]));
  const out: Passo<LigacaoIA>[] = [];
  for (const l of ligacoes) {
    const ja = g.get(l.id);
    if (l.no_google) { out.push({ acao: "nada", item: l }); continue; }
    if (l.status === "CANCELLED") {
      out.push(ja?.google_evento_id && !ja.cancelada ? { acao: "apagar", item: l, googleId: ja.google_evento_id } : { acao: "nada", item: l });
      continue;
    }
    if (new Date(l.fim).getTime() < agora.getTime() - 86_400_000) { out.push({ acao: "nada", item: l }); continue; } // passado: não mexe
    if (!ja?.google_evento_id || ja.cancelada) out.push({ acao: "criar", item: l });
    else if (ja.sincronizado_hash !== hashLigacao(l) || (l.tipo === "consultoria" && ja.meet === null)) out.push({ acao: "atualizar", item: l, googleId: ja.google_evento_id });
    else out.push({ acao: "nada", item: l });
  }
  return out;
}

// ─── Livre/ocupado do dono (para os horários que a IA oferece) ──────────────────────────────────────────────────────
export interface Intervalo { inicio: string; fim: string } // ISO

type GOcup = { status?: string; transparency?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };

/** Ocupado a partir dos eventos do Google: ignora cancelados e os marcados como "Livre" (transparent). Dia inteiro ocupa o dia. */
export function ocupadosDeEventos(itens: GOcup[]): Intervalo[] {
  const out: Intervalo[] = [];
  for (const e of itens) {
    if (e.status === "cancelled" || e.transparency === "transparent") continue;
    if (e.start?.dateTime && e.end?.dateTime) out.push({ inicio: new Date(e.start.dateTime).toISOString(), fim: new Date(e.end.dateTime).toISOString() });
    else if (e.start?.date) {
      const fimDia = e.end?.date ?? e.start.date;
      out.push({ inicio: new Date(`${e.start.date}T00:00:00${OFFSET}`).toISOString(), fim: new Date(`${fimDia}T00:00:00${OFFSET}`).toISOString() });
    }
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/**
 * Junta as fontes da semana. Evento do Google que é cópia de uma reunião semanal/ligação sincronizada aparece uma vez só
 * (como item da fonte de origem, herdando o link do Meet e o "abrir no Google" da cópia).
 */
export function juntarFontes(google: (Evento & { donos?: string[] })[], semanais: ItemAgenda[], ligacoes: ItemAgenda[], idsSincronizados: Set<string>): ItemAgenda[] {
  const base = (id: string) => id.split("_")[0];
  const copias = new Map<string, Evento>();
  for (const e of google) if (idsSincronizados.has(base(e.id))) copias.set(`${base(e.id)}|${e.dia}`, e);
  const herdar = (i: ItemAgenda): ItemAgenda => {
    const c = i.google_id ? copias.get(`${i.google_id}|${i.dia}`) : undefined;
    return c ? { ...i, meet: i.meet ?? c.meet, link: i.link ?? c.link } : i;
  };
  const g: ItemAgenda[] = google.filter((e) => !idsSincronizados.has(base(e.id))).map((e) => ({ ...e, fonte: "google" as const }));
  return [...g, ...semanais.map(herdar), ...ligacoes.map(herdar)].sort((a, b) => a.dia.localeCompare(b.dia) || (a.inicio ?? "").localeCompare(b.inicio ?? ""));
}
