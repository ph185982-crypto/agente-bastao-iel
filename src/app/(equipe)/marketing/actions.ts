"use server";
// Ações do Marketing próprio: atualizar agora (sincronização completa), salvar a configuração das campanhas próprias
// (só administrador, vai para a auditoria) e a análise opcional com IA de um anúncio.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { rawQuery } from "@/lib/db/client";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { sincronizarMarketing, type ResultadoSync } from "@/lib/marketing/sync";
import { CONTA_PADRAO, limparLista, normalizarConta } from "@/lib/marketing/proprio";
import { lerEstadoSync } from "@/lib/marketing/painel";
import { analisarComIa, type AnaliseIa } from "@/lib/marketing/ia";

/** Intervalo mínimo entre dois "Atualizar agora" (o Windsor guarda a Meta em cache por ~15 min; isto evita cliques em série). */
const MIN_ENTRE_ATUALIZACOES_MS = 60_000;

export async function atualizarAgora(): Promise<{ ok: boolean; mensagem: string }> {
  const sess = await requireUser();
  if (!podeVerDashboards(sess)) return { ok: false, mensagem: "Sem acesso ao Marketing." };
  const est = await lerEstadoSync().catch(() => null);
  if (!est) return { ok: false, mensagem: "As tabelas do Marketing ainda não existem neste banco (falta aplicar db/schema.sql)." };
  if (est.rodando) return { ok: true, mensagem: "Já está atualizando; os números aparecem em instantes." };
  if (est.ultimoLeve && Date.now() - Date.parse(est.ultimoLeve) < MIN_ENTRE_ATUALIZACOES_MS) return { ok: true, mensagem: "Atualizado há menos de 1 minuto." };
  let r: ResultadoSync;
  try { r = await sincronizarMarketing("completo"); } catch { return { ok: false, mensagem: "Falha inesperada ao atualizar." }; }
  revalidatePath("/marketing");
  if (r.pulado) return { ok: true, mensagem: "Já está atualizando; os números aparecem em instantes." };
  if (!r.ok) return { ok: false, mensagem: r.erro ?? "Não foi possível ler a Meta agora." };
  return { ok: true, mensagem: `Atualizado: ${r.linhas ?? 0} linha(s) diárias, ${r.anuncios ?? 0} criativo(s)${r.funil != null ? `, funil com ${r.funil} linha(s)` : ""}.` };
}

export async function salvarConfig(fd: FormData): Promise<void> {
  const sess = await requireUser();
  if (sess.role !== "admin") return;
  const conta = normalizarConta(fd.get("conta")) || CONTA_PADRAO;
  if (!/^\d{5,25}$/.test(conta)) return;
  const incluir = limparLista(String(fd.get("incluir") ?? ""));
  const excluir = limparLista(String(fd.get("excluir") ?? ""));
  await rawQuery("update avanteza.mkt_config set ad_account_id = $1, incluir = $2, excluir = $3, atualizado_por = $4, atualizado_em = now() where id", [conta, incluir, excluir, sess.email]);
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ('marketing_config', $1, $2)", [sess.email, JSON.stringify({ conta, incluir, excluir })]);
  // Reaplica o filtro nos 90 dias (o que deixou de ser nosso sai das tabelas).
  await sincronizarMarketing("completo").catch(() => null);
  revalidatePath("/marketing");
}

const entradaIa = z.object({ adId: z.string().regex(/^\d{5,30}$/), de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export async function analisarAnuncioIa(adId: string, de: string, ate: string): Promise<AnaliseIa> {
  const sess = await requireUser();
  if (!podeVerDashboards(sess)) return { ok: false, mensagem: "Sem acesso ao Marketing." };
  const v = entradaIa.safeParse({ adId, de, ate });
  if (!v.success) return { ok: false, mensagem: "Anúncio ou período inválido." };
  return analisarComIa(v.data.adId, v.data.de, v.data.ate);
}
