// Método: quem vê e quem grava. Cliente nunca. Revisor só lê (não marca cartão nem envia prova).
// Toda aula importada abre para toda a equipe. Gabarito, notas restritas, importação, correção e níveis: só administrador.
// Sem dependência de servidor (usada no menu e nas telas).
import { canAccess, type Session } from "@/lib/session";

export function podeVerMetodo(sess: Session | null): boolean {
  return canAccess(sess) && (sess!.role === "admin" || sess!.role === "reviewer" || sess!.role === "member" || sess!.role === "operador");
}
/** Guardar o slide visto, fazer o check-in, marcar passos e fazer a prova (cada um só a própria). */
export function podeEstudarMetodo(sess: Session | null): boolean {
  return canAccess(sess) && (sess!.role === "admin" || sess!.role === "member" || sess!.role === "operador");
}
/** Importar, liberar aula, ver gabarito e notas restritas, corrigir prova e liberar nível. */
export function podeAdministrarMetodo(sess: Session | null): boolean {
  return canAccess(sess) && sess!.role === "admin";
}
