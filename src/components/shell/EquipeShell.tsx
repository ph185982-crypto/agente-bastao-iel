// Casca da equipe (servidor): o AppShell com o menu por departamentos, a busca global (Ctrl/Cmd+K), o usuário e o botão de sair.
import type { ReactNode } from "react";
import type { Session } from "@/lib/session";
import { menuEquipe } from "@/lib/shell/menu";
import { areasVisiveis } from "@/lib/shell/areas";
import { barraCelular } from "@/lib/shell/barra";
import { INICIO_OPERADOR } from "@/lib/operador";
import { Foto } from "@/components/Foto";
import { AppShell } from "./AppShell";
import { SairButton } from "./SairButton";
import { InstalarApp } from "./InstalarApp";
import { NotificacoesSino } from "./NotificacoesSino";
import { BuscaGlobal } from "./BuscaGlobal";
import { acoesRapidas, paginasDoMenu } from "@/lib/busca/paginas";

export function EquipeShell({ sess, children, badges, tag, homeHref, banner }: {
  sess: Session;
  children: ReactNode;
  /** Contadores por área do menu (ex.: { aprovacoes: 3 }). */
  badges?: Record<string, number>;
  tag?: string;
  homeHref?: string;
  banner?: ReactNode;
}) {
  // Páginas e ações rápidas da paleta saem do mesmo menu (mesmos papéis); o resto vem de /api/busca.
  const paginas = paginasDoMenu(sess);
  // A marca leva ao primeiro item do menu (Início; para o operador, o Quadro).
  const inicio = homeHref ?? (sess.role === "operador" ? INICIO_OPERADOR : undefined) ?? menuEquipe(sess)[0]?.items[0]?.href ?? "/central";
  const rapidas = acoesRapidas(sess);
  return (
    <AppShell
      groups={menuEquipe(sess, badges)}
      barra={barraCelular(areasVisiveis(sess))}
      tag={tag}
      homeHref={inicio}
      banner={banner}
      acoesSidebar={<><BuscaGlobal className="sb-busca" paginas={paginas} rapidas={rapidas} /><NotificacoesSino className="sb-sino" /></>}
      acoesBarra={<><BuscaGlobal paginas={paginas} rapidas={rapidas} /><NotificacoesSino /></>}
      bottom={
        <>
          <div className="sb-eu"><Foto tipo="usuario" id="eu" nome={sess.name || sess.email} tamanho={34} /><div className="sb-who" title={sess.email}>{sess.name || sess.email}</div></div>
          <a href="/minha-senha" className="small muted sb-senha">Trocar minha senha</a>
          <InstalarApp />
          <SairButton />
        </>
      }
    >
      {children}
    </AppShell>
  );
}
