// Operações → Agenda (07/12; integrada em 09/12): a semana com o Google Agenda de quem está logado, as reuniões semanais
// de cada cliente ativo e as ligações que a IA marcou no Vendedor IA. A mesma tela aparece em Comercial → Calendário.
// O Calendário de entregas antigo continua em /operacoes/calendario (só saiu do menu).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { podeVerMotor } from "@/lib/motor/acesso";
import { AgendaIntegrada } from "@/components/agenda/AgendaIntegrada";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda — Operações — Avanteza" };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  return (
    <div className="op-tela">
      <PageHeader title="Agenda">
        <p className="muted" style={{ marginTop: 6 }}>Sua agenda do Google, as reuniões semanais de cada cliente e as ligações que a IA marcou, numa semana só.</p>
      </PageHeader>
      <AgendaIntegrada sess={sess} base="/operacoes/agenda" semana={sp.semana} google={sp.google} />
    </div>
  );
}
