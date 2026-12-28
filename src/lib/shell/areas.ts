// Menu da equipe: poucas áreas, cada uma com as suas telas. Fonte única do menu lateral e das páginas da busca
// (Ctrl/Cmd+K). 27/12/2026 (pedido do dono): as faixas de abas no topo das telas saíram; as telas da área aparecem no
// próprio menu, embaixo da área escolhida, com as ferramentas de cada uma. Esconder do menu não apaga a rota.
import type { Session } from "@/lib/session";
import { canUseApp } from "@/lib/session";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { podeVerMotor } from "@/lib/motor/acesso";
import { podeVerFinanceiro, podeVerPessoal } from "@/lib/financeiro/acesso";
import { decisaoOperador } from "@/lib/operador";
import { podeVerMetodo } from "@/lib/metodo/acesso";
import { ABAS as ABAS_FIN, hrefAba } from "@/lib/financeiro/abas";
import { abasDoComercial } from "@/lib/comercial/abas";
import { appsInstitucionais, departamento } from "./departamentos";
import { casa } from "./casa";
import { ABAS_ESTUDIO, hrefEstudio } from "@/lib/estudio/abas";

export { casa };

/** `semBusca`: fica fora da busca (Ctrl/Cmd+K), ex.: Simular contrato. */
/** `grupo`: telas do mesmo grupo viram um item só no menu (com o nome do grupo), que abre as dele quando está em uso. */
/** `tambem`: outros endereços, fora do menu, que acendem este item (ex.: a ficha antiga em Clientes). */
/** `ext`: outro aplicativo (navegação comum); `nova`: abre em outra guia. `manter`: parâmetro do endereço que segue junto. */
export interface Aba { href: string; label: string; exact?: boolean; semBusca?: boolean; grupo?: string; icon?: string; ext?: boolean; nova?: boolean; manter?: string; tambem?: string[] }
export interface Area {
  id: string;
  label: string;
  icon: string;
  href: string;
  exact?: boolean;
  /** Bloco visual do menu: 1 = dia a dia, 2 = departamentos, 3 = sistema. */
  bloco: 1 | 2 | 3;
  /** Telas da área (a primeira é o próprio endereço da área). Só aparecem embaixo dela quando há duas ou mais. */
  abas: Aba[];
}

type Vis = (s: Session) => boolean;
const tudo: Vis = () => true;
const ajustes: Vis = (s) => s.role === "admin" || s.role === "reviewer" || s.apps.includes("marketplaces");

interface Def { id: string; label: string; icon: string; bloco: 1 | 2 | 3; vis?: Vis; abas: (Aba & { vis?: Vis })[] }

function definicoes(sess: Session): Def[] {
  // 07/12 (pedido do dono): o menu lateral fica Início · Marketing · Comercial · Operações · Financeiro · Ajustes.
  // Telas com o mesmo `grupo` aparecem como UM item e, dentro dele, as do grupo (ex.: Conteúdo → Aprovar, Criar…).
  const motor = podeVerMotor;
  // Ferramentas de outros aplicativos entram na área em que são usadas: Conteúdo e Site no Marketing.
  const conteudo = departamento("marketing", sess)?.modulos.find((m) => m.id === "conteudo");
  const site = appsInstitucionais().find((a) => a.id === "site");
  return [
    {
      id: "inicio", label: "Início", icon: "dashboard", bloco: 1,
      abas: [
        { href: "/dashboards", label: "Início", vis: podeVerDashboards },
        // Sem os dashboards, o Início é a lista de ferramentas da pessoa (/central segue no ar para todos).
        { href: "/central", label: "Início", exact: true, vis: (s) => !podeVerDashboards(s) },
      ],
    },
    // 28/12 (pedido do dono): a Agenda saiu de dentro de Operações e do Comercial e virou item próprio.
    { id: "agenda", label: "Agenda", icon: "calendar", bloco: 1, abas: [{ href: "/agenda", label: "Agenda", vis: motor, tambem: ["/operacoes/agenda"] }] },
    {
      id: "marketing", label: "Marketing", icon: "megaphone", bloco: 2, vis: (s) => Boolean(departamento("marketing", s)),
      abas: [
        { href: "/marketing", label: "Campanhas", icon: "chart" },
        ...(conteudo ? ABAS_ESTUDIO.map((a) => ({ href: hrefEstudio(a.id), label: a.nome, icon: a.icon, grupo: conteudo.nome })) : []),
        { href: "/marketing/blog", label: "Blog", icon: "doc" },
        { href: "/marketing/emails", label: "E-mails", icon: "mail" },
        ...(site ? [{ href: site.url, label: "Site", icon: "store", ext: true, nova: true, semBusca: true }] : []),
      ],
    },
    { id: "comercial", label: "Comercial", icon: "briefcase", bloco: 2, vis: (s) => Boolean(departamento("comercial", s)), abas: abasDoMenuComercial(sess) },
    {
      id: "hoje", label: "Operações", icon: "check", bloco: 2,
      abas: [
        // 27/12 (pedido do dono): Operações ficou só com o que a equipe usa. Clientes reúne carteira, canais, marketplaces e
        // acessos na página de cada cliente. Hoje, relatórios, alertas, auditoria, aprovações, entregas e rotinas saíram do
        // menu; os endereços continuam no ar.
        { href: "/operacoes/quadro", icon: "grid", label: "Quadro", vis: motor, tambem: ["/operacoes"] },
        { href: "/operacoes/email", icon: "mail", label: "E-mail", vis: (s) => motor(s) && s.role !== "reviewer" },
        { href: "/operacoes/carteira", icon: "users", label: "Clientes", vis: motor, tambem: ["/clientes", "/operacoes/canais", "/operacoes/relatorios", "/operacoes/entregas", "/operacoes/onboarding", "/relatorios", "/alertas", "/auditoria", "/aprovacoes"] },
        { href: "/operacoes/acessos", icon: "lock", label: "Acessos", vis: (s) => motor(s) && s.role !== "reviewer" },
        { href: "/operacoes/metodo", icon: "flag", label: "Metodologia", vis: podeVerMetodo },
        { href: "/operacoes/ferramentas", icon: "folder", label: "Ferramentas", vis: (s) => motor(s) && s.role !== "reviewer" },
      ],
    },
    {
      id: "financeiro", label: "Financeiro", icon: "wallet", bloco: 2, vis: podeVerFinanceiro,
      abas: [
        ...ABAS_FIN.filter((a) => a.so !== "pessoal").map((a) => ({ href: hrefAba("empresa", a.id), label: a.rotulo, icon: a.icon, manter: "mes" })),
        ...ABAS_FIN.filter((a) => a.so !== "empresa").map((a) => ({ href: hrefAba("pessoal", a.id), label: a.rotulo, icon: a.id ? a.icon : "user", grupo: "Pessoal", manter: "mes", vis: podeVerPessoal })),
      ],
    },
    {
      id: "ajustes", label: "Ajustes", icon: "settings", bloco: 3,
      abas: [
        { href: "/configuracoes", icon: "settings", label: "Ajustes", exact: true, vis: ajustes },
        { href: "/usuarios", icon: "users", label: "Usuários e acessos", vis: (s) => s.role === "admin" },
        { href: "/configuracoes/simular-contrato", icon: "doc", label: "Simular contrato", semBusca: true, vis: (s) => s.role === "admin" },
      ],
    },
  ];
}

/** Telas do Comercial (Conversas, Funil…): a primeira é a entrada /comercial; as outras, /comercial?aba=… */
function abasDoMenuComercial(sess: Session): Aba[] {
  const telas = abasDoComercial(departamento("comercial", sess));
  if (!telas.length) return [{ href: "/comercial", label: "Comercial", exact: true }];
  return telas.map((a, i) => ({ href: i ? `/comercial?aba=${a.id}` : "/comercial", label: a.nome, exact: true, icon: a.icon }));
}

/** Áreas que a sessão vê, cada uma só com as abas que pode abrir (some a área sem nenhuma aba). */
export function areasVisiveis(sess: Session | null): Area[] {
  if (!sess || sess.role === "client") return [];
  // Operador: o middleware decide (Operações e Aprovações do cliente); o menu mostra só o que ele abre.
  const liberada = (href: string) => sess.role !== "operador" || decisaoOperador(href) === "liberar";
  const out: Area[] = [];
  for (const d of definicoes(sess)) {
    if (d.vis && !d.vis(sess)) continue;
    const abas = d.abas.filter((a) => (!a.vis || a.vis(sess)) && liberada(a.href)).map(({ vis: _vis, ...a }): Aba => a);
    if (!abas.length) continue;
    out.push({ id: d.id, label: d.label, icon: d.icon, bloco: d.bloco, href: abas[0].href, exact: abas[0].exact, abas });
  }
  return out;
}

/** Área e aba do endereço atual (a de casamento mais longo). */
export function areaDoCaminho(areas: Area[], path: string, busca = ""): { area: Area; aba: Aba } | null {
  let best: { area: Area; aba: Aba; n: number } | null = null;
  for (const area of areas) for (const aba of area.abas) {
    const n = aba.ext ? 0 : casa(path, aba, busca);
    if (n && (!best || n > best.n)) best = { area, aba, n };
  }
  return best ? { area: best.area, aba: best.aba } : null;
}
