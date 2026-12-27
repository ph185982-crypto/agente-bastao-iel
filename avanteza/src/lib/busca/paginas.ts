// Itens locais da paleta: páginas do menu (navegação rápida) e ações rápidas. Saem das MESMAS áreas do menu (e das abas
// de cada área) e dos módulos dos departamentos, então respeitam os papéis: Pessoal do Financeiro só para o dono, membro
// só com os apps liberados, operador só com Hoje, Clientes e Aprovações.
import type { Session } from "@/lib/session";
import { areasVisiveis } from "@/lib/shell/areas";
import { departamentosVisiveis } from "@/lib/shell/departamentos";
import { podeAcoesDeEscrita, podeBuscar, podeImportarConversa } from "./acesso";
import type { ItemBusca } from "./tipos";

/** Páginas que a sessão enxerga: áreas do menu, abas e módulos dos departamentos (Comercial, Marketing…), sem repetição. */
export function paginasDoMenu(sess: Session | null): ItemBusca[] {
  if (!podeBuscar(sess)) return [];
  const vistos = new Set<string>();
  const out: ItemBusca[] = [];
  const add = (i: ItemBusca) => { if (!vistos.has(i.href)) { vistos.add(i.href); out.push(i); } };
  for (const a of areasVisiveis(sess!)) {
    add({ id: `pag:${a.href}`, titulo: a.label, detalhe: null, href: a.href, icon: a.icon });
    for (const t of a.abas) if (!t.semBusca) add({ id: `pag:${t.href}`, titulo: t.label, detalhe: t.grupo && t.grupo !== t.label ? `${a.label} · ${t.grupo}` : a.label, href: t.href, ext: t.ext || undefined, icon: a.icon });
  }
  // Módulos dos departamentos que não são abas (ex.: Oportunidades e Contatos do Comercial, Lançamentos do Financeiro).
  if (sess!.role !== "operador") {
    for (const d of departamentosVisiveis(sess)) {
      for (const m of d.modulos) if (!out.some((p) => p.titulo === m.nome && p.detalhe === d.nome)) add({ id: `pag:${m.href}`, titulo: m.nome, detalhe: d.nome, href: m.href, ext: m.externo || undefined, icon: m.icon });
    }
  }
  return out;
}

/** Ações rápidas: só as que a sessão pode executar (revisor não escreve). */
export function acoesRapidas(sess: Session | null): ItemBusca[] {
  if (!podeBuscar(sess)) return [];
  const out: ItemBusca[] = [];
  if (podeAcoesDeEscrita(sess)) {
    out.push({ id: "rapida:nova-acao", titulo: "Nova ação para cliente", detalhe: "Escolha o cliente e abra o plano", href: "/clientes/{cliente}?aba=plano#nova-acao", icon: "check", pedeCliente: true, termos: "criar tarefa plano entrega" });
  }
  if (podeImportarConversa(sess)) {
    out.push({ id: "rapida:importar-conversa", titulo: "Importar conversa", detalhe: "Conversa exportada do WhatsApp (Conversas importadas)", href: "/operacoes/capturas#imp", icon: "chat", termos: "whatsapp captura exportada" });
  }
  return out;
}
