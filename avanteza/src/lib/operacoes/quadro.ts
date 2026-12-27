// Operações → Quadro (07/12, chegada da Aline): as atividades da equipe em quatro colunas, no jeito do Monday/Planner.
// Usa as mesmas ações do Motor de Entregas (avanteza.plan_actions): o que sai das rotinas, das reuniões e das conversas
// aparece aqui junto com o que a equipe cria à mão pelo "+". Cada coluna é um estado da ação:
//   A fazer = planejada · Em andamento = em_execucao · Bloqueado = bloqueada · Concluído = concluida.
// Toda escrita marca edited_at (o gerador de rotinas não sobrescreve mais) e vai para a auditoria.
import { rawQuery } from "../db/client";

export * from "./quadro-base";
import { spDate } from "../dates";
import { lerRepetir, proximaData } from "./repeticao";
import { INTERNA, isCor, isStatusQuadro, isUuid, validarAtividade, type Atividade, type DadosAtividade, type StatusQuadro } from "./quadro-base";

async function audit(actor: string, event: string, clientId: string | null, details: Record<string, unknown> = {}) {
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,$3,$4)", [event, actor, clientId, JSON.stringify(details)]);
}

/**
 * Atividade que se repete, concluída: cria a próxima (mesmos dados, checklist zerado, prazo na próxima data da regra).
 * Não duplica: só cria se a série não tem outra aberta, e (série, prazo) é único no banco. Devolve o id criado ou null.
 */
export async function criarProxima(id: string, hoje = spDate()): Promise<string | null> {
  const [a] = await rawQuery<{ repetir: unknown; serie_id: string | null; due_date: string | null }>(
    "select repetir, serie_id, due_date::text as due_date from avanteza.plan_actions where id = $1 and status = 'concluida' and archived_at is null and repetir is not null", [id]);
  const regra = a && lerRepetir(a.repetir);
  if (!a || !regra || !a.serie_id) return null;
  const prazo = proximaData(regra, a.due_date ?? hoje, hoje);
  const r = await rawQuery<{ id: string }>(
    `insert into avanteza.plan_actions (client_id, title, description, status, owner, due_date, sla_due, origin, assignee_id, checklist, attachments, priority,
       visible_to_client, edited_at, repetir, serie_id)
     select client_id, title, description, 'planejada', owner, $2, $2, 'manual', assignee_id,
       coalesce((select jsonb_agg(jsonb_build_object('t', i->>'t', 'ok', false) order by n) from jsonb_array_elements(case when jsonb_typeof(checklist) = 'array' then checklist else '[]'::jsonb end) with ordinality as x(i, n)), '[]'::jsonb),
       attachments, priority, visible_to_client, now(), repetir, serie_id
       from avanteza.plan_actions p
      where p.id = $1 and not exists (select 1 from avanteza.plan_actions o where o.serie_id = p.serie_id and o.id <> p.id and o.status <> 'concluida' and o.archived_at is null)
     on conflict (serie_id, due_date) where serie_id is not null do nothing
     returning id`,
    [id, prazo],
  );
  return r[0]?.id ?? null;
}

const COLS = `a.id, a.client_id, coalesce(c.name, '${INTERNA}') as client_name, c.cor as client_cor, a.title, a.description, a.status, a.due_date::text as due_date, a.assignee_id,
  coalesce(u.name, u.email) as assignee_name, a.priority, a.origin, a.checklist, a.attachments, a.blocked_reason, a.completed_at, a.visible_to_client, a.repetir`;
const FROM = `from avanteza.plan_actions a left join avanteza.clients c on c.id = a.client_id left join avanteza.admins u on u.id = a.assignee_id`;

/**
 * Atividades do quadro: todas as abertas (sem limite de data) e as concluídas nos últimos `diasConcluidas` dias.
 * `responsavel`: id da pessoa (só as dela), "sem" (sem responsável) ou null (todas). `cliente`: só desta empresa.
 */
export async function listarQuadro(f: { responsavel?: string | null; cliente?: string | null; diasConcluidas?: number } = {}): Promise<Atividade[]> {
  const cond = ["(a.client_id is null or c.active)", "a.archived_at is null", "(a.status <> 'concluida' or a.completed_at >= now() - make_interval(days => $1::int))"];
  const params: unknown[] = [Math.max(1, Math.min(90, f.diasConcluidas ?? 14))];
  if (f.responsavel === "sem") cond.push("a.assignee_id is null");
  else if (isUuid(f.responsavel)) { params.push(f.responsavel); cond.push(`a.assignee_id = $${params.length}`); }
  if (isUuid(f.cliente)) { params.push(f.cliente); cond.push(`a.client_id = $${params.length}`); }
  const rows = await rawQuery<Atividade>(`select ${COLS} ${FROM} where ${cond.join(" and ")} order by a.due_date nulls last, a.priority limit 600`, params);
  return rows.map(normalizar);
}

export async function obterAtividade(id: string): Promise<Atividade | null> {
  if (!isUuid(id)) return null;
  const r = await rawQuery<Atividade>(`select ${COLS} ${FROM} where a.id = $1`, [id]);
  return r[0] ? normalizar(r[0]) : null;
}

/** A ocorrência aberta da mesma série (null se não houver). */
export async function proximaDaSerie(id: string): Promise<Atividade | null> {
  if (!isUuid(id)) return null;
  const r = await rawQuery<Atividade>(
    `select ${COLS} ${FROM} where a.serie_id = (select serie_id from avanteza.plan_actions where id = $1) and a.id <> $1 and a.status <> 'concluida' and a.archived_at is null limit 1`, [id]);
  return r[0] ? normalizar(r[0]) : null;
}

function normalizar(a: Atividade): Atividade {
  return { ...a, checklist: Array.isArray(a.checklist) ? a.checklist : [], attachments: Array.isArray(a.attachments) ? a.attachments : [], repetir: lerRepetir(a.repetir) };
}

async function conferirResponsavel(id: string | null) {
  if (id && !(await rawQuery("select 1 from avanteza.admins where id = $1 and role <> 'client' and active", [id])).length) throw new Error("Responsável inválido.");
}
async function conferirEmpresa(id: string | null) {
  if (id && !(await rawQuery("select 1 from avanteza.clients where id = $1 and active", [id])).length) throw new Error("Empresa não encontrada.");
}

/** Cria uma atividade pelo "+" do quadro. Devolve o id. */
export async function criarAtividade(actor: string, d: DadosAtividade): Promise<string> {
  const v = validarAtividade(d);
  if (!v.ok) throw new Error(v.erro);
  const x = v.dados;
  await conferirEmpresa(x.client_id);
  await conferirResponsavel(x.assignee_id);
  const r = await rawQuery<{ id: string }>(
    `insert into avanteza.plan_actions (client_id, title, description, status, owner, due_date, sla_due, origin, assignee_id, checklist, attachments, priority,
       visible_to_client, completed_at, edited_at, repetir, serie_id)
     values ($1,$2,$3,$4,'avanteza',$5,$5,'manual',$6,$7,$8,$9,$10, case when $4 = 'concluida' then now() end, now(), $11::jsonb, case when $11::jsonb is not null then gen_random_uuid() end) returning id`,
    [x.client_id, x.title, x.description, x.status, x.due_date, x.assignee_id, JSON.stringify(x.checklist), JSON.stringify(x.attachments), x.priority, x.visible_to_client, x.repetir && JSON.stringify(x.repetir)],
  );
  await audit(actor, "quadro_criada", x.client_id, { id: r[0].id, titulo: x.title.slice(0, 80), ...(x.repetir ? { repete: true } : {}) });
  if (x.status === "concluida") await criarProxima(r[0].id);
  return r[0].id;
}

/** Edita tudo de uma atividade (título, descrição, checklist, arquivos, responsável, prazo, empresa, coluna). */
export async function editarAtividade(actor: string, id: string, d: DadosAtividade): Promise<void> {
  const atual = await obterAtividade(id);
  if (!atual) throw new Error("Atividade não encontrada.");
  const v = validarAtividade({ ...d, status: d.status ?? atual.status });
  if (!v.ok) throw new Error(v.erro);
  const x = v.dados;
  if (x.client_id !== atual.client_id) await conferirEmpresa(x.client_id);
  if (x.assignee_id !== atual.assignee_id) await conferirResponsavel(x.assignee_id);
  await rawQuery(
    `update avanteza.plan_actions set title = $2, description = $3, client_id = $4, assignee_id = $5, due_date = $6, priority = $7, checklist = $8, attachments = $9,
       visible_to_client = $10, status = $11,
       completed_at = case when $11 = 'concluida' then coalesce(completed_at, now()) else null end,
       blocked_reason = case when $11 = 'bloqueada' then blocked_reason else null end,
       blocked_at = case when $11 = 'bloqueada' then coalesce(blocked_at, now()) else null end,
       ai_generated = false, edited_at = now(), updated_at = now(), repetir = $12::jsonb,
       serie_id = case when $12::jsonb is null then serie_id else coalesce(serie_id, gen_random_uuid()) end
     where id = $1`,
    [id, x.title, x.description, x.client_id, x.assignee_id, x.due_date, x.priority, JSON.stringify(x.checklist), JSON.stringify(x.attachments), x.visible_to_client, x.status, x.repetir && JSON.stringify(x.repetir)],
  );
  await audit(actor, "quadro_editada", x.client_id, { id });
  if (x.status === "concluida" && atual.status !== "concluida") await criarProxima(id);
}

/** Arrasta para outra coluna. Bloqueado aceita um motivo (opcional); Concluído grava a hora. */
export async function moverAtividade(actor: string, id: string, status: StatusQuadro, motivo?: string | null): Promise<void> {
  if (!isUuid(id)) throw new Error("Atividade não encontrada.");
  if (!isStatusQuadro(status)) throw new Error("Coluna inválida.");
  const r = await rawQuery<{ client_id: string }>(
    `update avanteza.plan_actions set status = $2,
       completed_at = case when $2 = 'concluida' then coalesce(completed_at, now()) else null end,
       blocked_reason = case when $2 = 'bloqueada' then coalesce(nullif($3, ''), blocked_reason) else null end,
       blocked_at = case when $2 = 'bloqueada' then coalesce(blocked_at, now()) else null end,
       edited_at = now(), updated_at = now()
     where id = $1 and archived_at is null returning client_id`,
    [id, status, String(motivo ?? "").trim().slice(0, 500)],
  );
  if (!r.length) throw new Error("Atividade não encontrada.");
  await audit(actor, "quadro_movida", r[0].client_id, { id, para: status });
  if (status === "concluida") await criarProxima(id);
}

/** Marca ou desmarca um item do checklist direto no cartão. */
export async function marcarItem(actor: string, id: string, indice: number, ok: boolean): Promise<void> {
  if (!isUuid(id) || !Number.isInteger(indice) || indice < 0 || indice > 50) throw new Error("Item inválido.");
  const r = await rawQuery<{ client_id: string }>(
    `update avanteza.plan_actions set checklist = jsonb_set(checklist, array[$2::text, 'ok'], to_jsonb($3::boolean)), edited_at = now(), updated_at = now()
      where id = $1 and jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) > $2::int returning client_id`,
    [id, String(indice), ok],
  );
  if (!r.length) throw new Error("Item inválido.");
  await audit(actor, "quadro_checklist", r[0].client_id, { id, indice, ok });
}

/** Tira do quadro (arquiva; não apaga). */
export async function arquivarAtividade(actor: string, id: string): Promise<void> {
  if (!isUuid(id)) throw new Error("Atividade não encontrada.");
  const r = await rawQuery<{ client_id: string }>("update avanteza.plan_actions set archived_at = now(), updated_at = now() where id = $1 and archived_at is null returning client_id", [id]);
  if (!r.length) throw new Error("Atividade não encontrada.");
  await audit(actor, "quadro_arquivada", r[0].client_id, { id });
}

/** Cor da empresa nos cartões (uma das CORES) ou null para voltar à automática. */
export async function salvarCorEmpresa(actor: string, clientId: string, cor: number | null): Promise<void> {
  if (!isUuid(clientId)) throw new Error("Empresa não encontrada.");
  if (cor !== null && !isCor(cor)) throw new Error("Cor inválida.");
  const r = await rawQuery<{ id: string }>("update avanteza.clients set cor = $2 where id = $1 returning id", [clientId, cor]);
  if (!r.length) throw new Error("Empresa não encontrada.");
  await audit(actor, "cliente_cor", clientId, { cor });
}
