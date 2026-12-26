// Menu lateral da equipe: as áreas de `areas.ts`, em três blocos sem rótulo — Início, os departamentos (Marketing,
// Comercial, Operações, Financeiro; 07/12) e Ajustes. As aprovações pendentes contam no item Operações. As telas que saíram do menu viraram abas da área (o item fica aceso nelas). O cliente do Mapa tem o menu próprio.
import type { NavGroup } from "@/components/shell/AppShell";
import type { Session } from "@/lib/session";
import { areasVisiveis } from "./areas";

/** `badges`: contadores por área (ex.: { aprovacoes: 3 }). */
export function menuEquipe(sess: Session, badges: Record<string, number> = {}): NavGroup[] {
  const areas = areasVisiveis(sess);
  return ([1, 2, 3] as const)
    .map((b) => ({
      items: areas.filter((a) => a.bloco === b).map((a) => ({
        href: a.href, label: a.label, icon: a.icon, exact: a.exact, badge: (badges[a.id] ?? 0) + (a.id === "hoje" ? badges.aprovacoes ?? 0 : 0) || undefined, match: a.abas.map(({ href, label, exact, grupo }) => ({ href, label, exact, grupo })),
      })),
    }))
    .filter((g) => g.items.length > 0);
}
