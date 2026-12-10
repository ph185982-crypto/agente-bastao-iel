// Gasto da própria Avanteza no Meta por anúncio, para o Vendedor IA calcular o "custo por consultoria" no funil. Só leitura.
// GET /api/marketing/gasto?de=AAAA-MM-DD&ate=AAAA-MM-DD   Authorization: Bearer <AVANTEZA_CAPTURE_KEY> (503 sem a variável,
// 401 errada). Período inclusivo, datas reais, de <= ate, no máximo 366 dias (senão 400).
// Resposta: { de, ate, total, anuncios: [{ ad_id, nome, campanha, gasto }], atualizadoEm } — gasto somado por anúncio no
// período (centavos arredondados), maior gasto primeiro; total = soma; atualizadoEm = última sincronização leve (ISO ou null).
// Fonte: avanteza.mkt_anuncio_dia (+ nome do cadastro em mkt_anuncio) e mkt_sync.ultimo_leve.
import { autorizarServico, jsonResp } from "@/lib/servico";
import { rawQuery } from "@/lib/db/client";
import { montarGasto, validarPeriodoGasto, type LinhaGastoDb } from "@/lib/marketing/gasto";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const negado = autorizarServico(req, "AVANTEZA_CAPTURE_KEY");
  if (negado) return negado;
  const q = new URL(req.url).searchParams;
  const p = validarPeriodoGasto(q.get("de"), q.get("ate"));
  if (!p.ok) return jsonResp({ error: p.erro }, 400);
  const [linhas, sync] = await Promise.all([
    rawQuery<LinhaGastoDb>(
      "select d.ad_id, to_char(d.dia, 'YYYY-MM-DD') dia, d.gasto, d.ad_name, d.campaign_name, a.ad_name anuncio_nome, a.campaign_name anuncio_campanha from avanteza.mkt_anuncio_dia d left join avanteza.mkt_anuncio a on a.ad_id = d.ad_id where d.dia between $1 and $2",
      [p.de, p.ate],
    ),
    rawQuery<{ ultimo_leve: string | null }>("select ultimo_leve from avanteza.mkt_sync where id"),
  ]);
  return jsonResp(montarGasto(p.de, p.ate, linhas, sync[0]?.ultimo_leve ?? null));
}
