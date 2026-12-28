import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { ABA_CALENDARIO, ABA_REUNIAO, abasDoComercial } from "@/lib/comercial/abas";
import { PaginaDepartamento } from "@/components/shell/PaginaDepartamento";
import { ComercialEmbutido } from "@/components/comercial/ComercialEmbutido";
import { caminhoDoComercial, enderecoDaAgenda } from "@/lib/agenda/integrada-base";
import { ReuniaoComercial } from "@/components/comercial/ReuniaoComercial";
import { infoApresentacao, podeTrocarApresentacao } from "@/lib/apresentacao/apresentacao";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Comercial — Avanteza" };

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string; ir?: string; semana?: string; google?: string }> }) {
  const sess = await requireUser();
  const { aba, ir, ...agenda } = await searchParams;
  if (aba === ABA_CALENDARIO) redirect(enderecoDaAgenda(agenda)); // endereço antigo: a Agenda saiu daqui em 28/12/2026
  const d = departamento("comercial", sess);
  if (!d) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  // As telas (Conversas, Funil…) ficam no menu lateral, embaixo de Comercial. Atalho antigo desligado (COMERCIAL_ZONA=0)
  // ou sem nenhuma tela do Vendedor IA liberada: página de cartões de sempre.
  const abas = abasDoComercial(d);
  if (abas.length === 0) return <PaginaDepartamento id="comercial" atalhos={[]} />;
  const inicial = abas.some((a) => a.id === aba) ? (aba as string) : abas[0].id;
  if (inicial === ABA_REUNIAO) return <ReuniaoComercial atual={await infoApresentacao()} podeTrocar={podeTrocarApresentacao(sess)} />;
  const destino = caminhoDoComercial(ir); // ex.: a oportunidade aberta pela Agenda
  return <ComercialEmbutido key={destino ?? "quadro"} abas={abas} inicial={inicial} ir={destino} />;
}
