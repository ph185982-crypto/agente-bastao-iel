// Trava de consumo do banco. O plano grátis do Neon dá 100 CU-horas por mês; no tamanho mínimo (0,25 CU) são 400 horas
// ligado. Passou disso, o banco é SUSPENSO até o mês virar (aconteceu em 23/12/2026). O banco dorme sozinho depois de
// 5 min sem consulta, então o que gasta é acordá-lo muitas vezes.
//   - medirConsumo(): soma no mês o tempo ligado (chamada no fim das rotinas e na abertura das telas da equipe);
//   - a partir de AVISO avisa o administrador; a partir de ECONOMIA as rotinas entram em modo econômico (decidirRotina).
// É uma ESTIMATIVA: conta o tamanho mínimo e não vê o que acontece entre duas medições se o banco dormir e acordar.
import { rawQuery } from "@/lib/db/client";
import { lerComCache, limparCache } from "@/lib/cache-dados";
import { notificar } from "@/lib/notificacoes";

export const HORAS_DO_PLANO = 400;
export const AVISO = 0.6;
export const ECONOMIA = 0.75;
/** O banco só dorme 5 min depois da última consulta: a sessão anterior deixou esse rastro. */
const RASTRO_MIN = 5;

export type Nivel = "normal" | "aviso" | "economia";
export const nivelDe = (minutos: number): Nivel => {
  const f = minutos / 60 / HORAS_DO_PLANO;
  return f >= ECONOMIA ? "economia" : f >= AVISO ? "aviso" : "normal";
};

/** Uma vez por dia e baratas: rodam sempre. */
const DIARIAS = new Set(["ai-daily", "channels", "entregas", "relatorios", "lembretes", "daily"]);
/** No modo econômico continuam, só em três horários (7h, 13h e 19h de Brasília). */
const ESSENCIAIS = new Set(["tick", "collect", "alerts", "emails"]);
const HORAS_ECONOMIA_UTC = new Set([10, 16, 22]);

/** true = roda agora. No modo econômico, marketing, agenda, anúncios e blog ficam só pelo botão das telas. */
export function decidirRotina(job: string, nivel: Nivel, agora = new Date()): boolean {
  if (nivel !== "economia" || DIARIAS.has(job)) return true;
  return ESSENCIAIS.has(job) && HORAS_ECONOMIA_UTC.has(agora.getUTCHours());
}

const mesUtc = (d: Date) => `${d.toISOString().slice(0, 7)}-01`;

export async function consumoDoMes(agora = new Date()): Promise<{ minutos: number; nivel: Nivel }> {
  const [r] = await rawQuery<{ minutos: number }>("select minutos from avanteza.consumo_banco where mes = $1::date", [mesUtc(agora)]);
  const minutos = Number(r?.minutos ?? 0);
  return { minutos, nivel: nivelDe(minutos) };
}

/** Nível guardado em cache por 6 h, para a rotina pulada não precisar acordar o banco só para saber que deve pular. */
export async function nivelAtual(agora = new Date()): Promise<Nivel> {
  try {
    return await lerComCache(["consumo-nivel", mesUtc(agora)], "consumo", 6 * 60 * 60, async () => (await consumoDoMes(agora)).nivel);
  } catch {
    return "normal"; // sem a tabela ou sem banco: a trava nunca é o motivo de uma rotina parar
  }
}

/** Soma o tempo ligado desde a última medição. Nunca lança erro. */
export async function medirConsumo(agora = new Date()): Promise<{ minutos: number; nivel: Nivel } | null> {
  try {
    // Uma instrução só: a linha do mês fica travada, então duas medições juntas não contam o mesmo tempo duas vezes.
    const [r] = await rawQuery<{ minutos: number }>(
      `insert into avanteza.consumo_banco as c (mes, minutos, ligado_desde, medido_em) values ($1::date, 0, pg_postmaster_start_time(), clock_timestamp())
       on conflict (mes) do update set
         minutos = c.minutos + greatest(0, extract(epoch from clock_timestamp() - greatest(c.medido_em, pg_postmaster_start_time())) / 60)
                 + case when c.ligado_desde = pg_postmaster_start_time() then 0 else ${RASTRO_MIN} end,
         ligado_desde = pg_postmaster_start_time(), medido_em = clock_timestamp()
       returning minutos`,
      [mesUtc(agora)],
    );
    const minutos = Number(r.minutos), nivel = nivelDe(minutos);
    if (nivel !== "normal") {
      const h = Math.round(minutos / 60);
      await notificar({
        tipo: "consumo_banco", para: "admin", link: "/configuracoes", dedupKey: `consumo-banco:${mesUtc(agora)}:${nivel}`,
        titulo: nivel === "economia" ? "Banco em modo econômico" : "Banco perto do limite do mês",
        corpo: nivel === "economia"
          ? `Cerca de ${h} de ${HORAS_DO_PLANO} horas usadas. Até o mês virar, as rotinas rodam às 7h, 13h e 19h; marketing, agenda e anúncios só pelo botão de atualizar.`
          : `Cerca de ${h} de ${HORAS_DO_PLANO} horas usadas. Em ${Math.round(HORAS_DO_PLANO * ECONOMIA)} horas a Central entra em modo econômico sozinha.`,
      });
    }
    // As rotinas decidem pelo nível guardado: se ficou velho, a próxima já lê o novo.
    if ((await nivelAtual(agora)) !== nivel) limparCache("consumo");
    return { minutos, nivel };
  } catch {
    return null;
  }
}
