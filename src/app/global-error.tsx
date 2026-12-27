"use client";
// Erro no layout raiz: o Next.js troca a página inteira por esta (por isso tem html e body próprios).
import { ErroDaTela } from "@/components/erros/ErroDaTela";
import "./globals.css";

export default function ErroGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body>
        <ErroDaTela error={error} reset={reset} />
      </body>
    </html>
  );
}
