// Comercial sob a Central: app.avanteza.com.br/comercial/* é o Vendedor IA, servido por reescrita (next.config.ts).
// A página /comercial (entrada do departamento) continua sendo desta Central; /comercial/<qualquer coisa> vai para lá.
// Sem dependências: importado pelo next.config.ts e pelo middleware (Edge).

/** Origem do Vendedor IA (a mesma variável dos Dashboards e do Financeiro). */
export function origemVendedoria(env: Record<string, string | undefined> = process.env): string {
  return (env.VENDEDORIA_URL?.trim() || "https://nexo-vendedoria.vercel.app").replace(/\/+$/, "");
}

/** Interruptor do menu/atalhos (as reescritas ficam sempre): COMERCIAL_ZONA=0 volta os atalhos para o domínio antigo. */
export const zonaComercialLigada = (env: Record<string, string | undefined> = process.env) => env.COMERCIAL_ZONA?.trim() !== "0";

/** Reescritas da zona (Next "afterFiles": a página /comercial desta Central vence). */
export function reescritasComercial(origem: string) {
  return [{ source: "/comercial/:path+", destination: `${origem}/comercial/:path+` }];
}

/** Link antigo /crm/* aberto aqui (vindo de uma tela do Vendedor IA): manda para a zona, onde ele existe. */
export const redirecionamentosComercial = () => [
  { source: "/crm", destination: "/comercial/crm", permanent: false },
  { source: "/crm/:path*", destination: "/comercial/crm/:path*", permanent: false },
];

/**
 * Caminhos da zona que passam pelo middleware desta Central sem sessão: os arquivos do Next/fontes do Vendedor IA
 * (a proposta pública precisa deles), a proposta pública (/comercial/p/{token} e a API dela) e a API da extensão do
 * WhatsApp (/comercial/api/ext/*: cada rota confere o token pessoal "Bearer avz_ext_…" no Vendedor IA). O resto exige a
 * sessão da Central (e o Vendedor IA ainda confere a dele).
 */
export const ZONA_PUBLICA: RegExp[] = [
  /^\/comercial\/_next\//,
  /^\/comercial\/(fonts\/|icon-\d+\.png$|manifest\.json$)/,
  /^\/comercial\/p\/[^/]+\/?$/,
  /^\/comercial\/api\/comercial\/publico\//,
  /^\/comercial\/api\/ext\//,
];

/** Módulos do Comercial na zona (atalhos do menu por departamentos). */
export const MODULOS_ZONA: ReadonlyArray<{ id: string; nome: string; icon: string; caminho: string; descricao: string }> = [
  // Funil único (09/12/2026): substitui as abas "Leads (SDR)" e "Oportunidades" (as telas antigas seguem no ar por link).
  { id: "com-funil", nome: "Funil", icon: "funnel", caminho: "/comercial/funil", descricao: "Os leads do tráfego, da entrada ao ganho: tentativas da IA, qualificação, reunião, proposta, contrato." },
  { id: "com-contatos", nome: "Contatos", icon: "users", caminho: "/comercial/contatos", descricao: "Pessoas e empresas, com a conversa do WhatsApp." },
  // "Tarefas" saiu das abas e do menu (09/12/2026); a tela /comercial/tarefas e a API seguem no ar.
  { id: "com-calendario", nome: "Calendário", icon: "calendar", caminho: "/comercial/agenda", descricao: "Compromissos do comercial e reuniões marcadas pelo Vendedor IA." },
  { id: "com-reuniao", nome: "Reunião comercial", icon: "play", caminho: "/comercial?aba=reuniao", descricao: "A apresentação para mostrar ao cliente e, logo depois, o contrato." },
  { id: "com-contratos", nome: "Contratos", icon: "doc", caminho: "/comercial/contratos", descricao: "Gerar o contrato, enviar para assinatura (ClickSign) e acompanhar." },
  { id: "com-conversas", nome: "Conversas", icon: "chat", caminho: "/comercial/conversas", descricao: "WhatsApp com o Vendedor IA: atendimento e prospecção." },
];
