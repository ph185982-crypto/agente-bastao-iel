// Operações → Canais dos clientes: as contas de anúncios dos clientes (Meta/Windsor) e o estado da conexão de cada canal.
// Veio do /marketing em 09/12 (o Marketing passou a ser só da própria Avanteza). Mesmas seções e mesmas leituras de
// antes (src/lib/channels/dashboards); nada foi apagado. Os links antigos /marketing#canais e #anuncios-clientes trazem para cá.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { carregarMeta } from "@/lib/dashboards";
import { fixtureAtiva } from "@/lib/dashboards/fixtures";
import { PERIODOS, ROTULO_PERIODO, ddmm, parsePeriodo, resolverPeriodo } from "@/lib/dashboards/periodo";
import { canaisPorCliente, carregarCanaisClientes } from "@/lib/channels/dashboards";
import { canUseApp } from "@/lib/session";
import { PageHeader } from "@/components/shell/GlassCard";
import { SecaoCanaisClientes, TabelaCanaisPorCliente } from "@/components/dashboards/Secoes";

export const metadata: Metadata = { title: "Canais dos clientes — Operações — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function CanaisDosClientes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerDashboards(sess)) redirect("/operacoes/quadro");
  const sp = await searchParams;
  const id = parsePeriodo(sp.periodo);
  const periodo = resolverPeriodo(id);
  const fixture = Boolean(fixtureAtiva());
  const [meta, porCliente] = await Promise.all([carregarMeta(periodo), canaisPorCliente().catch(() => null)]);
  const contasClientes = meta && !fixture ? await carregarCanaisClientes(periodo.atual, meta).catch(() => null) : null;

  return (
    <>
      <PageHeader title="Canais dos clientes">
        <p className="muted" style={{ marginTop: 6 }}>Contas de anúncios de cada cliente e o estado da conexão (Meta ou Windsor.ai). O marketing da própria Avanteza fica em <Link href="/marketing">Marketing</Link>.</p>
      </PageHeader>
      <section id="anuncios-clientes" aria-label="Contas de anúncios dos clientes" className="mk-ancora">
        <nav className="tabs periodo" aria-label="Período">
          {PERIODOS.map((p) => (
            <Link key={p} href={p === "30" ? "/operacoes/canais" : `/operacoes/canais?periodo=${p}`} aria-current={p === id ? "page" : undefined}>{ROTULO_PERIODO[p]}</Link>
          ))}
        </nav>
        <p className="muted small" style={{ margin: "6px 0 0" }}>{ddmm(periodo.atual.de)} a {ddmm(periodo.atual.ate)}.</p>
        <SecaoCanaisClientes c={contasClientes} id="contas-clientes" titulo="Contas de anúncios dos clientes" />
      </section>
      <section className="dsec mk-ancora" id="canais" aria-label="Canais dos clientes">
        <h2>Canais dos clientes</h2>
        <p className="small muted dsub">Fonte de cada cliente (Meta ou Windsor.ai) e se a última coleta deu certo. Detalhes e configuração na aba Canais de cada cliente.</p>
        {porCliente ? <TabelaCanaisPorCliente itens={porCliente} linkCliente={canUseApp(sess, "marketplaces")} /> : <div className="notice danger" role="status"><b>Canais indisponíveis</b><p className="small muted" style={{ margin: "4px 0 0" }}>Não foi possível ler os canais agora.</p></div>}
      </section>
    </>
  );
}
