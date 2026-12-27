// Telas do Financeiro (fonte única: menu lateral e endereços). Sem dependências de tela, para o menu poder importar.
import type { EscopoFin } from "./acesso";

export interface AbaDef { id: string; rotulo: string; /** só existe nesta área (orçamentos e dívidas não têm campo de negócio) */ so?: EscopoFin; semMes?: boolean; icon: string }
export const ABAS: readonly AbaDef[] = [
  { id: "", rotulo: "Visão geral", icon: "dashboard" },
  { id: "lancamentos", rotulo: "Lançamentos", icon: "list" },
  { id: "contas", rotulo: "Contas a pagar", icon: "bell" },
  { id: "receber", rotulo: "A receber", icon: "check" },
  { id: "projecao", rotulo: "Projeção", semMes: true, icon: "signal" },
  { id: "contratos", rotulo: "Contratos de receita", semMes: true, icon: "doc" },
  { id: "contratos-despesa", rotulo: "Contratos de despesa", semMes: true, icon: "doc" },
  { id: "orcamentos", rotulo: "Orçamentos", so: "pessoal", semMes: true, icon: "wallet" },
  { id: "dividas", rotulo: "Dívidas", so: "pessoal", semMes: true, icon: "flag" },
  { id: "dre", rotulo: "DRE", icon: "chart" },
  { id: "metas", rotulo: "Metas", icon: "flag" },
  { id: "categorias", rotulo: "Categorias", icon: "folder" },
  { id: "historico", rotulo: "Histórico", semMes: true, icon: "calendar" },
];
export type AbaId = string;
export const abasDoEscopo = (escopo: EscopoFin) => ABAS.filter((a) => !a.so || a.so === escopo);
export const baseDe = (escopo: EscopoFin) => (escopo === "pessoal" ? "/financeiro/pessoal" : "/financeiro");
export const hrefAba = (escopo: EscopoFin, aba: string, mes?: string) => `${baseDe(escopo)}${aba ? `/${aba}` : ""}${mes ? `?mes=${mes}` : ""}`;
