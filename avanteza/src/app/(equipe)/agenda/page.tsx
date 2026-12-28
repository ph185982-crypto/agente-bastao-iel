// Agenda (menu principal desde 28/12/2026, pedido do dono; antes ficava em Operações e em Comercial → Calendário): a semana
// com o Google Agenda de quem está logado, as reuniões semanais dos clientes e as consultorias que a IA marcou.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { podeVerMotor } from "@/lib/motor/acesso";
import { canUseApp } from "@/lib/session";
import { AgendaIntegrada } from "@/components/agenda/AgendaIntegrada";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda — Avanteza" };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  return (
    <div className="op-tela">
      <PageHeader title="Agenda">
        <p className="muted" style={{ marginTop: 6 }}>
          Sua agenda do Google{canUseApp(sess, "vendas") ? ", as reuniões semanais dos clientes e as consultorias marcadas pela IA" : " e as reuniões semanais dos clientes"}, num lugar só.
        </p>
      </PageHeader>
      <AgendaIntegrada sess={sess} base="/agenda" ver={sp.ver} dia={sp.dia ?? sp.semana} google={sp.google} />
    </div>
  );
}
