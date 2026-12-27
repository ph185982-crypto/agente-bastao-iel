// Telas do Comercial dentro da Central, na ordem do menu (Conversas primeiro). Usado pela página /comercial e pelo menu.
import type { Departamento } from "@/lib/shell/departamentos";
import { zonaComercialLigada } from "./zona";

export const ORDEM_ABAS = ["com-conversas", "com-funil", "com-contatos", "com-calendario", "com-contratos"];
/** Calendário (09/12/2026): a Agenda integrada da própria Central, não a tela do Vendedor IA. */
export const ABA_CALENDARIO = "calendario";
export const CAMINHO_CALENDARIO = "/comercial?aba=calendario";

/** nativa: tela da própria Central (ex.: Calendário = Agenda integrada), desenhada pelo servidor no lugar do quadro. */
export type AbaComercial = { id: string; nome: string; caminho: string; nativa?: boolean; icon?: string };

const idCurto = (id: string) => id.replace(/^com-/, "");

/** Vazio = zona desligada (COMERCIAL_ZONA=0) ou nenhuma tela do Vendedor IA liberada para a pessoa. */
export function abasDoComercial(d: Departamento | undefined): AbaComercial[] {
  if (!d || !zonaComercialLigada()) return [];
  const ordem = (id: string) => { const i = ORDEM_ABAS.indexOf(`com-${id}`); return i < 0 ? 99 : i; };
  return d.modulos
    .filter((m) => m.href.startsWith("/comercial/") || m.href.startsWith("/comercial?"))
    .map((m): AbaComercial => (idCurto(m.id) === ABA_CALENDARIO
      ? { id: ABA_CALENDARIO, nome: m.nome, caminho: CAMINHO_CALENDARIO, nativa: true, icon: m.icon }
      : { id: idCurto(m.id), nome: m.nome, caminho: m.href, icon: m.icon }))
    .sort((a, b) => ordem(a.id) - ordem(b.id));
}
