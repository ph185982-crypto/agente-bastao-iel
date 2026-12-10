// Ajustes → Simular contrato (só administrador): grava um "contrato assinado" de teste pelo mesmo caminho do ClickSign,
// para conferir o onboarding sem contrato real. Em produção, com confirmação dupla. Saiu de Onboarding e da busca (etapa 5).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { rawQuery } from "@/lib/db/client";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import { emProducao, FRASE_PRODUCAO } from "@/lib/eventos/simulacao";
import { spDate } from "@/lib/dates";
import { simularContratoForm } from "@/app/(equipe)/operacoes/onboarding/actions";
import "@/components/motor/motor.css";
import "@/components/capturas/capturas.css";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const metadata: Metadata = { title: "Simular contrato — Ajustes — Avanteza" };

export default async function SimularContrato({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (sess.role !== "admin") notFound();
  const sp = await searchParams;
  const prod = emProducao();
  const catalogo = await rawQuery<{ slug: string; name: string }>("select slug, name from avanteza.service_catalog where active and slug <> 'onboarding' order by position, name");
  return (
    <>
      <PageHeader title="Simular contrato">
        <p className="muted" style={{ marginTop: 6 }}>Cria um contrato assinado de teste. O resultado aparece em Hoje → Onboarding.</p>
      </PageHeader>
      <Flash sp={sp} />
        <section className="mt-sec" aria-labelledby="simular">
                    <form action={simularContratoForm} className="cp-box ob-form stack">
            {prod && (
              <p className="notice ob-aviso" role="alert" style={{ margin: 0 }}>
                Você está em PRODUÇÃO: isto cria um cliente real, o acesso dele ao Portal do cliente e as ações no Motor. Use só para testar e apague depois.
              </p>
            )}
            <div className="fgrid">
              <div className="field"><label htmlFor="s-rs">Razão social</label><input id="s-rs" name="razaoSocial" required maxLength={200} placeholder="Loja Exemplo Comércio Ltda" /></div>
              <div className="field"><label htmlFor="s-nf">Nome fantasia</label><input id="s-nf" name="nomeFantasia" maxLength={200} placeholder="Loja Exemplo" /></div>
              <div className="field"><label htmlFor="s-cnpj">CNPJ</label><input id="s-cnpj" name="cnpj" inputMode="numeric" maxLength={20} placeholder="00.000.000/0001-00" /></div>
              <div className="field"><label htmlFor="s-rep">Representante</label><input id="s-rep" name="representante" maxLength={160} /></div>
              <div className="field"><label htmlFor="s-email">E-mail do cliente (acesso ao Portal do cliente)</label><input id="s-email" name="emailCliente" type="email" maxLength={200} /></div>
              <div className="field"><label htmlFor="s-tel">Telefone</label><input id="s-tel" name="telefoneCliente" maxLength={40} /></div>
              <div className="field"><label htmlFor="s-mod">Modelo do contrato</label><input id="s-mod" name="modelo" maxLength={120} defaultValue="Prestação de serviços" /></div>
              <div className="field"><label htmlFor="s-plano">Plano</label><input id="s-plano" name="plano" maxLength={120} placeholder="Essencial" /></div>
              <div className="field"><label htmlFor="s-val">Valor mensal (R$)</label><input id="s-val" name="valorMensal" inputMode="decimal" placeholder="2500" /></div>
              <div className="field"><label htmlFor="s-dur">Duração (meses)</label><input id="s-dur" name="duracaoMeses" type="number" min={1} max={120} defaultValue={12} /></div>
              <div className="field"><label htmlFor="s-ini">Início</label><input id="s-ini" name="inicioEm" type="date" defaultValue={spDate()} /></div>
              <div className="field"><label htmlFor="s-venc">Dia do vencimento</label><input id="s-venc" name="vencimentoDia" type="number" min={1} max={31} defaultValue={10} /></div>
            </div>
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 700, marginBottom: 6 }}>Serviços contratados</legend>
              <div className="ob-servicos">
                {catalogo.map((c) => <label key={c.slug} className="check"><input type="checkbox" name="servicos" value={c.slug} defaultChecked={c.slug === "marketplace"} /> {c.name}</label>)}
              </div>
            </fieldset>
            <label className="check"><input type="checkbox" name="lancar_receita" /> Lançar também a receita recorrente no Financeiro (desmarcado = simulação sem receita)</label>
            {prod && (
              <div className="stack">
                <label className="check"><input type="checkbox" name="confirma1" required /> Entendo que isto grava dados reais em produção</label>
                <div className="field"><label htmlFor="s-conf">Digite {FRASE_PRODUCAO} para confirmar</label><input id="s-conf" name="confirma2" required autoComplete="off" /></div>
              </div>
            )}
            <div className="btn-row"><Submit className="btn btn-sm btn-orange">Simular contrato assinado</Submit></div>
          </form>
        </section>
    </>
  );
}
