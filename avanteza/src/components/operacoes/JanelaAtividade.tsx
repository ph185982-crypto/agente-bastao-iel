"use client";
// Janela de criar e editar atividade: quase tudo é escolha com um toque (empresa com a logo, pessoa com a foto, prazo
// rápido, repetição, etapa e prioridade). Descrição, checklist e arquivos só abrem quando precisa.
import { useId, useState } from "react";
import { Foto } from "@/components/Foto";
import { COLUNAS, corDaEmpresa, INTERNA, type Anexo, type Atividade, type ItemChecklist, type StatusQuadro } from "@/lib/operacoes/quadro-base";
import { diaDaSemana, DIAS_SEMANA, primeiraData, proximaData, textoRepetir, type Repetir } from "@/lib/operacoes/repeticao";

export interface PessoaQuadro { id: string; nome: string; v: string | null }
export interface EmpresaQuadro { id: string; nome: string; cor: number | null; v: string | null }
export const EMPRESA_INTERNA = "interna";

export type Rascunho = {
  /** client_id: id da empresa, "interna" (Avanteza) ou "" (falta escolher). */
  id: string | null; title: string; description: string; client_id: string; assignee_id: string; due_date: string; status: StatusQuadro;
  priority: number; checklist: ItemChecklist[]; attachments: Anexo[]; visible_to_client: boolean; repetir: Repetir | null;
};

export async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível salvar.");
  return j;
}

const somar = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const fmt = (d: string) => `${DIAS_SEMANA[diaDaSemana(d)]}, ${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Grupo de escolha única com botões de rádio de verdade (teclado e leitor de tela funcionam). */
function Escolha<T extends string | number>({ rotulo, valor, opcoes, mudar, className = "", desligado }: {
  rotulo: string; valor: T | null; opcoes: { v: T; r: React.ReactNode; nome?: string; cls?: string }[]; mudar: (v: T) => void; className?: string; desligado?: boolean;
}) {
  const nome = useId();
  return (
    <fieldset className={`at-grupo ${className}`} disabled={desligado}>
      <legend>{rotulo}</legend>
      <div className="at-opcoes">
        {opcoes.map((o) => (
          <label key={String(o.v)} className={`at-op ${o.cls ?? ""}`} title={o.nome}>
            <input type="radio" name={nome} checked={valor === o.v} onChange={() => mudar(o.v)} aria-label={o.nome} /><span>{o.r}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Modo = "nao" | "uteis" | "semana" | "quinzena" | "mes";
const modoDe = (r: Repetir | null): Modo => (!r ? "nao" : r.cada === "mes" ? "mes" : r.intervalo === 2 ? "quinzena" : r.dias.join() === "1,2,3,4,5" ? "uteis" : "semana");

export function JanelaAtividade({ inicial, equipe, empresas, fechar, salvo, arquivada, leitura, hoje }: {
  leitura: boolean; inicial: Rascunho; equipe: PessoaQuadro[]; empresas: EmpresaQuadro[]; hoje: string;
  fechar: () => void; salvo: (a: Atividade, proxima: Atividade | null) => void; arquivada: (id: string) => void;
}) {
  const [r, setR] = useState<Rascunho>(inicial);
  const [item, setItem] = useState("");
  const [link, setLink] = useState({ titulo: "", url: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState({ descricao: Boolean(inicial.description), checklist: inicial.checklist.length > 0, arquivos: inicial.attachments.length > 0 });
  const [outraData, setOutraData] = useState(false);
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));
  const modo = modoDe(r.repetir), etapa = r.status;

  const sexta = somar(hoje, (5 - diaDaSemana(hoje) + 7) % 7), segunda = somar(hoje, ((1 - diaDaSemana(hoje) + 7) % 7) || 7);
  const rapidas = [{ v: hoje, r: "Hoje" }, { v: somar(hoje, 1), r: "Amanhã" }, { v: sexta, r: "Sexta" }, { v: segunda, r: "Segunda" }]
    .filter((o, i, xs) => xs.findIndex((x) => x.v === o.v) === i);
  const prazoLivre = outraData || (r.due_date !== "" && !rapidas.some((o) => o.v === r.due_date));

  /** Muda a repetição e já deixa o prazo na primeira data que a regra aceita. */
  function repetir(regra: Repetir | null) {
    setR((x) => {
      if (!regra) return { ...x, repetir: null };
      const base = x.due_date || hoje;
      const serve = x.due_date && (regra.cada === "mes" ? Number(x.due_date.slice(8, 10)) === regra.dia : regra.dias.includes(diaDaSemana(x.due_date)));
      return { ...x, repetir: regra, due_date: serve ? x.due_date : primeiraData(regra, base < hoje ? hoje : base) };
    });
  }
  function mudarModo(m: Modo) {
    const base = r.due_date || hoje, dia = diaDaSemana(base);
    repetir(m === "nao" ? null : m === "uteis" ? { cada: "semana", dias: [1, 2, 3, 4, 5], intervalo: 1 }
      : m === "mes" ? { cada: "mes", dia: Number(base.slice(8, 10)) } : { cada: "semana", dias: [dia], intervalo: m === "quinzena" ? 2 : 1 });
  }
  function alternarDia(d: number) {
    if (r.repetir?.cada !== "semana") return;
    const dias = r.repetir.dias.includes(d) ? r.repetir.dias.filter((x) => x !== d) : [...r.repetir.dias, d].sort();
    if (dias.length) repetir({ ...r.repetir, dias });
  }
  /** Mudou o prazo à mão: a regra acompanha (toda semana no dia escolhido; todo mês no dia escolhido). */
  function mudarPrazo(d: string) {
    setR((x) => {
      let regra = x.repetir;
      if (d && regra?.cada === "mes") regra = { cada: "mes", dia: Number(d.slice(8, 10)) };
      else if (d && regra?.cada === "semana" && !regra.dias.includes(diaDaSemana(d))) regra = regra.dias.length === 1 ? { ...regra, dias: [diaDaSemana(d)] } : { ...regra, dias: [...regra.dias, diaDaSemana(d)].sort() };
      return { ...x, due_date: d, repetir: d ? regra : null };
    });
  }

  const addItem = () => { const t = item.trim(); if (t) { set("checklist", [...r.checklist, { t, ok: false }]); setItem(""); } };
  const comHttp = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);
  const addLink = () => {
    if (!link.url.trim()) return;
    set("attachments", [...r.attachments, { titulo: link.titulo.trim(), url: comHttp(link.url.trim()) }]);
    setLink({ titulo: "", url: "" });
  };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!r.client_id) { setErro("Escolha a empresa."); return; }
    // item ou link digitado e não adicionado: entra junto
    const checklist = item.trim() ? [...r.checklist, { t: item.trim(), ok: false }] : r.checklist;
    const attachments = link.url.trim() ? [...r.attachments, { titulo: link.titulo.trim(), url: comHttp(link.url.trim()) }] : r.attachments;
    const corpo = { title: r.title, description: r.description, client_id: r.client_id === EMPRESA_INTERNA ? null : r.client_id, assignee_id: r.assignee_id || null, due_date: r.due_date || null, status: r.status,
      priority: r.priority, checklist, attachments, visible_to_client: r.visible_to_client, repetir: r.repetir };
    setSalvando(true);
    try {
      const id = r.id ?? (await api("/api/operacoes/atividades", { method: "POST", body: JSON.stringify(corpo) })).id;
      const j = r.id ? await api(`/api/operacoes/atividades/${id}`, { method: "PATCH", body: JSON.stringify({ op: "editar", ...corpo }) }) : { item: await api(`/api/operacoes/atividades/${id}`) };
      salvo(j.item, j.proxima ?? null);
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  async function arquivar() {
    if (!r.id || !window.confirm(`Tirar esta atividade do quadro?${r.repetir ? " Ela também para de se repetir." : ""} (fica arquivada, não é apagada)`)) return;
    try { await api(`/api/operacoes/atividades/${r.id}`, { method: "PATCH", body: JSON.stringify({ op: "arquivar" }) }); arquivada(r.id); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível arquivar."); }
  }

  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visiveis = empresas.filter((c) => c.id === r.client_id || !busca.trim() || n(c.nome).includes(n(busca.trim())));
  return (
    <div className="op-fundo" onClick={(e) => { if (e.target === e.currentTarget) fechar(); }} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <form className="op-janela at-janela" role="dialog" aria-modal="true" aria-label={r.id ? "Editar atividade" : "Nova atividade"} onSubmit={salvar}>
        <div className="topo">
          <input className="at-titulo" value={r.title} onChange={(e) => set("title", e.target.value)} placeholder="O que precisa ser feito?" aria-label="Atividade" required autoFocus={!r.id} maxLength={200} readOnly={leitura} />
          <button type="button" className="op-x" aria-label="Fechar" onClick={fechar}>✕</button>
        </div>

        <Escolha rotulo="Empresa" className="at-empresas" desligado={leitura} valor={r.client_id || null} mudar={(v) => set("client_id", v)}
          opcoes={[...visiveis.map((c) => ({ v: c.id, r: <><Foto tipo="cliente" id={c.id} nome={c.nome} v={c.v} tamanho={28} cor={corDaEmpresa(c.id, c.cor)} />{c.nome}</> })),
            { v: EMPRESA_INTERNA, nome: INTERNA, r: <><Foto tipo="cliente" id="avanteza" nome="Avanteza" v={null} tamanho={28} reserva="/icon.svg" />Avanteza</> }]} />
        {empresas.length > 12 && <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa" aria-label="Buscar empresa" />}

        <Escolha rotulo="Responsável" desligado={leitura} valor={r.assignee_id} mudar={(v) => set("assignee_id", v)}
          opcoes={[...equipe.map((p) => ({ v: p.id, r: <><Foto tipo="usuario" id={p.id} nome={p.nome} v={p.v} tamanho={28} />{p.nome.split(" ")[0]}</>, nome: p.nome })), { v: "", r: "Sem responsável" }]} />

        <fieldset className="at-grupo" disabled={leitura}>
          <legend>Prazo</legend>
          <div className="at-opcoes">
            {rapidas.map((o) => <button key={o.v} type="button" className="at-bt" aria-pressed={!prazoLivre && r.due_date === o.v} title={fmt(o.v)} onClick={() => { setOutraData(false); mudarPrazo(r.due_date === o.v && !outraData ? "" : o.v); }}>{o.r}</button>)}
            <button type="button" className="at-bt" aria-pressed={prazoLivre} onClick={() => setOutraData(true)}>{prazoLivre && r.due_date ? fmt(r.due_date) : "Escolher data"}</button>
            {prazoLivre && <input type="date" className="at-data" value={r.due_date} aria-label="Data do prazo" onChange={(e) => mudarPrazo(e.target.value)} />}
          </div>
        </fieldset>

        <Escolha<Modo> rotulo="Repetir" desligado={leitura} valor={modo} mudar={mudarModo}
          opcoes={[{ v: "nao", r: "Não repete" }, { v: "uteis", r: "Dias úteis" }, { v: "semana", r: "Toda semana" }, { v: "quinzena", r: "A cada 2 semanas" }, { v: "mes", r: "Todo mês" }]} />
        {r.repetir && (
          <div className="at-regra">
            {r.repetir.cada === "semana" && modo !== "uteis" && (
              <div className="at-dias" role="group" aria-label="Dias da semana">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} type="button" className="at-dia" disabled={leitura} aria-pressed={(r.repetir as { dias: number[] }).dias.includes(d)} aria-label={DIAS_SEMANA[d]} onClick={() => alternarDia(d)}>{DIAS_SEMANA[d].slice(0, 3)}</button>)}
              </div>
            )}
            <span className="small">{textoRepetir(r.repetir)}{r.due_date && <> · depois desta: {fmt(proximaData(r.repetir, r.due_date, hoje))}</>}</span>
          </div>
        )}

        <div className="at-dupla">
          <Escolha rotulo="Etapa" className="at-seg" desligado={leitura} valor={etapa} mudar={(v) => set("status", v)} opcoes={COLUNAS.map((c) => ({ v: c.status, r: c.rotulo, cls: c.status }))} />
          <Escolha rotulo="Prioridade" className="at-seg" desligado={leitura} valor={r.priority} mudar={(v) => set("priority", v)} opcoes={[{ v: 1, r: "Alta", cls: "alta" }, { v: 2, r: "Média" }, { v: 3, r: "Baixa" }]} />
        </div>

        {aberto.descricao && (
          <div className="field"><label htmlFor="at-desc">Descrição</label>
            <textarea id="at-desc" rows={3} value={r.description} readOnly={leitura} onChange={(e) => set("description", e.target.value)} /></div>
        )}
        {aberto.checklist && (
          <div>
            <div className="op-sub">Checklist {r.checklist.length > 0 && `(${r.checklist.filter((i) => i.ok).length}/${r.checklist.length})`}</div>
            <ul className="op-lista">
              {r.checklist.map((i, k) => (
                <li key={k}>
                  <input type="checkbox" checked={i.ok} disabled={leitura} aria-label={`Feito: ${i.t}`} onChange={(e) => set("checklist", r.checklist.map((x, j) => (j === k ? { ...x, ok: e.target.checked } : x)))} />
                  <input type="text" value={i.t} readOnly={leitura} aria-label="Item do checklist" onChange={(e) => set("checklist", r.checklist.map((x, j) => (j === k ? { ...x, t: e.target.value } : x)))} />
                  {!leitura && <button type="button" className="op-x" aria-label={`Remover ${i.t}`} onClick={() => set("checklist", r.checklist.filter((_, j) => j !== k))}>✕</button>}
                </li>
              ))}
            </ul>
            {!leitura && <div className="op-add">
              <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Novo item" aria-label="Novo item do checklist" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} />
              <button type="button" className="btn btn-sm" onClick={addItem}>Adicionar</button>
            </div>}
          </div>
        )}
        {aberto.arquivos && (
          <div>
            <div className="op-sub">Arquivos</div>
            <ul className="op-lista">
              {r.attachments.map((a, k) => (
                <li key={k}>
                  <a href={a.url} target="_blank" rel="noreferrer noopener">📎 {a.titulo || a.url}</a>
                  {!leitura && <button type="button" className="op-x" aria-label={`Remover ${a.titulo || a.url}`} onClick={() => set("attachments", r.attachments.filter((_, j) => j !== k))}>✕</button>}
                </li>
              ))}
            </ul>
            {!leitura && <div className="op-add at-link">
              <input value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="Link do arquivo" aria-label="Link do arquivo" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
              <input value={link.titulo} onChange={(e) => setLink({ ...link, titulo: e.target.value })} placeholder="Nome (opcional)" aria-label="Nome do arquivo" />
              <button type="button" className="btn btn-sm" onClick={addLink}>Anexar</button>
            </div>}
          </div>
        )}
        {!leitura && (
          <div className="at-mais">
            {!aberto.descricao && <button type="button" className="at-bt" onClick={() => setAberto({ ...aberto, descricao: true })}>+ Descrição</button>}
            {!aberto.checklist && <button type="button" className="at-bt" onClick={() => setAberto({ ...aberto, checklist: true })}>+ Checklist</button>}
            {!aberto.arquivos && <button type="button" className="at-bt" onClick={() => setAberto({ ...aberto, arquivos: true })}>+ Arquivo</button>}
            {r.client_id !== EMPRESA_INTERNA && <label className="small op-check at-check"><input type="checkbox" checked={r.visible_to_client} onChange={(e) => set("visible_to_client", e.target.checked)} /> Mostrar ao cliente</label>}
          </div>
        )}

        {erro && <div className="op-erro" role="alert">{erro}</div>}
        <div className="op-rodape">
          {!leitura && <button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : r.id ? "Salvar" : "Criar atividade"}</button>}
          <button type="button" className="btn btn-ghost" onClick={fechar}>{leitura ? "Fechar" : "Cancelar"}</button>
          {r.id && !leitura && <button type="button" className="btn btn-ghost dir" onClick={arquivar}>Arquivar</button>}
        </div>
      </form>
    </div>
  );
}
