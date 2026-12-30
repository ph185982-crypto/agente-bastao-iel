import type { NextConfig } from "next";
import { origemVendedoria, redirecionamentosComercial, reescritasComercial } from "./src/lib/comercial/zona";
import { reescritasMcp } from "./src/lib/mcp/reescritas";
import { POLITICA_APRESENTACAO } from "./src/lib/apresentacao/politica";
import { origemEstudio, reescritasEstudio } from "./src/lib/estudio/zona";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Versão deste deploy, gravada no build: o app aberto no celular compara e se atualiza (src/lib/shell/app-vivo.ts).
  env: { NEXT_PUBLIC_VERSAO: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "" },
  // Importar conversa exportada do WhatsApp (.zip até 4 MB) pela tela Operações → Capturas.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  // Comercial (Vendedor IA) sob /comercial/*: reescrita para VENDEDORIA_URL (src/lib/comercial/zona.ts).
  // Reverter = apagar estas duas funções (e COMERCIAL_ZONA=0 nos atalhos).
  // Estúdio (conteúdo e vídeo) sob /estudio/*: reescrita para ESTUDIO_URL (src/lib/estudio/zona.ts).
  async rewrites() {
    // beforeFiles: descoberta OAuth do conector do Claude (/.well-known/oauth-*), antes de qualquer outra rota (src/lib/mcp/reescritas.ts).
    return { beforeFiles: reescritasMcp(), afterFiles: [...reescritasComercial(origemVendedoria()), ...reescritasEstudio(origemEstudio())], fallback: [] };
  },
  async redirects() {
    return redirecionamentosComercial();
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Só a própria Central pode pôr suas páginas num quadro: o Comercial (/comercial) mostra as telas do Vendedor IA
          // (mesmo endereço, /comercial/*) num quadro dentro do menu, e o login único passa por /sso/* lá dentro.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // A apresentação comercial (HTML com script próprio) roda isolada; a última regra vence.
      { source: "/api/apresentacao/tela", headers: [{ key: "Content-Security-Policy", value: POLITICA_APRESENTACAO }] },
    ];
  },
};

export default nextConfig;
