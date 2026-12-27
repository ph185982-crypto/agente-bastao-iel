// Operações → Ferramentas: os atalhos da equipe (Google Drive, ChatGPT, Canva…) com login e senha para copiar.
// Mesmo cofre dos acessos dos clientes (senha cifrada, cada visualização na auditoria), sem empresa vinculada.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { Acessos } from "@/components/operacoes/Acessos";
import { listarAcessos, podeUsarAcessos, type Acesso } from "@/lib/operacoes/acessos";
import { versoesImagens } from "@/lib/imagens";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ferramentas — Operações — Avanteza" };

export default async function Ferramentas() {
  const sess = await requireUser();
  if (!podeUsarAcessos(sess)) redirect("/operacoes/quadro");
  let itens: Acesso[] = []; let aviso: string | null = null;
  try { itens = await listarAcessos(null); } catch (e) { if (!faltaAtualizarBanco(e)) throw e; aviso = AVISO_BANCO; }
  const logos = await versoesImagens("ferramenta");
  return (
    <div className="op-tela">
      <PageHeader title="Ferramentas" />
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div>
        : <Acessos inicial={itens} clientId={null} podeEditar logos={logos} trocarLogo categoriaPadrao="outro" novo="+ Nova ferramenta" textoVazio="Nenhuma ferramenta cadastrada." />}
    </div>
  );
}
