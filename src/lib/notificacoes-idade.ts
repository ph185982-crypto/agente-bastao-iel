// Idade das notificações (etapa 7): o que está há mais de 7 dias sem ação (não lida por esta pessoa) sobe para o topo,
// com a idade escrita ("há 15 dias"). Puro: usado pelo sino (navegador) e pela listagem (servidor).
export const DIAS_PARADA = 7;
const DIA = 86_400_000;

/** "agora", "há 5 min", "há 3 h", "há 1 dia", "há 15 dias". */
export function idadeTexto(iso: string, agora = Date.now()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const min = Math.floor((agora - t) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.floor(min / 60)} h`;
  const dias = Math.floor((agora - t) / DIA);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}

/** Sem ação há mais de 7 dias: não lida e criada há 7 dias ou mais. */
export function estaParada(n: { lida: boolean; criado_em: string }, agora = Date.now()): boolean {
  const t = new Date(n.criado_em).getTime();
  return !n.lida && !Number.isNaN(t) && agora - t >= DIAS_PARADA * DIA;
}

/** Paradas primeiro (a mais antiga no topo); o resto mantém a ordem recebida (mais recentes primeiro). */
export function ordenarNotificacoes<T extends { lida: boolean; criado_em: string }>(itens: T[], agora = Date.now()): T[] {
  const paradas = itens.filter((n) => estaParada(n, agora)).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  return [...paradas, ...itens.filter((n) => !estaParada(n, agora))];
}
