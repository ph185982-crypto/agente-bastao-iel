// O período que a Agenda mostra (7 dias, 14 dias ou o mês), os horários livres de cada dia e a conta de mover um item.
// Parte pura: sem banco nem rede. As semanas começam na segunda.
import { diasEntre, isData, minutosEntre, segundaDa, somarDias, somarMinutos } from "./google-base";
import type { ItemAgenda } from "./integrada-base";

export const VISTAS = [{ id: "7", rotulo: "7 dias" }, { id: "14", rotulo: "14 dias" }, { id: "mes", rotulo: "Mês" }] as const;
export type Vista = (typeof VISTAS)[number]["id"];
export const DIAS_CURTOS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"] as const;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** 0 = segunda … 6 = domingo. */
export const diaIndice = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7;
export const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export interface Periodo { vista: Vista; dias: string[]; antes: string; depois: string; titulo: string; /** AAAA-MM, só no mês */ mes: string | null }

export function periodoDaAgenda(ver: unknown, dia: unknown, hoje: string): Periodo {
  const vista = VISTAS.find((v) => v.id === ver)?.id ?? "7";
  const ref = isData(dia) ? dia : hoje;
  if (vista === "mes") {
    const [ano, m] = [Number(ref.slice(0, 4)), Number(ref.slice(5, 7))];
    const primeiro = (n: number) => new Date(Date.UTC(ano, m - 1 + n, 1, 12)).toISOString().slice(0, 10);
    const inicio = segundaDa(primeiro(0)), fim = somarDias(segundaDa(somarDias(primeiro(1), -1)), 6);
    const nome = MESES[m - 1];
    return { vista, dias: lista(inicio, diasEntre(inicio, fim) + 1), antes: primeiro(-1), depois: primeiro(1), titulo: `${nome[0].toUpperCase()}${nome.slice(1)} de ${ano}`, mes: ref.slice(0, 7) };
  }
  const n = Number(vista), inicio = segundaDa(ref), dias = lista(inicio, n), fim = dias[n - 1];
  const curto = (d: string) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1].slice(0, 3)}`;
  return { vista, dias, antes: somarDias(inicio, -n), depois: somarDias(inicio, n), titulo: `${curto(inicio)} a ${curto(fim)}`, mes: null };
}
const lista = (inicio: string, n: number) => Array.from({ length: n }, (_, i) => somarDias(inicio, i));

// ─── Horários livres ────────────────────────────────────────────────────────────────────────────────────────────────
/** Os mesmos horários em que a IA oferece consultoria: 9 h às 12 h e 13 h às 18 h, de segunda a sexta. */
export const EXPEDIENTE = [["09:00", "12:00"], ["13:00", "18:00"]] as const;
const MINIMO = 30;
export interface Livre { inicio: string; fim: string }
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const hora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Está neste dia (o item pode passar de um dia). */
export const noDia = (e: Pick<ItemAgenda, "dia" | "ate">, d: string) => e.dia <= d && d <= (e.ate ?? e.dia);

/** O pedaço do dia que o item ocupa, em minutos. Dia inteiro ocupa tudo; o que o Google marca como "Livre" não ocupa. */
function ocupa(e: ItemAgenda, d: string): [number, number] | null {
  if (e.livre || !noDia(e, d)) return null;
  if (!e.inicio) return [0, 1440];
  const passa = e.ate !== undefined && e.ate > e.dia;
  const de = d === e.dia ? min(e.inicio) : 0;
  if (passa && d !== e.ate) return [de, 1440];
  if (!e.fim) return [de, 1440];
  const ate = min(e.fim);
  return [de, ate <= de ? 1440 : ate]; // terminar à meia-noite
}

export function livresDoDia(itens: ItemAgenda[], d: string, hoje: string, agora: string): Livre[] {
  if (d < hoje || diaIndice(d) > 4) return [];
  const desde = d === hoje ? Math.ceil(min(agora) / 30) * 30 : 0;
  const ocupados = itens.map((e) => ocupa(e, d)).filter((x): x is [number, number] => x !== null).sort((a, b) => a[0] - b[0]);
  const out: Livre[] = [];
  for (const [i, f] of EXPEDIENTE) {
    let p = Math.max(min(i), desde);
    const fim = min(f);
    for (const [a, b] of [...ocupados, [fim, fim]]) {
      const ate = Math.min(a, fim);
      if (ate - p >= MINIMO) out.push({ inicio: hora(p), fim: hora(ate) });
      p = Math.max(p, b);
    }
  }
  return out;
}
export const minutosLivres = (l: Livre[]) => l.reduce((t, x) => t + min(x.fim) - min(x.inicio), 0);
/** "5 h", "1h30" ou "45 min". */
export const rotuloMinutos = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m / 60} h`);

// ─── Mover ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Mudanca { /** quantos dias anda */ dias: number; dia: string; inicio: string | null; fim: string | null; ate?: string; duracao: number }

/** Solta em `paraDia` o item que estava aparecendo em `deDia`: anda os mesmos dias; com `novaHora`, muda também o começo. */
export function mudancaAoMover(e: ItemAgenda, deDia: string, paraDia: string, novaHora?: string): Mudanca | null {
  const n = diasEntre(deDia, paraDia);
  const dia = somarDias(e.dia, n);
  const ultimo = e.ate ?? e.dia;
  if (!e.inicio) return n === 0 ? null : { dias: n, dia, inicio: null, fim: null, ...(e.ate && { ate: somarDias(e.ate, n) }), duracao: 0 };
  const bruto = e.fim ? minutosEntre(e.dia, e.inicio, ultimo, e.fim) : 45;
  const duracao = bruto > 0 ? bruto : bruto + 1440;
  const inicio = novaHora ?? e.inicio;
  if (n === 0 && inicio === e.inicio) return null;
  const fim = somarMinutos(dia, inicio, duracao);
  return { dias: n, dia, inicio, fim: fim.hora, ...(fim.data > dia && fim.hora !== "00:00" && { ate: fim.data }), duracao };
}

/** O que já está marcado no novo horário (o próprio item não conta). */
export function conflitoAoMover(itens: ItemAgenda[], id: string, m: Mudanca): ItemAgenda | null {
  if (!m.inicio) return null;
  const a = min(m.inicio), b = m.ate ? 1440 : min(m.fim!) || 1440;
  return itens.find((e) => { if (e.id === id || !e.inicio) return false; const o = ocupa(e, m.dia); return o !== null && o[0] < b && a < o[1]; }) ?? null;
}
