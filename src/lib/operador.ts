// Perfil "Operador" (etapa 3): quem executa as tarefas do dia. Vê só três telas — Hoje, Clientes e Aprovações — e nada de
// Financeiro, Pessoal, Comercial, Ajustes, Usuários, Auditoria ou Onboarding. A regra vale NO SERVIDOR (middleware), não
// só no menu: endereço direto fora da lista cai em "Sem acesso" (página) ou 403 (API).
// Sem dependências de servidor: usada também no middleware (Edge).

/** Telas e APIs que o Operador pode abrir. */
const PERMITIDAS: RegExp[] = [
  /^\/operacoes\/?$/, // Hoje
  /^\/operacoes\/aprovacoes(\/|$)/, // Aprovações
  /^\/clientes(\/|$)/, // Clientes e ficha (escritas administrativas continuam só para administrador)
  /^\/mapa(\/|$)/, // "Ver como cliente" (somente leitura, cookie próprio)
  /^\/sem-acesso\/?$/,
  /^\/api\/busca\/?$/, // busca global (só clientes, ações e aprovações para este papel)
  /^\/api\/notificacoes(\/|$)/,
];

/** Endereços que, para o Operador, são só "a tela inicial" — levam direto para Hoje em vez de "Sem acesso". */
const INICIO: RegExp[] = [/^\/$/, /^\/central\/?$/, /^\/dashboards\/?$/];

export const INICIO_OPERADOR = "/operacoes";

export type DecisaoOperador = "liberar" | "inicio" | "negar";

export function decisaoOperador(path: string): DecisaoOperador {
  if (INICIO.some((r) => r.test(path))) return "inicio";
  return PERMITIDAS.some((r) => r.test(path)) ? "liberar" : "negar";
}

/** Destino seguro depois do login: o `next` pedido se for permitido; senão, Hoje. */
export function destinoOperador(next: string | null | undefined): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && decisaoOperador(next.split(/[?#]/)[0]) === "liberar" && !next.startsWith("/sem-acesso")) return next;
  return INICIO_OPERADOR;
}
