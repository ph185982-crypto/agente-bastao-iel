// Operações → Ferramentas: os atalhos da equipe (Google Drive, ChatGPT, Canva…) com login e senha para copiar.
// Mesmo cofre dos acessos dos clientes (senha cifrada, cada visualização na auditoria), sem empresa vinculada.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { Acessos } from "@/components/operacoes/Acessos";
import { listarAcessos, podeUsarAcessos, type Acesso } from "@/lib/operacoes/acessos";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ferramentas — Operações — Avanteza" };

export default async function Ferramentas() {
  const sess = await requireUser();
  if (!podeUsarAcessos(sess)) redirect("/operacoes/quadro");
  let itens: Acesso[] = []; let aviso: string | null = null;
  try { itens = await listarAcessos(null); } catch (e) { if (!faltaAtualizarBanco(e)) throw e; aviso = AVISO_BANCO; }
  return (
    <div className="op-tela">
      <PageHeader title="Ferramentas">
        <p className="muted" style={{ marginTop: 6 }}>Os programas que a equipe usa no dia a dia: clique para abrir e copie o login e a senha.</p>
      </PageHeader>
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div>
        : <Acessos inicial={itens} clientId={null} podeEditar categoriaPadrao="drive" textoVazio="Nenhuma ferramenta cadastrada. Use “+ Novo acesso” para incluir o Google Drive, o ChatGPT e as outras." />}
    </div>
  );
}
