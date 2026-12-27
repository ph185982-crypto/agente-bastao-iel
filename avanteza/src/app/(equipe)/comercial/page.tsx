import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { ABA_CALENDARIO, ABA_REUNIAO, CAMINHO_CALENDARIO, abasDoComercial } from "@/lib/comercial/abas";
import { PaginaDepartamento } from "@/components/shell/PaginaDepartamento";
import { ComercialEmbutido } from "@/components/comercial/ComercialEmbutido";
import { AgendaIntegrada } from "@/components/agenda/AgendaIntegrada";
import { ReuniaoComercial } from "@/components/comercial/ReuniaoComercial";
import { infoApresentacao, podeTrocarApresentacao } from "@/lib/apresentacao/apresentacao";
import { podeVerMotor } from "@/lib/motor/acesso";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Comercial — Avanteza" };

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; semana?: string; google?: string }> }) {
  const sess = await requireUser();
  const d = departamento("comercial", sess);
  if (!d) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  // As telas (Conversas, Funil…) ficam no menu lateral, embaixo de Comercial. Atalho antigo desligado (COMERCIAL_ZONA=0)
  // ou sem nenhuma tela do Vendedor IA liberada: página de cartões de sempre.
  const abas = abasDoComercial(d);
  if (abas.length === 0) return <PaginaDepartamento id="comercial" atalhos={[]} />;
  const { aba, semana, google } = await searchParams;
  const inicial = abas.some((a) => a.id === aba) ? (aba as string) : abas[0].id;
  if (inicial === ABA_REUNIAO) return <ReuniaoComercial atual={await infoApresentacao()} podeTrocar={podeTrocarApresentacao(sess)} />;
  if (inicial === ABA_CALENDARIO) {
    return (
      <ComercialEmbutido key="nativa" abas={abas} inicial={inicial}>
        <div className="op-tela">
          {podeVerMotor(sess)
            ? <AgendaIntegrada sess={sess} base={CAMINHO_CALENDARIO} semana={semana} google={google} />
            : <div className="notice" role="status" style={{ marginTop: 12 }}>Seu perfil não vê a Agenda.</div>}
        </div>
      </ComercialEmbutido>
    );
  }
  return <ComercialEmbutido key="quadro" abas={abas} inicial={inicial} />;
}
