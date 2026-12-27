"use client";
// Quadro de atividades de Operações: quatro colunas (A fazer, Em andamento, Bloqueado, Concluído), "+" para criar,
// arrastar entre colunas no computador e a coluna escolhida na janela da atividade no celular.
import { useMemo, useState } from "react";
import { COLUNAS, agruparPorColuna, corDaEmpresa, type Anexo, type Atividade, type ItemChecklist, type StatusQuadro } from "@/lib/operacoes/quadro-base";

export interface PessoaQuadro { id: string; nome: string }
export interface EmpresaQuadro { id: string; nome: string }

interface Props {
  inicial: Atividade[];
  equipe: PessoaQuadro[];
  empresas: EmpresaQuadro[];
  euId: string | null;
  filtroResp: string; // "eu" | "todos" | "sem" | <id>
  filtroCli: string;
  leitura?: boolean; // revisor: só olha (sem criar, arrastar ou salvar)
  hoje: string;
}

const iniciais = (n: string | null) => (n ?? "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
const fmt = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível salvar.");
  return j;
}

type Rascunho = {
  id: string | null; title: string; description: string; client_id: string; assignee_id: string; due_date: string; status: StatusQuadro;
  priority: number; checklist: ItemChecklist[]; attachments: Anexo[]; visible_to_client: boolean;
};

/** Cartões por coluna antes do "Mostrar mais" (atrasadas e mais urgentes primeiro). */
const POR_COLUNA = 30;

export function Quadro({ inicial, equipe, empresas, euId, filtroResp, filtroCli, hoje, leitura = false }: Props) {
  const [limite, setLimite] = useState<Partial<Record<StatusQuadro, number>>>({});
  const [itens, setItens] = useState<Atividade[]>(inicial);
  const [aberta, setAberta] = useState<Rascunho | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<StatusQuadro | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // O que acabou de ser criado, salvo ou movido fica no topo da coluna até recarregar (senão some depois dos 30 primeiros).
  const [recentes, setRecentes] = useState<string[]>([]);
  const marcar = (id: string) => setRecentes((r) => [id, ...r.filter((x) => x !== id)].slice(0, 50));
  const colunas = useMemo(() => {
    const g = agruparPorColuna(itens);
    const pos = new Map(recentes.map((id, i) => [id, i]));
    for (const c of COLUNAS) g[c.status] = [...g[c.status].filter((a) => pos.has(a.id)).sort((a, b) => pos.get(a.id)! - pos.get(b.id)!), ...g[c.status].filter((a) => !pos.has(a.id))];
    return g;
  }, [itens, recentes]);

  const novo = (status: StatusQuadro = "planejada"): Rascunho => ({
    id: null, title: "", description: "", client_id: filtroCli || (empresas.length === 1 ? empresas[0].id : ""), assignee_id: euId ?? "", due_date: "",
    status, priority: 2, checklist: [], attachments: [], visible_to_client: false,
  });
  const abrir = (a: Atividade): Rascunho => ({
    id: a.id, title: a.title, description: a.description ?? "", client_id: a.client_id, assignee_id: a.assignee_id ?? "", due_date: a.due_date ?? "",
    status: a.status, priority: a.priority, checklist: a.checklist, attachments: a.attachments, visible_to_client: a.visible_to_client,
  });

  /** Some do quadro se não bate mais com o filtro (ex.: passou para outra pessoa). */
  const cabeNoFiltro = (a: Atividade) =>
    (!filtroCli || a.client_id === filtroCli) &&
    (filtroResp === "todos" || (filtroResp === "sem" ? !a.assignee_id : a.assignee_id === (filtroResp === "eu" ? euId : filtroResp)));
  const trocar = (a: Atividade) => { marcar(a.id); setItens((xs) => (cabeNoFiltro(a) ? [a, ...xs.filter((x) => x.id !== a.id)] : xs.filter((x) => x.id !== a.id))); };

  async function mover(id: string, status: StatusQuadro) {
    const atual = itens.find((x) => x.id === id);
    if (!atual || atual.status === status) return;
    let motivo: string | null = null;
    if (status === "bloqueada") {
      motivo = window.prompt("O que está travando? (ex.: cliente não mandou as fotos)") ?? "";
    }
    marcar(id);
    setItens((xs) => [{ ...atual, status, blocked_reason: status === "bloqueada" ? motivo || atual.blocked_reason : null }, ...xs.filter((x) => x.id !== id)]);
    try {
      const j = await api(`/api/operacoes/atividades/${id}`, { method: "PATCH", body: JSON.stringify({ op: "mover", status, motivo }) });
      if (j.item) trocar(j.item);
    } catch (e) {
      setItens((xs) => xs.map((x) => (x.id === id ? atual : x)));
      setAviso(e instanceof Error ? e.message : "Não foi possível mover.");
    }
  }

  return (
    <>
      {aviso && <div className="notice" role="status" style={{ marginTop: 12 }}>{aviso} <button className="btn btn-sm btn-ghost" onClick={() => setAviso(null)}>Fechar</button></div>}
      <div className="op-barra" style={{ marginTop: 10 }}>
        <div className="acoes" style={{ marginLeft: 0 }}>
          {!leitura && <button className="btn btn-orange" onClick={() => setAberta(novo())}>+ Nova atividade</button>}
        </div>
      </div>
      <div className="op-quadro" aria-label="Quadro de atividades">
        {COLUNAS.map((c) => (
          <section
            key={c.rotulo}
            className={`op-col ${String(c.status)} ${alvo === c.status ? "alvo" : ""}`}
            aria-label={c.rotulo}
            onDragOver={(e) => { if (arrastando) { e.preventDefault(); setAlvo(c.status); } }}
            onDragLeave={() => setAlvo((s) => (s === c.status ? null : s))}
            onDrop={(e) => { e.preventDefault(); const id = arrastando ?? (e.dataTransfer.getData("text/plain") || null); setAlvo(null); setArrastando(null); if (id) void mover(id, c.status); }}
          >
            <header>
              <h2><span className="ponto" aria-hidden="true" />{c.rotulo} <span className="n">{colunas[c.status].length}</span></h2>
              {!leitura && <button className="op-mais" aria-label={`Nova atividade em ${c.rotulo}`} title="Nova atividade" onClick={() => setAberta(novo(c.status))}>+</button>}
            </header>
            {colunas[c.status].slice(0, limite[c.status] ?? POR_COLUNA).map((a) => {
              const atrasada = a.status !== "concluida" && a.due_date != null && a.due_date < hoje;
              const feitos = a.checklist.filter((i) => i.ok).length;
              return (
                <div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${a.title} — ${a.client_name}`}
                  className={`op-card ${a.status === "concluida" ? "feita" : ""}`}
                  style={{ ["--cor" as string]: corDaEmpresa(a.client_id, a.client_cor) } as React.CSSProperties}
                  draggable={!leitura}
                  onDragStart={(e) => { setArrastando(a.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", a.id); }}
                  onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                  onClick={() => setAberta(abrir(a))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAberta(abrir(a)); } }}
                >
                  <div className="cli">{a.client_name}</div>
                  <div className="tit">{a.title}</div>
                  {a.status === "bloqueada" && a.blocked_reason && <div className="motivo">{a.blocked_reason}</div>}
                  <div className="rodape">
                    {a.due_date && <span className={atrasada ? "late" : undefined}>{atrasada ? "Atrasada · " : "Prazo "}{fmt(a.due_date)}</span>}
                    {a.checklist.length > 0 && <span>☑ {feitos}/{a.checklist.length}</span>}
                    {a.attachments.length > 0 && <span>📎 {a.attachments.length}</span>}
                    {a.priority === 1 && <span>Alta</span>}
                    <span className="quem" title={a.assignee_name ?? "Sem responsável"}>{a.assignee_name ? iniciais(a.assignee_name) : "–"}</span>
                  </div>
                  {!leitura && (
                    <select
                      className="op-mover"
                      aria-label={`Mover "${a.title}" para outra coluna`}
                      value={String(a.status)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => void mover(a.id, e.target.value as StatusQuadro)}
                    >
                      {COLUNAS.map((o) => <option key={o.rotulo} value={String(o.status)}>{o.rotulo}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
            {colunas[c.status].length > (limite[c.status] ?? POR_COLUNA) && (
              <button className="op-novo-col" onClick={() => setLimite((l) => ({ ...l, [c.status]: (l[c.status] ?? POR_COLUNA) + POR_COLUNA }))}>
                Mostrar mais ({colunas[c.status].length - (limite[c.status] ?? POR_COLUNA)} restantes)
              </button>
            )}
            {!leitura && <button className="op-novo-col" onClick={() => setAberta(novo(c.status))}>+ Adicionar</button>}
          </section>
        ))}
      </div>
      {aberta && (
        <JanelaAtividade
          leitura={leitura}
          inicial={aberta}
          equipe={equipe}
          empresas={empresas}
          fechar={() => setAberta(null)}
          salvo={(a) => { trocar(a); setAberta(null); }}
          arquivada={(id) => { setItens((xs) => xs.filter((x) => x.id !== id)); setAberta(null); }}
        />
      )}
    </>
  );
}

function JanelaAtividade({ inicial, equipe, empresas, fechar, salvo, arquivada, leitura }: {
  leitura: boolean; inicial: Rascunho; equipe: PessoaQuadro[]; empresas: EmpresaQuadro[]; fechar: () => void; salvo: (a: Atividade) => void; arquivada: (id: string) => void;
}) {
  const [r, setR] = useState<Rascunho>(inicial);
  const [item, setItem] = useState("");
  const [link, setLink] = useState({ titulo: "", url: "" });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));

  const addItem = () => { const t = item.trim(); if (t) { set("checklist", [...r.checklist, { t, ok: false }]); setItem(""); } };
  const addLink = () => {
    let url = link.url.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    set("attachments", [...r.attachments, { titulo: link.titulo.trim(), url }]);
    setLink({ titulo: "", url: "" });
  };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    // item ou link digitado e não adicionado: entra junto
    const checklist = item.trim() ? [...r.checklist, { t: item.trim(), ok: false }] : r.checklist;
    const attachments = link.url.trim() ? [...r.attachments, { titulo: link.titulo.trim(), url: /^https?:\/\//i.test(link.url.trim()) ? link.url.trim() : `https://${link.url.trim()}` }] : r.attachments;
    const corpo = { title: r.title, description: r.description, client_id: r.client_id, assignee_id: r.assignee_id || null, due_date: r.due_date || null, status: r.status,
      priority: r.priority, checklist, attachments, visible_to_client: r.visible_to_client };
    setSalvando(true);
    try {
      const id = r.id ?? (await api("/api/operacoes/atividades", { method: "POST", body: JSON.stringify(corpo) })).id;
      const j = r.id ? await api(`/api/operacoes/atividades/${id}`, { method: "PATCH", body: JSON.stringify({ op: "editar", ...corpo }) }) : { item: await api(`/api/operacoes/atividades/${id}`) };
      salvo(j.item);
    } catch (e2) {
      setErro(e2 instanceof Error ? e2.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  async function arquivar() {
    if (!r.id || !window.confirm("Tirar esta atividade do quadro? (ela fica arquivada, não é apagada)")) return;
    try { await api(`/api/operacoes/atividades/${r.id}`, { method: "PATCH", body: JSON.stringify({ op: "arquivar" }) }); arquivada(r.id); }
    catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível arquivar."); }
  }

  return (
    <div className="op-fundo" onClick={(e) => { if (e.target === e.currentTarget) fechar(); }} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <form className="op-janela" role="dialog" aria-modal="true" aria-label={r.id ? "Editar atividade" : "Nova atividade"} onSubmit={salvar}>
        <div className="topo">
          <h2>{r.id ? "Atividade" : "Nova atividade"}</h2>
          <button type="button" className="op-x" aria-label="Fechar" onClick={fechar}>✕</button>
        </div>
        <div className="field titulo-grande">
          <label htmlFor="at-title">Atividade</label>
          <input id="at-title" value={r.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex.: Subir 10 anúncios novos no Mercado Livre" required autoFocus maxLength={200} />
        </div>
        <div className="grade">
          <div className="field">
            <label htmlFor="at-cli">Empresa</label>
            <select id="at-cli" value={r.client_id} onChange={(e) => set("client_id", e.target.value)} required>
              <option value="">Escolha…</option>
              {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="at-resp">Responsável</label>
            <select id="at-resp" value={r.assignee_id} onChange={(e) => set("assignee_id", e.target.value)}>
              <option value="">Sem responsável</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="at-prazo">Prazo final</label>
            <input id="at-prazo" type="date" value={r.due_date} onChange={(e) => set("due_date", e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="at-col">Coluna</label>
            <select id="at-col" value={String(r.status)} onChange={(e) => set("status", e.target.value as StatusQuadro)}>
              {COLUNAS.map((c) => <option key={c.rotulo} value={String(c.status)}>{c.rotulo}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="at-desc">Descrição</label>
          <textarea id="at-desc" rows={3} value={r.description} onChange={(e) => set("description", e.target.value)} placeholder="O que precisa ser feito, detalhes, combinados…" />
        </div>

        <div className="op-sub">Checklist {r.checklist.length > 0 && `(${r.checklist.filter((i) => i.ok).length}/${r.checklist.length})`}</div>
        <ul className="op-lista">
          {r.checklist.map((i, k) => (
            <li key={k}>
              <input type="checkbox" checked={i.ok} aria-label={`Feito: ${i.t}`} onChange={(e) => set("checklist", r.checklist.map((x, j) => (j === k ? { ...x, ok: e.target.checked } : x)))} />
              <input type="text" value={i.t} aria-label="Item do checklist" onChange={(e) => set("checklist", r.checklist.map((x, j) => (j === k ? { ...x, t: e.target.value } : x)))} />
              <button type="button" className="op-x" aria-label={`Remover ${i.t}`} onClick={() => set("checklist", r.checklist.filter((_, j) => j !== k))}>✕</button>
            </li>
          ))}
        </ul>
        <div className="op-add">
          <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Novo item e Enter" aria-label="Novo item do checklist"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} />
          <button type="button" className="btn btn-sm" onClick={addItem}>Adicionar</button>
        </div>

        <div className="op-sub">Arquivos</div>
        <ul className="op-lista">
          {r.attachments.map((a, k) => (
            <li key={k}>
              <a href={a.url} target="_blank" rel="noreferrer noopener">📎 {a.titulo || a.url}</a>
              <button type="button" className="op-x" aria-label={`Remover ${a.titulo || a.url}`} onClick={() => set("attachments", r.attachments.filter((_, j) => j !== k))}>✕</button>
            </li>
          ))}
        </ul>
        <div className="op-add">
          <input value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="Link do arquivo (Drive, planilha, imagem)" aria-label="Link do arquivo"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
          <input value={link.titulo} onChange={(e) => setLink({ ...link, titulo: e.target.value })} placeholder="Nome (opcional)" aria-label="Nome do arquivo" style={{ maxWidth: 160 }} />
          <button type="button" className="btn btn-sm" onClick={addLink}>Anexar</button>
        </div>

        <div className="grade">
          <div className="field">
            <label htmlFor="at-pri">Prioridade</label>
            <select id="at-pri" value={r.priority} onChange={(e) => set("priority", Number(e.target.value))}>
              <option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option>
            </select>
          </div>
          <label className="small op-check" style={{ display: "flex", gap: 8, alignItems: "center", alignSelf: "end", minHeight: "var(--avz-tap)" }}>
            <input type="checkbox" checked={r.visible_to_client} onChange={(e) => set("visible_to_client", e.target.checked)} /> Mostrar ao cliente no Mapa
          </label>
        </div>

        {erro && <div className="op-erro" role="alert">{erro}</div>}
        <div className="op-rodape">
          {!leitura && <button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>}
          <button type="button" className="btn btn-ghost" onClick={fechar}>Cancelar</button>
          {r.id && !leitura && <button type="button" className="btn btn-ghost dir" onClick={arquivar}>Arquivar</button>}
        </div>
      </form>
    </div>
  );
}
