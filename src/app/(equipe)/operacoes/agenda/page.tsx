// Endereço antigo da Agenda (28/12/2026 ela foi para o menu principal, em /agenda).
import { redirect } from "next/navigation";
import { enderecoDaAgenda } from "@/lib/agenda/integrada-base";

export default async function AgendaAntiga({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  redirect(enderecoDaAgenda(await searchParams));
}
