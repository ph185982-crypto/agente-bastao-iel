// Operações → Clientes → cliente: a página única da empresa — progresso, marketplaces, canais, acessos e atividades.
// Números de marketplaces e canais saem das MESMAS leituras do Portal do cliente (escopo só de leitura, uma empresa).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { rawQuery } from "@/lib/db/client";
import { addDays, spDate } from "@/lib/dates";
import { ago, brl, dec, int, pct, REPUTATION_LABEL } from "@/lib/format";
import { podeTrabalharMotor, podeVerMotor } from "@/lib/motor/acesso";
import { calcularSaude } from "@/lib/motor/saude";
import { scopeFromSession } from "@/lib/mapa/scope";
import { marketplaceData } from "@/lib/mapa/repo";
import { sumPeriod, variation } from "@/lib/mapa/metrics";
import { carregarCanaisDoCliente } from "@/lib/channels/cliente";
import { PERIODOS, ROTULO_PERIODO, parsePeriodo } from "@/lib/dashboards/periodo";
import { corDaEmpresa, isUuid, listarQuadro, type Atividade } from "@/lib/operacoes/quadro";
import { listarAcessos, podeUsarAcessos, type Acesso } from "@/lib/operacoes/acessos";
import { canaisDosClientes, NOME_MARCA } from "@/lib/operacoes/clientes";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { versoesImagens } from "@/lib/imagens";
import { urlMarca } from "@/lib/marcas";
import { Bars } from "@/components/Bars";
import { Foto } from "@/components/Foto";
import { TrocarFoto } from "@/components/TrocarFoto";
import { Semaforo } from "@/components/motor/Semaforo";
import { Acessos } from "@/components/operacoes/Acessos";
import { BotaoCancelarCliente } from "@/components/operacoes/CancelarCliente";
import { CorEmpresa } from "@/components/operacoes/CorEmpresa";
import { Canais } from "@/components/operacoes/ListaClientes";
import { PainelAnuncios, PainelInstagram } from "@/components/canais/Paineis";
import { PainelGoogle } from "@/components/canais/Google";
import "@/components/motor/motor.css";
import "@/components/operacoes/operacoes.css";
import "@/components/operacoes/clientes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cliente — Operações — Avanteza" };

const COLUNA: Record<string, string> = { planejada: "A fazer", em_execucao: "Em andamento", bloqueada: "Bloqueado", concluida: "Concluído" };
const STATUS_CONTA: Record<string, string> = { active: "Conectada", reauth_required: "Reconectar", disabled: "Desligada" };
type Aba = "" | "marketplaces" | "canais" | "acessos" | "atividades";
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function ClientePagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const [cli] = await rawQuery<{ id: string; name: string; kind: string; start_date: string | null; contact_name: string | null; contact_phone: string | null; contact_email: string | null; drive_folder_id: string | null; drive_folder_ids: string[] | null; gerente: string | null; cor: number | null }>(
    `select c.id, c.name, c.kind, c.start_date::text as start_date, c.contact_name, c.contact_phone, c.contact_email, c.drive_folder_id, c.drive_folder_ids, c.cor, coalesce(u.name, u.email) as gerente
       from avanteza.clients c left join avanteza.admins u on u.id = c.manager_id where c.id = $1 and c.active`,
    [id],
  );
  if (!cli) notFound();
  const pedida = (Array.isArray(sp.aba) ? sp.aba[0] : sp.aba) ?? "";
  const abas: { k: Aba; rotulo: string }[] = [
    { k: "", rotulo: "Progresso" },
    { k: "marketplaces", rotulo: "Marketplaces" },
    { k: "canais", rotulo: "Canais" },
    ...(podeUsarAcessos(sess) ? [{ k: "acessos" as Aba, rotulo: "Acessos" }] : []),
    { k: "atividades", rotulo: "Atividades" },
  ];
  const aba: Aba = abas.some((a) => a.k === pedida) ? (pedida as Aba) : "";
  const link = (k: Aba, extra = "") => `/operacoes/carteira/${id}${k ? `?aba=${k}${extra}` : ""}`;
  const [canais, logos] = await Promise.all([canaisDosClientes(id), versoesImagens("cliente")]);
  const cor = corDaEmpresa(id, cli.cor), trabalha = podeTrabalharMotor(sess);
  const pastas = [...new Set([cli.drive_folder_id, ...(cli.drive_folder_ids ?? [])].filter((x): x is string => Boolean(x)))];
  const foto = { tipo: "cliente" as const, id, nome: cli.name, v: logos[id] ?? null, tamanho: 84, cor };

  return (
    <div className="op-tela">
      <Link className="btn btn-sm btn-ghost" href="/operacoes/carteira" style={{ marginBottom: 12 }}>← Clientes</Link>
      <div className="cl-heroi" style={{ ["--cor" as string]: cor } as React.CSSProperties}>
        {trabalha ? <TrocarFoto {...foto} rotulo={`Trocar a logo de ${cli.name}`} /> : <Foto {...foto} />}
        <div className="txt">
          <h1>{cli.name}</h1>
          <div className="linha">
            {[cli.contact_name, cli.contact_phone, cli.contact_email].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
            {cli.gerente && <span>Responsável: {cli.gerente}</span>}
          </div>
          <div className="cl-canais" style={{ marginTop: 12 }}><Canais canais={canais.get(id) ?? []} /></div>
        </div>
        <div className="acoes">
          {pastas.map((p, i) => <a key={p} className="btn btn-sm" href={`https://drive.google.com/drive/folders/${encodeURIComponent(p)}`} target="_blank" rel="noreferrer noopener">Drive{pastas.length > 1 ? ` ${i + 1}` : ""} ↗</a>)}
          {sess.role === "admin" && <Link className="btn btn-sm btn-ghost" href={`/clientes/${id}`}>Cadastro</Link>}
          {sess.role === "admin" && <BotaoCancelarCliente id={id} nome={cli.name} />}
        </div>
      </div>
      <nav className="tabs abas wrap cl-abas" aria-label="Página do cliente">
        {abas.map((a) => <Link key={a.k} href={link(a.k)} aria-current={aba === a.k ? "page" : undefined}>{a.rotulo}</Link>)}
      </nav>
      {aba === "" && <Progresso id={id} inicio={cli.start_date} cor={cli.cor} trabalha={trabalha} hoje={spDate()} />}
      {aba === "marketplaces" && <Marketplaces sess={sess} id={id} />}
      {aba === "canais" && <CanaisAba sess={sess} id={id} periodo={Array.isArray(sp.periodo) ? sp.periodo[0] : sp.periodo} link={link} />}
      {aba === "acessos" && <AcessosAba id={id} />}
      {aba === "atividades" && <Atividades id={id} hoje={spDate()} />}
    </div>
  );
}

async function Progresso({ id, inicio, cor, trabalha, hoje }: { id: string; inicio: string | null; cor: number | null; trabalha: boolean; hoje: string }) {
  const [acoes, reunioes, canais, contas, servicos, feitas] = await Promise.all([
    rawQuery<{ title: string; status: string; due_date: string | null; completed_at: string | null; owner: string; client_dependent: boolean; blocked_reason: string | null; quem: string | null }>(
      `select a.title, a.status, a.due_date::text as due_date, a.completed_at::text as completed_at, a.owner, a.client_dependent, a.blocked_reason, coalesce(u.name, u.email) as quem
         from avanteza.plan_actions a left join avanteza.admins u on u.id = a.assignee_id where a.client_id = $1 and a.archived_at is null`, [id]),
    rawQuery<{ held_at: string }>("select held_at::text as held_at from avanteza.meetings where client_id = $1", [id]),
    rawQuery<{ status: string; last_error: string | null; ig_last_error: string | null }>("select status, last_error, ig_last_error from avanteza.client_channels where client_id = $1", [id]),
    rawQuery<{ marketplace: string; nickname: string | null; status: string; last_error: string | null }>("select marketplace, nickname, status, last_error from avanteza.marketplace_accounts where client_id = $1", [id]),
    rawQuery<{ name: string; start_date: string }>("select sc.name, s.start_date::text as start_date from avanteza.client_services s join avanteza.service_catalog sc on sc.id = s.service_id where s.client_id = $1 and s.status = 'ativo' order by sc.position", [id]),
    rawQuery<{ semana: string; n: number }>(
      `select to_char(d, 'YYYY-MM-DD') as semana, count(a.id)::int as n
         from generate_series(date_trunc('week', $2::date) - interval '7 weeks', date_trunc('week', $2::date), interval '1 week') d
         left join avanteza.plan_actions a on a.client_id = $1 and a.status = 'concluida' and (a.completed_at at time zone 'America/Sao_Paulo') >= d and (a.completed_at at time zone 'America/Sao_Paulo') < d + interval '1 week'
        group by d order by d`, [id, hoje]),
  ]);
  const comeco = [inicio, ...servicos.map((s) => s.start_date)].filter(Boolean).sort()[0] ?? null;
  const s = calcularSaude({ hoje, inicio: comeco, acoes, reunioes: reunioes.map((r) => r.held_at), canais, contas });
  const m = s.metricas;
  const proximas = acoes.filter((a) => a.status !== "concluida").sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")).slice(0, 6);
  const ultimas = acoes.filter((a) => a.status === "concluida" && a.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!)).slice(0, 6);
  return (
    <>
      <div className="grid kpis" style={{ marginTop: 16 }}>
        <div className="kpi"><div className="label">Situação</div><div style={{ marginTop: 8 }}><Semaforo nivel={s.nivel} /></div></div>
        <div className="kpi"><div className="label">Concluídas</div><div className="value">{m.concluidas}</div><div className="small muted">de {m.total}</div></div>
        <div className="kpi"><div className="label">Atrasadas</div><div className={`value ${m.atrasadas ? "late" : ""}`}>{m.atrasadas}</div>{m.atrasadas > 0 && <div className="small muted">a mais antiga há {m.atrasoMaxDias} dias</div>}</div>
        <div className="kpi"><div className="label">Última reunião</div><div className="value" style={{ fontSize: 20 }}>{reunioes.length && m.diasSemReuniao !== null ? (m.diasSemReuniao === 0 ? "hoje" : `há ${m.diasSemReuniao} dias`) : "—"}</div></div>
      </div>
      <div className="cl-dois">
        <div className="card">
          <h3>Próximas atividades</h3>
          {proximas.length === 0 ? <p className="muted">Nada aberto.</p> : (
            <ul className="cl-lista">{proximas.map((a, i) => <li key={i}><span className="t">{a.title}</span><span className={`small ${a.due_date && a.due_date < hoje ? "late" : "muted"}`}>{a.due_date ? dm(a.due_date) : "sem prazo"}</span></li>)}</ul>
          )}
        </div>
        <div className="card">
          <h3>Entregas por semana</h3>
          <div style={{ marginTop: 10 }}><Bars data={feitas.map((f) => ({ label: dm(f.semana), value: Number(f.n) }))} format={(v) => `${v} concluída(s)`} /></div>
          {ultimas.length > 0 && <ul className="cl-lista">{ultimas.map((a, i) => <li key={i}><span className="t">{a.title}</span><span className="small muted">{dm(a.completed_at!)}</span></li>)}</ul>}
        </div>
        {(s.motivos.length > 0 || servicos.length > 0) && (
          <div className="card">
            {s.motivos.length > 0 && <><h3>Pontos de atenção</h3><ul className="cl-lista">{s.motivos.map((x) => <li key={x}><span className="t">{x.charAt(0).toUpperCase() + x.slice(1)}</span></li>)}</ul></>}
            {servicos.length > 0 && <><h3 style={{ marginTop: s.motivos.length ? 16 : 0 }}>Serviços</h3><div className="op-contas">{servicos.map((x) => <span key={x.name} className="pill pill-outline">{x.name}</span>)}</div></>}
          </div>
        )}
        <div className="card"><h3>Cor no quadro</h3><div style={{ marginTop: 12 }}><CorEmpresa clientId={id} inicial={cor} leitura={!trabalha} /></div></div>
      </div>
    </>
  );
}

type Sessao = Awaited<ReturnType<typeof requireUser>>;

async function Marketplaces({ sess, id }: { sess: Sessao; id: string }) {
  const scope = scopeFromSession(sess, id)!;
  const hoje = spDate();
  const [d, acessos] = await Promise.all([marketplaceData(scope, addDays(hoje, -60)), rawQuery<{ categoria: string }>("select distinct categoria from avanteza.acessos where client_id = $1", [id])]);
  const semConta = acessos.map((a) => a.categoria).filter((c) => ["mercadolivre", "shopee", "tiktok", "amazon", "magalu"].includes(c) && !d.accounts.some((a) => a.marketplace === c));
  const tudo = sumPeriod(d.snapshots, addDays(hoje, -30), hoje), antes = sumPeriod(d.snapshots, addDays(hoje, -60), addDays(hoje, -31));
  const dRev = variation(tudo.revenue, antes.revenue);
  const dias = Array.from({ length: 30 }, (_, i) => addDays(hoje, i - 29));
  if (!d.accounts.length && !semConta.length) return <div className="empty" style={{ marginTop: 16 }}>Nenhum marketplace cadastrado para este cliente.</div>;
  return (
    <>
      {d.accounts.length > 0 && (
        <>
          <div className="grid kpis" style={{ marginTop: 16 }}>
            <div className="kpi"><div className="label">Vendas 30 dias</div><div className="value">{brl(tudo.revenue)}</div>{dRev !== null && <div className={`delta ${dRev < 0 ? "down" : "up"}`}>{pct(dRev)} vs. 30 dias antes</div>}</div>
            <div className="kpi"><div className="label">Pedidos</div><div className="value">{int(tudo.orders)}</div><div className="small muted">Ticket {tudo.ticket ? brl(tudo.ticket) : "—"}</div></div>
            <div className="kpi"><div className="label">Anúncios pagos</div><div className="value">{brl(tudo.adsCost)}</div><div className="small muted">ROAS {tudo.roas ? dec(tudo.roas) : "—"}</div></div>
            <div className="kpi"><div className="label">Alertas abertos</div><div className="value">{d.alerts.length}</div></div>
          </div>
          <div className="card" style={{ marginTop: 14 }}><h3>Vendas por dia</h3><div style={{ marginTop: 10 }}><Bars data={dias.map((x) => ({ label: dm(x), value: d.snapshots.filter((s) => s.snapshot_date === x).reduce((t, s) => t + Number(s.revenue ?? 0), 0) }))} format={(v) => brl(v)} /></div></div>
        </>
      )}
      <div className="cl-contas">
        {d.accounts.map((a) => {
          const snaps = d.snapshots.filter((s) => s.account_id === a.id), t = sumPeriod(snaps, addDays(hoje, -30), hoje), u = snaps.at(-1);
          const rep = [...snaps].reverse().find((s) => s.reputation_level)?.reputation_level;
          return (
            <article key={a.id} className="cl-conta">
              <header>
                {/* eslint-disable-next-line @next/next/no-img-element -- desenho pequeno da pasta public */}
                <img src={urlMarca(a.marketplace)} alt="" width={40} height={40} />
                <div><h3>{NOME_MARCA[a.marketplace] ?? a.marketplace}</h3><div className="small muted">{a.nickname ?? "Conta"} · {ago(a.last_collected_at)}</div></div>
                <span className={`pill ${a.status === "active" ? "pill-ok" : "pill-warn"}`}>{STATUS_CONTA[a.status] ?? a.status}</span>
              </header>
              <div className="cl-nums">
                <div><span>Vendas 30 dias</span><b>{brl(t.revenue)}</b></div>
                <div><span>Pedidos</span><b>{int(t.orders)}</b></div>
                <div><span>Reputação</span><b>{rep ? REPUTATION_LABEL[rep] ?? rep : "—"}</b></div>
                <div><span>Anúncios ativos</span><b>{int(u?.active_listings)}</b></div>
                <div><span>Sem estoque</span><b>{int(u?.out_of_stock_listings)}</b></div>
                <div><span>Perguntas</span><b className={Number(u?.unanswered_questions) > 0 ? "late" : undefined}>{int(u?.unanswered_questions)}</b></div>
              </div>
            </article>
          );
        })}
        {semConta.map((c) => (
          <article key={c} className="cl-conta">
            <header>
              {/* eslint-disable-next-line @next/next/no-img-element -- desenho pequeno da pasta public */}
              <img src={urlMarca(c)} alt="" width={40} height={40} /><div><h3>{NOME_MARCA[c]}</h3><div className="small muted">Vendas ainda não chegam à Central</div></div>
            </header>
            <Link className="btn btn-sm" href={`/operacoes/carteira/${id}?aba=acessos`}>Ver acesso</Link>
          </article>
        ))}
      </div>
      {d.alerts.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}><h3>Alertas</h3>
          <ul className="cl-lista">{d.alerts.slice(0, 10).map((a) => <li key={a.id}><span className={`pill ${a.severity === "critical" ? "pill-danger" : "pill-sand"}`}>{a.severity === "critical" ? "Crítico" : "Atenção"}</span><span className="t">{a.title}<span className="small muted" style={{ display: "block" }}>{a.message}</span></span></li>)}</ul>
        </div>
      )}
    </>
  );
}

async function CanaisAba({ sess, id, periodo, link }: { sess: Sessao; id: string; periodo?: string; link: (k: Aba, extra?: string) => string }) {
  const p = parsePeriodo(periodo);
  const d = await carregarCanaisDoCliente(scopeFromSession(sess, id)!, p);
  if (!d.estado.anuncios && !d.estado.instagram && !d.estado.google) {
    return <div className="empty" style={{ marginTop: 16 }}>Nenhum canal conectado.{sess.role === "admin" && <> <Link href={`/clientes/${id}?aba=canais`}>Conectar anúncios, Instagram ou Google</Link></>}</div>;
  }
  return (
    <>
      <nav className="tabs periodo" aria-label="Período" style={{ marginTop: 14 }}>
        {PERIODOS.map((x) => <Link key={x} href={link("canais", x === "30" ? "" : `&periodo=${x}`)} aria-current={x === p ? "page" : undefined}>{ROTULO_PERIODO[x]}</Link>)}
      </nav>
      {d.estado.anuncios && <PainelAnuncios d={d} />}
      {d.estado.instagram && <PainelInstagram d={d} />}
      {d.estado.google && <PainelGoogle d={d} />}
    </>
  );
}

async function AcessosAba({ id }: { id: string }) {
  let itens: Acesso[] = [];
  try { itens = await listarAcessos(id); } catch (e) { if (!faltaAtualizarBanco(e)) throw e; return <div className="notice" role="status" style={{ marginTop: 14 }}>{AVISO_BANCO}</div>; }
  return <Acessos inicial={itens} clientId={id} podeEditar categoriaPadrao="mercadolivre" textoVazio="Nenhum acesso cadastrado para este cliente ainda." />;
}

async function Atividades({ id, hoje }: { id: string; hoje: string }) {
  const itens: Atividade[] = await listarQuadro({ cliente: id, diasConcluidas: 30 });
  const fotos = await versoesImagens("usuario");
  const ordem = ["em_execucao", "bloqueada", "planejada", "concluida"] as const;
  return (
    <>
      <div className="btn-row" style={{ marginTop: 14 }}><Link className="btn btn-orange" href={`/operacoes/quadro?resp=todos&cli=${id}&nova=1`}>+ Nova atividade</Link><Link className="btn" href={`/operacoes/quadro?resp=todos&cli=${id}`}>Abrir no quadro</Link></div>
      {itens.length === 0 && <div className="empty" style={{ marginTop: 14 }}>Nenhuma atividade para este cliente.</div>}
      <div className="cl-dois">
        {ordem.filter((s) => itens.some((a) => a.status === s)).map((s) => (
          <div key={s} className="card"><h3>{COLUNA[s]}</h3>
            <ul className="cl-lista">{itens.filter((a) => a.status === s).slice(0, 20).map((a) => (
              <li key={a.id}>
                {a.assignee_id ? <Foto tipo="usuario" id={a.assignee_id} nome={a.assignee_name} v={fotos[a.assignee_id] ?? null} tamanho={28} /> : <span className="foto redonda" style={{ width: 28, height: 28 }} title="Sem responsável">–</span>}
                <span className="t">{a.title}</span>
                {a.due_date && <span className={`small ${s !== "concluida" && a.due_date < hoje ? "late" : "muted"}`}>{dm(a.due_date)}</span>}
              </li>
            ))}</ul>
          </div>
        ))}
      </div>
    </>
  );
}
