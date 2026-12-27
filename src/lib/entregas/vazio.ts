// Entregas sem nenhum dado (os sete indicadores em zero): a tela mostra uma linha de estado vazio em vez de sete zeros.
import type { Quadro } from "./crm";

export function semDados(ind?: Quadro["indicadores"]): boolean {
  return Boolean(ind) && Object.values(ind!).every((v) => !Number(v));
}
