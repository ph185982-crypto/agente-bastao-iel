// Análise opcional com IA de um anúncio próprio (src/lib/ai). Só lê os números já sincronizados; sem ANTHROPIC_API_KEY a
// página continua com o diagnóstico por regras e diz que a IA não está configurada. Nada de dado pessoal vai para a IA:
// só números do anúncio, o texto do próprio anúncio e o resultado das regras.
import { z } from "zod";
import { getAiProvider } from "@/lib/ai/provider";
import { carregarPainel, lerEstadoSync, resolverPeriodoMarketing, type CartaoAnuncio } from "./painel";

export const analiseSchema = z.object({
  resumo: z.string().describe("2 a 3 frases, em português, sobre como o anúncio está indo e por quê."),
  acoes: z.array(z.string()).describe("Até 4 ações práticas, em ordem de prioridade, curtas e no imperativo."),
});
export type AnaliseIa = { ok: true; resumo: string; acoes: string[]; modelo: string } | { ok: false; mensagem: string };

const SISTEMA = `Você é o analista de tráfego pago da Avanteza (agência de marketplaces). Analise UM anúncio da Meta da própria Avanteza,
que leva para o WhatsApp onde uma IA (Vendedor IA) qualifica o lead e marca reunião. Use só os números dados; não invente.
Compare com a média/mediana da conta quando informada. Seja direto, em português do Brasil, sem jargão desnecessário.`;

export function contextoDoAnuncio(a: CartaoAnuncio, conta: { cplMedio: number | null; ctrMediano: number | null }, periodo: { de: string; ate: string }): string {
  const m = a.m;
  const linhas = [
    `Período: ${periodo.de} a ${periodo.ate}`,
    `Anúncio: ${a.nome} · Campanha: ${a.campanha} · Status: ${a.status ?? "?"}`,
    `Título: ${a.criativo.titulo ?? "—"} · CTA: ${a.criativo.cta ?? "—"} · Formato: ${a.criativo.video ? "vídeo" : "imagem"}`,
    `Texto: ${(a.criativo.texto ?? "—").slice(0, 600)}`,
    `Gasto R$ ${m.gasto} · Impressões ${m.impressoes} · Cliques no link ${m.cliquesLink} · CTR link ${m.ctrLink?.toFixed(2) ?? "—"}% · CPC R$ ${m.cpc ?? "—"} · CPM R$ ${m.cpm ?? "—"} · Frequência ${m.frequencia ?? "—"}`,
    `Conversas ${m.conversas} · CPL R$ ${m.cpl ?? "—"} · Hook rate ${m.hookRate?.toFixed(1) ?? "—"}% · Hold rate ${m.holdRate?.toFixed(1) ?? "—"}%`,
    `Funil (Vendedor IA): leads ${m.leads}, responderam ${m.responderam}, qualificados ${m.qualificados}, reuniões ${m.reunioes}, ganhos ${m.ganhos}, receita R$ ${m.receita}`,
    `Rankings Meta: qualidade ${a.rankings.qualidade ?? "?"}, engajamento ${a.rankings.engajamento ?? "?"}, conversão ${a.rankings.conversao ?? "?"}`,
    `Conta: CPL médio R$ ${conta.cplMedio ?? "—"} · CTR link mediano ${conta.ctrMediano?.toFixed(2) ?? "—"}%`,
    `Diagnóstico por regras: ${a.achados.map((x) => `[${x.nivel}] ${x.titulo}: ${x.detalhe}`).join(" | ") || "nenhum alerta"}`,
    `Série diária (dia: gasto/conversas/CTR link): ${a.serie.filter((s) => s.impressoes > 0).slice(-14).map((s) => `${s.dia.slice(5)}: ${s.gasto}/${s.conversas}/${s.ctrLink?.toFixed(2) ?? "—"}`).join("; ")}`,
  ];
  return linhas.join("\n");
}

export async function analisarComIa(adId: string, de: string, ate: string): Promise<AnaliseIa> {
  const ia = getAiProvider();
  if (!ia.enabled()) return { ok: false, mensagem: "IA não configurada (ANTHROPIC_API_KEY). O diagnóstico por regras acima continua valendo." };
  const periodo = resolverPeriodoMarketing({ de, ate });
  const painel = await carregarPainel(periodo, await lerEstadoSync());
  const a = painel.anuncios.find((x) => x.id === adId);
  if (!a) return { ok: false, mensagem: "Anúncio sem números neste período." };
  const gastos = painel.anuncios.map((x) => x.m);
  const tot = gastos.reduce((s, x) => ({ g: s.g + x.gasto, c: s.c + x.conversas }), { g: 0, c: 0 });
  const ctrs = gastos.filter((x) => x.impressoes >= 1000 && x.ctrLink != null).map((x) => x.ctrLink as number).sort((p, q) => p - q);
  const conta = { cplMedio: tot.c ? Math.round((tot.g / tot.c) * 100) / 100 : null, ctrMediano: ctrs.length ? ctrs[Math.floor(ctrs.length / 2)] : null };
  try {
    const r = await ia.extract(SISTEMA, contextoDoAnuncio(a, conta, periodo.atual), analiseSchema);
    return { ok: true, resumo: r.output.resumo, acoes: r.output.acoes.slice(0, 4), modelo: r.model };
  } catch (e) {
    return { ok: false, mensagem: e instanceof Error ? e.message.slice(0, 200) : "Falha na IA." };
  }
}
