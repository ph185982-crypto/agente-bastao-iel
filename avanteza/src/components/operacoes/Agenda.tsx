"use client";
// Agenda: conexão com o Google (sincronizar, desconectar) e a reunião semanal de cada cliente (janela da Agenda e ficha do
// cliente). O quadro da agenda está em components/agenda/Quadro.tsx.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/components/agenda/api";
import { EquipeNaReuniao } from "@/components/agenda/Equipe";
import type { PessoaAgenda } from "@/lib/agenda/equipe-base";
import { rotuloDuracao } from "@/components/agenda/JanelasAgenda";

export type Empresa = { id: string; nome: string; cor: number };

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

export type Semanal = { id: string; client_id: string; cliente: string; dia_semana: number; hora: string; duracao: number; ativo: boolean; convidar_cliente: boolean; contato_email: string | null; erro: string | null; equipe?: string[] };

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
