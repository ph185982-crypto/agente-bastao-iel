import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "@/styles/avanteza-tokens.css";
import "./globals.css";
import "./celular.css";
import { AppVivo } from "@/components/shell/AppVivo";
import { THEME_INIT_SCRIPT, SIDEBAR_INIT_SCRIPT } from "@/lib/theme";

const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: "Avanteza",
  description: "Gestão autônoma de contas de marketplace — Avanteza Consultoria e Estratégia",
  // App no celular (29/12/2026): "Adicionar à Tela de Início" abre a Central em tela cheia, sem as barras do navegador.
  manifest: "/marcas/app/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/marcas/app/icone-180.png" },
  appleWebApp: { capable: true, title: "Avanteza", statusBarStyle: "default" },
  // O iPhone transformava número, data e endereço em link sozinho e abria uma janela ao tocar ou segurar (30/12/2026).
  formatDetection: { telephone: false, date: false, address: false, email: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0B1B33", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-app="2" className={manrope.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT + SIDEBAR_INIT_SCRIPT }} />
      </head>
      <body>{children}<AppVivo /></body>
    </html>
  );
}
