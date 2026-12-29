"use client";
// Quadro de atividades de Operações: quatro colunas (A fazer, Em andamento, Bloqueado, Concluído), "+" para criar,
// arrastar entre colunas no computador e a coluna escolhida na janela da atividade no celular.
import { useMemo, useState } from "react";
import { Foto } from "@/components/Foto";
import { COLUNAS, agruparPorColuna, corDaEmpresa, type Atividade, type StatusQuadro } from "@/lib/operacoes/quadro-base";
import { textoRepetir } from "@/lib/operacoes/repeticao";
import { api, EMPRESA_INTERNA, JanelaAtividade, type EmpresaQuadro, type PessoaQuadro, type Rascunho } from "./JanelaAtividade";

interface Props {
  inicial: Atividade[];
  equipe: PessoaQuadro[];
  empresas: EmpresaQuadro[];
  euId: string | null;
  filtroResp: string; // "eu" | "todos" | "sem" | <id>
  filtroCli: string;
  leitura?: boolean; // revisor: só olha (sem criar, arrastar ou salvar)
  hoje: string;
  /** Abre já com a janela de nova atividade (?nova=1). */
  novaAberta?: boolean;
}

const fmt = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

/** Cartões por coluna antes do "Mostrar mais" (atrasadas e mais urgentes primeiro). */
const POR_COLUNA = 30;

export function Quadro({ inicial, equipe, empresas, euId, filtroResp, filtroCli, hoje, leitura = false, novaAberta = false }: Props) {
  const [limite, setLimite] = useState<Partial<Record<StatusQuadro, number>>>({});
  const [itens, setItens] = useState<Atividade[]>(inicial);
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
    status, priority: 2, checklist: [], attachments: [], visible_to_client: false, repetir: null,
  });
  const [aberta, setAberta] = useState<Rascunho | null>(() => (novaAberta && !leitura ? novo() : null));
  const logo = new Map(empresas.map((c) => [c.id, c]));
  const pessoa = new Map(equipe.map((p) => [p.id, p]));
  const abrir = (a: Atividade): Rascunho => ({
    id: a.id, title: a.title, description: a.description ?? "", client_id: a.client_id ?? EMPRESA_INTERNA, assignee_id: a.assignee_id ?? "", due_date: a.due_date ?? "",
    status: a.status, priority: a.priority, checklist: a.checklist, attachments: a.attachments, visible_to_client: a.visible_to_client, repetir: a.repetir,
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
      if (j.proxima) { trocar(j.proxima); setAviso(`Concluída. A próxima já está em A fazer, para ${fmt(j.proxima.due_date)}.`); }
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
          {!leitura && <button className="btn btn-orange cel-flutua" onClick={() => setAberta(novo())}>+ Nova atividade</button>}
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
                  <div className="cli">{a.client_id ? <Foto tipo="cliente" id={a.client_id} nome={a.client_name} v={logo.get(a.client_id)?.v ?? null} tamanho={22} cor={corDaEmpresa(a.client_id, a.client_cor)} /> : <Foto tipo="cliente" id="avanteza" nome="Avanteza" v={null} reserva="/icon.svg" tamanho={22} />}{a.client_name}</div>
                  <div className="tit">{a.title}</div>
                  {a.status === "bloqueada" && a.blocked_reason && <div className="motivo">{a.blocked_reason}</div>}
                  <div className="rodape">
                    {a.due_date && <span className={atrasada ? "late" : undefined}>{atrasada ? "Atrasada · " : "Prazo "}{fmt(a.due_date)}</span>}
                    {a.checklist.length > 0 && <span>☑ {feitos}/{a.checklist.length}</span>}
                    {a.attachments.length > 0 && <span>📎 {a.attachments.length}</span>}
                    {a.repetir && <span title={textoRepetir(a.repetir)}>↻ {textoRepetir(a.repetir)}</span>}
                    {a.priority === 1 && <span className="alta">Alta</span>}
                    {a.assignee_id ? <Foto className="quem" tipo="usuario" id={a.assignee_id} nome={a.assignee_name} v={pessoa.get(a.assignee_id)?.v ?? null} tamanho={28} /> : <span className="foto redonda quem" style={{ width: 28, height: 28 }} title="Sem responsável">–</span>}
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
          hoje={hoje}
          inicial={aberta}
          equipe={equipe}
          empresas={empresas}
          fechar={() => setAberta(null)}
          salvo={(a, proxima) => { trocar(a); if (proxima) trocar(proxima); setAberta(null); }}
          arquivada={(id) => { setItens((xs) => xs.filter((x) => x.id !== id)); setAberta(null); }}
        />
      )}
    </>
  );
}
