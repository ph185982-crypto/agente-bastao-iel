// Atividades que se repetem: a regra (guardada em plan_actions.repetir) e a conta da próxima data. Puro, sem banco.
// A próxima só nasce quando a atual é concluída: atrasou, não empilha.
import { isDateStr } from "../mapa/plan";

export type Repetir = { cada: "semana"; dias: number[]; intervalo: 1 | 2 } | { cada: "mes"; dia: number };
export const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const UTEIS = [1, 2, 3, 4, 5];

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const mais = (d: string, n: number) => iso(new Date(utc(d).getTime() + n * 86400_000));
export const diaDaSemana = (d: string) => utc(d).getUTCDay();

/** Limpa a regra que veio da tela ou do banco; qualquer coisa estranha vira null (não repete). */
export function lerRepetir(v: unknown): Repetir | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { cada?: unknown; dias?: unknown; intervalo?: unknown; dia?: unknown };
  if (o.cada === "mes") { const dia = Number(o.dia); return Number.isInteger(dia) && dia >= 1 && dia <= 31 ? { cada: "mes", dia } : null; }
  if (o.cada !== "semana" || !Array.isArray(o.dias)) return null;
  const dias = [...new Set(o.dias.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (!dias.length) return null;
  return { cada: "semana", dias, intervalo: Number(o.intervalo) === 2 ? 2 : 1 };
}

const diaNoMes = (ano: number, mes: number, dia: number) => iso(new Date(Date.UTC(ano, mes, Math.min(dia, new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate()))));

/** Primeira data da regra a partir de `hoje` (inclusive). */
export function primeiraData(r: Repetir, hoje: string): string {
  return proximaData(r, mais(hoje, -1), hoje, true);
}

/** Próxima data depois de `ultima` e nunca antes de `hoje`. A cada 2 semanas conta a partir da semana da última. */
export function proximaData(r: Repetir, ultima: string, hoje: string, primeira = false): string {
  const base = isDateStr(ultima) ? ultima : mais(hoje, -1);
  if (r.cada === "mes") {
    const b = utc(base);
    for (let i = 0; i < 1200; i++) {
      const d = diaNoMes(b.getUTCFullYear(), b.getUTCMonth() + i, r.dia);
      if (d > base && d >= hoje) return d;
    }
    return mais(hoje, 30);
  }
  const inicioSemana = (d: string) => mais(d, -((diaDaSemana(d) + 6) % 7)); // segunda
  const semanaBase = inicioSemana(base);
  for (let i = 1; i < 4000; i++) {
    const d = mais(base, i);
    if (d < hoje || !r.dias.includes(diaDaSemana(d))) continue;
    const semanas = Math.round((utc(inicioSemana(d)).getTime() - utc(semanaBase).getTime()) / (7 * 86400_000));
    if (primeira || r.intervalo === 1 || semanas % 2 === 0) return d;
  }
  return mais(hoje, 7);
}

/** "Toda segunda", "Dias úteis", "A cada 2 semanas, na sexta", "Todo dia 5". */
export function textoRepetir(r: Repetir | null | undefined): string {
  if (!r) return "Não repete";
  if (r.cada === "mes") return `Todo mês, dia ${r.dia}`;
  if (r.dias.length === 7) return "Todos os dias";
  if (r.intervalo === 1 && r.dias.length === 5 && UTEIS.every((d) => r.dias.includes(d))) return "Dias úteis";
  const nomes = r.dias.map((d) => DIAS_SEMANA[d]);
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0];
  return r.intervalo === 2 ? `A cada 2 semanas (${lista})` : `Toda semana (${lista})`;
}
