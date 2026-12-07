// Menu lateral da equipe (etapa 5): as áreas de `areas.ts`, em três blocos sem rótulo — dia a dia (Início, Hoje,
// Clientes, Aprovações, Relatórios), departamentos (Marketplaces, Comercial, Marketing, Financeiro) e sistema (Rotinas,
// Ajustes). As telas que saíram do menu viraram abas da área (o item fica aceso nelas). O cliente do Mapa tem o menu próprio.
import type { NavGroup } from "@/components/shell/AppShell";
import type { Session } from "@/lib/session";
import { areasVisiveis } from "./areas";

/** `badges`: contadores por área (ex.: { aprovacoes: 3 }). */
export function menuEquipe(sess: Session, badges: Record<string, number> = {}): NavGroup[] {
  const areas = areasVisiveis(sess);
  return ([1, 2, 3] as const)
    .map((b) => ({
      items: areas.filter((a) => a.bloco === b).map((a) => ({
        href: a.href, label: a.label, icon: a.icon, exact: a.exact, badge: badges[a.id] || undefined, match: a.abas.map(({ href, label, exact }) => ({ href, label, exact })),
      })),
    }))
    .filter((g) => g.items.length > 0);
}
