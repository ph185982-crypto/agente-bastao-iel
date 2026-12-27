// Operações → Acessos (08/12): todos os logins e senhas da operação num lugar só — ferramentas da equipe e as contas de cada
// empresa ativa —, com busca e "Importar lista". Mesmo cofre da Carteira e de Ferramentas (senha cifrada; cada visualização
// fica na auditoria). Quem vê: administrador, membro e operador.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/shell/GlassCard";
import { CofreGeral, type GrupoCofre } from "@/components/operacoes/CofreGeral";
import { empresasDoCofre, listarTodosAcessos, podeUsarAcessos } from "@/lib/operacoes/acessos";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Acessos — Operações — Avanteza" };

export default async function AcessosGerais() {
  const sess = await requireUser();
  if (!podeUsarAcessos(sess)) redirect("/operacoes/quadro");
  let grupos: GrupoCofre[] = []; let aviso: string | null = null;
  try {
    const [itens, empresas] = await Promise.all([listarTodosAcessos(), empresasDoCofre()]);
    const doGrupo = (id: string | null) => itens.filter((a) => a.client_id === id);
    // Ferramentas da equipe primeiro; depois as empresas com acessos; por último as que ainda não têm nenhum.
    const comItens = empresas.map((e) => ({ id: e.id, nome: e.nome, itens: doGrupo(e.id) }));
    grupos = [
      { id: null, nome: "Ferramentas da equipe", itens: doGrupo(null) },
      ...comItens.filter((g) => g.itens.length),
      ...comItens.filter((g) => !g.itens.length),
    ];
  } catch (e) { if (!faltaAtualizarBanco(e)) throw e; aviso = AVISO_BANCO; }
  return (
    <div className="op-tela">
      <PageHeader title="Acessos">
        <p className="muted" style={{ marginTop: 6 }}>Logins e senhas das contas de cada empresa e das ferramentas da equipe. Copie com um clique; cada senha vista fica registrada.</p>
      </PageHeader>
      {aviso ? <div className="notice" role="status" style={{ marginTop: 14 }}>{aviso}</div> : <CofreGeral grupos={grupos} podeEditar />}
    </div>
  );
}
