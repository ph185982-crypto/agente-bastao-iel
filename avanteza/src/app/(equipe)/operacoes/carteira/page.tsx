// Operações → Clientes: todos os clientes num lugar só (Carteira, Canais e contas e Marketplaces). Cada cartão abre a página do cliente.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { spDate } from "@/lib/dates";
import { PageHeader } from "@/components/shell/GlassCard";
import { ListaClientes } from "@/components/operacoes/ListaClientes";
import { podeVerMotor } from "@/lib/motor/acesso";
import { listarCancelados } from "@/lib/operacoes/cancelar-cliente";
import { listarClientes } from "@/lib/operacoes/clientes";
import "@/components/motor/motor.css";
import "@/components/operacoes/operacoes.css";
import "@/components/operacoes/clientes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Clientes — Operações — Avanteza" };

export default async function Clientes() {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const admin = sess.role === "admin";
  const [itens, cancelados] = await Promise.all([listarClientes(spDate()), admin ? listarCancelados() : []]);
  return (
    <div className="op-tela">
      <PageHeader title="Clientes" actions={admin ? <Link className="btn btn-orange" href="/clientes#novo">+ Novo cliente</Link> : undefined} />
      <ListaClientes itens={itens} admin={admin} cancelados={cancelados} />
    </div>
  );
}
