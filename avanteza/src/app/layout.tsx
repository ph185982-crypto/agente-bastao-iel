import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "@/styles/avanteza-tokens.css";
import "./globals.css";
import { THEME_INIT_SCRIPT, SIDEBAR_INIT_SCRIPT } from "@/lib/theme";

const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: "Avanteza",
  description: "Gestão autônoma de contas de marketplace — Avanteza Consultoria e Estratégia",
  icons: { icon: "/icon.svg" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0B1B33", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={manrope.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT + SIDEBAR_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
