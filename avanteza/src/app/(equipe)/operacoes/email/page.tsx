// Operações → E-mail (27/12/2026): a caixa do Gmail de quem está logado, dentro da Central. Cada pessoa só vê a própria.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { VARIAVEIS_GOOGLE } from "@/lib/agenda/google";
import { AVISO_BANCO } from "@/lib/operacoes/banco";
import { estadoEmail } from "@/lib/email/conexao";
import { CaixaEmail } from "@/components/email/CaixaEmail";
import { ConectarGmail } from "@/components/email/ConectarGmail";
import "@/components/operacoes/operacoes.css";
import "@/components/email/email.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "E-mail — Operações — Avanteza" };

export default async function EmailPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeTrabalharMotor(sess)) redirect("/central");
  const { google } = await searchParams;
  const estado = await estadoEmail(sess.email);
  const avisos: Record<string, string> = {
    negado: "A conexão foi cancelada na tela do Google.",
    expirou: "A conexão demorou demais. Clique em Conectar de novo.",
    conta: `Você entrou no Google com outra conta. Conecte de novo com ${sess.email}.`,
    sem_escopo: "A permissão do Gmail não foi marcada na tela do Google. Conecte de novo e marque a caixa do Gmail.",
    erro: "O Google não concluiu a conexão. Tente de novo; se repetir, avise o administrador.",
    sem_config: `O app do Google ainda não foi configurado na Central (${VARIAVEIS_GOOGLE.join(" e ")}).`,
  };
  const aviso = google && Object.hasOwn(avisos, google) ? avisos[google] : null;
  if (estado.conectado && estado.configurado) return <div className="op-tela"><CaixaEmail eu={sess.email} aviso={aviso} /></div>;
  return (
    <div className="op-tela">
      <PageHeader title="E-mail" />
      <ConectarGmail eu={sess.email} aviso={!estado.banco ? AVISO_BANCO : !estado.configurado ? avisos.sem_config : aviso} pode={estado.banco && estado.configurado} />
    </div>
  );
}
