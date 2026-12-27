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
import { podeVerMetodo } from "@/lib/metodo/acesso";
import { departamento } from "./departamentos";

/** `semBusca`: fica fora da busca (Ctrl/Cmd+K), ex.: Simular contrato. */
/** `grupo`: abas do mesmo grupo viram uma só aba no topo (com o nome do grupo) e uma segunda linha dentro dela. */
export interface Aba { href: string; label: string; exact?: boolean; semBusca?: boolean; grupo?: string }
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
  // 07/12 (pedido do dono): o menu lateral fica Início · Marketing · Comercial · Operações · Financeiro · Ajustes.
  // Clientes (com os relatórios), Marketplaces, Aprovações e Rotinas viraram abas de Operações; abas com o mesmo
  // `grupo` aparecem como UMA aba no topo e, dentro dela, numa segunda linha (ex.: Marketplaces → Visão geral, Alertas…).
  const motor = podeVerMotor;
  return [
    {
      id: "inicio", label: "Início", icon: "dashboard", bloco: 1,
      abas: [
        { href: "/dashboards", label: "Início", vis: podeVerDashboards },
        { href: "/central", label: "Todas as ferramentas", exact: true },
      ],
    },
    { id: "marketing", label: "Marketing", icon: "megaphone", bloco: 2, vis: (s) => Boolean(departamento("marketing", s)), abas: [{ href: "/marketing", label: "Marketing" }, { href: "/marketing/blog", label: "Blog" }, { href: "/marketing/emails", label: "E-mails" }] },
    { id: "comercial", label: "Comercial", icon: "briefcase", bloco: 2, vis: (s) => Boolean(departamento("comercial", s)), abas: [{ href: "/comercial", label: "Comercial", exact: true }] },
    {
      id: "hoje", label: "Operações", icon: "check", bloco: 2,
      abas: [
        { href: "/operacoes/quadro", label: "Quadro", vis: motor },
        { href: "/operacoes", label: "Hoje", exact: true, vis: motor },
        { href: "/operacoes/agenda", label: "Agenda", vis: motor },
        { href: "/operacoes/carteira", label: "Carteira", vis: motor },
        { href: "/operacoes/acessos", label: "Acessos", vis: (s) => motor(s) && s.role !== "reviewer" },
        { href: "/clientes", label: "Cadastro", grupo: "Clientes", vis: marketplaces },
        { href: "/operacoes/relatorios", label: "Relatórios semanais", grupo: "Clientes", vis: motor },
        { href: "/relatorios", label: "Relatórios diários", grupo: "Clientes", vis: marketplaces },
        { href: "/operacoes/canais", label: "Canais e contas de anúncios", grupo: "Clientes", vis: podeVerDashboards },
        { href: "/", label: "Visão geral", exact: true, grupo: "Marketplaces", vis: marketplaces },
        { href: "/alertas", label: "Alertas", grupo: "Marketplaces", vis: marketplaces },
        { href: "/auditoria", label: "Auditoria", grupo: "Marketplaces", vis: marketplaces },
        { href: "/operacoes/aprovacoes", label: "Do cliente", grupo: "Aprovações", vis: motor },
        { href: "/aprovacoes", label: "Da automação", grupo: "Aprovações", vis: marketplaces },
        { href: "/operacoes/entregas", label: "Entregas", grupo: "Entregas", vis: podeVerEntregas },
        { href: "/operacoes/onboarding", label: "Onboarding", grupo: "Entregas", vis: motor },
        { href: "/operacoes/capturas", label: "Conversas importadas", grupo: "Entregas", vis: motor },
        { href: "/operacoes/playbooks", label: "Rotinas", vis: motor },
        { href: "/operacoes/metodo", label: "Método", vis: podeVerMetodo },
        { href: "/operacoes/ferramentas", label: "Ferramentas", vis: (s) => motor(s) && s.role !== "reviewer" },
      ],
    },
    {
      id: "financeiro", label: "Financeiro", icon: "wallet", bloco: 2, vis: podeVerFinanceiro,
      abas: [
        { href: "/financeiro", label: "Financeiro da empresa" },
        { href: "/financeiro/pessoal", label: "Financeiro pessoal", vis: podeVerPessoal },
      ],
    },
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
    const abas = d.abas.filter((a) => (!a.vis || a.vis(sess)) && liberada(a.href)).map(({ href, label, exact, semBusca, grupo }) => ({ href, label, exact, semBusca, grupo }));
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
