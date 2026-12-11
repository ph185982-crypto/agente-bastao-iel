// Quem pode o quê no Blog e nos E-mails do Marketing (regra única das telas e das server actions).
//   - ver: quem enxerga o departamento Marketing (administrador, revisor e membro com o Conteúdo liberado);
//   - escrever rascunho (post ou campanha ainda não agendada): administrador e membro; o revisor só lê;
//   - publicar, tirar do ar, fontes, configuração, IA, importar, agendar, enviar e cancelar: só administrador.
// Operador e cliente nunca chegam aqui (middleware e src/lib/operador.ts).
import type { Session } from "@/lib/session";
import { canAccess, canUseApp } from "@/lib/session";
import { podeVerDashboards } from "@/lib/dashboards/nav";

export function podeVerMarketing(sess: Session | null): boolean {
  return podeVerDashboards(sess) || canUseApp(sess, "conteudo");
}

export function podeEscreverMarketing(sess: Session | null): boolean {
  return podeVerMarketing(sess) && (sess!.role === "admin" || sess!.role === "member");
}

export function podeGerirMarketing(sess: Session | null): boolean {
  return canAccess(sess) && sess!.role === "admin";
}
