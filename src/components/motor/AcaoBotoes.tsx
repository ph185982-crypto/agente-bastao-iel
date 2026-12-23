"use client";
// Ações do cartão (etapa 4.3/4.4): um botão principal ("Concluir"), "Depende do cliente" como segundo botão e o menu
// "Mais" (Adiar, Reatribuir, Evidência, Editar, Dispensar). Cada formulário só é MONTADO quando a pessoa escolhe a opção.
import { useState } from "react";
import { Submit } from "@/components/Submit";
import { acaoRapidaForm, editarAcaoForm } from "@/app/(equipe)/operacoes/motor-actions";
import { useMotor } from "./MotorContexto";

export interface AcaoMin {
  id: string; title: string; description: string | null; due_date: string | null; priority: number; owner: string;
  phase_id: string | null; visible_to_client: boolean; assignee_id: string | null; evidence_url: string | null;
  ai_generated: boolean; feita: boolean; parada: boolean; sugestaoAdiar: string;
}
type Painel = "" | "bloquear" | "adiar" | "reatribuir" | "evidencia" | "editar";

function Hidden({ id, tipo, back }: { id: string; tipo: string; back: string }) {
  return (<><input type="hidden" name="id" value={id} /><input type="hidden" name="tipo" value={tipo} /><input type="hidden" name="back" value={back} /></>);
}

export function AcaoBotoes({ a, back }: { a: AcaoMin; back: string }) {
  const { equipe, fases } = useMotor();
  const [painel, setPainel] = useState<Painel>("");
  const [menu, setMenu] = useState(false);
  const abrir = (p: Painel) => { setPainel((atual) => (atual === p ? "" : p)); setMenu(false); };
  const opcoes: { p: Painel; rotulo: string }[] = [
    ...(!a.feita ? [{ p: "adiar" as Painel, rotulo: "Adiar" }] : []),
    { p: "reatribuir", rotulo: "Reatribuir" },
    { p: "evidencia", rotulo: "Evidência" },
    { p: "editar", rotulo: "Editar" },
  ];
  return (
    <>
      <div className="acoes">
        {!a.feita
          ? <form action={acaoRapidaForm}><Hidden id={a.id} tipo="concluir" back={back} /><Submit className="btn btn-sm btn-orange">Concluir</Submit></form>
          : <form action={acaoRapidaForm}><Hidden id={a.id} tipo="reabrir" back={back} /><Submit className="btn btn-sm btn-ghost">Reabrir</Submit></form>}
        {!a.feita && !a.parada && <button type="button" className="btn btn-sm btn-ghost" aria-expanded={painel === "bloquear"} onClick={() => abrir("bloquear")}>Depende do cliente</button>}
        {a.parada && <form action={acaoRapidaForm}><Hidden id={a.id} tipo="desbloquear" back={back} /><Submit className="btn btn-sm btn-ghost">Cliente respondeu</Submit></form>}
        <div className="mt-menu">
          <button type="button" className="btn btn-sm btn-ghost" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>Mais</button>
          {menu && (
            <div className="mt-menu-lista" role="menu">
              {opcoes.map((o) => <button key={o.p} type="button" role="menuitem" onClick={() => abrir(o.p)}>{o.rotulo}</button>)}
              {a.ai_generated ? (
                <form action={acaoRapidaForm}><Hidden id={a.id} tipo="desfazer_ia" back={back} /><Submit className="perigo" confirm="Desfazer esta ação criada pela IA? Ela é apagada.">Desfazer (IA)</Submit></form>
              ) : !a.feita ? (
                <form action={acaoRapidaForm}><Hidden id={a.id} tipo="dispensar" back={back} /><Submit className="perigo" confirm="Dispensar esta ação? Ela some das listas e do Portal do cliente e não volta na próxima geração.">Dispensar</Submit></form>
              ) : null}
            </div>
          )}
        </div>
      </div>
      {painel === "bloquear" && (
        <form action={acaoRapidaForm} className="mini-form stack">
          <Hidden id={a.id} tipo="bloquear" back={back} />
          <div className="field"><label htmlFor={`m-${a.id}`}>O que falta do cliente? (ele vê no Portal do cliente)</label><input id={`m-${a.id}`} name="motivo" required minLength={3} maxLength={500} placeholder="ex.: acesso ao Mercado Livre" autoFocus /></div>
          <Submit className="btn btn-sm">Marcar como dependente</Submit>
        </form>
      )}
      {painel === "adiar" && (
        <form action={acaoRapidaForm} className="mini-form stack">
          <Hidden id={a.id} tipo="adiar" back={back} />
          <div className="field"><label htmlFor={`d-${a.id}`}>Novo prazo</label><input id={`d-${a.id}`} name="para" type="date" required defaultValue={a.sugestaoAdiar} autoFocus /></div>
          <Submit className="btn btn-sm">Adiar</Submit>
        </form>
      )}
      {painel === "reatribuir" && (
        <form action={acaoRapidaForm} className="mini-form stack">
          <Hidden id={a.id} tipo="reatribuir" back={back} />
          <div className="field"><label htmlFor={`r-${a.id}`}>Responsável</label>
            <select id={`r-${a.id}`} name="para" required defaultValue={a.assignee_id ?? ""}><option value="" disabled>Escolha</option>{equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
          </div>
          <Submit className="btn btn-sm">Salvar</Submit>
        </form>
      )}
      {painel === "evidencia" && (
        <form action={acaoRapidaForm} className="mini-form stack">
          <Hidden id={a.id} tipo="evidencia" back={back} />
          <div className="field"><label htmlFor={`e-${a.id}`}>Link (Drive, relatório, post…)</label><input id={`e-${a.id}`} name="url" type="url" required placeholder="https://" defaultValue={a.evidence_url ?? ""} autoFocus /></div>
          <Submit className="btn btn-sm">Anexar</Submit>
        </form>
      )}
      {painel === "editar" && (
        <form action={editarAcaoForm} className="mini-form stack">
          <input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} />
          <div className="field"><label htmlFor={`t-${a.id}`}>Título</label><input id={`t-${a.id}`} name="title" defaultValue={a.title} required maxLength={200} /></div>
          <div className="field"><label htmlFor={`ds-${a.id}`}>Descrição</label><textarea id={`ds-${a.id}`} name="description" defaultValue={a.description ?? ""} style={{ minHeight: 60 }} /></div>
          <div className="fgrid">
            <div className="field"><label htmlFor={`p-${a.id}`}>Prazo</label><input id={`p-${a.id}`} name="due_date" type="date" defaultValue={a.due_date ?? ""} /></div>
            <div className="field"><label htmlFor={`pr-${a.id}`}>Prioridade</label><select id={`pr-${a.id}`} name="priority" defaultValue={String(a.priority)}><option value="1">Alta</option><option value="2">Média</option><option value="3">Baixa</option></select></div>
            <div className="field"><label htmlFor={`o-${a.id}`}>Quem faz</label><select id={`o-${a.id}`} name="owner" defaultValue={a.owner}><option value="avanteza">Avanteza</option><option value="cliente">Cliente</option></select></div>
            {fases.length > 0 && <div className="field"><label htmlFor={`f-${a.id}`}>Fase</label><select id={`f-${a.id}`} name="phase_id" defaultValue={a.phase_id ?? ""}><option value="">Sem fase</option>{fases.map((f) => <option key={f.id} value={f.id}>Fase {f.position} · {f.name}</option>)}</select></div>}
          </div>
          {fases.length === 0 && <input type="hidden" name="phase_id" value={a.phase_id ?? ""} />}
          <label className="check"><input type="checkbox" name="visible_to_client" defaultChecked={a.visible_to_client} /> Aparece para o cliente no Portal</label>
          <Submit className="btn btn-sm">Salvar</Submit>
        </form>
      )}
    </>
  );
}
