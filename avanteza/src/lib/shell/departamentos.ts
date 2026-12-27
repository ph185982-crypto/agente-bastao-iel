// Departamentos da Central e os módulos de cada um. Fonte única do menu lateral, das páginas de entrada
// (/operacoes, /comercial, /marketing, /financeiro) e da Central de ferramentas.
import { apps, getApp, hrefDoApp } from "@/lib/apps";
import { MODULOS_ZONA, zonaComercialLigada } from "@/lib/comercial/zona";
import { canUseApp, type Session } from "@/lib/session";
import { podeVerPessoal, podeVerFinanceiro } from "@/lib/financeiro/acesso";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { podeVerEntregas } from "@/lib/entregas/acesso";
import { podeVerMotor } from "@/lib/motor/acesso";
import { podeVerMarketing } from "@/lib/marketing/acesso";
import { podeVerMetodo } from "@/lib/metodo/acesso";

export type DepId = "operacoes" | "comercial" | "marketing" | "financeiro";
/** O que o usuário precisa poder para ver o módulo. */
type Requisito = { app: string } | "dashboards" | "financeiro" | "pessoal" | "entregas" | "motor" | "marketing" | "metodo";

export interface Modulo {
  id: string;
  nome: string;
  descricao: string;
  icon: string;
  href: string;
  /** Abre outro aplicativo (login único) em vez de uma tela desta Central. */
  externo?: boolean;
  requer: Requisito;
}
export interface Departamento {
  id: DepId;
  nome: string;
  icon: string;
  href: string;
  descricao: string;
  modulos: Modulo[];
}

function appModulo(id: string, nome: string, icon: string, descricao: string): Modulo {
  const a = getApp(id);
  return { id, nome, icon, descricao, href: a ? hrefDoApp(a) : "/central", externo: Boolean(a?.url), requer: { app: id } };
}

export function departamentos(): Departamento[] {
  return [
    {
      id: "operacoes", nome: "Operações", icon: "truck", href: "/operacoes",
      descricao: "O que fazer hoje, para quem e até quando: entregas de cada cliente, carteira, agenda e rotinas.",
      modulos: [
        { id: "hoje", nome: "Hoje", icon: "check", href: "/operacoes", descricao: "Sua fila do dia: atrasadas, hoje e próximos 7 dias, com ações rápidas.", requer: "motor" },
        { id: "carteira", nome: "Carteira", icon: "shield", href: "/operacoes/carteira", descricao: "Saúde de cada cliente (semáforo), motivos e próximos marcos.", requer: "motor" },
        { id: "agenda", nome: "Agenda", icon: "calendar", href: "/operacoes/agenda", descricao: "Sua agenda do Google: reuniões da semana e nova reunião com Meet e convites.", requer: "motor" },
        { id: "capturas", nome: "Conversas importadas", icon: "chat", href: "/operacoes/capturas", descricao: "Conversas do WhatsApp (Max e exportadas) viram combinados e ações dos clientes.", requer: "motor" },
        { id: "onboarding", nome: "Onboarding", icon: "flag", href: "/operacoes/onboarding", descricao: "Contratos assinados viram cliente, serviços, plano, acesso e receita — com o andamento de cada um.", requer: "motor" },
        { id: "aprovacoes", nome: "Aprovações", icon: "check", href: "/operacoes/aprovacoes", descricao: "Do cliente (peças e criativos) e da automação (ações dos marketplaces).", requer: "motor" },
        { id: "relatorios-clientes", nome: "Relatórios", icon: "doc", href: "/operacoes/relatorios", descricao: "Relatórios semanais de cada cliente (PDF) e diários dos marketplaces.", requer: "motor" },
        { id: "playbooks", nome: "Rotinas", icon: "list", href: "/operacoes/playbooks", descricao: "Serviços vendidos, tarefas-modelo, prazos e recorrências.", requer: "motor" },
        { id: "metodo", nome: "Método", icon: "doc", href: "/operacoes/metodo", descricao: "Trilha de treinamento da equipe: aulas, passo a passo de cada tarefa e prova.", requer: "metodo" },
        { id: "canais", nome: "Canais dos clientes", icon: "signal", href: "/operacoes/canais", descricao: "Contas de anúncios de cada cliente (Meta ou Windsor.ai) e o estado da conexão.", requer: "dashboards" },
        { id: "funil-entrega", nome: "Entregas", icon: "truck", href: "/operacoes/entregas", descricao: "Quadro por etapa e pilar, renovações e modelos das entregas aos clientes.", requer: "entregas" },
        { id: "clientes", nome: "Clientes", icon: "users", href: "/clientes", descricao: "Cadastro, plano de ação, reuniões e o Portal do cliente.", requer: { app: "marketplaces" } },
        { id: "marketplaces", nome: "Marketplaces", icon: "store", href: "/", descricao: "Contas de Mercado Livre, Shopee e TikTok Shop: visão geral, alertas e aprovações.", requer: { app: "marketplaces" } },
      ],
    },
    {
      id: "comercial", nome: "Comercial", icon: "briefcase", href: "/comercial",
      descricao: zonaComercialLigada()
        ? "Oportunidades, contatos, contratos e o Vendedor IA, aqui mesmo em /comercial (login único)."
        : "Vendedor IA e contratos — hoje como atalhos com login único.",
      modulos: zonaComercialLigada()
        ? [
          // Telas do Vendedor IA sob /comercial (reescrita): navegação "dura" (outro aplicativo). Sem sessão lá, o
          // próprio Vendedor IA manda para /sso/authorize?app=vendas&return=<tela>.
          // Calendário (09/12/2026): é a Agenda integrada desta Central (aba nativa em /comercial), não mais a tela do Vendedor IA.
          ...MODULOS_ZONA.map((m): Modulo => (m.id === "com-calendario"
            ? { id: m.id, nome: m.nome, icon: m.icon, descricao: "Sua agenda do Google, as reuniões semanais dos clientes e as ligações que a IA marcou.", href: "/comercial?aba=calendario", requer: { app: "vendas" } }
            : { id: m.id, nome: m.nome, icon: m.icon, descricao: m.descricao, href: m.caminho, externo: true, requer: { app: "vendas" } })),
        ]
        : [
          appModulo("vendas", "Vendedor IA", "chat", "Atendimento e prospecção no WhatsApp com IA."),
          appModulo("contratos", "Contratos", "doc", "Geração de contratos e assinatura digital."),
        ],
    },
    {
      id: "marketing", nome: "Marketing", icon: "megaphone", href: "/marketing",
      descricao: "O marketing da própria Avanteza: campanhas na Meta, anúncios que mais convertem e conteúdo.",
      modulos: [
        { id: "anuncios", nome: "Campanhas da Avanteza", icon: "chart", href: "/marketing", descricao: "Investimento, leads, qualificados, reuniões, ROAS e a análise de cada anúncio, com o criativo.", requer: "dashboards" },
        // Estúdio sob o domínio da Central (/estudio, reescrita em lib/estudio/zona.ts).
        { id: "conteudo", nome: "Conteúdo", icon: "pen", href: "/estudio", externo: true, descricao: "Produção e publicação para Instagram e LinkedIn.", requer: { app: "conteudo" } },
        // Blog e E-mails (12/2026): quem enxerga o Marketing lê; publicar, enviar e configurar é só do administrador.
        { id: "blog", nome: "Blog", icon: "doc", href: "/marketing/blog", descricao: "Posts do blog da Avanteza: o que a IA escreveu para aprovar, o que está no ar e as fontes de notícia.", requer: "marketing" },
        { id: "emails", nome: "E-mails", icon: "mail", href: "/marketing/emails", descricao: "Campanhas de e-mail para quem se inscreveu no blog e a lista de inscritos.", requer: "marketing" },
      ],
    },
    {
      id: "financeiro", nome: "Financeiro", icon: "wallet", href: "/financeiro",
      descricao: "Receitas, despesas, contas, contratos, DRE e metas da Avanteza.",
      modulos: [
        { id: "fin-visao", nome: "Financeiro da empresa", icon: "wallet", href: "/financeiro", descricao: "Resultado do mês, previstos e gráfico diário.", requer: "financeiro" },
        { id: "fin-lanc", nome: "Lançamentos", icon: "list", href: "/financeiro/lancamentos", descricao: "Extrato com busca e filtros; criar, editar, confirmar e reclassificar.", requer: "financeiro" },
        { id: "fin-contas", nome: "Contas a pagar", icon: "bell", href: "/financeiro/contas", descricao: "Vencimentos, pagamento e cancelamento.", requer: "financeiro" },
        { id: "fin-receber", nome: "A receber", icon: "check", href: "/financeiro/receber", descricao: "Receitas previstas, baixa e perdas.", requer: "financeiro" },
        { id: "fin-contratos", nome: "Contratos recorrentes", icon: "doc", href: "/financeiro/contratos", descricao: "Mensalidades e parcelados com o andamento das parcelas.", requer: "financeiro" },
        { id: "fin-dre", nome: "DRE", icon: "chart", href: "/financeiro/dre", descricao: "Demonstração do resultado mensal.", requer: "financeiro" },
        { id: "fin-metas", nome: "Metas", icon: "flag", href: "/financeiro/metas", descricao: "Meta mensal de receita e metas de poupança.", requer: "financeiro" },
        { id: "fin-cat", nome: "Categorias", icon: "folder", href: "/financeiro/categorias", descricao: "Onde o dinheiro entra e sai.", requer: "financeiro" },
        { id: "fin-pessoal", nome: "Pessoal", icon: "lock", href: "/financeiro/pessoal", descricao: "Finanças pessoais do dono, separadas da empresa. Só você vê.", requer: "pessoal" },
      ],
    },
  ];
}

export function moduloVisivel(sess: Session | null, m: Modulo): boolean {
  const r = m.requer;
  if (r === "dashboards") return podeVerDashboards(sess);
  if (r === "financeiro") return podeVerFinanceiro(sess);
  if (r === "pessoal") return podeVerPessoal(sess);
  if (r === "entregas") return podeVerEntregas(sess);
  if (r === "motor") return podeVerMotor(sess);
  if (r === "marketing") return podeVerMarketing(sess);
  if (r === "metodo") return podeVerMetodo(sess);
  return canUseApp(sess, r.app);
}

/** Departamentos com só os módulos que o usuário pode abrir (some o departamento sem nenhum módulo). */
export function departamentosVisiveis(sess: Session | null): Departamento[] {
  if (!sess || sess.role === "client") return [];
  return departamentos()
    .map((d) => ({ ...d, modulos: d.modulos.filter((m) => moduloVisivel(sess, m)) }))
    .filter((d) => d.modulos.length > 0);
}

export function departamento(id: DepId, sess: Session | null): Departamento | undefined {
  return departamentosVisiveis(sess).find((d) => d.id === id);
}

/** Aplicativos externos (Site) que a Central de ferramentas ainda lista. */
export const appsInstitucionais = () => apps().filter((a) => a.external);
