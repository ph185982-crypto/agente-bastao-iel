import Link from "next/link";
import { EquipeShell } from "./shell/EquipeShell";
import type { Session } from "@/lib/session";

/** Casca do painel Marketplaces: o menu da equipe com os contadores de aprovações e alertas + faixas de estado. */
export function Shell({
  children,
  sess,
  counts,
  paused,
  dryRun,
}: {
  children: React.ReactNode;
  sess: Session;
  counts: { approvals: number; alerts: number };
  paused: boolean;
  dryRun: boolean;
}) {
  const reviewer = sess.role === "reviewer";
  // Aprovações e Alertas viraram abas (Aprovações → "Da automação"; Marketplaces → "Alertas"): o menu mostra os contadores.
  const badges = { aprovacoes: counts.approvals, marketplaces: counts.alerts };
  const banner = (reviewer || paused || dryRun) && (
    <>
      {reviewer && (
        <div className="banner" role="status">
          Acesso de revisão — somente leitura. Você pode navegar, cadastrar um cliente de teste e gerar o link de autorização.
        </div>
      )}
      {(paused || dryRun) && (
        <div className={`banner${paused ? " orange" : ""}`} role="status">
          {paused ? "PAUSA GERAL ATIVA — nenhuma ação de escrita será executada." : "Modo simulação ativo — ações aprovadas são apenas simuladas."}{" "}
          <Link href="/configuracoes" style={{ fontWeight: 800 }}>Alterar</Link>
        </div>
      )}
    </>
  );
  if (sess.role === "operador") return <EquipeShell sess={sess} homeHref="/operacoes/quadro">{children}</EquipeShell>;
  return (
    <EquipeShell sess={sess} badges={badges} banner={banner || undefined}>
      {children}
    </EquipeShell>
  );
}
