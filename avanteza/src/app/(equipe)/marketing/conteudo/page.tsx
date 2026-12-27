import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { ABAS_ESTUDIO, abaEstudio, hrefEstudio } from "@/lib/estudio/abas";
import { EstudioEmbutido } from "@/components/estudio/EstudioEmbutido";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conteúdo — Avanteza" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!departamento("marketing", sess)?.modulos.some((m) => m.id === "conteudo")) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso ao Conteúdo."));
  const { aba, ...outros } = await searchParams;
  const atual = abaEstudio(typeof aba === "string" ? aba : undefined);
  // O que mais vier no endereço (volta de uma conexão, aviso do celular) segue para o Estúdio.
  const extra = new URLSearchParams(Object.entries(outros).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  if (!atual) redirect(`${hrefEstudio(ABAS_ESTUDIO[0].id)}${extra ? `&${extra}` : ""}`);
  return <EstudioEmbutido inicial={atual.id} extra={extra} />;
}
