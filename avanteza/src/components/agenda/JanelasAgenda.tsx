"use client";
// Janelas da Agenda: reunião do Google (nova ou editar), consultoria marcada pela IA (editar) e excluir (qualquer item).
import { useState, type FormEvent, type ReactNode } from "react";
import { DURACOES, diasEntre, isData, minutosEntre, somarDias, somarMinutos, type Evento, type ReuniaoAberta } from "@/lib/agenda/google-base";
import type { ItemAgenda } from "@/lib/agenda/integrada-base";
import { juntarConvidados, separarConvidados, type PessoaAgenda } from "@/lib/agenda/equipe-base";
import { dataBr } from "@/lib/agenda/periodo-base";
import { EquipeNaReuniao } from "./Equipe";
import { api, frase } from "./api";

type Empresa = { id: string; nome: string; cor: number };

export const rotuloDuracao = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m / 60} h`);
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

export function Janela({ titulo, fechar, onSubmit, children }: { titulo: string; fechar: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  return (
    <div className="op-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }} onKeyDown={(e) => { if (e.key === "Escape") fechar(); }}>
      <form className="op-janela" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={onSubmit}>
        <div className="topo">
          <h2>{titulo}</h2>
          <button type="button" className="op-x" aria-label="Fechar" onClick={fechar}>✕</button>
        </div>
        {children}
      </form>
    </div>
  );
}

function Duracao({ id, valor, mudar }: { id: string; valor: number; mudar: (m: number) => void }) {
  const opcoes = [...new Set([...DURACOES, valor])].sort((a, b) => a - b); // a duração que veio do Google pode ser outra
  return (
    <div className="field">
      <label htmlFor={id}>Duração</label>
      <select id={id} value={valor} onChange={(e) => mudar(Number(e.target.value))}>{opcoes.map((m) => <option key={m} value={m}>{rotuloDuracao(m)}</option>)}</select>
    </div>
  );
}

/** Fim da reunião aberta, em data e hora (no dia inteiro, o último dia). */
const fimDe = (r: ReuniaoAberta) => {
  if (r.dia_inteiro) return { fimData: somarDias(r.data, r.dias - 1), fimHora: "11:00" };
  const fim = somarMinutos(r.data, r.hora, r.duracao);
  return { fimData: fim.data, fimHora: fim.hora };
};
const rotuloPeriodo = (min: number) => {
  const d = Math.floor(min / 1440), resto = min % 1440;
  return [d ? `${d} ${d === 1 ? "dia" : "dias"}` : "", resto || !d ? rotuloDuracao(resto) : ""].filter(Boolean).join(" e ");
};

/** Nova reunião no Google ou, com `editar`, mudar uma que já existe. */
export function JanelaReuniao({ data, hora = "10:00", hoje, empresas, equipe, editar, fechar, salva }: {
  data: string; hora?: string; hoje: string; empresas: Empresa[]; equipe: PessoaAgenda[]; editar?: ReuniaoAberta; fechar: () => void; salva: (e: Evento) => void;
}) {
  const [antes] = useState(() => separarConvidados(editar?.convidados ?? [], equipe));
  const [colegas, setColegas] = useState(antes.ids);
  const [f, setF] = useState(editar
    ? { titulo: editar.titulo, client_id: editar.client_id ?? "", data: editar.data, hora: editar.hora || "10:00", ...fimDe(editar), diaInteiro: editar.dia_inteiro, convidados: antes.resto.join(", "), descricao: editar.descricao, meet: editar.meet }
    : { titulo: "", client_id: "", data, hora, fimData: data, fimHora: somarMinutos(data, hora, 30).hora, diaInteiro: false, convidados: "", descricao: "", meet: true });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  // Mudar o começo leva o fim junto, com a mesma duração.
  const [duracao, setDuracao] = useState(() => minutosEntre(f.data, f.hora, f.fimData, f.fimHora));
  function comeco(k: "data" | "hora", v: string) {
    const n = { ...f, [k]: v };
    if (isData(n.data) && n.hora) { const fim = somarMinutos(n.data, n.hora, duracao); n.fimData = fim.data; n.fimHora = fim.hora; }
    setF(n);
  }
  function fim(k: "fimData" | "fimHora", v: string) {
    const n = { ...f, [k]: v };
    const min = minutosEntre(n.data, n.hora, n.fimData, n.fimHora);
    if (min > 0) setDuracao(min);
    setF(n);
  }
  const min = minutosEntre(f.data, f.hora, f.fimData, f.fimHora);
  const dias = diasEntre(f.data, f.fimData) + 1;

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    if (!(f.diaInteiro ? dias >= 1 : min >= 5)) { setErro(f.diaInteiro ? "O último dia precisa ser igual ou depois do primeiro." : "O fim precisa ser depois do começo."); return; }
    setErro(null); setSalvando(true);
    const corpo = JSON.stringify({
      titulo: f.titulo, client_id: f.client_id || null, data: f.data, descricao: f.descricao, meet: f.meet,
      ...(f.diaInteiro ? { dia_inteiro: true, dias } : { hora: f.hora, duracao: min }),
      convidados: juntarConvidados(f.convidados, colegas, equipe, editar?.convidados),
    });
    try {
      const j = editar ? await api(`/api/agenda/eventos/${encodeURIComponent(editar.id)}`, { method: "PATCH", body: corpo }) : await api("/api/agenda/eventos", { method: "POST", body: corpo });
      salva(j.evento as Evento);
    } catch (e) { setErro(frase(e, editar ? "Não foi possível salvar." : "Não foi possível criar.")); setSalvando(false); }
  }

  return (
    <Janela titulo={editar ? "Editar reunião" : "Nova reunião"} fechar={fechar} onSubmit={salvar}>
      {editar?.repete && <p className="small muted" style={{ margin: 0 }}>Esta reunião se repete. A mudança vale só para o dia {dataBr(editar.data)}.</p>}
      <div className="field titulo-grande">
        <label htmlFor="ag-tit">Reunião</label>
        <input id="ag-tit" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} placeholder="Ex.: Reunião de resultados" required autoFocus maxLength={200} />
      </div>
      <div className="grade">
        <div className="field">
          <label htmlFor="ag-data">{f.diaInteiro ? "Primeiro dia" : "Começa em"}</label>
          <input id="ag-data" type="date" max="2099-12-31" min={editar ? undefined : hoje} value={f.data} onChange={(e) => comeco("data", e.target.value)} required />
        </div>
        {!f.diaInteiro && (
          <div className="field">
            <label htmlFor="ag-hora">Às</label>
            <input id="ag-hora" type="time" value={f.hora} onChange={(e) => comeco("hora", e.target.value)} required />
          </div>
        )}
        <div className="field">
          <label htmlFor="ag-fimd">{f.diaInteiro ? "Último dia" : "Termina em"}</label>
          <input id="ag-fimd" type="date" max="2099-12-31" min={isData(f.data) ? f.data : undefined} value={f.fimData} onChange={(e) => fim("fimData", e.target.value)} required />
        </div>
        {!f.diaInteiro && (
          <div className="field">
            <label htmlFor="ag-fimh">Até as</label>
            <input id="ag-fimh" type="time" value={f.fimHora} onChange={(e) => fim("fimHora", e.target.value)} required />
          </div>
        )}
      </div>
      <div className="ag-periodo">
        <label className="small op-check ag-check"><input type="checkbox" checked={f.diaInteiro} onChange={(e) => set("diaInteiro", e.target.checked)} /> Dia inteiro</label>
        <span className="small muted" aria-live="polite">{f.diaInteiro ? (dias >= 1 ? `${dias} ${dias === 1 ? "dia" : "dias"}` : "") : min > 0 ? `Duração: ${rotuloPeriodo(min)}` : ""}</span>
      </div>
      <div className="field">
        <label htmlFor="ag-cli">Empresa (opcional)</label>
        <select id="ag-cli" value={f.client_id} onChange={(e) => set("client_id", e.target.value)}>
          <option value="">Nenhuma</option>
          {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </div>
      <EquipeNaReuniao equipe={equipe} ids={colegas} mudar={setColegas}>
        {colegas.length > 0 && <span className="small muted">Entra na agenda e recebe o convite em {equipe.filter((p) => colegas.includes(p.id)).map((p) => p.convite).join(", ")}.</span>}
      </EquipeNaReuniao>
      <div className="field">
        <label htmlFor="ag-conv">Outros convidados (e-mails)</label>
        <input id="ag-conv" value={f.convidados} onChange={(e) => set("convidados", e.target.value)} placeholder="cliente@empresa.com.br" inputMode="email" />
        <span className="small muted">{editar ? "Ao salvar, o Google avisa a mudança para cada convidado." : "O Google envia o convite para cada e-mail."}</span>
      </div>
      <div className="field">
        <label htmlFor="ag-desc">Pauta</label>
        <textarea id="ag-desc" rows={3} value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Assuntos, números para levar, combinados…" />
      </div>
      <label className="small op-check ag-check"><input type="checkbox" checked={f.meet} onChange={(e) => set("meet", e.target.checked)} /> {editar?.meet ? "Manter o link do Google Meet" : "Criar link do Google Meet"}</label>
      <div className="op-rodape">
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        <button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : editar ? "Salvar" : "Criar reunião"}</button>
        <button type="button" className="btn btn-ghost" onClick={fechar}>Cancelar</button>
      </div>
    </Janela>
  );
}

export const semPrefixo = (id: string) => id.replace(/^ligacao-/, "");
export const GOOGLE_DEPOIS = " O Google recebe a mudança na próxima sincronização.";

/** Consultoria (ou ligação) que a IA marcou: nome do cliente e horário. */
export function JanelaConsultoria({ item, fechar, salva }: { item: ItemAgenda; fechar: () => void; salva: (aviso: string) => void }) {
  const [f, setF] = useState({ nome: item.nome ?? "", data: item.dia, hora: item.inicio ?? "10:00", duracao: item.inicio && item.fim ? minutos(item.fim) - minutos(item.inicio) : 45 });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const mudouHora = f.data !== item.dia || f.hora !== item.inicio;

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro(null); setSalvando(true);
    try {
      const j = await api(`/api/agenda/consultorias/${encodeURIComponent(semPrefixo(item.id))}`, { method: "PATCH", body: JSON.stringify(f) });
      salva(`${mudouHora ? `Consultoria de ${f.nome} mudou para ${dataBr(f.data)} às ${f.hora}. Avise o cliente: ele não recebeu mensagem.` : `Consultoria de ${f.nome} salva.`}${j.google ? "" : GOOGLE_DEPOIS}`);
    } catch (e) { setErro(frase(e, "Não foi possível salvar.")); setSalvando(false); }
  }

  return (
    <Janela titulo={item.tipo === "consultoria" ? "Editar consultoria" : "Editar ligação"} fechar={fechar} onSubmit={salvar}>
      <div className="field titulo-grande">
        <label htmlFor="con-nome">Nome do cliente</label>
        <input id="con-nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required autoFocus maxLength={120} />
      </div>
      <div className="grade">
        <div className="field">
          <label htmlFor="con-data">Data</label>
          <input id="con-data" type="date" max="2099-12-31" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} required />
        </div>
        <div className="field">
          <label htmlFor="con-hora">Horário</label>
          <input id="con-hora" type="time" step={300} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} required />
        </div>
        <Duracao id="con-dur" valor={f.duracao} mudar={(duracao) => setF({ ...f, duracao })} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        O cliente não recebe mensagem agora: avise você no WhatsApp. {item.meet ? "O link do Meet continua o mesmo. " : ""}A confirmação e o lembrete automáticos seguem o horário novo. Se ele recebeu convite por e-mail, o Google avisa a mudança.
      </p>
      <div className="op-rodape">
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        <button type="submit" className="btn btn-orange" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="btn btn-ghost" onClick={fechar}>Cancelar</button>
      </div>
    </Janela>
  );
}

type Opcao = { rotulo: string; url: string; corpo?: Record<string, unknown>; feito: string };

/** O que cada item da agenda oferece ao excluir, e o que acontece depois. */
export function opcoesDeExcluir(e: ItemAgenda): { texto: string; opcoes: Opcao[] } {
  const dia = dataBr(e.dia);
  if (e.fonte === "ligacao") return {
    texto: "Sai da agenda e do Google. O cliente não recebe mensagem: avise você no WhatsApp. A confirmação e o lembrete automáticos param, e a oportunidade continua no funil.",
    opcoes: [{ rotulo: "Excluir", url: `/api/agenda/consultorias/${encodeURIComponent(semPrefixo(e.id))}`, feito: `${e.titulo} excluída. O cliente não foi avisado.` }],
  };
  if (e.fonte === "cliente") return {
    texto: `Excluir só a do dia ${dia} ou parar a reunião toda semana?${e.convidados ? " O Google avisa quem foi convidado." : ""}`,
    opcoes: [
      { rotulo: `Só a do dia ${dia}`, url: "/api/agenda/reunioes-semanais", corpo: { client_id: e.client_id, dia: e.dia }, feito: `${e.titulo}: a do dia ${dia} foi excluída.` },
      { rotulo: "Todas as semanas", url: "/api/agenda/reunioes-semanais", corpo: { client_id: e.client_id }, feito: `${e.titulo} parou de se repetir.` },
    ],
  };
  const url = `/api/agenda/eventos/${encodeURIComponent(e.id)}`;
  if (!e.meu) return { texto: "Esta reunião foi criada por outra pessoa: ela sai só da sua agenda.", opcoes: [{ rotulo: "Tirar da minha agenda", url, feito: `${e.titulo} saiu da sua agenda.` }] };
  const avisa = e.convidados ? " Os convidados recebem o aviso do Google." : "";
  if (e.serie) return {
    texto: `Esta reunião se repete.${avisa}`,
    opcoes: [{ rotulo: `Só a do dia ${dia}`, url, feito: `${e.titulo}: a do dia ${dia} foi excluída.` }, { rotulo: "Todas as datas", url: `${url}?serie=1`, feito: `${e.titulo} foi excluída, com todas as repetições.` }],
  };
  return { texto: `Sai do seu Google Agenda.${avisa}`, opcoes: [{ rotulo: "Excluir", url, feito: `${e.titulo} foi excluída.` }] };
}

export function JanelaExcluir({ item, fechar, feita }: { item: ItemAgenda; fechar: () => void; feita: (aviso: string) => void }) {
  const { texto, opcoes } = opcoesDeExcluir(item);
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState<string | null>(null);

  async function excluir(o: Opcao) {
    setErro(null); setIndo(o.rotulo);
    try {
      const j = await api(o.url, { method: "DELETE", ...(o.corpo && { body: JSON.stringify(o.corpo) }) });
      feita(`${o.feito}${j.google === false || j.sync === "erro" ? GOOGLE_DEPOIS : ""}`);
    } catch (e) { setErro(frase(e, "Não foi possível excluir.")); setIndo(null); }
  }

  return (
    <Janela titulo="Excluir da agenda?" fechar={fechar} onSubmit={(e) => e.preventDefault()}>
      <p style={{ margin: 0, fontWeight: 700 }}>{item.titulo} · {dataBr(item.dia)}{item.inicio ? ` às ${item.inicio}` : ""}</p>
      <p className="small muted" style={{ margin: 0 }}>{texto}</p>
      <div className="op-rodape">
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        {opcoes.map((o) => <button key={o.rotulo} type="button" className="btn btn-danger" disabled={indo !== null} onClick={() => void excluir(o)}>{indo === o.rotulo ? "Excluindo…" : o.rotulo}</button>)}
        <button type="button" className="btn btn-ghost" onClick={fechar} autoFocus>Voltar</button>
      </div>
    </Janela>
  );
}
