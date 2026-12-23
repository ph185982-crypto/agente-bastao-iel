"use client";
// Dados que todo cartão de ação usa (equipe para reatribuir, fases para editar), enviados UMA vez por página em vez de
// repetidos em cada cartão (etapa 4.3: a tela Hoje tinha 3 listas de seleção por cartão já montadas).
import { createContext, useContext, type ReactNode } from "react";

export interface PessoaCtx { id: string; nome: string }
export interface FaseCtx { id: string; position: number; name: string }
const Ctx = createContext<{ equipe: PessoaCtx[]; fases: FaseCtx[] }>({ equipe: [], fases: [] });

export function MotorContexto({ equipe, fases = [], children }: { equipe: PessoaCtx[]; fases?: FaseCtx[]; children: ReactNode }) {
  return <Ctx.Provider value={{ equipe, fases }}>{children}</Ctx.Provider>;
}
export const useMotor = () => useContext(Ctx);
