// Estúdio (ferramenta de conteúdo e vídeo, projeto agente-bastao-iel) sob a Central: app.avanteza.com.br/estudio/* é
// servido por reescrita (next.config.ts) para a cópia das telas que o Estúdio gera já com o prefixo /estudio
// (tools/estudio/zona.js lá). O endereço antigo (agente-bastao-iel.vercel.app) segue funcionando igual.
// Sem dependências: importado pelo next.config.ts.

/** Origem do Estúdio. */
export function origemEstudio(env: Record<string, string | undefined> = process.env): string {
  return (env.ESTUDIO_URL?.trim() || "https://agente-bastao-iel.vercel.app").replace(/\/+$/, "");
}

/** Reescritas da zona (Next "afterFiles"): a Central não tem página em /estudio. */
export function reescritasEstudio(origem: string) {
  return [
    { source: "/estudio", destination: `${origem}/estudio` },
    { source: "/estudio/:path*", destination: `${origem}/estudio/:path*` },
  ];
}
