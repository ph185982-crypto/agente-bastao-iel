// Clientes → cancelar o cadastro: o cliente sai das telas da equipe, do Portal, dos avisos e das coletas (active = false).
// Nada é apagado e dá para reativar. A reunião semanal sai do Google na hora (o Google avisa os convidados); se o Google
// falhar, a sincronização da agenda tenta de novo.
import { rawQuery } from "../db/client";
import { semanalDoCliente, sincronizarSemanal, type ResultadoItem } from "../agenda/integrada";
import { isUuid } from "./quadro";

export interface ClienteCancelado { id: string; nome: string; em: string | null; motivo: string | null }

export async function listarCancelados(): Promise<ClienteCancelado[]> {
  return rawQuery<ClienteCancelado>(
    `select id, name as nome, to_char(cancelado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') as em, cancelado_motivo as motivo
       from avanteza.clients where not active order by cancelado_em desc nulls last, name`);
}

async function mudar(ator: string, id: string, ativo: boolean, motivo: string | null): Promise<{ agenda: ResultadoItem | null }> {
  if (!isUuid(id)) throw new Error("Cliente não encontrado.");
  const r = await rawQuery(
    `update avanteza.clients set active = $2, cancelado_em = case when $2 then null else now() end, cancelado_motivo = $3 where id = $1 and active <> $2 returning id`, [id, ativo, motivo]);
  if (!r.length) throw new Error(ativo ? "Cliente não encontrado entre os cancelados." : "Cliente não encontrado ou já cancelado.");
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,$3,$4)", [ativo ? "cliente_reativado" : "cliente_cancelado", ator, id, JSON.stringify(motivo ? { motivo } : {})]);
  const s = await semanalDoCliente(id);
  if (!s || (!ativo && !s.google_evento_id)) return { agenda: null };
  return { agenda: await sincronizarSemanal(ativo ? s : { ...s, ativo: false }) };
}

export const cancelarCliente = (ator: string, id: string, motivo: string) => mudar(ator, id, false, motivo.trim().slice(0, 500) || null);
export const reativarCliente = (ator: string, id: string) => mudar(ator, id, true, null);
