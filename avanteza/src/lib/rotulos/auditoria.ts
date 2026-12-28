// Nomes legíveis dos eventos da auditoria (etapa 7). A tela nunca mostra "sso_login" ou "motor_playbooks_aplicados":
// usa rotuloEvento(). Evento novo sem nome cadastrado vira texto legível ("novo_evento" → "Novo evento").
import { humanizar } from "./estados";

const EVENTOS: Record<string, string> = {
  // ── acesso ──
  sso_login: "Login",
  password_changed: "Senha alterada",
  senha_temporaria_gerada: "Senha temporária gerada",
  imagem_salva: "Foto ou logo trocada",
  imagem_removida: "Foto ou logo removida",
  apresentacao_trocada: "Apresentação da reunião comercial trocada",
  mcp_conector_autorizado: "Conector do Claude autorizado",
  notificacao_segredo_revelado: "Senha do cliente exibida",
  marketing_config: "Campanhas próprias do Marketing alteradas",
  // ── blog e e-mails (Marketing) ──
  blog_post_publicado: "Blog: post publicado",
  blog_post_fora_do_ar: "Blog: post tirado do ar",
  blog_config: "Blog: configuração alterada",
  blog_fontes: "Blog: fontes de notícia alteradas",
  email_campanha_agendada: "E-mails: campanha agendada",
  email_campanha_cancelada: "E-mails: campanha cancelada",
  email_campanha_teste: "E-mails: teste de campanha enviado",
  email_importar_inscritos: "E-mails: inscritos importados",
  email_inscrito_removido: "E-mails: pessoa tirada da lista",
  // ── executor de marketplaces ──
  proposed: "Ação proposta",
  approved: "Ação aprovada",
  rejected: "Ação rejeitada",
  executed: "Ação executada",
  simulated: "Ação simulada",
  failed: "Ação falhou",
  blocked: "Ação bloqueada",
  settings_changed: "Ajustes alterados",
  policy_changed: "Regras de automação alteradas",
  global_pause_on: "Pausa geral ligada",
  global_pause_off: "Pausa geral desligada",
  account_connected: "Conta de marketplace conectada",
  account_disconnected: "Conta de marketplace desconectada",
  // ── clientes, acesso do cliente e Portal ──
  client_updated: "Dados do cliente alterados",
  client_user_created: "Acesso do cliente criado",
  client_user_enabled: "Acesso do cliente reativado",
  client_user_password_reset: "Nova senha do cliente gerada",
  client_user_company_link: "Empresa ligada ao acesso do cliente",
  client_welcome_email: "E-mail de boas-vindas enviado",
  client_file_added: "Arquivo adicionado",
  client_file_deleted: "Arquivo removido",
  cliente_preferencias_mapa: "Preferências do Portal alteradas",
  mapa_pendencia_resolvida: "Cliente resolveu uma pendência",
  mapa_aprovacao_aprovada: "Cliente aprovou uma peça",
  mapa_aprovacao_ajuste: "Cliente pediu ajuste em uma peça",
  aprovacao_aprovada: "Peça aprovada",
  aprovacao_ajuste: "Ajuste pedido em uma peça",
  aprovacao_criada: "Peça enviada para aprovação",
  aprovacao_nova_versao: "Nova versão da peça enviada",
  aprovacao_cancelada: "Aprovação cancelada",
  lembrete_cliente: "Lembrete enviado ao cliente",
  // ── plano e reuniões ──
  plan_generated: "Plano gerado",
  plan_phase_updated: "Fase do plano alterada",
  plan_action_created: "Tarefa do plano criada",
  plan_action_updated: "Tarefa do plano alterada",
  plan_action_deleted: "Tarefa do plano removida",
  meeting_ingested: "Reunião registrada",
  meeting_filled: "Resumo da reunião preenchido",
  meeting_deleted: "Reunião removida",
  // ── quadro de atividades e acessos (Operações) ──
  agenda_conectada: "Google Agenda conectado",
  email_conectado: "Gmail conectado (E-mail)",
  email_desconectado: "Gmail desconectado (E-mail)",
  email_enviado: "E-mail enviado pela Central",
  agenda_desconectada: "Google Agenda desconectado",
  reuniao_criada: "Reunião criada no Google Agenda",
  reuniao_cancelada: "Reunião cancelada no Google Agenda",
  reuniao_editada: "Reunião alterada no Google Agenda",
  reuniao_semanal_pulada: "Reunião semanal excluída só em uma semana",
  consultoria_editada: "Consultoria alterada na Agenda",
  consultoria_excluida: "Consultoria excluída na Agenda",
  reuniao_semanal_salva: "Reunião semanal do cliente salva",
  reuniao_semanal_google_criada: "Reunião semanal criada no Google Agenda",
  reuniao_semanal_google_cancelada: "Reunião semanal cancelada no Google Agenda",
  agenda_sincronizada: "Agenda sincronizada com o Google",
  consultoria_marcada: "Consultoria gratuita marcada pela IA no Google",
  consultoria_convite: "Convite da consultoria enviado ao lead",
  quadro_criada: "Atividade criada no quadro",
  quadro_editada: "Atividade alterada no quadro",
  quadro_movida: "Atividade movida de coluna",
  quadro_checklist: "Item do checklist marcado",
  quadro_arquivada: "Atividade arquivada",
  cliente_cor: "Cor da empresa no quadro alterada",
  cliente_cancelado: "Cadastro do cliente cancelado",
  cliente_reativado: "Cadastro do cliente reativado",
  metodo_gravacao_criada: "Reunião gravada adicionada na Metodologia",
  metodo_gravacao_alterada: "Reunião gravada alterada na Metodologia",
  metodo_gravacao_tirada: "Reunião gravada tirada da Metodologia",
  acesso_criado: "Acesso cadastrado",
  acesso_editado: "Acesso alterado",
  acesso_removido: "Acesso removido",
  acesso_senha_vista: "Senha de acesso vista",
  // ── rotinas de entrega (motor) e combinados ──
  motor_playbooks_aplicados: "Rotina aplicada",
  motor_editada: "Tarefa alterada",
  motor_concluir: "Tarefa concluída",
  motor_reabrir: "Tarefa reaberta",
  motor_iniciar: "Tarefa iniciada",
  motor_bloquear: "Tarefa bloqueada",
  motor_desbloquear: "Tarefa desbloqueada",
  motor_reatribuir: "Tarefa passada para outra pessoa",
  motor_adiar: "Tarefa adiada",
  motor_evidencia: "Comprovante anexado à tarefa",
  motor_checklist: "Item do checklist marcado",
  motor_dispensar: "Tarefa dispensada",
  motor_tarefa_editada: "Tarefa-modelo da rotina alterada",
  motor_gerente: "Gerente do cliente alterado",
  motor_papeis: "Responsáveis do cliente alterados",
  motor_ia_desfeita: "Tarefa sugerida pela IA desfeita",
  motor_servico_salvo: "Serviço do cliente salvo",
  motor_servico_removido: "Serviço do cliente removido",
  motor_servico_catalogo_editado: "Serviço do catálogo alterado",
  captura_registrada: "Combinado registrado",
  captura_processada: "Combinado transformado em tarefas",
  conversa_importada: "Conversa do WhatsApp importada",
  // ── relatórios ──
  relatorio_gerado: "Relatório semanal gerado",
  relatorio_revisado: "Relatório semanal revisado",
  relatorio_publicado: "Relatório semanal publicado",
  relatorio_descartado: "Relatório semanal descartado",
  // ── canais e anúncios ──
  channel_ads_saved: "Anúncios do cliente configurados",
  channel_ads_disconnected: "Anúncios do cliente desligados",
  channel_instagram_saved: "Instagram do cliente configurado",
  channel_instagram_disconnected: "Instagram do cliente desligado",
  channel_google_saved: "Google do cliente configurado",
  channel_google_disconnected: "Google do cliente desligado",
  channel_sync_now: "Atualização dos canais pedida",
  spend_alert: "Aviso de recarga enviado",
  spend_alert_config: "Aviso de recarga configurado",
  spend_alert_reset: "Recarga registrada (contagem reiniciada)",
  anuncio_validado: "Anúncio conferido antes de publicar",
  anuncios_lote_validado: "Anúncios em lote conferidos",
  anuncio_criado: "Anúncio criado",
  anuncio_criacao_falhou: "Criação de anúncio falhou",
  anuncio_alterado: "Anúncio alterado",
  anuncio_alteracao_recusada: "Alteração de anúncio recusada",
  pergunta_respondida: "Pergunta de comprador respondida",
  ml_foto_enviada: "Foto enviada ao Mercado Livre",
  ml_guia_criada: "Tabela de medidas criada",
  ml_guia_simulada: "Tabela de medidas simulada",
  ml_guia_recusada: "Tabela de medidas recusada",
  ml_ads_alterar_recusado: "Alteração de Product Ads recusada",
  meta_campanha_criada: "Campanha da Meta criada",
  meta_conjunto_criado: "Conjunto de anúncios da Meta criado",
  meta_criativo_criado: "Criativo da Meta criado",
  meta_anuncio_criado: "Anúncio da Meta criado",
  meta_objeto_alterado: "Anúncio da Meta alterado",
  meta_orcamento_alterado: "Orçamento da Meta alterado",
  meta_recusado_limite: "Aumento de orçamento da Meta recusado (limite do dia)",
  meta_recusado_teto: "Orçamento da Meta recusado (teto do cliente)",
  meta_teto_config: "Teto diário da Meta alterado",
  // ── contrato assinado e eventos ──
  contrato_simulado: "Contrato de teste simulado",
  onboarding_cliente_criado: "Cliente criado pelo contrato",
  onboarding_cliente_casado: "Contrato ligado a cliente existente",
  onboarding_servicos: "Serviços do contrato cadastrados",
  onboarding_plano: "Plano criado pelo contrato",
  onboarding_kickoff: "Reunião de início agendada",
  onboarding_acesso: "Acesso ao Portal criado pelo contrato",
  onboarding_receita: "Receita do contrato lançada",
  evento_recebido: "Evento recebido",
  evento_falhou: "Evento falhou",
  evento_reenfileirado: "Evento reenviado",
};

/** Prefixos de eventos montados a partir da operação ("financeiro_receita_baixar"). */
const PREFIXOS: Array<[string, string]> = [
  ["financeiro_", "Financeiro"],
  ["entregas_", "Funil de entrega"],
];

const OPERACOES: Record<string, string> = {
  lancamento_criar: "lançamento criado", lancamento_editar: "lançamento alterado", lancamento_confirmar: "lançamento confirmado",
  lancamento_excluir: "lançamento excluído", lancamento_reclassificar: "lançamento reclassificado",
  conta_criar: "conta a pagar criada", conta_pagar: "conta paga", conta_cancelar: "conta cancelada", conta_editar: "conta alterada",
  conta_reclassificar: "conta reclassificada",
  receita_criar: "receita criada", receita_baixar: "recebimento confirmado", receita_perder: "receita perdida",
  receita_reverter: "perda desfeita", receita_editar: "receita alterada", receita_reclassificar: "receita reclassificada",
  contrato_encerrar: "contrato encerrado", conta_excluir: "conta excluída", aporte_criar: "aporte lançado", aporte_excluir: "aporte excluído",
  orcamento_salvar: "orçamento salvo", orcamento_excluir: "orçamento excluído", historico_restaurar: "item restaurado do histórico", divida_pagar: "parcela de dívida paga", divida_quitar: "dívida quitada",
  cartao_mover: "cartão movido", cartao_editar: "cartão alterado", cartao_criar: "cartão criado", cartao_excluir: "cartão excluído",
  entrega_editar: "entrega alterada", entrega_concluir: "entrega concluída", entrega_upsell: "upsell aberto",
  modelo_padrao: "modelo padrão alterado", modelo_desativar: "modelo desativado", rotina_executar: "rotina diária executada",
};

export function rotuloEvento(evento: string | null | undefined): string {
  if (!evento) return "—";
  const e = evento.trim();
  if (EVENTOS[e]) return EVENTOS[e];
  for (const [p, area] of PREFIXOS) {
    if (e.startsWith(p)) {
      const op = e.slice(p.length);
      return `${area}: ${OPERACOES[op] ?? humanizar(op).toLowerCase()}`;
    }
  }
  return humanizar(e);
}

/** Quem fez: rotinas e integrações com nome legível em vez de "barramento" ou "captura:whatsapp". */
export function rotuloAutor(actor: string | null | undefined): string {
  if (!actor) return "Sistema";
  const a = actor.trim();
  if (a === "rotina" || a === "cron" || a === "sistema") return "Rotina automática";
  if (a === "barramento") return "Integração entre sistemas";
  if (a.startsWith("evento:contrato")) return "Contrato assinado";
  if (a.startsWith("captura:")) return `Combinado (${humanizar(a.slice(8))})`;
  if (a.startsWith("origem:")) return `Integração (${humanizar(a.slice(7))})`;
  return a;
}

export const EVENTOS_CONHECIDOS = Object.keys(EVENTOS);

const ROTINAS: Record<string, string> = {
  "refresh-tokens": "Renovação das conexões", collect: "Coleta dos marketplaces", webhooks: "Notificações dos marketplaces",
  alerts: "Alertas", execute: "Ações aprovadas", tick: "Rotina rápida", eventos: "Integração entre sistemas",
  relatorios: "Relatórios semanais", "ai-daily": "Análise do dia (IA)", channels: "Coleta dos canais",
  anuncios: "Coleta de anúncios e aviso de recarga", entregas: "Rotinas de entrega", lembretes: "Lembretes aos clientes",
  marketing: "Marketing da Avanteza (Meta e funil)",
  agenda: "Agenda integrada", blog: "Blog", emails: "Envio de e-mails",
  daily: "Rotina diária",
};

/** Nome legível das rotinas automáticas (job_runs.job). */
export function rotuloRotina(job: string | null | undefined): string {
  if (!job) return "—";
  return ROTINAS[job.trim()] ?? humanizar(job);
}
