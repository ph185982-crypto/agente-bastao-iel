"use client";
// Clientes: cancelar o cadastro (com confirmação) e reativar um cancelado. Só o administrador recebe estes botões.
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ClienteCancelado } from "@/lib/operacoes/cancelar-cliente";

async function pedir(id: string, corpo: Record<string, unknown>): Promise<{ erro: string | null; agenda: string | null }> {
  const r = await fetch(`/api/operacoes/clientes/${id}/cadastro`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  const j = await r?.json().catch(() => ({}));
  return { erro: r?.ok ? null : j?.error ?? "Não foi possível salvar. Tente de novo.", agenda: j?.agenda ?? null };
}

export function BotaoCancelarCliente({ id, nome, compacto = false }: { id: string; nome: string; compacto?: boolean }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fechar = () => { if (!ocupado) { setAberto(false); setErro(null); } };
  async function cancelar() {
    setOcupado(true); setErro(null);
    const r = await pedir(id, { acao: "cancelar", motivo });
    setOcupado(false);
    if (r.erro) { setErro(r.erro); return; }
    setAberto(false);
    if (!compacto) router.push("/operacoes/carteira");
    router.refresh();
  }
  return (
    <>
      {compacto
        ? <button type="button" className="cl-x" aria-label={`Cancelar o cadastro de ${nome}`} title="Cancelar cadastro" onClick={() => setAberto(true)}>✕</button>
        : <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAberto(true)}>Cancelar cliente</button>}
      {aberto && (
        <div className="op-fundo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !motivo) fechar(); }} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
          <div className="op-janela" role="dialog" aria-modal="true" aria-labelledby="cc-tit">
            <div className="topo">
              <h2 id="cc-tit">Cancelar {nome}?</h2>
              <button className="op-x" type="button" aria-label="Fechar" onClick={fechar} disabled={ocupado}>✕</button>
            </div>
            <ul className="cl-efeitos">
              <li>Sai de Clientes, do Quadro, da Agenda e dos relatórios.</li>
              <li>Perde o acesso ao Portal do cliente.</li>
              <li>A reunião semanal sai do Google, e o Google avisa os convidados.</li>
              <li>A cobrança não muda: encerre o contrato no Financeiro.</li>
            </ul>
            <p className="small muted" style={{ margin: 0 }}>Nada é apagado. Para voltar atrás, use “Cancelados” na lista de clientes.</p>
            <div className="field">
              <label htmlFor="cc-mot">Motivo (opcional)</label>
              <textarea id="cc-mot" rows={2} maxLength={500} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </div>
            {erro && <p className="op-erro" role="alert">{erro}</p>}
            <div className="op-rodape">
              <button className="btn btn-danger" type="button" onClick={cancelar} disabled={ocupado}>{ocupado ? "Cancelando…" : "Cancelar cadastro"}</button>
              <button className="btn btn-ghost" type="button" onClick={fechar} disabled={ocupado}>Voltar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ListaCancelados({ itens }: { itens: ClienteCancelado[] }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  async function reativar(id: string) {
    setOcupado(id); setErro(null);
    const r = await pedir(id, { acao: "reativar" });
    setOcupado(null);
    if (r.erro) setErro(r.erro); else router.refresh();
  }
  return (
    <div className="card" style={{ marginTop: 16 }}>
      {erro && <p className="op-erro" role="alert">{erro}</p>}
      {itens.length === 0 ? <p className="muted">Nenhum cancelado com esse nome.</p> : (
        <ul className="cl-lista" style={{ marginTop: 0 }}>
          {itens.map((c) => (
            <li key={c.id}>
              <span className="t"><b>{c.nome}</b><span className="small muted" style={{ display: "block" }}>{[c.em ? `Cancelado em ${c.em}` : "Desativado", c.motivo].filter(Boolean).join(" · ")}</span></span>
              <button type="button" className="btn btn-sm btn-ghost" disabled={ocupado !== null} onClick={() => void reativar(c.id)} aria-label={`Reativar ${c.nome}`}>{ocupado === c.id ? "Reativando…" : "Reativar"}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
