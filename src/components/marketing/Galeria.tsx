"use client";
// Galeria "Melhores anúncios": criativo (imagem ou vídeo), título/texto/CTA, números da Meta e do funil, selos, ordenação e
// filtro. Clique em "Ver análise" abre o painel do anúncio (tendência diária, funil, diagnóstico por regras e IA opcional).
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { brl, decimal, inteiro, percentual, vezes } from "@/lib/dashboards/format";
import { LineChart } from "@/components/dashboards/LineChart";
import { HBars } from "@/components/dashboards/HBars";
import { ROTULO_SELO, type Selo } from "@/lib/marketing/diagnostico";
import type { CartaoAnuncio } from "@/lib/marketing/painel";
import { analisarAnuncioIa } from "@/app/(equipe)/marketing/actions";

const ORDENS = {
  gasto: { r: "Maior investimento", v: (a: CartaoAnuncio) => a.m.gasto, asc: false },
  qualificado: { r: "Menor custo por qualificado", v: (a: CartaoAnuncio) => a.m.custoQualificado, asc: true },
  cpl: { r: "Menor custo por conversa", v: (a: CartaoAnuncio) => a.m.cpl, asc: true },
  ctr: { r: "Maior CTR", v: (a: CartaoAnuncio) => (a.m.impressoes >= 300 ? a.m.ctrLink : null), asc: false },
  conversas: { r: "Mais conversas", v: (a: CartaoAnuncio) => a.m.conversas, asc: false },
  roas: { r: "Maior ROAS", v: (a: CartaoAnuncio) => a.m.roas, asc: false },
  hook: { r: "Maior hook rate", v: (a: CartaoAnuncio) => a.m.hookRate, asc: false },
} as const;
type Ordem = keyof typeof ORDENS;

const FILTROS = {
  todos: { r: "Todos", f: () => true },
  ativos: { r: "Ativos", f: (a: CartaoAnuncio) => a.status === "ACTIVE" },
  selo: { r: "Com destaque", f: (a: CartaoAnuncio) => a.selos.some((s) => s === "melhor_ctr" || s === "melhor_custo_qualificado") },
  alerta: { r: "Com alerta", f: (a: CartaoAnuncio) => a.achados.some((x) => x.nivel === "ruim") },
  video: { r: "Vídeo", f: (a: CartaoAnuncio) => Boolean(a.criativo.video) || a.m.video3s > 0 },
  imagem: { r: "Imagem", f: (a: CartaoAnuncio) => !a.criativo.video && a.m.video3s === 0 },
} as const;
type Filtro = keyof typeof FILTROS;

const CTA: Record<string, string> = {
  WHATSAPP_MESSAGE: "Enviar mensagem (WhatsApp)", MESSAGE_PAGE: "Enviar mensagem", LEARN_MORE: "Saiba mais", SIGN_UP: "Cadastre-se",
  CONTACT_US: "Fale conosco", SHOP_NOW: "Comprar agora", GET_QUOTE: "Pedir orçamento", APPLY_NOW: "Inscreva-se", BOOK_TRAVEL: "Reservar",
};
const STATUS: Record<string, { t: string; c: string }> = {
  ACTIVE: { t: "Ativo", c: "pill-ok" }, PAUSED: { t: "Pausado", c: "pill-outline" }, CAMPAIGN_PAUSED: { t: "Campanha pausada", c: "pill-outline" },
  ADSET_PAUSED: { t: "Conjunto pausado", c: "pill-outline" }, DISAPPROVED: { t: "Reprovado", c: "pill-danger" }, WITH_ISSUES: { t: "Com problema", c: "pill-danger" },
  PENDING_REVIEW: { t: "Em revisão", c: "pill-warn" }, ARCHIVED: { t: "Arquivado", c: "pill-outline" },
};
const RANK: Record<string, string> = {
  ABOVE_AVERAGE: "Acima da média", AVERAGE: "Na média", BELOW_AVERAGE_35: "Abaixo (35% piores)", BELOW_AVERAGE_20: "Abaixo (20% piores)", BELOW_AVERAGE_10: "Abaixo (10% piores)",
};
const CLASSE_SELO: Record<Selo, string> = { melhor_custo_qualificado: "pill-ok", melhor_ctr: "pill-ok", em_fadiga: "pill-warn", sem_resultado: "pill-danger" };

const pctOu = (v: number | null, d = 2) => (v == null ? "—" : percentual(v, d));
const brlOu = (v: number | null) => (v == null ? "—" : brl(v, true));

function Midia({ a, grande = false }: { a: CartaoAnuncio; grande?: boolean }) {
  const [falhou, setFalhou] = useState(false);
  const img = a.criativo.imagem ?? a.criativo.thumb;
  if (a.criativo.video && !falhou) {
    return (
      <video className="mk-midia" src={a.criativo.video} poster={a.criativo.thumb ?? undefined} controls playsInline muted={!grande} preload={grande ? "metadata" : "none"}
        onError={() => setFalhou(true)} aria-label={`Vídeo do anúncio ${a.nome}`} />
    );
  }
  if (img && !falhou) {
    // eslint-disable-next-line @next/next/no-img-element -- URL externa do CDN da Meta, renovada a cada sincronização
    return <img className="mk-midia" src={img} alt={`Criativo do anúncio ${a.nome}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />;
  }
  return <div className="mk-midia mk-sem-midia" role="img" aria-label="Criativo indisponível">{falhou ? "O link do criativo expirou; volta na próxima atualização." : "Sem prévia do criativo"}</div>;
}

function Metrica({ r, v, dica }: { r: string; v: string; dica?: string }) {
  return <div className="mk-met" title={dica}><span className="r">{r}</span><span className="v">{v}</span></div>;
}

export function Galeria({ anuncios, periodo, temFunil }: { anuncios: CartaoAnuncio[]; periodo: { de: string; ate: string }; temFunil: boolean }) {
  const [ordem, setOrdem] = useState<Ordem>(temFunil && anuncios.some((a) => a.m.qualificados > 0) ? "qualificado" : "gasto");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);

  const lista = useMemo(() => {
    const o = ORDENS[ordem];
    const t = busca.trim().toLowerCase();
    return anuncios
      .filter(FILTROS[filtro].f)
      .filter((a) => !t || `${a.nome} ${a.campanha} ${a.criativo.titulo ?? ""} ${a.criativo.texto ?? ""}`.toLowerCase().includes(t))
      .sort((x, y) => {
        const a = o.v(x), b = o.v(y);
        if (a == null && b == null) return y.m.gasto - x.m.gasto;
        if (a == null) return 1;
        if (b == null) return -1;
        return o.asc ? a - b : b - a;
      });
  }, [anuncios, ordem, filtro, busca]);
  const sel = anuncios.find((a) => a.id === aberto) ?? null;

  return (
    <>
      <div className="mk-filtros">
        <label className="field"><span>Ordenar por</span>
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            {Object.entries(ORDENS).map(([k, o]) => <option key={k} value={k}>{o.r}</option>)}
          </select>
        </label>
        <label className="field"><span>Mostrar</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
            {Object.entries(FILTROS).map(([k, f]) => <option key={k} value={k}>{f.r}</option>)}
          </select>
        </label>
        <label className="field mk-busca"><span>Buscar</span>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, campanha ou texto" />
        </label>
        <span className="small muted mk-conta" role="status">{lista.length} de {anuncios.length} anúncio(s)</span>
      </div>

      {lista.length === 0 ? <div className="empty" role="status">Nenhum anúncio com esses filtros no período.</div> : (
        <ul className="mk-galeria">
          {lista.map((a, i) => (
            <li key={a.id} className="mk-cartao card">
              <div className="mk-midia-caixa">
                <Midia a={a} />
                <span className="mk-pos" aria-label={`Posição ${i + 1}`}>#{i + 1}</span>
              </div>
              <div className="mk-corpo">
                {a.selos.length > 0 && <div className="mk-selos">{a.selos.map((s) => <span key={s} className={`pill ${CLASSE_SELO[s]}`}>{ROTULO_SELO[s]}</span>)}</div>}
                <h3 className="mk-nome">{a.nome}</h3>
                <p className="small muted mk-camp">{a.campanha}{a.status && STATUS[a.status] ? <> · <span className={`pill ${STATUS[a.status].c}`}>{STATUS[a.status].t}</span></> : null}</p>
                {a.criativo.titulo && <p className="mk-titulo">{a.criativo.titulo}</p>}
                {a.criativo.texto && <p className="small mk-texto">{a.criativo.texto}</p>}
                {a.criativo.cta && <span className="pill pill-navy mk-cta">{CTA[a.criativo.cta] ?? a.criativo.cta}</span>}
                <div className="mk-mets">
                  <Metrica r="Investido" v={brl(a.m.gasto, a.m.gasto < 1000)} />
                  <Metrica r="Conversas" v={inteiro(a.m.conversas)} dica="Conversas iniciadas no WhatsApp (Meta)" />
                  <Metrica r="CPL" v={brlOu(a.m.cpl)} dica="Investimento ÷ conversas" />
                  <Metrica r="CTR" v={pctOu(a.m.ctrLink)} dica="Cliques no link ÷ impressões" />
                  <Metrica r="CPC" v={brlOu(a.m.cpc)} />
                  <Metrica r="Hook" v={pctOu(a.m.hookRate, 1)} dica="Vídeo: reproduções de 3 s ÷ impressões" />
                  {temFunil && <>
                    <Metrica r="Qualif." v={inteiro(a.m.qualificados)} dica="Leads qualificados no Vendedor IA" />
                    <Metrica r="R$/qualif." v={brlOu(a.m.custoQualificado)} dica="Custo por qualificado" />
                    <Metrica r="Reuniões" v={inteiro(a.m.reunioes)} />
                    <Metrica r="Ganhos" v={inteiro(a.m.ganhos)} />
                    <Metrica r="Receita" v={brl(a.m.receita, a.m.receita < 1000)} />
                    <Metrica r="ROAS" v={a.m.roas == null ? "—" : vezes(a.m.roas)} />
                  </>}
                </div>
                {a.achados[0] && a.achados[0].nivel !== "info" && (
                  <p className={`small mk-achado n-${a.achados[0].nivel}`}><b>{a.achados[0].titulo}.</b> {a.achados[0].detalhe}</p>
                )}
                <button type="button" className="btn btn-sm mk-abrir" onClick={() => setAberto(a.id)}>Ver análise</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sel && <PainelAnuncio a={sel} periodo={periodo} temFunil={temFunil} fechar={() => setAberto(null)} />}
    </>
  );
}

function PainelAnuncio({ a, periodo, temFunil, fechar }: { a: CartaoAnuncio; periodo: { de: string; ate: string }; temFunil: boolean; fechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ia, setIa] = useState<null | { ok: true; resumo: string; acoes: string[]; modelo: string } | { ok: false; mensagem: string }>(null);
  const [pendente, iniciar] = useTransition();
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const datas = a.serie.map((s) => s.dia);
  const m = a.m;
  const funil = [
    { rotulo: "Impressões", valor: m.impressoes, texto: inteiro(m.impressoes) },
    { rotulo: "Cliques no link", valor: m.cliquesLink, texto: `${inteiro(m.cliquesLink)} · ${pctOu(m.ctrLink)}` },
    { rotulo: "Conversas", valor: m.conversas, texto: `${inteiro(m.conversas)} · ${pctOu(m.taxaConversa, 1)} dos cliques` },
    ...(temFunil ? [
      { rotulo: "Leads no Vendedor IA", valor: m.leads, texto: inteiro(m.leads) },
      { rotulo: "Responderam", valor: m.responderam, texto: `${inteiro(m.responderam)} · ${pctOu(m.taxaResposta, 1)}` },
      { rotulo: "Qualificados", valor: m.qualificados, texto: `${inteiro(m.qualificados)} · ${pctOu(m.taxaQualificacao, 1)} dos leads` },
      { rotulo: "Reuniões", valor: m.reunioes, texto: `${inteiro(m.reunioes)} · ${pctOu(m.taxaReuniao, 1)} dos qualificados` },
      { rotulo: "Ganhos", valor: m.ganhos, texto: `${inteiro(m.ganhos)} · ${brl(m.receita, true)}` },
    ] : []),
  ].map((x, i) => ({ ...x, cor: (i < 3 ? "muted" : "orange") as "muted" | "orange" }));

  return (
    <dialog ref={ref} className="mk-dialogo" aria-labelledby="mk-dlg-titulo" onClose={fechar} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="mk-dlg-topo">
        <div>
          <h2 id="mk-dlg-titulo">{a.nome}</h2>
          <p className="small muted">{a.campanha}{a.conjunto ? ` · ${a.conjunto}` : ""} · {periodo.de.split("-").reverse().join("/")} a {periodo.ate.split("-").reverse().join("/")}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => ref.current?.close()} aria-label="Fechar análise">Fechar</button>
      </div>
      <div className="mk-dlg-grade">
        <div className="mk-dlg-midia">
          <Midia a={a} grande />
          {a.criativo.titulo && <p className="mk-titulo">{a.criativo.titulo}</p>}
          {a.criativo.texto && <p className="small mk-texto-todo">{a.criativo.texto}</p>}
          <div className="btn-row" style={{ marginTop: 10 }}>
            {a.criativo.permalink && <a className="btn btn-ghost btn-sm" href={a.criativo.permalink} target="_blank" rel="noopener noreferrer">Ver no Instagram/Facebook</a>}
            {a.criativo.preview && <a className="btn btn-ghost btn-sm" href={a.criativo.preview} target="_blank" rel="noopener noreferrer">Prévia da Meta</a>}
          </div>
          {(a.rankings.qualidade || a.rankings.engajamento || a.rankings.conversao) && (
            <dl className="mk-rank small">
              <dt>Qualidade</dt><dd>{a.rankings.qualidade ? RANK[a.rankings.qualidade] ?? a.rankings.qualidade : "—"}</dd>
              <dt>Engajamento</dt><dd>{a.rankings.engajamento ? RANK[a.rankings.engajamento] ?? a.rankings.engajamento : "—"}</dd>
              <dt>Conversão</dt><dd>{a.rankings.conversao ? RANK[a.rankings.conversao] ?? a.rankings.conversao : "—"}</dd>
            </dl>
          )}
        </div>
        <div className="mk-dlg-dados">
          <section aria-label="Diagnóstico">
            <h3>Diagnóstico</h3>
            {a.achados.length === 0 ? <p className="small muted">Nada fora do normal: números dentro da média da conta.</p> : (
              <ul className="mk-achados">
                {a.achados.map((x) => (
                  <li key={x.codigo + x.titulo} className={`n-${x.nivel}`}>
                    <b>{x.titulo}</b> <span className="small">{x.detalhe}</span>
                    {x.acao && <div className="small muted">→ {x.acao}</div>}
                  </li>
                ))}
              </ul>
            )}
            <div className="mk-ia">
              <button type="button" className="btn btn-ghost btn-sm" disabled={pendente} aria-busy={pendente}
                onClick={() => iniciar(async () => setIa(await analisarAnuncioIa(a.id, periodo.de, periodo.ate)))}>
                {pendente ? "Analisando…" : "Analisar com IA"}
              </button>
              {ia && (ia.ok ? (
                <div className="mk-ia-texto" role="status">
                  <p>{ia.resumo}</p>
                  {ia.acoes.length > 0 && <ol className="small">{ia.acoes.map((x) => <li key={x}>{x}</li>)}</ol>}
                </div>
              ) : <p className="small muted" role="status">{ia.mensagem}</p>)}
            </div>
          </section>
          <section aria-label="Números do período">
            <h3>Números do período</h3>
            <div className="mk-mets mk-mets-largo">
              <Metrica r="Investido" v={brl(m.gasto, true)} />
              <Metrica r="Impressões" v={inteiro(m.impressoes)} />
              <Metrica r="Frequência" v={m.frequencia == null ? "—" : decimal(m.frequencia, 2)} dica="Impressões ÷ alcance da janela (só nos períodos 7, 30, 90 dias e mês)" />
              <Metrica r="CTR (link)" v={pctOu(m.ctrLink)} />
              <Metrica r="CTR (todos)" v={pctOu(m.ctr)} />
              <Metrica r="CPC" v={brlOu(m.cpc)} />
              <Metrica r="CPM" v={brlOu(m.cpm)} />
              <Metrica r="Conversas" v={inteiro(m.conversas)} />
              <Metrica r="CPL" v={brlOu(m.cpl)} />
              <Metrica r="Hook rate" v={pctOu(m.hookRate, 1)} />
              <Metrica r="Hold rate" v={pctOu(m.holdRate, 1)} dica="ThruPlay ÷ reproduções de 3 s" />
              <Metrica r="Vídeo 100%" v={m.video3s > 0 ? inteiro(m.p100) : "—"} />
              {temFunil && <>
                <Metrica r="Custo/qualif." v={brlOu(m.custoQualificado)} />
                <Metrica r="Custo/reunião" v={brlOu(m.custoReuniao)} />
                <Metrica r="ROAS" v={m.roas == null ? "—" : vezes(m.roas)} />
              </>}
            </div>
          </section>
          <section aria-label="Tendência diária">
            <h3>Tendência diária</h3>
            <LineChart titulo="Investimento por dia" datas={datas} formato="brl" altura={170} series={[{ nome: "Investido", valores: a.serie.map((s) => s.gasto), cor: "orange" }]} />
            <LineChart titulo="Conversas e qualificados por dia" datas={datas} formato="inteiro" altura={170}
              series={[{ nome: "Conversas", valores: a.serie.map((s) => s.conversas), cor: "heading" }, ...(temFunil ? [{ nome: "Qualificados", valores: a.serie.map((s) => s.qualificados), cor: "ok" as const }] : [])]} />
          </section>
          <section aria-label="Funil do anúncio">
            <h3>Funil do anúncio</h3>
            <HBars itens={funil} vazio="Sem entrega neste período." />
          </section>
        </div>
      </div>
    </dialog>
  );
}
