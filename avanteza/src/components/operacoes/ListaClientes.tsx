"use client";
// Clientes: cartões com logo, onde a empresa vende, vendas e andamento. Busca e filtro na hora, sem recarregar.
import { useState } from "react";
import Link from "next/link";
import { Foto } from "@/components/Foto";
import { BotaoCancelarCliente, ListaCancelados } from "@/components/operacoes/CancelarCliente";
import type { ClienteCancelado } from "@/lib/operacoes/cancelar-cliente";
import { corDaEmpresa } from "@/lib/operacoes/quadro-base";
import { urlMarca } from "@/lib/marcas";
import { ROTULO_NIVEL, type Nivel } from "@/lib/motor/saude";
import type { CanalDoCliente, ClienteLista } from "@/lib/operacoes/clientes";

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const ESTADO = { conectado: "conectado", problema: "precisa reconectar", manual: "acesso cadastrado" };

export function Canais({ canais }: { canais: CanalDoCliente[] }) {
  if (!canais.length) return <span className="small muted">Nenhum canal cadastrado</span>;
  return <>{canais.map((c) => (
    <span key={c.marca} className={`cl-canal ${c.estado}`} title={`${c.nome}: ${ESTADO[c.estado]}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- desenho pequeno da pasta public */}
      <img src={urlMarca(c.marca)} alt={`${c.nome}: ${ESTADO[c.estado]}`} width={32} height={32} /><i aria-hidden="true" />
    </span>
  ))}</>;
}

/** `cancelados` só vem para o administrador. */
export function ListaClientes({ itens, admin = false, cancelados = [] }: { itens: ClienteLista[]; admin?: boolean; cancelados?: ClienteCancelado[] }) {
  const [verCancelados, setVerCancelados] = useState(false);
  const [busca, setBusca] = useState("");
  const [nivel, setNivel] = useState<Nivel | "">("");
  const mostrar = verCancelados && cancelados.length > 0;
  const conta = (n: Nivel) => itens.filter((c) => c.saude.nivel === n).length;
  const lista = itens.filter((c) => (!nivel || c.saude.nivel === nivel) && (!busca.trim() || sem(c.nome).includes(sem(busca.trim()))));
  const chip = (n: Nivel | "", rotulo: string, qtd: number) => (
    <button key={rotulo} type="button" className="chip" aria-pressed={!mostrar && nivel === n} aria-current={!mostrar && nivel === n ? "true" : undefined} onClick={() => { setNivel(n); setVerCancelados(false); }}>{rotulo} {qtd}</button>
  );
  return (
    <>
      <div className="cl-topo">
        <input className="cl-busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" />
        <div className="chips" style={{ margin: 0 }}>
          {chip("", "Todos", itens.length)}
          {(["vermelho", "amarelo", "verde"] as Nivel[]).filter((n) => conta(n) > 0).map((n) => chip(n, ROTULO_NIVEL[n], conta(n)))}
          {cancelados.length > 0 && <button type="button" className="chip" aria-pressed={mostrar} aria-current={mostrar ? "true" : undefined} onClick={() => setVerCancelados(true)}>Cancelados {cancelados.length}</button>}
        </div>
      </div>
      {mostrar && <ListaCancelados itens={cancelados.filter((c) => !busca.trim() || sem(c.nome).includes(sem(busca.trim())))} />}
      {!mostrar && lista.length === 0 && <div className="empty" style={{ marginTop: 16 }}>{itens.length ? "Nenhum cliente com esse filtro." : "Nenhum cliente ativo."}</div>}
      {!mostrar && <div className="cl-grade">
        {lista.map((c) => {
          const m = c.saude.metricas, abertas = m.total - m.concluidas;
          const dif = c.vendas && c.vendas.anterior > 0 ? Math.round(((c.vendas.atual - c.vendas.anterior) / c.vendas.anterior) * 100) : null;
          return (
            <div key={c.id} className={admin ? "cl-item com-x" : "cl-item"}>
            <Link href={`/operacoes/carteira/${c.id}`} className="cl-cartao" style={{ ["--cor" as string]: corDaEmpresa(c.id, c.cor) } as React.CSSProperties}>
              <div className="cl-cab">
                <Foto tipo="cliente" id={c.id} nome={c.nome} v={c.logo} tamanho={64} cor={corDaEmpresa(c.id, c.cor)} />
                <h3>{c.nome}</h3>
                <span className={`sem ${c.saude.nivel}`} title={c.saude.motivos.join("; ") || undefined}><i aria-hidden="true" />{ROTULO_NIVEL[c.saude.nivel]}</span>
              </div>
              <div className="cl-canais"><Canais canais={c.canais} /></div>
              <div className="cl-nums">
                {c.vendas && <div><span>Vendas 7 dias</span><b>{reais(c.vendas.atual)}</b>{dif !== null && <em className={`delta ${dif < 0 ? "down" : "up"}`} style={{ fontStyle: "normal" }}>{dif > 0 ? "+" : ""}{dif}%</em>}</div>}
                <div><span>Abertas</span><b>{abertas}</b></div>
                <div><span>Atrasadas</span><b className={m.atrasadas ? "late" : undefined}>{m.atrasadas}</b></div>
              </div>
              <div className="cl-anda">
                <div><span>Atividades concluídas</span><span>{m.total ? `${m.concluidas} de ${m.total}` : "nenhuma ainda"}</span></div>
                <div className="progress thin" role="progressbar" aria-valuenow={m.pctPlano} aria-valuemin={0} aria-valuemax={100} aria-label="Atividades concluídas"><span style={{ width: `${m.pctPlano}%` }} /></div>
              </div>
            </Link>
            {admin && <BotaoCancelarCliente id={c.id} nome={c.nome} compacto />}
            </div>
          );
        })}
      </div>}
    </>
  );
}
