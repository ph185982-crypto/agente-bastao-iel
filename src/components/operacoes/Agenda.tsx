"use client";
// Agenda integrada (/agenda): a semana com Google Agenda, reuniões semanais dos clientes
// e consultorias da IA, com editar e excluir em todos os itens (janelas em components/agenda/JanelasAgenda.tsx), e a janela
// "Reunião semanal" (configuração por cliente).
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Evento, ReuniaoAberta } from "@/lib/agenda/google-base";
import type { ItemAgenda } from "@/lib/agenda/integrada-base";
import { Icon } from "@/components/shell/Icons";
import { api, frase } from "@/components/agenda/api";
import { EquipeNaReuniao } from "@/components/agenda/Equipe";
import type { PessoaAgenda } from "@/lib/agenda/equipe-base";
import { JanelaConsultoria, JanelaExcluir, JanelaReuniao, rotuloDuracao } from "@/components/agenda/JanelasAgenda";

type Empresa = { id: string; nome: string; cor: number };
const DIA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

const rotuloDia = (d: string, i: number) => `${DIA[i]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function BotaoDesconectar() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado} onClick={async () => {
      if (!window.confirm("Desconectar seu Google Agenda da Central? Seus eventos continuam no Google.")) return;
      setOcupado(true);
      try { await api("/api/google/desconectar", { method: "POST" }); router.refresh(); } catch (e) { window.alert(e instanceof Error ? e.message : "Não foi possível."); setOcupado(false); }
    }}>Desconectar</button>
  );
}

type Semanal = { id: string; client_id: string; cliente: string; dia_semana: number; hora: string; duracao: number; ativo: boolean; convidar_cliente: boolean; contato_email: string | null; erro: string | null; equipe?: string[] };

/** "Sincronizar agora": reuniões semanais e ligações da IA → Google (idempotente). */
export function BotaoSincronizar() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button type="button" className="btn btn-sm" disabled={ocupado} onClick={async () => {
        setOcupado(true); setMsg(null);
        try {
          const j = await api("/api/agenda/sincronizar", { method: "POST" });
          const r = j.resumo as { semanais: Record<string, number>; ligacoes: Record<string, number> };
          const n = (k: string) => (r.semanais[k] ?? 0) + (r.ligacoes[k] ?? 0);
          setMsg(n("erro") ? `${n("erro")} com erro no Google.` : `Pronto: ${n("criado")} criado(s), ${n("atualizado")} atualizado(s), ${n("apagado")} cancelado(s).`);
          router.refresh();
        } catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível."); }
        setOcupado(false);
      }}>{ocupado ? "Sincronizando…" : "Sincronizar agora"}</button>
      {msg && <span className="small" role="status">{msg}</span>}
    </>
  );
}

const DIAS_LONGOS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/** "10:00–12:00", "Dia inteiro" ou, quando passa de um dia, "30/12 10:00 até 31/12 18:00". */
const rotuloHora = (e: ItemAgenda) => e.ate
  ? (e.inicio ? `${dm(e.dia)} ${e.inicio} até ${dm(e.ate)}${e.fim ? ` ${e.fim}` : ""}` : `Dia inteiro, até ${dm(e.ate)}`)
  : e.inicio ? `${e.inicio}${e.fim ? `–${e.fim}` : ""}` : "Dia inteiro";
const rotuloFonte = (e: ItemAgenda) => (e.fonte === "google" ? "Google Agenda" : e.fonte === "cliente" ? "Reunião semanal" : e.tipo === "consultoria" ? "Consultoria" : "Ligação da IA");

export function Agenda({ dias, hoje, itens, empresas, leitura, podeCriar, semanais, equipe }: {
  dias: string[]; hoje: string; itens: ItemAgenda[]; empresas: Empresa[]; leitura: boolean; podeCriar: boolean; semanais: Semanal[]; equipe: PessoaAgenda[];
}) {
  const router = useRouter();
  const [nova, setNova] = useState<string | null>(null); // data pré-escolhida da nova reunião
  const [criada, setCriada] = useState<Evento | null>(null);
  const [semanal, setSemanal] = useState<{ client_id: string } | null>(null);
  const [editando, setEditando] = useState<ReuniaoAberta | null>(null);
  const [consultoria, setConsultoria] = useState<ItemAgenda | null>(null);
  const [excluindo, setExcluindo] = useState<ItemAgenda | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ txt: string; erro?: boolean } | null>(null);
  const colegas = equipe.filter((p) => !p.eu);
  const cor = new Map(empresas.map((e) => [e.id, e]));
  const porDia = Object.fromEntries(dias.map((d) => [d, itens.filter((e) => e.dia <= d && d <= (e.ate ?? e.dia)).sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""))]));

  const pronto = (txt: string) => { setEditando(null); setConsultoria(null); setExcluindo(null); setCriada(null); setAviso({ txt }); router.refresh(); };

  async function editar(e: ItemAgenda) {
    setAviso(null);
    if (e.fonte === "cliente") { setSemanal({ client_id: e.client_id! }); return; }
    if (e.fonte === "ligacao") { setConsultoria(e); return; }
    setAbrindo(e.id);
    try { setEditando((await api(`/api/agenda/eventos/${encodeURIComponent(e.id)}`)).reuniao as ReuniaoAberta); }
    catch (err) { setAviso({ txt: frase(err, "Não foi possível abrir a reunião."), erro: true }); }
    setAbrindo(null);
  }

  return (
    <>
      {!leitura && (
        <div className="ag-botoes">
          {podeCriar && <button type="button" className="btn btn-orange" onClick={() => setNova(dias.includes(hoje) ? hoje : dias[0])}>+ Nova reunião</button>}
          <button type="button" className="btn btn-ghost" onClick={() => setSemanal({ client_id: "" })}>+ Reunião semanal de cliente</button>
        </div>
      )}
      {criada && (
        <div className="notice ok" role="status" style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span>Reunião criada no seu Google Agenda: <b>{criada.titulo}</b>{criada.convidados ? ` · convite enviado a ${criada.convidados} pessoa(s)` : ""}.</span>
          {criada.meet && <>
            <a className="btn btn-sm" href={criada.meet} target="_blank" rel="noreferrer noopener">Abrir o Meet</a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(criada.meet!)}>Copiar link do Meet</button>
          </>}
        </div>
      )}
      {aviso && <div className={aviso.erro ? "notice" : "notice ok"} role={aviso.erro ? "alert" : "status"} style={{ marginTop: 12 }}>{aviso.txt}</div>}
      <div className="ag-semana" role="list" aria-label="Semana">
        {dias.map((d, i) => (
          <section key={d} role="listitem" className={`ag-dia${d === hoje ? " hoje" : ""}${d < hoje ? " passado" : ""}`} aria-label={rotuloDia(d, i)}>
            <header>
              <span>{rotuloDia(d, i)}</span>
              {!leitura && podeCriar && d >= hoje && <button type="button" className="ag-mais" aria-label={`Nova reunião em ${rotuloDia(d, i)}`} onClick={() => setNova(d)}>+</button>}
            </header>
            {porDia[d].length === 0 && <p className="small muted vazio">Livre</p>}
            {porDia[d].map((e) => {
              const emp = e.client_id ? cor.get(e.client_id) : undefined;
              const deOutra = e.fonte === "google" && !!e.donos && !e.donos.includes("Você"); // só consulta
              return (
                <article key={e.id} className={`ag-ev f-${e.fonte}${emp && !deOutra ? " com-cor" : ""}${deOutra ? " de-outra" : ""}`} style={emp ? ({ "--cor": emp.cor } as React.CSSProperties) : undefined}>
                  <div className="hora">{rotuloHora(e)}<span className="fonte">{rotuloFonte(e)}</span></div>
                  {emp && e.fonte !== "cliente" && <div className="cli">{emp.nome}</div>}
                  <div className="tit">{e.titulo}</div>
                  {e.donos && <div className="donos">{e.donos.join(" e ")}</div>}
                  {e.local && <div className="small muted">{e.local}</div>}
                  {e.telefone && <div className="small muted">{e.telefone}</div>}
                  <div className="acoes">
                    {e.meet && <a className="btn btn-sm" href={e.meet} target="_blank" rel="noreferrer noopener">Meet</a>}
                    {e.fonte === "cliente" && e.client_id && <a className="btn btn-ghost btn-sm" href={`/clientes/${e.client_id}?aba=reunioes`}>Ficha e pauta</a>}
                    {e.fonte === "ligacao" && e.oportunidade && <Link className="btn btn-ghost btn-sm" href={e.oportunidade} prefetch={false}>Oportunidade</Link>}
                    {e.link && <a className="btn btn-ghost btn-sm" href={e.link} target="_blank" rel="noreferrer noopener">Google</a>}
                    {!leitura && !deOutra && (
                      <span className="mexer">
                        {(e.fonte !== "google" || e.meu) && <button type="button" className="icon-btn" title="Editar" aria-label={`Editar ${e.titulo}`} disabled={abrindo === e.id} onClick={() => void editar(e)}><Icon name="pen" /></button>}
                        <button type="button" className="icon-btn" title="Excluir" aria-label={`Excluir ${e.titulo}`} onClick={() => { setAviso(null); setExcluindo(e); }}><Icon name="trash" /></button>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
      {nova && <JanelaReuniao data={nova} hoje={hoje} empresas={empresas} equipe={colegas} fechar={() => setNova(null)} salva={(e) => { setNova(null); setAviso(null); setCriada(e); router.refresh(); }} />}
      {editando && <JanelaReuniao key={editando.id} editar={editando} data={editando.data} hoje={hoje} empresas={empresas} equipe={colegas} fechar={() => setEditando(null)} salva={(e) => pronto(`${e.titulo} foi atualizada no Google Agenda.`)} />}
      {consultoria && <JanelaConsultoria key={consultoria.id} item={consultoria} fechar={() => setConsultoria(null)} salva={pronto} />}
      {excluindo && <JanelaExcluir key={excluindo.id} item={excluindo} fechar={() => setExcluindo(null)} feita={pronto} />}
      {semanal && (
        <EditorSemanal
          empresas={empresas} equipe={equipe} atual={semanais.find((s) => s.client_id === semanal.client_id) ?? null} clientId={semanal.client_id || null}
          fechar={() => setSemanal(null)} salvo={() => { setSemanal(null); router.refresh(); }}
        />
      )}
    </>
  );
}

/** Configuração da reunião semanal de um cliente (Agenda e ficha do cliente). Salvar já leva para o Google. */
export function EditorSemanal({ empresas, equipe = [], atual, clientId, fechar, salvo, embutido }: {
  empresas: Empresa[]; equipe?: PessoaAgenda[]; atual: Semanal | null; clientId: string | null; fechar?: () => void; salvo: () => void; embutido?: boolean;
}) {
  const [f, setF] = useState({
    client_id: clientId ?? atual?.client_id ?? "", dia_semana: atual?.dia_semana ?? 2, hora: atual?.hora ?? "10:00", duracao: atual?.duracao ?? 45,
    ativo: atual?.ativo ?? true, convidar_cliente: atual?.convidar_cliente ?? false,
  });
  const [pessoas, setPessoas] = useState(() => equipe.filter((p) => atual?.equipe?.includes(p.email)).map((p) => p.id));
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const nome = empresas.find((e) => e.id === f.client_id)?.nome ?? atual?.cliente;

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null); setOk(null); setSalvando(true);
    try {
      const j = await api("/api/agenda/reunioes-semanais", { method: "PUT", body: JSON.stringify({ ...f, ...(equipe.length && { equipe: equipe.filter((p) => pessoas.includes(p.id)).map((p) => p.email) }) }) });
      const sync = j.sync as string;
      const txt = sync === "erro" ? `Salvo. O Google não recebeu ainda: ${j.semanal?.erro ?? "tente Sincronizar agora."}` : sync === "sem_google" ? "Salvo (o Google não está configurado na Central)." : "Salvo e sincronizado com o Google.";
      setOk(txt); setSalvando(false);
      if (embutido || sync !== "erro") salvo(); // na janela, com erro no Google, fica aberta mostrando o motivo
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar."); setSalvando(false); }
  }

  const campos = (
    <>
      {!clientId && !atual && (
        <div className="field">
          <label htmlFor="sem-cli">Cliente</label>
          <select id="sem-cli" value={f.client_id} onChange={(e) => set("client_id", e.target.value)} required>
            <option value="">Escolha…</option>
            {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      )}
      <div className="grade">
        <div className="field">
          <label htmlFor="sem-dia">Dia da semana</label>
          <select id="sem-dia" value={f.dia_semana} onChange={(e) => set("dia_semana", Number(e.target.value))}>
            {DIAS_LONGOS.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sem-hora">Horário</label>
          <input id="sem-hora" type="time" step={300} value={f.hora} onChange={(e) => set("hora", e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="sem-dur">Duração</label>
          <select id="sem-dur" value={f.duracao} onChange={(e) => set("duracao", Number(e.target.value))}>
            {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{rotuloDuracao(m)}</option>)}
          </select>
        </div>
      </div>
      <EquipeNaReuniao equipe={equipe} ids={pessoas} mudar={setPessoas}>
        <span className="small muted">Quem for marcado recebe o convite do Google. O responsável pelo cliente já participa.</span>
      </EquipeNaReuniao>
      <label className="small op-check" style={{ display: "flex", gap: 8, alignItems: "center", minHeight: "var(--avz-tap)" }}>
        <input type="checkbox" style={{ width: 20, height: 20, flex: "none", margin: 0 }} checked={f.ativo} onChange={(e) => set("ativo", e.target.checked)} /> Reunião semanal ativa (desligar cancela o evento no Google)
      </label>
      <label className="small op-check" style={{ display: "flex", gap: 8, alignItems: "center", minHeight: "var(--avz-tap)" }}>
        <input type="checkbox" style={{ width: 20, height: 20, flex: "none", margin: 0 }} checked={f.convidar_cliente} onChange={(e) => set("convidar_cliente", e.target.checked)} />
        Convidar o cliente (o Google envia o convite ao e-mail de contato{atual?.contato_email ? `: ${atual.contato_email}` : ""})
      </label>
      {atual?.erro && <div className="small down">{atual.erro}</div>}
      {erro && <div className="op-erro" role="alert">{erro}</div>}
      {ok && <div className="notice ok" role="status">{ok}</div>}
    </>
  );

  if (embutido) {
    return (
      <form className="card stack" onSubmit={salvar} aria-label="Reunião semanal" style={{ maxWidth: 720 }}>
        {campos}
        <div><button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : atual ? "Salvar alteração" : "Criar reunião semanal"}</button></div>
      </form>
    );
  }
  return (
    <div className="op-fundo" onClick={(e) => { if (e.target === e.currentTarget) fechar?.(); }} onKeyDown={(e) => { if (e.key === "Escape") fechar?.(); }}>
      <form className="op-janela" role="dialog" aria-modal="true" aria-label="Reunião semanal" onSubmit={salvar}>
        <div className="topo">
          <h2>Reunião semanal{nome ? ` — ${nome}` : ""}</h2>
          <button type="button" className="op-x" aria-label="Fechar" onClick={fechar}>✕</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Vira um evento que se repete toda semana no Google Agenda do responsável, com link do Meet. Só recebe convite quem você marcar.</p>
        {campos}
        <div className="op-rodape">
          <button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
          <button type="button" className="btn btn-ghost" onClick={fechar}>Fechar</button>
        </div>
      </form>
    </div>
  );
}

/** Ficha do cliente → Reuniões: a reunião semanal desse cliente (administrador edita). */
export function SemanalDaFicha({ clientId, cliente, atual }: { clientId: string; cliente: string; atual: Semanal | null }) {
  const router = useRouter();
  return <EditorSemanal empresas={[{ id: clientId, nome: cliente, cor: 0 }]} atual={atual} clientId={clientId} salvo={() => router.refresh()} embutido />;
}
