// Campo <input type="datetime-local"> das telas do Marketing: a pessoa escolhe a hora no relógio de São Paulo, seja
// qual for o fuso do navegador ou do servidor. Aqui o texto "2026-12-15T09:30" vira o instante certo, e o instante
// volta a ser texto para preencher o campo. O deslocamento vem do Intl (vale mesmo se o horário de verão voltar).
const TZ = "America/Sao_Paulo";

function partesSp(d: Date): { a: number; m: number; d: number; h: number; min: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { a: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute) };
}

/** Quanto o relógio de São Paulo está à frente do UTC naquele instante, em ms (negativo: −3 h hoje). */
function deslocamentoSp(d: Date): number {
  const p = partesSp(d);
  return Date.UTC(p.a, p.m - 1, p.d, p.h, p.min) - Math.floor(d.getTime() / 60_000) * 60_000;
}

/** "AAAA-MM-DDTHH:MM" no relógio de São Paulo → Date. Texto fora do formato ou data que não existe → null. */
export function horaSpParaDate(valor: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(valor ?? "").trim());
  if (!m) return null;
  const [a, mes, dia, h, min] = m.slice(1).map(Number);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || h > 23 || min > 59) return null;
  const comoUtc = Date.UTC(a, mes - 1, dia, h, min);
  if (new Date(comoUtc).getUTCDate() !== dia) return null; // 31/02 e parecidos
  // Duas passadas: a primeira acha o deslocamento perto do instante; a segunda corrige na virada de horário.
  let t = comoUtc - deslocamentoSp(new Date(comoUtc));
  t = comoUtc - deslocamentoSp(new Date(t));
  return new Date(t);
}

/** Date → "AAAA-MM-DDTHH:MM" no relógio de São Paulo (valor do campo datetime-local). */
export function dateParaHoraSp(d: Date): string {
  const p = partesSp(d);
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.a}-${z(p.m)}-${z(p.d)}T${z(p.h)}:${z(p.min)}`;
}
