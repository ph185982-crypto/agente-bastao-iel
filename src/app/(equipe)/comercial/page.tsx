import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { zonaComercialLigada } from "@/lib/comercial/zona";
import { PaginaDepartamento } from "@/components/shell/PaginaDepartamento";
import { ComercialEmbutido, type AbaComercial } from "@/components/comercial/ComercialEmbutido";

export const metadata: Metadata = { title: "Comercial — Avanteza" };

/** Ordem das abas: Conversas primeiro (é onde o Comercial abre), depois o resto. */
const ORDEM_ABAS = ["com-conversas", "com-leads", "com-oportunidades", "com-contatos", "com-tarefas", "com-calendario", "com-contratos"];

const idCurto = (id: string) => id.replace(/^com-/, "");

export default async function Page({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const sess = await requireUser();
  const d = departamento("comercial", sess);
  if (!d) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  // Atalho antigo desligado (COMERCIAL_ZONA=0) ou sem nenhuma tela do Vendedor IA liberada: página de cartões de sempre.
  const naZona = d.modulos.filter((m) => m.href.startsWith("/comercial/"));
  if (!zonaComercialLigada() || naZona.length === 0) return <PaginaDepartamento id="comercial" atalhos={[]} />;

  const abas: AbaComercial[] = naZona
    .map((m) => ({ id: idCurto(m.id), nome: m.nome, caminho: m.href }))
    .sort((a, b) => {
      const ia = ORDEM_ABAS.indexOf(`com-${a.id}`), ib = ORDEM_ABAS.indexOf(`com-${b.id}`);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  const { aba } = await searchParams;
  const inicial = abas.some((a) => a.id === aba) ? (aba as string) : abas[0].id;
  return <ComercialEmbutido abas={abas} inicial={inicial} />;
}
