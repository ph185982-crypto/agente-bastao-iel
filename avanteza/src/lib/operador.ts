// Perfil "Operador" (etapa 3; 07/12, chegada da Aline): quem executa as entregas. Abre SÓ Operações — Quadro, Hoje,
// Agenda (Google), Carteira (com os acessos de cada cliente), Acessos, Ferramentas, Método (trilha de treinamento) — e as aprovações do cliente; nada de Financeiro,
// Pessoal, Comercial, Ajustes, Usuários, Auditoria, Onboarding nem a ficha administrativa do
// cliente (/clientes). A regra vale NO SERVIDOR (middleware), não só no menu: endereço direto fora da lista cai em "Sem acesso" (página) ou 403 (API).
// Sem dependências de servidor: usada também no middleware (Edge).

/** Telas e APIs que o Operador pode abrir. */
const PERMITIDAS: RegExp[] = [
  /^\/operacoes\/?$/, // Hoje
  /^\/operacoes\/quadro\/?$/, // Quadro de atividades
  /^\/(operacoes\/)?agenda\/?$/, // Agenda (o Google Agenda de cada um) e o endereço antigo
  /^\/operacoes\/email\/?$/, // E-mail (a caixa do Gmail de cada um)
  /^\/operacoes\/calendario\/?$/, // Calendário de entregas (fora do menu, endereço mantido)
  /^\/operacoes\/carteira(\/[0-9a-f-]{36})?\/?$/, // Carteira e a ficha de acessos de cada cliente
  /^\/operacoes\/ferramentas\/?$/, // Ferramentas da equipe (Drive, ChatGPT…)
  /^\/operacoes\/acessos\/?$/, // Acessos: todos os logins (equipe e empresas) e "Importar lista"
  /^\/operacoes\/aprovacoes(\/|$)/, // Aprovações do cliente
  /^\/operacoes\/metodo(\/[a-z0-9-]{1,80})?\/?$/, // Método: a trilha, cada aula e a prova (gabarito e correção o servidor nega)
  /^\/api\/metodo\//, // aula, progresso e prova da própria pessoa (as rotas conferem o papel de novo)
  /^\/minha-senha\/?$/, // trocar a própria senha (obrigatório depois de uma senha temporária)
  /^\/api\/operacoes\//, // quadro e cofre de acessos (as rotas conferem o papel de novo)
  /^\/api\/imagens\//, // fotos da equipe e logos (a rota confere quem pode trocar)
  /^\/api\/agenda\/(?!consultorias)/, // eventos do próprio Google Agenda (consultorias são do Comercial)
  /^\/api\/google\/(conectar|callback|desconectar)\/?$/, // conexão do próprio Google (Agenda e E-mail)
  /^\/api\/email\/(conversas(\/[0-9a-f]{6,32})?|anexo|enviar|desconectar)\/?$/, // a própria caixa de e-mail (sempre a da sessão)
  /^\/sem-acesso\/?$/,
  /^\/api\/busca\/?$/, // busca global (só clientes, ações e aprovações para este papel)
  /^\/api\/notificacoes(\/|$)/,
];

/** Endereços que, para o Operador, são só "a tela inicial" — levam direto para o Quadro em vez de "Sem acesso". */
const INICIO: RegExp[] = [/^\/$/, /^\/central\/?$/, /^\/dashboards\/?$/];

export const INICIO_OPERADOR = "/operacoes/quadro";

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
