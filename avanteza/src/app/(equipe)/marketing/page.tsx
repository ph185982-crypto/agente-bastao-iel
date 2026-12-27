// Marketing = o marketing PRÓPRIO da Avanteza (09/12, pedido do dono): campanhas da nossa conta na Meta (lidas pelo
// Windsor.ai a cada 3 h, src/lib/marketing/sync.ts) juntadas ao funil do Vendedor IA pelo id do anúncio. KPIs com
// variação, gráficos, funil completo, ranking de campanhas e a galeria dos anúncios com criativo e análise de cada um.
// As contas e canais dos CLIENTES foram para Operações → Canais dos clientes (/operacoes/canais); as âncoras antigas
// (#canais, #anuncios-clientes) levam para lá. O Conteúdo continua aqui, e o Blog e os E-mails (12/2026) têm telas
// próprias em /marketing/blog e /marketing/emails (cartões no fim desta página e no menu lateral, embaixo de Marketing).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { podeVerDashboards } from "@/lib/dashboards/nav";
import { PERIODOS, ROTULO_PERIODO, ddmm } from "@/lib/dashboards/periodo";
import { brl, decimal, inteiro, percentual, vezes } from "@/lib/dashboards/format";
import { carregarPainel, lerEstadoSync, resolverPeriodoMarketing, type EstadoSync, type PainelMarketing } from "@/lib/marketing/painel";
import { lerConfig } from "@/lib/marketing/sync";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { PageHeader } from "@/components/shell/GlassCard";
import { ModuloCard } from "@/components/shell/ModuloCard";
import { Kpi } from "@/components/dashboards/Kpi";
import { LineChart } from "@/components/dashboards/LineChart";
import { HBars } from "@/components/dashboards/HBars";
import { Atualizacao, RedirecionarAncoras } from "@/components/marketing/Atualizacao";
import { Galeria } from "@/components/marketing/Galeria";
import { salvarConfig } from "./actions";
import "@/components/marketing/marketing.css";

export const metadata: Metadata = { title: "Marketing — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const brlOu = (v: number | null) => (v == null ? "—" : brl(v, v < 1000));
const pctOu = (v: number | null, d = 2) => (v == null ? "—" : percentual(v, d));

export default async function Marketing({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  const d = departamento("marketing", sess);
  if (!d) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  const verAnuncios = podeVerDashboards(sess);
  const conteudo = d.modulos.find((m) => m.id === "conteudo");
  const blogEmails = d.modulos.filter((m) => m.id === "blog" || m.id === "emails");
  const sp = await searchParams;
  const periodo = resolverPeriodoMarketing(sp);
  const admin = sess.role === "admin";

  let sync: EstadoSync | null = null, painel: PainelMarketing | null = null, falta = false, falha: string | null = null;
  let cfg: Awaited<ReturnType<typeof lerConfig>> | null = null;
  if (verAnuncios) {
    try {
      sync = await lerEstadoSync();
      [painel, cfg] = await Promise.all([carregarPainel(periodo, sync), admin ? lerConfig() : Promise.resolve(null)]);
    } catch (e) {
      if (faltaAtualizarBanco(e)) falta = true; else falha = "Não foi possível ler os números do Marketing agora.";
    }
  }
  const qsPeriodo = (p: string) => (p === "30" ? "/marketing" : `/marketing?periodo=${p}`);
  const v = painel?.variacao ?? {};
  const ra = `Período anterior: ${ddmm(periodo.anterior.de)} a ${ddmm(periodo.anterior.ate)}`;
  const dlt = (k: keyof NonNullable<PainelMarketing["variacao"]>, inverso = false) => ({ pct: v[k] ?? null, inverso, anterior: ra });

  return (
    <>
      <RedirecionarAncoras />
      <PageHeader title="Marketing">
        <p className="muted" style={{ marginTop: 6 }}>O marketing da própria Avanteza. As nossas campanhas na Meta: quanto investimos, quantos leads viraram qualificados, reuniões e contratos, e quais anúncios estão puxando o resultado.</p>
      </PageHeader>

      {verAnuncios && (
        <section id="anuncios" aria-label="Campanhas da Avanteza" className="mk-ancora">
          <div className="mk-barra">
            <nav className="tabs periodo" aria-label="Período">
              {PERIODOS.map((p) => <Link key={p} href={qsPeriodo(p)} aria-current={p === periodo.id ? "page" : undefined}>{ROTULO_PERIODO[p]}</Link>)}
              {periodo.id === "custom" && <Link href={`/marketing?de=${periodo.atual.de}&ate=${periodo.atual.ate}`} aria-current="page">Personalizado</Link>}
            </nav>
            <form className="mk-custom" action="/marketing" method="get" aria-label="Período personalizado">
              <label className="field"><span>De</span><input type="date" name="de" defaultValue={periodo.atual.de} required /></label>
              <label className="field"><span>Até</span><input type="date" name="ate" defaultValue={periodo.atual.ate} required /></label>
              <button className="btn btn-ghost btn-sm" type="submit">Aplicar</button>
            </form>
          </div>
          <p className="muted small" style={{ margin: "6px 0 0" }}>
            {ddmm(periodo.atual.de)} a {ddmm(periodo.atual.ate)} · variações comparam com {ddmm(periodo.anterior.de)} a {ddmm(periodo.anterior.ate)}.
          </p>
          {sync && <Atualizacao ultimo={sync.ultimoLeve} ultimoFunil={sync.ultimoFunil} rodando={sync.rodando} />}

          {falta && <div className="notice" role="status" style={{ marginTop: 14 }}><b>Falta atualizar o banco.</b> As tabelas do Marketing (mkt_*) ainda não foram criadas neste ambiente: aplique <code>db/schema.sql</code> (o deploy de produção aplica sozinho).</div>}
          {falha && <div className="notice danger" role="status" style={{ marginTop: 14 }}>{falha}</div>}
          {sync?.erro && <div className="notice danger" role="status" style={{ marginTop: 14 }}><b>Meta (Windsor.ai):</b> {sync.erro}</div>}
          {sync?.erroFunil && <div className="notice" role="status" style={{ marginTop: 10 }}><b>Funil do Vendedor IA:</b> {sync.erroFunil} Os números da Meta continuam valendo.</div>}
          {sync && sync.avisos.length > 0 && <div className="notice" role="note" style={{ marginTop: 10 }}>{sync.avisos.map((a) => <p key={a} className="small" style={{ margin: "2px 0" }}>{a}</p>)}</div>}
          {sync && !sync.ultimoLeve && !sync.erro && <div className="notice" role="status" style={{ marginTop: 14 }}><b>Ainda sem leitura.</b> Clique em “Atualizar agora” para buscar as campanhas pela primeira vez (depois o cron atualiza a cada 15 minutos).</div>}

          {painel && painel.temDados && <PainelConteudo p={painel} dlt={dlt} />}
          {painel && !painel.temDados && sync?.ultimoLeve && <div className="empty" role="status" style={{ marginTop: 14 }}>Nenhum anúncio nosso teve entrega neste período.</div>}

          {admin && cfg && sync && <Configuracao cfg={cfg} sync={sync} />}
        </section>
      )}

      {conteudo && (
        <section className="dsec mk-ancora" id="conteudo" aria-label="Conteúdo">
          <h2>Conteúdo</h2>
          <p className="small muted dsub">Produção e publicação para Instagram e LinkedIn, no Estúdio (app.avanteza.com.br/estudio).</p>
          <div className="grid three"><ModuloCard m={conteudo} /></div>
        </section>
      )}
      {blogEmails.length > 0 && (
        <section className="dsec mk-ancora" id="blog-e-emails" aria-label="Blog e e-mails">
          <h2>Blog e e-mails</h2>
          <p className="small muted dsub">O blog público da Avanteza, com posts escritos a partir das notícias, e os e-mails para quem se inscreveu.</p>
          <div className="grid three">{blogEmails.map((m) => <ModuloCard key={m.id} m={m} />)}</div>
        </section>
      )}
      {verAnuncios && <p className="small muted" style={{ marginTop: 18 }}>Procurando as contas de anúncios e os canais dos clientes? Ficam em <Link href="/operacoes/canais">Operações → Canais dos clientes</Link>.</p>}
    </>
  );
}

function PainelConteudo({ p, dlt }: { p: PainelMarketing; dlt: (k: keyof PainelMarketing["variacao"], inverso?: boolean) => { pct: number | null; inverso: boolean; anterior: string } }) {
  const a = p.atual;
  const datas = p.serie.map((s) => s.dia);
  const semFunil = !p.temFunil;
  const vf = "Vendedor IA sem funil";
  return (
    <>
      <div className="dsec">
        <h2 className="mk-h2">Resultado do período</h2>
        <div className="grid kpis auto mk-kpis">
          <Kpi label="Investimento" valor={brl(a.gasto, a.gasto < 1000)} delta={dlt("gasto")} spark={p.serie.map((s) => s.gasto)} />
          <Kpi label="Leads (conversas)" valor={inteiro(a.conversas)} delta={dlt("conversas")} sub="conversas iniciadas no WhatsApp" spark={p.serie.map((s) => s.conversas)} />
          <Kpi label="CPL" valor={brlOu(a.cpl)} delta={dlt("cpl", true)} sub="investimento ÷ conversas" indisponivel={a.cpl == null} />
          <Kpi label="Qualificados" valor={semFunil ? "—" : inteiro(a.qualificados)} delta={semFunil ? undefined : dlt("qualificados")} sub={semFunil ? vf : `de ${inteiro(a.leads)} leads no Vendedor IA`} indisponivel={semFunil} spark={semFunil ? undefined : p.serie.map((s) => s.qualificados)} cor="ok" />
          <Kpi label="Custo/qualificado" valor={brlOu(a.custoQualificado)} delta={dlt("custoQualificado", true)} indisponivel={a.custoQualificado == null} />
          <Kpi label="Reuniões" valor={semFunil ? "—" : inteiro(a.reunioes)} delta={semFunil ? undefined : dlt("reunioes")} indisponivel={semFunil} />
          <Kpi label="Custo/reunião" valor={brlOu(a.custoReuniao)} delta={dlt("custoReuniao", true)} indisponivel={a.custoReuniao == null} />
          <Kpi label="Ganhos" valor={semFunil ? "—" : inteiro(a.ganhos)} delta={semFunil ? undefined : dlt("ganhos")} indisponivel={semFunil} cor="ok" />
          <Kpi label="Receita" valor={semFunil ? "—" : brl(a.receita, a.receita < 1000)} delta={semFunil ? undefined : dlt("receita")} sub="valor dos contratos ganhos" indisponivel={semFunil} />
          <Kpi label="ROAS" valor={a.roas == null ? "—" : vezes(a.roas)} delta={dlt("roas")} sub="receita ÷ investimento" indisponivel={a.roas == null} />
          <Kpi label="CTR" valor={pctOu(a.ctrLink)} delta={dlt("ctrLink")} sub={`cliques no link ÷ impressões · todos: ${pctOu(a.ctr)}`} />
          <Kpi label="CPC" valor={brlOu(a.cpc)} delta={dlt("cpc", true)} sub="por clique no link" />
          <Kpi label="CPM" valor={brlOu(a.cpm)} delta={dlt("cpm", true)} />
          <Kpi label="Frequência" valor={a.frequencia == null ? "—" : decimal(a.frequencia, 2)} sub={a.frequencia == null ? "só nos períodos 7, 30, 90 dias e mês" : "impressões ÷ alcance (aprox.: soma do alcance de cada anúncio)"} indisponivel={a.frequencia == null} />
        </div>
      </div>

      <div className="dsec">
        <h2 className="mk-h2">Dia a dia</h2>
        <div className="mk-duas">
          <div className="card mk-graf">
            <h3>Investimento por dia</h3>
            <p className="small mk-legenda"><span><i className="c-orange" />Investido</span></p>
            <LineChart titulo="Investimento por dia" datas={datas} formato="brl" series={[{ nome: "Investido", valores: p.serie.map((s) => s.gasto), cor: "orange" }]} />
          </div>
          <div className="card mk-graf">
            <h3>Leads e qualificados por dia</h3>
            <p className="small mk-legenda"><span><i className="c-heading" />Conversas (Meta)</span>{p.temFunil && <><span><i className="c-muted" />Leads no Vendedor IA</span><span><i className="c-ok" />Qualificados</span></>}</p>
            <LineChart titulo="Leads e qualificados por dia" datas={datas} formato="inteiro"
              series={[{ nome: "Conversas (Meta)", valores: p.serie.map((s) => s.conversas), cor: "heading" }, ...(p.temFunil ? [{ nome: "Leads no Vendedor IA", valores: p.serie.map((s) => s.leads), cor: "muted" as const, tracejado: true }, { nome: "Qualificados", valores: p.serie.map((s) => s.qualificados), cor: "ok" as const }] : [])]} />
          </div>
        </div>
      </div>

      <div className="dsec mk-duas mk-largo">
        <div className="card">
          <h2 className="mk-h2">Funil completo</h2>
          <p className="small muted">Do anúncio ao contrato. A taxa é sobre a etapa anterior; cada barra é proporcional à primeira etapa da sua fonte (Meta ou Vendedor IA).{p.temFunil ? "" : " O funil do Vendedor IA ainda não chegou; só as etapas da Meta."}</p>
          <ol className="mk-funil">
            {p.funil.filter((e) => p.temFunil || e.fonte === "Meta").map((e, i, arr) => {
              // Meta: raiz (impressões ≫ cliques); Vendedor IA: linear sobre os leads que chegaram.
              const base = arr.find((x) => x.fonte === e.fonte)?.valor || 1;
              const frac = e.fonte === "Meta" ? Math.sqrt(e.valor / base) : e.valor / base;
              return (
                <li key={e.chave}>
                  <div className="mk-funil-l"><span>{e.rotulo}</span><span className="small muted">{e.fonte}</span></div>
                  <div className="mk-funil-barra" aria-hidden="true"><span style={{ width: `${Math.max(2, Math.min(1, frac) * 100)}%` }} className={e.fonte === "Meta" ? "meta" : "via"} /></div>
                  <div className="mk-funil-v"><b>{inteiro(e.valor)}</b>{i > 0 && <span className="small muted"> · {e.taxa == null ? "—" : percentual(e.taxa, 1)}</span>}</div>
                </li>
              );
            })}
          </ol>
          {p.perdidos.length > 0 && (
            <>
              <h3 className="small" style={{ marginTop: 14 }}>Perdidos por motivo</h3>
              <HBars itens={p.perdidos.slice(0, 6).map((x) => ({ rotulo: x.motivo, valor: x.quantidade, texto: inteiro(x.quantidade), cor: "muted" as const }))} />
            </>
          )}
        </div>
        <div className="card">
          <h2 className="mk-h2">Ranking de campanhas</h2>
          <p className="small muted">Por investimento no período.</p>
          <div className="mk-tabela" role="region" aria-label="Campanhas" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Campanha</th><th scope="col">Investido</th><th scope="col">Conversas</th><th scope="col">CPL</th><th scope="col">CTR</th>{p.temFunil && <><th scope="col">Qualif.</th><th scope="col">Custo/qualif.</th><th scope="col">ROAS</th></>}</tr></thead>
              <tbody>
                {p.campanhas.map((c) => (
                  <tr key={c.id}>
                    <th scope="row"><span className="mk-camp-nome">{c.nome}</span><span className="small muted"> · {c.anuncios} anúncio(s)</span></th>
                    <td>{brl(c.m.gasto, c.m.gasto < 1000)}</td><td>{inteiro(c.m.conversas)}</td><td>{brlOu(c.m.cpl)}</td><td>{pctOu(c.m.ctrLink)}</td>
                    {p.temFunil && <><td>{inteiro(c.m.qualificados)}</td><td>{brlOu(c.m.custoQualificado)}</td><td>{c.m.roas == null ? "—" : vezes(c.m.roas)}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="dsec">
        <h2 className="mk-h2">Melhores anúncios</h2>
        <p className="small muted dsub">Cada cartão traz o criativo, o texto, o botão e os números do período. O diagnóstico é recalculado a cada atualização.</p>
        <Galeria anuncios={p.anuncios} periodo={p.periodo.atual} temFunil={p.temFunil} />
      </div>
    </>
  );
}

function Configuracao({ cfg, sync }: { cfg: NonNullable<Awaited<ReturnType<typeof lerConfig>>>; sync: EstadoSync }) {
  const fora = sync.campanhas.filter((c) => !c.proprio);
  const dentro = sync.campanhas.filter((c) => c.proprio);
  return (
    <details className="card mk-config">
      <summary><b>Quais campanhas são nossas</b> <span className="small muted">(administrador)</span></summary>
      <p className="small muted">Entram as campanhas da conta abaixo, <b>menos</b> as que batem com o filtro de campanha de algum cliente na mesma conta (ex.: “SHOW MAN”). Use as listas para forçar: um id de campanha ou um trecho do nome por linha. Salvar refaz a leitura dos últimos 90 dias.</p>
      <form action={salvarConfig} className="mk-config-form">
        <label className="field"><span>Conta de anúncios (Meta)</span><input name="conta" defaultValue={cfg.contaId} inputMode="numeric" pattern="(act_)?[0-9]{5,25}" required /></label>
        <label className="field"><span>Sempre incluir</span><textarea name="incluir" rows={3} defaultValue={cfg.incluir.join("\n")} /></label>
        <label className="field"><span>Nunca incluir</span><textarea name="excluir" rows={3} defaultValue={cfg.excluir.join("\n")} /></label>
        <button className="btn btn-sm" type="submit">Salvar e atualizar</button>
      </form>
      {cfg.atualizadoPor && <p className="small muted">Última alteração por {cfg.atualizadoPor}.</p>}
      {sync.campanhas.length > 0 && (
        <div className="mk-duas" style={{ marginTop: 10 }}>
          <div><h3 className="small">Nossas ({dentro.length})</h3><ul className="small mk-lista">{dentro.map((c) => <li key={c.id}>{c.nome} <span className="muted">· {c.motivo}</span></li>)}</ul></div>
          <div><h3 className="small">De fora ({fora.length})</h3><ul className="small mk-lista">{fora.map((c) => <li key={c.id}>{c.nome} <span className="muted">· {c.motivo}</span></li>)}</ul></div>
        </div>
      )}
    </details>
  );
}
