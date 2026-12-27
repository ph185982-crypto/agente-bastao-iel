// Prazo relativo das tarefas-modelo em português (etapa 7): "D+1" vira "1 dia após o contrato".
export function prazoTexto(dias: number | null | undefined): string {
  const n = Math.max(0, Math.round(Number(dias) || 0));
  if (n === 0) return "no dia do contrato";
  return `${n} ${n === 1 ? "dia" : "dias"} após o contrato`;
}
