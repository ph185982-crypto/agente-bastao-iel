"use client";
// O quadro da Agenda: 7 dias, 14 dias ou o mês, com os horários livres no meio dos compromissos. Arrastar um cartão muda o
// dia (soltar num horário livre muda também a hora); clicar abre os detalhes, com as mesmas opções para quem está no celular.
import { useState, type CSSProperties, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { diasEntre, type Evento, type ReuniaoAberta } from "@/lib/agenda/google-base";
import type { ItemAgenda } from "@/lib/agenda/integrada-base";
import { conflitoAoMover, dataBr, diaIndice, DIAS_CURTOS, livresDoDia, minutosLivres, mudancaAoMover, noDia, rotuloMinutos, VISTAS, type Livre, type Mudanca, type Periodo } from "@/lib/agenda/periodo-base";
import type { PessoaAgenda } from "@/lib/agenda/equipe-base";
import { Foto } from "@/components/Foto";
import { Icon } from "@/components/shell/Icons";
import { EditorSemanal, type Empresa, type Semanal } from "@/components/operacoes/Agenda";
import { api, frase } from "./api";
import { Janela, JanelaConsultoria, JanelaExcluir, JanelaReuniao } from "./JanelasAgenda";
import { planoDeMover, quandoFica, type OpcaoDeMover } from "./mover";

/** "10:00–12:00", "Dia inteiro" ou, quando passa de um dia, "30/12 10:00 até 31/12 18:00". */
const rotuloHora = (e: ItemAgenda) => e.ate
  ? (e.inicio ? `${dataBr(e.dia)} ${e.inicio} até ${dataBr(e.ate)}${e.fim ? ` ${e.fim}` : ""}` : `Dia inteiro, até ${dataBr(e.ate)}`)
  : e.inicio ? `${e.inicio}${e.fim ? `–${e.fim}` : ""}` : "Dia inteiro";
const rotuloFonte = (e: ItemAgenda) => (e.fonte === "google" ? "Google Agenda" : e.fonte === "cliente" ? "Reunião semanal" : e.tipo === "consultoria" ? "Consultoria marcada pela IA" : "Ligação marcada pela IA");
/** Reunião de outra pessoa da equipe: só consulta. */
const deOutra = (e: ItemAgenda) => e.fonte === "google" && !!e.donos && !e.donos.includes("Você");
const editavel = (e: ItemAgenda) => !deOutra(e) && (e.fonte !== "google" || e.meu);
const NO_MES = 3;

type Aviso = { txt: string; erro?: boolean; desfazer?: { item: ItemAgenda; m: Mudanca } };
type Pedido = { item: ItemAgenda; m: Mudanca; pergunta: string; opcoes: OpcaoDeMover[]; conflito: ItemAgenda | null };

export function Quadro({ periodo, base, hoje, agora, itens, empresas, leitura, podeCriar, semanais, equipe, escolhidas, lidas }: {
  periodo: Periodo; base: string; hoje: string; agora: string; itens: ItemAgenda[]; empresas: Empresa[]; leitura: boolean; podeCriar: boolean;
  semanais: Semanal[]; equipe: PessoaAgenda[]; escolhidas: PessoaAgenda[];
  /** Agendas que deu para ler: sem nenhuma, a tela não diz o que está livre. */
  lidas: PessoaAgenda[];
}) {
  const router = useRouter();
  const [so, setSo] = useState<number[]>([]); // dias da semana escolhidos; vazio = todos
  const [verLivres, setVerLivres] = useState(true);
  const [nova, setNova] = useState<{ data: string; hora?: string } | null>(null);
  const [criada, setCriada] = useState<Evento | null>(null);
  const [semanal, setSemanal] = useState<{ client_id: string } | null>(null);
  const [aberto, setAberto] = useState<ItemAgenda | null>(null);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const [editando, setEditando] = useState<ReuniaoAberta | null>(null);
  const [consultoria, setConsultoria] = useState<ItemAgenda | null>(null);
  const [excluindo, setExcluindo] = useState<ItemAgenda | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [arrastando, setArrastando] = useState<{ item: ItemAgenda; dia: string } | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  // Enquanto o servidor não responde, o cartão já aparece no lugar novo.
  const [movido, setMovido] = useState<{ id: string; m: Mudanca } | null>(null);
  const [vindos, setVindos] = useState(itens);
  if (vindos !== itens) { setVindos(itens); setMovido(null); }

  const lista = movido ? itens.map((e) => (e.id === movido.id ? { ...e, dia: movido.m.dia, inicio: movido.m.inicio, fim: movido.m.fim, ate: movido.m.ate } : e)) : itens;
  const mes = periodo.vista === "mes";
  const dias = periodo.dias.filter((d) => !so.length || so.includes(diaIndice(d)));
  const doDia = (d: string) => lista.filter((e) => noDia(e, d)).sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""));
  const livres = (d: string) => (verLivres && lidas.length ? livresDoDia(lista, d, hoje, agora) : []);
  const colegas = equipe.filter((p) => !p.eu);
  const nomeEmpresa = new Map(empresas.map((e) => [e.id, e.nome]));
  const varias = escolhidas.length > 1;
  const pessoasDe = (e: ItemAgenda) => (e.fonte !== "google" ? [] : (e.donos ?? ["Você"]).map((n) => escolhidas.find((p) => (n === "Você" ? p.eu : p.nome === n))).filter((p): p is PessoaAgenda => !!p));
  const endereco = (o: { ver?: string; dia?: string }) => { const q = new URLSearchParams({ ...(o.ver && o.ver !== "7" && { ver: o.ver }), ...(o.dia && { dia: o.dia }) }).toString(); return q ? `${base}?${q}` : base; };
  const livreDeQuem = varias && lidas.length === escolhidas.length ? "para todos" : lidas.length && (varias || !lidas[0].eu) ? `na agenda de ${lidas.map((p) => p.nome).join(" e ")}` : "";

  const fecharTudo = () => { setAberto(null); setEditando(null); setConsultoria(null); setExcluindo(null); setPedido(null); setCriada(null); };
  const pronto = (txt: string) => { fecharTudo(); setAviso({ txt }); router.refresh(); };

  async function editar(e: ItemAgenda) {
    setAviso(null);
    if (e.fonte === "cliente") { setAberto(null); setSemanal({ client_id: e.client_id! }); return; }
    if (e.fonte === "ligacao") { setAberto(null); setConsultoria(e); return; }
    const r = (await api(`/api/agenda/eventos/${encodeURIComponent(e.id)}`)).reuniao as ReuniaoAberta;
    setAberto(null); setEditando(r);
  }

  /** Arrastou ou escolheu a data nos detalhes. Pergunta antes quando alguém é avisado; o resto muda na hora, com Desfazer. */
  async function mover(item: ItemAgenda, m: Mudanca | null, o: { desfazendo?: boolean } = {}) {
    setAviso(null);
    if (!m) return;
    if (m.dia < hoje) { setAviso({ txt: "Esse dia já passou. Escolha hoje ou um dia depois.", erro: true }); return; }
    const plano = planoDeMover(item, m, { semanais, equipe, podeCriar });
    const conflito = conflitoAoMover(lista, item.id, m);
    if (plano.pergunta && !o.desfazendo) { setAberto(null); setPedido({ item, m, pergunta: plano.pergunta, opcoes: plano.opcoes, conflito }); return; }
    setAberto(null); setMovido({ id: item.id, m });
    try {
      const txt = await plano.opcoes[0].fazer();
      const agoraEm = { ...item, dia: m.dia, inicio: m.inicio, fim: m.fim, ate: m.ate };
      const volta = mudancaAoMover(agoraEm, m.dia, item.dia, item.inicio ?? undefined);
      setAviso({ txt: `${txt}${conflito && !o.desfazendo ? ` Atenção: já existe ${conflito.titulo} às ${conflito.inicio}.` : ""}`, ...(!o.desfazendo && volta && item.dia >= hoje && { desfazer: { item: agoraEm, m: volta } }) });
      router.refresh();
    } catch (err) { setMovido(null); setAviso({ txt: frase(err, "Não foi possível mover."), erro: true }); }
  }

  const soltavel = (chave: string, dia: string, hora?: string) => (arrastando && dia >= hoje ? {
    onDragOver: (ev: DragEvent) => { ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = "move"; if (alvo !== chave) setAlvo(chave); },
    onDrop: (ev: DragEvent) => { ev.preventDefault(); ev.stopPropagation(); const { item, dia: de } = arrastando; setArrastando(null); setAlvo(null); void mover(item, mudancaAoMover(item, de, dia, item.inicio ? hora : undefined)); },
  } : {});
  const novaEm = !leitura && podeCriar ? (data: string, hora?: string) => { setDiaAberto(null); setNova({ data, hora }); } : null;

  const cartao = (e: ItemAgenda, d: string, curto = false) => {
    const outra = deOutra(e), pessoas = varias ? pessoasDe(e) : [], arrasta = !leitura && editavel(e);
    const quem = e.client_id && e.fonte !== "cliente" ? nomeEmpresa.get(e.client_id) : undefined;
    const titulo = e.fonte === "cliente" ? e.titulo.replace(/^Reunião semanal — /, "") : e.titulo.replace(/^(Consultoria gratuita|Ligação): /, "");
    return (
      <article key={e.id} className={`agn-ev f-${e.fonte}${outra ? " de-outra" : ""}${curto ? " curto" : ""}${arrasta ? " arrasta" : ""}${arrastando?.item.id === e.id ? " indo" : ""}${movido?.id === e.id ? " salvando" : ""}`}
        draggable={arrasta || undefined}
        onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", e.titulo); setTimeout(() => setArrastando({ item: e, dia: d }), 0); }}
        onDragEnd={() => { setArrastando(null); setAlvo(null); }}>
        <button type="button" className="abrir" onClick={() => { setDiaAberto(null); setAviso(null); setAberto(e); }} title={e.titulo}>
          <span className="hora">{curto ? (e.inicio && e.dia === d ? e.inicio : "Dia") : rotuloHora(e)}</span>
          <span className="tit">{titulo}</span>
          {!curto && <span className="tipo">{e.fonte === "cliente" ? "Reunião semanal" : e.fonte === "ligacao" ? (e.tipo === "consultoria" ? "Consultoria" : "Ligação da IA") : quem ?? (outra ? e.donos!.join(" e ") : "Google")}</span>}
        </button>
        {!curto && (pessoas.length > 0 || e.meet) && (
          <div className="pe">
            <span className="fotos">{pessoas.map((p) => <Foto key={p.id} tipo="usuario" id={p.id} nome={p.nome} v={p.foto ?? null} tamanho={24} />)}</span>
            {e.meet && <a href={e.meet} target="_blank" rel="noreferrer noopener" draggable={false} aria-label={`Abrir o Meet de ${e.titulo}`}><Icon name="play" />Meet</a>}
          </div>
        )}
      </article>
    );
  };

  const vago = (l: Livre, d: string) => {
    const chave = `${d}|${l.inicio}`, txt = <><b>{l.inicio}–{l.fim}</b><span>Livre</span></>;
    const cls = `agn-livre${alvo === chave ? " alvo" : ""}`;
    return novaEm
      ? <button key={chave} type="button" className={cls} aria-label={`Livre das ${l.inicio} às ${l.fim}. Marcar reunião em ${dataBr(d)}`} onClick={() => novaEm(d, l.inicio)} {...soltavel(chave, d, l.inicio)}>{txt}</button>
      : <div key={chave} className={cls} {...soltavel(chave, d, l.inicio)}>{txt}</div>;
  };

  /** Compromissos e horários livres do dia, na ordem do relógio. */
  const linhas = (d: string) => {
    const linha = [...doDia(d).map((e) => ({ k: e.inicio && e.dia === d ? e.inicio : "", no: cartao(e, d) })), ...livres(d).map((l) => ({ k: l.inicio, no: vago(l, d) }))].sort((a, b) => a.k.localeCompare(b.k));
    return linha.length ? linha.map((x) => x.no) : <p className="vazio">Sem compromissos</p>;
  };
  const cabeca = (d: string) => <><span className="sem">{DIAS_CURTOS[diaIndice(d)]}</span><span className="num">{Number(d.slice(8, 10))}</span></>;
  const nomeDoDia = (d: string) => `${DIAS_CURTOS[diaIndice(d)]} ${dataBr(d)}`;
  const classe = (d: string) => `agn-dia${d === hoje ? " hoje" : ""}${d < hoje ? " passado" : ""}${mes && d.slice(0, 7) !== periodo.mes ? " fora" : ""}${alvo === d ? " alvo" : ""}`;

  const contados = dias.filter((d) => !mes || d.slice(0, 7) === periodo.mes);
  const compromissos = new Set(contados.flatMap((d) => doDia(d).map((e) => e.id))).size;
  const livre = contados.reduce((t, d) => t + minutosLivres(livres(d)), 0);

  return (
    <>
      <section className="agn-barra" aria-label="Período da agenda">
        <div className="linha">
          <div className="agn-nav">
            <Link className="icon-btn" href={endereco({ ver: periodo.vista, dia: periodo.antes })} aria-label="Período anterior" prefetch={false}>‹</Link>
            <Link className="icon-btn" href={endereco({ ver: periodo.vista, dia: periodo.depois })} aria-label="Próximo período" prefetch={false}>›</Link>
            <Link className="chip" href={endereco({ ver: periodo.vista })} prefetch={false}>Hoje</Link>
          </div>
          <h2>{periodo.titulo}<small>{compromissos} {compromissos === 1 ? "compromisso" : "compromissos"}{verLivres && livre > 0 ? ` · ${rotuloMinutos(livre)} livres ${livreDeQuem}` : ""}</small></h2>
          <nav className="agn-vistas" aria-label="Quantos dias mostrar">
            {VISTAS.map((v) => <Link key={v.id} href={endereco({ ver: v.id, dia: mes ? (periodo.mes === hoje.slice(0, 7) ? undefined : `${periodo.mes}-01`) : periodo.dias.includes(hoje) ? undefined : periodo.dias[0] })} aria-current={v.id === periodo.vista ? "true" : undefined} prefetch={false}>{v.rotulo}</Link>)}
          </nav>
        </div>
        <div className="linha">
          <div className="agn-dias" role="group" aria-label="Filtrar por dia da semana">
            <button type="button" aria-pressed={!so.length} onClick={() => setSo([])}>Todos</button>
            {DIAS_CURTOS.map((n, i) => <button key={n} type="button" aria-pressed={so.includes(i)} onClick={() => setSo((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))}>{n}</button>)}
          </div>
          {lidas.length > 0 && <label className="agn-liga"><input type="checkbox" role="switch" checked={verLivres} onChange={(e) => setVerLivres(e.target.checked)} /> Horários livres</label>}
          {!leitura && (
            <div className="agn-acoes">
              <button type="button" className="btn btn-ghost" onClick={() => setSemanal({ client_id: "" })}>+ Semanal de cliente</button>
              {podeCriar && <button type="button" className="btn btn-orange cel-flutua" onClick={() => setNova({ data: periodo.dias.includes(hoje) || periodo.dias[0] < hoje ? hoje : periodo.dias[0] })}>+ Nova reunião</button>}
            </div>
          )}
        </div>
      </section>

      {criada && (
        <div className="notice ok agn-aviso" role="status">
          <span>Reunião criada no seu Google Agenda: <b>{criada.titulo}</b>{criada.convidados ? ` · convite enviado a ${criada.convidados} pessoa(s)` : ""}.</span>
          {criada.meet && <>
            <a className="btn btn-sm" href={criada.meet} target="_blank" rel="noreferrer noopener">Abrir o Meet</a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(criada.meet!)}>Copiar link do Meet</button>
          </>}
        </div>
      )}
      {aviso && (
        <div className={`${aviso.erro ? "notice" : "notice ok"} agn-aviso`} role={aviso.erro ? "alert" : "status"}>
          <span>{aviso.txt}</span>
          {aviso.desfazer && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void mover(aviso.desfazer!.item, aviso.desfazer!.m, { desfazendo: true })}>Desfazer</button>}
        </div>
      )}

      <div className={`agn-quadro${mes ? " mes" : ""}${arrastando ? " arrastando" : ""}`} style={{ "--cols": so.length || 7 } as CSSProperties}>
        {dias.map((d) => mes ? (
          <section key={d} className={classe(d)} aria-label={nomeDoDia(d)} {...soltavel(d, d)}>
            <button type="button" className="cab" aria-label={`Abrir ${nomeDoDia(d)}`} onClick={() => setDiaAberto(d)}>{cabeca(d)}{livres(d).length > 0 && <span className="resta">{rotuloMinutos(minutosLivres(livres(d)))} livres</span>}</button>
            <div className="itens">{doDia(d).slice(0, NO_MES).map((e) => cartao(e, d, true))}</div>
            {doDia(d).length > NO_MES && <button type="button" className="mais" onClick={() => setDiaAberto(d)}>+{doDia(d).length - NO_MES}</button>}
            <span className="pontos" aria-hidden="true">{doDia(d).slice(0, 4).map((e) => <i key={e.id} className={`f-${e.fonte}${deOutra(e) ? " de-outra" : ""}`} />)}</span>
          </section>
        ) : (
          <section key={d} className={classe(d)} aria-label={nomeDoDia(d)} {...soltavel(d, d)}>
            <header>{cabeca(d)}{d === hoje && <span className="agora">hoje</span>}{novaEm && d >= hoje && <button type="button" className="novo" aria-label={`Nova reunião em ${nomeDoDia(d)}`} onClick={() => novaEm(d)}>+</button>}</header>
            {linhas(d)}
          </section>
        ))}
      </div>

      {diaAberto && (
        <Janela titulo={`${nomeDoDia(diaAberto)}`} fechar={() => setDiaAberto(null)} onSubmit={(e) => e.preventDefault()}>
          <div className="agn-lista">{linhas(diaAberto)}</div>
          <div className="op-rodape">
            {novaEm && diaAberto >= hoje && <button type="button" className="btn btn-orange" onClick={() => novaEm(diaAberto)}>+ Nova reunião</button>}
            <button type="button" className="btn btn-ghost" onClick={() => setDiaAberto(null)}>Fechar</button>
          </div>
        </Janela>
      )}
      {aberto && <JanelaItem key={aberto.id} item={aberto} hoje={hoje} pessoas={pessoasDe(aberto)} empresa={aberto.client_id ? nomeEmpresa.get(aberto.client_id) : undefined} mexe={!leitura && !deOutra(aberto)} edita={!leitura && editavel(aberto)}
        fechar={() => setAberto(null)} editar={() => editar(aberto)} excluir={() => { setAberto(null); setExcluindo(aberto); }} mover={(dia, hora) => void mover(aberto, mudancaAoMover(aberto, aberto.dia, dia, hora))} />}
      {pedido && <JanelaMover pedido={pedido} fechar={() => setPedido(null)} feita={pronto} />}
      {nova && <JanelaReuniao data={nova.data} hora={nova.hora} hoje={hoje} empresas={empresas} equipe={colegas} fechar={() => setNova(null)} salva={(e) => { setNova(null); setAviso(null); setCriada(e); router.refresh(); }} />}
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

/** Detalhes de um compromisso: abrir, mudar de dia, editar e excluir. */
function JanelaItem({ item: e, hoje, pessoas, empresa, mexe, edita, fechar, editar, excluir, mover }: {
  item: ItemAgenda; hoje: string; pessoas: PessoaAgenda[]; empresa?: string; mexe: boolean; edita: boolean;
  fechar: () => void; editar: () => Promise<void>; excluir: () => void; mover: (dia: string, hora?: string) => void;
}) {
  const [f, setF] = useState({ dia: e.dia, hora: e.inicio ?? "" });
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const mudou = f.dia !== e.dia || f.hora !== (e.inicio ?? "");
  return (
    <Janela titulo={e.titulo} fechar={fechar} onSubmit={(ev) => { ev.preventDefault(); if (edita && mudou) mover(f.dia, e.inicio ? f.hora : undefined); }}>
      <div className={`agn-det f-${e.fonte}${deOutra(e) ? " de-outra" : ""}`}>
        <strong>{nomeLongo(e.dia, hoje)}</strong>
        <span>{rotuloHora(e)}</span>
        <span className="muted">{[rotuloFonte(e), empresa, e.local, e.telefone].filter(Boolean).join(" · ")}</span>
        {pessoas.length > 0 && <span className="gente">{pessoas.map((p) => <span key={p.id}><Foto tipo="usuario" id={p.id} nome={p.nome} v={p.foto ?? null} tamanho={24} />{p.eu ? "Você" : p.nome}</span>)}</span>}
      </div>
      <div className="agn-atalhos">
        {e.meet && <a className="btn" href={e.meet} target="_blank" rel="noreferrer noopener">Abrir o Meet</a>}
        {e.fonte === "cliente" && e.client_id && <a className="btn btn-ghost" href={`/clientes/${e.client_id}?aba=reunioes`}>Ficha e pauta</a>}
        {e.fonte === "ligacao" && e.oportunidade && <Link className="btn btn-ghost" href={e.oportunidade} prefetch={false}>Oportunidade</Link>}
        {e.link && <a className="btn btn-ghost" href={e.link} target="_blank" rel="noreferrer noopener">Ver no Google</a>}
      </div>
      {edita && (
        <div className="agn-mudar" role="group" aria-label="Mudar de dia">
          <div className="field"><label htmlFor="mv-dia">Mudar para o dia</label><input id="mv-dia" type="date" min={hoje} max="2099-12-31" value={f.dia} onChange={(ev) => setF({ ...f, dia: ev.target.value })} required /></div>
          {e.inicio && <div className="field"><label htmlFor="mv-hora">Às</label><input id="mv-hora" type="time" value={f.hora} onChange={(ev) => setF({ ...f, hora: ev.target.value })} required /></div>}
          <button type="submit" className="btn btn-orange" disabled={!mudou}>Mover</button>
        </div>
      )}
      {!mexe && deOutra(e) && <p className="small muted" style={{ margin: 0 }}>Agenda de {e.donos!.join(" e ")}: só para consulta.</p>}
      <div className="op-rodape">
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        {edita && <button type="button" className="btn btn-ghost" disabled={abrindo} onClick={async () => { setErro(null); setAbrindo(true); try { await editar(); } catch (err) { setErro(frase(err, "Não foi possível abrir a reunião.")); setAbrindo(false); } }}><Icon name="pen" />{abrindo ? "Abrindo…" : "Editar"}</button>}
        {mexe && <button type="button" className="btn btn-ghost" onClick={excluir}><Icon name="trash" />Excluir</button>}
        <button type="button" className="btn btn-ghost dir" onClick={fechar} autoFocus>Fechar</button>
      </div>
    </Janela>
  );
}
const nomeLongo = (d: string, hoje: string) => { const n = diasEntre(hoje, d); return `${n === 0 ? "Hoje, " : n === 1 ? "Amanhã, " : ""}${DIAS_CURTOS[diaIndice(d)]} ${dataBr(d)}`; };

/** Pergunta antes de mover o que avisa alguém ou muda mais de um dia. */
function JanelaMover({ pedido: { item, m, pergunta, opcoes, conflito }, fechar, feita }: { pedido: Pedido; fechar: () => void; feita: (txt: string) => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState<string | null>(null);
  async function fazer(o: OpcaoDeMover) {
    setErro(null); setIndo(o.rotulo);
    try { feita(await o.fazer()); } catch (e) { setErro(frase(e, "Não foi possível mover.")); setIndo(null); }
  }
  return (
    <Janela titulo="Mudar de dia?" fechar={fechar} onSubmit={(e) => e.preventDefault()}>
      <p style={{ margin: 0, fontWeight: 700 }}>{item.titulo}</p>
      <p style={{ margin: 0 }}>De {dataBr(item.dia)}{item.inicio ? ` às ${item.inicio}` : ""} para <b>{quandoFica(m)}</b></p>
      {conflito && <div className="notice" role="status">Já existe {conflito.titulo} às {conflito.inicio} nesse dia.</div>}
      <p className="small muted" style={{ margin: 0 }}>{pergunta}</p>
      <div className="op-rodape">
        {erro && <div className="op-erro" role="alert">{erro}</div>}
        {opcoes.map((o, i) => <button key={o.rotulo} type="button" className={i === 0 ? "btn btn-orange" : "btn"} disabled={indo !== null} onClick={() => void fazer(o)}>{indo === o.rotulo ? "Mudando…" : o.rotulo}</button>)}
        <button type="button" className="btn btn-ghost" onClick={fechar} autoFocus>Voltar</button>
      </div>
    </Janela>
  );
}
