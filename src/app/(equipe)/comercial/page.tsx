import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { zonaComercialLigada } from "@/lib/comercial/zona";
import { PaginaDepartamento } from "@/components/shell/PaginaDepartamento";
import { ComercialEmbutido, type AbaComercial } from "@/components/comercial/ComercialEmbutido";
import { AgendaIntegrada } from "@/components/agenda/AgendaIntegrada";
import { podeVerMotor } from "@/lib/motor/acesso";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Comercial — Avanteza" };

/** Ordem das abas: Conversas primeiro (é onde o Comercial abre), depois o resto. */
const ORDEM_ABAS = ["com-conversas", "com-funil", "com-contatos", "com-calendario", "com-contratos"];

const idCurto = (id: string) => id.replace(/^com-/, "");

/**
 * Calendário (09/12/2026): a Agenda integrada da Central (Google + reuniões semanais dos clientes + ligações da IA), a mesma
 * de Operações → Agenda, desenhada aqui mesmo com as abas no topo. A tela antiga do Vendedor IA (/comercial/agenda) segue no ar.
 */
const ABA_CALENDARIO = "calendario";
const CAMINHO_CALENDARIO = "/comercial?aba=calendario";

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; semana?: string; google?: string }> }) {
  const sess = await requireUser();
  const d = departamento("comercial", sess);
  if (!d) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  // Atalho antigo desligado (COMERCIAL_ZONA=0) ou sem nenhuma tela do Vendedor IA liberada: página de cartões de sempre.
  const naZona = d.modulos.filter((m) => m.href.startsWith("/comercial/") || m.href.startsWith("/comercial?"));
  if (!zonaComercialLigada() || naZona.length === 0) return <PaginaDepartamento id="comercial" atalhos={[]} />;

  const abas: AbaComercial[] = naZona
    .map((m) => (idCurto(m.id) === ABA_CALENDARIO
      ? { id: ABA_CALENDARIO, nome: m.nome, caminho: CAMINHO_CALENDARIO, nativa: true }
      : { id: idCurto(m.id), nome: m.nome, caminho: m.href }))
    .sort((a, b) => {
      const ia = ORDEM_ABAS.indexOf(`com-${a.id}`), ib = ORDEM_ABAS.indexOf(`com-${b.id}`);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  const { aba, semana, google } = await searchParams;
  const inicial = abas.some((a) => a.id === aba) ? (aba as string) : abas[0].id;
  if (inicial === ABA_CALENDARIO) {
    return (
      <ComercialEmbutido abas={abas} inicial={inicial}>
        <div className="op-tela">
          {podeVerMotor(sess)
            ? <AgendaIntegrada sess={sess} base={CAMINHO_CALENDARIO} semana={semana} google={google} />
            : <div className="notice" role="status" style={{ marginTop: 12 }}>Seu perfil não vê a Agenda.</div>}
        </div>
      </ComercialEmbutido>
    );
  }
  return <ComercialEmbutido abas={abas} inicial={inicial} />;
}
