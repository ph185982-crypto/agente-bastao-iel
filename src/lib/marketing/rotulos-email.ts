// Nomes em português dos estados das campanhas de e-mail e dos inscritos (a tela nunca mostra o código do banco).
import type { StatusCampanha } from "@/lib/emails/campanhas";
import type { StatusInscrito } from "@/lib/emails/inscritos";

export const ROTULO_CAMPANHA: Record<StatusCampanha, { texto: string; pill: string }> = {
  rascunho: { texto: "Rascunho", pill: "pill-outline" },
  agendada: { texto: "Agendada", pill: "pill-sand" },
  enviando: { texto: "Enviando", pill: "pill-sand" },
  pausada: { texto: "Pausada", pill: "pill-danger" },
  enviada: { texto: "Enviada", pill: "pill-ok" },
  cancelada: { texto: "Cancelada", pill: "pill-outline" },
};

export const ROTULO_INSCRITO: Record<StatusInscrito, { texto: string; pill: string }> = {
  ativo: { texto: "Recebendo", pill: "pill-ok" },
  pendente: { texto: "Falta confirmar", pill: "pill-sand" },
  descadastrado: { texto: "Saiu da lista", pill: "pill-outline" },
  devolvido: { texto: "E-mail devolvido", pill: "pill-danger" },
  reclamou: { texto: "Marcou como spam", pill: "pill-danger" },
};

export const ROTULO_ORIGEM: Record<string, string> = { blog: "Formulário do blog", importado: "Importado pela equipe" };
