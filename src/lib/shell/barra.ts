// Barra de baixo do celular (29/12/2026, pedido do dono: o app no celular): até quatro atalhos e o botão Menu.
// Quem tem poucas áreas (ex.: Operador) ganha as telas de Operações direto na barra. Só rótulos, endereços e ícones.
import type { NavItem } from "@/components/shell/AppShell";
import type { Area } from "./areas";

const ORDEM = ["inicio", "comercial", "hoje", "agenda", "financeiro", "marketing"];
const MAXIMO = 4;
const POUCAS = 3;

export function barraCelular(areas: Area[]): NavItem[] {
  const escolhidas = ORDEM.map((id) => areas.find((a) => a.id === id)).filter((a): a is Area => Boolean(a));
  if (escolhidas.length >= POUCAS) return escolhidas.slice(0, MAXIMO).map(({ href, label, icon, exact, abas }) => ({ href, label, icon, exact, match: abas }));
  // Poucas áreas: a de mais telas se abre na barra e as outras completam (ex.: Quadro, Clientes, Agenda, Metodologia).
  const maior = [...escolhidas].sort((a, b) => b.abas.length - a.abas.length)[0];
  if (!maior) return [];
  const outras = escolhidas.filter((a) => a !== maior).map(({ href, label, icon, exact, abas }): NavItem => ({ href, label, icon, exact, match: abas }));
  const telas = maior.abas.filter((a) => !a.ext && !a.grupo).sort((a, b) => peso(a.label) - peso(b.label))
    .map((a): NavItem => ({ href: a.href, label: a.label, icon: a.icon ?? maior.icon, exact: a.exact, match: [a] }));
  return [...telas.slice(0, MAXIMO - outras.length), ...outras];
}

/** Na barra cabem poucas telas: o que se abre todo dia vem antes. */
const DIA_A_DIA = ["Quadro", "Clientes", "Metodologia", "Acessos"];
const peso = (label: string) => { const i = DIA_A_DIA.indexOf(label); return i < 0 ? 99 : i; };
