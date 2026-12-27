"use client";
import { ErroDaTela } from "@/components/erros/ErroDaTela";

export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErroDaTela error={error} reset={reset} />;
}
