"use client";
// Foto de uma pessoa (redonda) ou logo de um cliente/ferramenta (quadrada, cantos suaves). Sem imagem: iniciais na cor dada.
import { useState } from "react";

export const iniciais = (n: string | null | undefined) => (n ?? "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

export interface FotoProps {
  tipo: "usuario" | "cliente" | "ferramenta"; id: string; nome: string | null; tamanho?: number;
  /** Versão da imagem; null = não tem (iniciais); undefined = tenta e cai nas iniciais se não houver. */
  v?: string | null; cor?: number; reserva?: string | null; className?: string;
}
export function Foto({ tipo, id, nome, v, tamanho = 40, cor, reserva, className = "" }: FotoProps) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const src = v === null ? reserva ?? null : `/api/imagens/${tipo}/${id}${v ? `?v=${v}` : ""}`;
  const mostra = src && falhou !== src ? src : reserva && falhou !== reserva ? reserva : null;
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.36), ...(cor !== undefined ? { ["--cor" as string]: cor } : {}) } as React.CSSProperties;
  return (
    <span className={`foto ${tipo === "usuario" ? "redonda" : ""} ${mostra ? "com" : ""} ${cor !== undefined ? "colorida" : ""} ${className}`} style={estilo} title={nome ?? undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem do banco, já pequena, atrás da sessão */}
      {mostra ? <img src={mostra} alt={nome ?? ""} width={tamanho} height={tamanho} loading="lazy" decoding="async" onError={() => setFalhou(mostra)}
        // O erro pode vir antes de a página "ligar" (o onError não chega a rodar): confere ao montar.
        ref={(el) => { if (el && el.complete && el.naturalWidth === 0 && el.currentSrc) setFalhou(mostra); }} /> : <span aria-hidden="true">{iniciais(nome)}</span>}
    </span>
  );
}
