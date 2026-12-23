// Estados que as APIs devolvem (Meta Ads, Mercado Livre, Shopee, TikTok Shop, contas e rotinas) em português (etapa 7).
// A tela nunca mostra "under_review" ou "PAUSED": usa rotuloEstado() para o texto e tomEstado() para a cor da etiqueta.
// Estado desconhecido vira texto legível ("novo_estado" → "Novo estado") em vez do código cru.

export type TomEstado = "ok" | "atencao" | "perigo" | "neutro";

const ESTADOS: Record<string, [string, TomEstado]> = {
  // ── genéricos / Mercado Livre (anúncios, campanhas de Product Ads, contas) ──
  active: ["Ativo", "ok"],
  paused: ["Pausado", "neutro"],
  closed: ["Encerrado", "neutro"],
  inactive: ["Inativo", "neutro"],
  under_review: ["Em revisão", "atencao"],
  not_yet_active: ["Ainda não ativo", "neutro"],
  payment_required: ["Aguardando pagamento", "atencao"],
  waiting_for_patch: ["Aguardando correção", "atencao"],
  out_of_stock: ["Sem estoque", "atencao"],
  deleted: ["Excluído", "neutro"],
  forbidden: ["Bloqueado", "perigo"],
  freezed: ["Congelado", "perigo"],
  frozen: ["Congelado", "perigo"],
  suspended: ["Suspenso", "perigo"],
  banned: ["Banido", "perigo"],
  held: ["Retido", "atencao"],
  picture_download_pending: ["Fotos em processamento", "atencao"],
  moderation_penalty: ["Penalizado pela moderação", "perigo"],
  warning: ["Com alerta", "atencao"],
  pending_documentation: ["Aguardando documentos", "atencao"],
  idle: ["Parado", "neutro"],
  hold: ["Retido", "atencao"],
  disabled: ["Desconectado", "perigo"],
  enabled: ["Ativo", "ok"],
  error: ["Com erro", "perigo"],
  ok: ["Funcionando", "ok"],
  pending: ["Pendente", "atencao"],
  running: ["Em andamento", "atencao"],
  done: ["Concluído", "ok"],
  failed: ["Falhou", "perigo"],
  skipped: ["Pulado", "neutro"],
  draft: ["Rascunho", "neutro"],
  archived: ["Arquivado", "neutro"],
  expired: ["Expirado", "neutro"],
  // ── Meta Ads (effective_status) ──
  in_process: ["Em processamento", "atencao"],
  with_issues: ["Com problemas", "perigo"],
  campaign_paused: ["Campanha pausada", "neutro"],
  adset_paused: ["Conjunto pausado", "neutro"],
  disapproved: ["Reprovado", "perigo"],
  pending_review: ["Em revisão", "atencao"],
  preapproved: ["Pré-aprovado", "atencao"],
  pending_billing_info: ["Aguardando dados de pagamento", "atencao"],
  // ── Shopee ──
  normal: ["Ativo", "ok"],
  unlist: ["Oculto", "neutro"],
  reviewing: ["Em revisão", "atencao"],
  seller_delete: ["Excluído pelo vendedor", "neutro"],
  shopee_delete: ["Excluído pela Shopee", "perigo"],
  // ── TikTok Shop ──
  activate: ["Ativo", "ok"],
  live: ["Ativo", "ok"],
  seller_deactivated: ["Desativado pelo vendedor", "neutro"],
  platform_deactivated: ["Desativado pela plataforma", "perigo"],
  freeze: ["Congelado", "perigo"],
  // ── português já gravado em tabelas internas ──
  ativo: ["Ativo", "ok"],
  ativa: ["Ativa", "ok"],
  pausado: ["Pausado", "neutro"],
  encerrado: ["Encerrado", "neutro"],
  cancelado: ["Cancelado", "neutro"],
};

const chave = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");

/** Texto legível de qualquer código: "novo_estado" → "Novo estado". */
export function humanizar(codigo: string): string {
  const t = codigo.trim().replace(/[_-]+/g, " ").toLowerCase();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

export function rotuloEstado(s: string | null | undefined): string {
  if (!s) return "—";
  return ESTADOS[chave(s)]?.[0] ?? humanizar(s);
}

export function tomEstado(s: string | null | undefined): TomEstado {
  if (!s) return "neutro";
  return ESTADOS[chave(s)]?.[1] ?? "neutro";
}

/** Classe da etiqueta (.pill) para o tom. */
export function pillEstado(s: string | null | undefined): string {
  const t = tomEstado(s);
  return t === "ok" ? "pill-ok" : t === "perigo" ? "pill-danger" : t === "atencao" ? "pill-warn" : "pill-outline";
}

/** Vários sub-estados (ex.: Mercado Livre) numa frase: "Aguardando correção, Sem estoque". */
export const rotulosEstados = (xs: readonly string[] | null | undefined) => (xs ?? []).map(rotuloEstado).join(", ");

/** Todas as chaves conhecidas (para o teste conferir que nenhum estado da API fica sem tradução). */
export const ESTADOS_CONHECIDOS = Object.keys(ESTADOS);
