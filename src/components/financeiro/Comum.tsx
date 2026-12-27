// Peças compartilhadas das telas do Financeiro (servidor): cabeçalho da área (as telas estão no menu lateral, lib/financeiro/abas.ts), seletor de mês, avisos, campos ocultos.
import Link from "next/link";
import { PageHeader } from "@/components/shell/GlassCard";
import { somarMeses, rotuloMes, mesDe, hojeBrasilia } from "@/lib/financeiro/periodo";
import type { EscopoFin } from "@/lib/financeiro/acesso";
import type { Fonte } from "@/lib/financeiro";
import { ABAS, abasDoEscopo, baseDe, hrefAba, type AbaDef, type AbaId } from "@/lib/financeiro/abas";

export { ABAS, abasDoEscopo, baseDe, hrefAba, type AbaDef, type AbaId };

export function Aviso({ titulo, texto, tipo = "danger" }: { titulo: string; texto: string; tipo?: "danger" | "" }) {
  return (
    <div className={`notice ${tipo}`} role="status" style={{ marginTop: 12 }}>
      <b>{titulo}</b>
      <p className="small muted" style={{ margin: "4px 0 0" }}>{texto}</p>
    </div>
  );
}

/** Rótulos legíveis dos modelos do livro-razão (Histórico). */
export const ROTULO_ENTIDADE: Record<string, string> = {
  Transacao: "Lançamento", ReceitaPrevistaMax: "Receita prevista", ContaPagarMax: "Conta a pagar", DividaMax: "Dívida", OrcamentoMax: "Orçamento",
  MetaFinanceiraMax: "Meta", AporteMetaMax: "Aporte de meta", ContratoReceita: "Contrato de receita", ContratoDespesa: "Contrato de despesa",
};

/** Aviso honesto quando a fonte não respondeu (nunca mostra zero no lugar do dado). */
export function FonteAviso({ f }: { f: Fonte<unknown> }) {
  if (f.estado === "ok") return null;
  return <Aviso titulo={f.estado === "nao-configurado" ? "Financeiro não configurado" : "Vendedor IA indisponível"} texto={`${f.motivo} Os dados do Financeiro voltam quando a conexão normalizar.`} />;
}

export function Cabecalho({ escopo, aba, mes, podePessoal, seletorMes = true }: { escopo: EscopoFin; aba: AbaId; mes: string; podePessoal: boolean; seletorMes?: boolean }) {
  const ehAtual = mes === mesDe(hojeBrasilia());
  return (
    <>
      <PageHeader
        title="Financeiro"
        actions={podePessoal ? (
          <nav className="tabs fin-escopo" aria-label="Qual financeiro">
            {(["empresa", "pessoal"] as const).map((e) => (
              <Link key={e} href={hrefAba(e, abasDoEscopo(e).some((a) => a.id === aba) ? aba : "", seletorMes && mes !== mesDe(hojeBrasilia()) ? mes : undefined)} aria-current={escopo === e ? "page" : undefined}>{e === "empresa" ? "Empresa" : "Pessoal"}</Link>
            ))}
          </nav>
        ) : undefined}
      >
        <p className="muted small" style={{ marginTop: 6 }}>
          {escopo === "pessoal" ? "Suas finanças pessoais, separadas da empresa. Só você vê." : "Empresa Avanteza. Mesma base do Max, no WhatsApp."}
        </p>
      </PageHeader>
      {seletorMes && (
        <div className="mes-nav" role="group" aria-label="Mês">
          <Link className="btn btn-ghost btn-sm" href={hrefAba(escopo, aba, somarMeses(mes, -1))} aria-label="Mês anterior">‹</Link>
          <strong>{rotuloMes(mes)}</strong>
          <Link className="btn btn-ghost btn-sm" href={hrefAba(escopo, aba, somarMeses(mes, 1))} aria-label="Próximo mês">›</Link>
          {!ehAtual && <Link className="btn btn-ghost btn-sm" href={hrefAba(escopo, aba)}>Mês atual</Link>}
        </div>
      )}
    </>
  );
}

/** Campos ocultos que toda ação do Financeiro leva: operação, área, id e para onde voltar. */
export function Ocultos({ op, escopo, id, voltar, para }: { op: string; escopo: EscopoFin; id?: string; voltar: string; para?: string }) {
  return (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="escopo" value={escopo} />
      <input type="hidden" name="voltar" value={voltar} />
      {id && <input type="hidden" name="id" value={id} />}
      {para && <input type="hidden" name="para" value={para} />}
    </>
  );
}

export const destinoReclassificar = (escopo: EscopoFin) => (escopo === "empresa" ? "pessoal" : "empresa");
export const rotuloArea = (e: EscopoFin) => (e === "empresa" ? "Empresa" : "Pessoal");

/** Data ISO (com ou sem hora) → AAAA-MM-DD para <input type=date>. */
export const soData = (iso: string) => iso.slice(0, 10);
