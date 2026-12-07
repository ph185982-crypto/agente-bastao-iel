// Menu da equipe (etapa 5): poucas áreas, cada uma com as suas abas. Fonte única do menu lateral, das abas no topo das
// telas e das páginas da busca (Ctrl/Cmd+K). Esconder do menu não apaga a rota: telas que saíram do menu viraram abas.
// O nome no menu é o título da página que ele abre.
import type { Session } from "@/lib/session";
import { canUseApp } from "@/lib/session";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { podeVerMotor } from "@/lib/motor/acesso";
import { podeVerEntregas } from "@/lib/entregas/acesso";
import { podeVerFinanceiro, podeVerPessoal } from "@/lib/financeiro/acesso";
import { decisaoOperador } from "@/lib/operador";
import { departamento } from "./departamentos";

/** `semBusca`: fica fora da busca (Ctrl/Cmd+K), ex.: Simular contrato. */
export interface Aba { href: string; label: string; exact?: boolean; semBusca?: boolean }
export interface Area {
  id: string;
  label: string;
  icon: string;
  href: string;
  exact?: boolean;
  /** Bloco visual do menu: 1 = dia a dia, 2 = departamentos, 3 = sistema. */
  bloco: 1 | 2 | 3;
  /** Abas da área (a primeira é o próprio endereço da área). Só aparecem no topo quando há duas ou mais. */
  abas: Aba[];
}

type Vis = (s: Session) => boolean;
const tudo: Vis = () => true;
const marketplaces: Vis = (s) => canUseApp(s, "marketplaces");
const ajustes: Vis = (s) => s.role === "admin" || s.role === "reviewer" || s.apps.includes("marketplaces");

interface Def { id: string; label: string; icon: string; bloco: 1 | 2 | 3; vis?: Vis; abas: (Aba & { vis?: Vis })[] }

function definicoes(): Def[] {
  return [
    {
      id: "inicio", label: "Início", icon: "dashboard", bloco: 1,
      abas: [
        { href: "/dashboards", label: "Início", vis: podeVerDashboards },
        { href: "/central", label: "Todas as ferramentas", exact: true },
      ],
    },
    {
      // 07/12 (chegada da Aline): a área vira "Operações", com o Quadro de atividades na frente e Ferramentas no fim.
      id: "hoje", label: "Operações", icon: "check", bloco: 1, vis: podeVerMotor,
      abas: [
        { href: "/operacoes/quadro", label: "Quadro" },
        { href: "/operacoes", label: "Hoje", exact: true },
        { href: "/operacoes/calendario", label: "Calendário" },
        { href: "/operacoes/carteira", label: "Carteira" },
        { href: "/operacoes/ferramentas", label: "Ferramentas", vis: (s) => s.role !== "reviewer" },
        { href: "/operacoes/entregas", label: "Entregas", vis: podeVerEntregas },
        { href: "/operacoes/onboarding", label: "Onboarding" },
        { href: "/operacoes/capturas", label: "Conversas importadas" },
      ],
    },
    {
      id: "clientes", label: "Clientes", icon: "users", bloco: 1, vis: marketplaces,
      abas: [{ href: "/clientes", label: "Clientes" }],
    },
    {
      id: "aprovacoes", label: "Aprovações", icon: "check", bloco: 1,
      abas: [
        { href: "/operacoes/aprovacoes", label: "Do cliente", vis: podeVerMotor },
        { href: "/aprovacoes", label: "Da automação", vis: marketplaces },
      ],
    },
    {
      id: "relatorios", label: "Relatórios", icon: "chart", bloco: 1,
      abas: [
        { href: "/operacoes/relatorios", label: "Semanais", vis: podeVerMotor },
        { href: "/relatorios", label: "Diários", vis: marketplaces },
      ],
    },
    {
      id: "marketplaces", label: "Marketplaces", icon: "store", bloco: 2, vis: marketplaces,
      abas: [
        { href: "/", label: "Visão geral", exact: true },
        { href: "/alertas", label: "Alertas" },
        { href: "/auditoria", label: "Auditoria" },
      ],
    },
    { id: "comercial", label: "Comercial", icon: "briefcase", bloco: 2, vis: (s) => Boolean(departamento("comercial", s)), abas: [{ href: "/comercial", label: "Comercial", exact: true }] },
    { id: "marketing", label: "Marketing", icon: "megaphone", bloco: 2, vis: (s) => Boolean(departamento("marketing", s)), abas: [{ href: "/marketing", label: "Marketing" }] },
    {
      id: "financeiro", label: "Financeiro", icon: "wallet", bloco: 2, vis: podeVerFinanceiro,
      abas: [
        { href: "/financeiro", label: "Empresa" },
        { href: "/financeiro/pessoal", label: "Pessoal", vis: podeVerPessoal },
      ],
    },
    { id: "rotinas", label: "Rotinas", icon: "list", bloco: 3, vis: podeVerMotor, abas: [{ href: "/operacoes/playbooks", label: "Rotinas" }] },
    {
      id: "ajustes", label: "Ajustes", icon: "settings", bloco: 3,
      abas: [
        { href: "/configuracoes", label: "Ajustes", exact: true, vis: ajustes },
        { href: "/usuarios", label: "Usuários e acessos", vis: (s) => s.role === "admin" },
        { href: "/configuracoes/simular-contrato", label: "Simular contrato", semBusca: true, vis: (s) => s.role === "admin" },
      ],
    },
  ];
}

/** Áreas que a sessão vê, cada uma só com as abas que pode abrir (some a área sem nenhuma aba). */
export function areasVisiveis(sess: Session | null): Area[] {
  if (!sess || sess.role === "client") return [];
  // Operador: o middleware decide (Operações e Aprovações do cliente); o menu mostra só o que ele abre.
  const liberada = (href: string) => sess.role !== "operador" || decisaoOperador(href) === "liberar";
  const out: Area[] = [];
  for (const d of definicoes()) {
    if (d.vis && !d.vis(sess)) continue;
    const abas = d.abas.filter((a) => (!a.vis || a.vis(sess)) && liberada(a.href)).map(({ href, label, exact, semBusca }) => ({ href, label, exact, semBusca }));
    if (!abas.length) continue;
    out.push({ id: d.id, label: d.label, icon: d.icon, bloco: d.bloco, href: abas[0].href, exact: abas[0].exact, abas });
  }
  return out;
}

/** O endereço `path` cai nesta aba? (exata, ou prefixo seguido de "/"). Devolve o tamanho do casamento (0 = não). */
export function casa(path: string, a: { href: string; exact?: boolean }): number {
  if (a.exact) return path === a.href ? a.href.length : 0;
  return path === a.href || path.startsWith(a.href === "/" ? "/" : a.href + "/") ? a.href.length : 0;
}

/** Área e aba do endereço atual (a de casamento mais longo). */
export function areaDoCaminho(areas: Area[], path: string): { area: Area; aba: Aba } | null {
  let best: { area: Area; aba: Aba; n: number } | null = null;
  for (const area of areas) for (const aba of area.abas) {
    const n = casa(path, aba);
    if (n && (!best || n > best.n)) best = { area, aba, n };
  }
  return best ? { area: best.area, aba: best.aba } : null;
}
