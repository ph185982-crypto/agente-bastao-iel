// Gasto da própria Avanteza no Meta por anúncio (para o "custo por consultoria" do funil do Vendedor IA).
// Puro: valida o período e soma as linhas diárias de avanteza.mkt_anuncio_dia. A rota /api/marketing/gasto só lê o banco.

export const MAX_DIAS_GASTO = 366;

/** Uma linha diária (mkt_anuncio_dia) com o nome/campanha do cadastro do anúncio (mkt_anuncio), quando houver. */
export interface LinhaGastoDb {
  ad_id: string;
  dia: string; // YYYY-MM-DD
  gasto: number | string | null;
  ad_name: string | null;
  campaign_name: string | null;
  anuncio_nome: string | null;
  anuncio_campanha: string | null;
}

export interface GastoAnuncio { ad_id: string; nome: string | null; campanha: string | null; gasto: number }
export interface RespostaGasto { de: string; ate: string; total: number; anuncios: GastoAnuncio[]; atualizadoEm: string | null }

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const diaUtc = (s: string): number | null => {
  if (!DATA.test(s)) return null;
  const [a, m, d] = s.split("-").map(Number);
  const t = Date.UTC(a, m - 1, d);
  return new Date(t).toISOString().slice(0, 10) === s ? t : null; // recusa 2026-02-30, 2026-13-01…
};

/** de/ate em YYYY-MM-DD, datas reais, de <= ate, no máximo 366 dias (contando os dois). */
export function validarPeriodoGasto(de: string | null, ate: string | null): { ok: true; de: string; ate: string } | { ok: false; erro: string } {
  if (!de || !ate) return { ok: false, erro: "Informe de e ate no formato AAAA-MM-DD." };
  const a = diaUtc(de), b = diaUtc(ate);
  if (a === null || b === null) return { ok: false, erro: "Data inválida: use AAAA-MM-DD com uma data que existe." };
  if (a > b) return { ok: false, erro: "A data inicial (de) precisa ser igual ou anterior à final (ate)." };
  if ((b - a) / 86_400_000 + 1 > MAX_DIAS_GASTO) return { ok: false, erro: `Período longo demais: no máximo ${MAX_DIAS_GASTO} dias.` };
  return { ok: true, de, ate };
}

const centavos = (v: number | string | null) => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const texto = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Soma o gasto por ad_id (só linhas dentro de [de, ate]), em centavos para não acumular erro de ponto flutuante.
 * Nome/campanha: o do cadastro (mkt_anuncio) e, sem ele, o da linha diária mais recente. Ordem: maior gasto primeiro.
 */
export function montarGasto(de: string, ate: string, linhas: LinhaGastoDb[], atualizadoEm: string | null): RespostaGasto {
  const por = new Map<string, { cent: number; dia: string; nome: string | null; campanha: string | null; cadNome: string | null; cadCamp: string | null }>();
  for (const l of linhas) {
    if (!l.ad_id || l.dia < de || l.dia > ate) continue;
    const atual = por.get(l.ad_id) ?? { cent: 0, dia: "", nome: null, campanha: null, cadNome: null, cadCamp: null };
    atual.cent += centavos(l.gasto);
    atual.cadNome ??= texto(l.anuncio_nome);
    atual.cadCamp ??= texto(l.anuncio_campanha);
    if (l.dia >= atual.dia) {
      atual.dia = l.dia;
      atual.nome = texto(l.ad_name) ?? atual.nome;
      atual.campanha = texto(l.campaign_name) ?? atual.campanha;
    }
    por.set(l.ad_id, atual);
  }
  const anuncios = [...por].map(([ad_id, a]) => ({ ad_id, nome: a.cadNome ?? a.nome, campanha: a.cadCamp ?? a.campanha, cent: a.cent }))
    .sort((x, y) => y.cent - x.cent || x.ad_id.localeCompare(y.ad_id));
  const total = anuncios.reduce((s, a) => s + a.cent, 0);
  return {
    de, ate, total: total / 100,
    anuncios: anuncios.map(({ cent, ...a }) => ({ ...a, gasto: cent / 100 })),
    atualizadoEm: atualizadoEm ? new Date(atualizadoEm).toISOString() : null,
  };
}
