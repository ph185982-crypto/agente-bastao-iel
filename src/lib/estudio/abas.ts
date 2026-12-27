// Telas do Estúdio (conteúdo e vídeo) dentro da Central: Marketing → Conteúdo. Os ids são as abas do próprio Estúdio
// (static/mesa.js, data-tab). Sem dependências: usado pelo menu e pela página.
export const CAMINHO_CONTEUDO = "/marketing/conteudo";
export interface AbaEstudio { id: string; nome: string; icon: string }
export const ABAS_ESTUDIO: readonly AbaEstudio[] = [
  { id: "central", nome: "Aprovar", icon: "check" },
  { id: "mesa", nome: "Criar", icon: "pen" },
  { id: "videos", nome: "Vídeos", icon: "signal" },
  { id: "reciclagem", nome: "Reciclar", icon: "refresh" },
  { id: "radar", nome: "Radar", icon: "search" },
  { id: "historias", nome: "Histórias", icon: "chat" },
  { id: "amostra", nome: "Amostra", icon: "grid" },
  { id: "resultados", nome: "Resultados", icon: "chart" },
  { id: "criar", nome: "Ferramentas", icon: "folder" },
  { id: "ajustes", nome: "Perfil", icon: "settings" },
];
export const abaEstudio = (id: string | undefined) => ABAS_ESTUDIO.find((a) => a.id === id);
export const hrefEstudio = (id: string) => `${CAMINHO_CONTEUDO}?aba=${id}`;
