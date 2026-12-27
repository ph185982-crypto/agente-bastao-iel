// Regra (etapa 2.3, 04/12/2026): tarefa NUNCA nasce sem responsável.
//  - Criação manual (tela do plano, conector do Claude, aplicar playbook pela tela): o escolhido ou o responsável pela
//    conta (gerente do cliente). Sem nenhum dos dois, a criação é recusada pedindo a escolha (ErroSemResponsavel).
//  - Criação automática (rotina dos playbooks, reunião, conversa importada, pedido de ajuste do cliente, contrato assinado):
//    o preferido, senão o responsável pela conta, senão o dono (primeiro administrador ativo de ADMIN_EMAILS). Quando cai
//    no dono, quem chama avisa no sino para alguém escolher o responsável da conta.
import { rawQuery } from "../db/client";
import { emailDoDono } from "../session";

export class ErroSemResponsavel extends Error {
  constructor(msg = "Escolha o responsável da tarefa: este cliente ainda não tem responsável pela conta.") {
    super(msg);
    this.name = "ErroSemResponsavel";
  }
}

export async function gerenteDoCliente(clientId: string): Promise<string | null> {
  const [c] = await rawQuery<{ manager_id: string | null }>("select manager_id from avanteza.clients where id = $1", [clientId]);
  return c?.manager_id ?? null;
}

function emailsDosDonos(): string[] {
  const dono = emailDoDono();
  const todos = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return [...new Set([...(dono ? [dono] : []), ...todos])];
}

/** Id do dono: DONO_EMAIL (ou o primeiro de ADMIN_EMAILS); se não estiver ativo no cadastro, o próximo administrador de ADMIN_EMAILS. */
export async function idDoDono(): Promise<string | null> {
  const emails = emailsDosDonos();
  if (!emails.length) return null;
  const r = await rawQuery<{ id: string; email: string }>(
    "select id, email from avanteza.admins where role = 'admin' and active and lower(email) = any($1::text[])",
    [emails],
  );
  for (const e of emails) {
    const achou = r.find((x) => x.email.toLowerCase() === e);
    if (achou) return achou.id;
  }
  return null;
}

/** Criação manual: o escolhido ou o responsável pela conta; sem nenhum, pede a escolha. */
export async function responsavelObrigatorio(clientId: string, escolhido?: string | null): Promise<string> {
  const id = escolhido || (await gerenteDoCliente(clientId));
  if (!id) throw new ErroSemResponsavel();
  return id;
}

/** Criação automática: preferido → responsável pela conta → dono. `caiuNoDono` diz quando foi para o dono. */
export async function responsavelAutomatico(clientId: string, preferido?: string | null): Promise<{ id: string | null; caiuNoDono: boolean }> {
  if (preferido) return { id: preferido, caiuNoDono: false };
  const gerente = await gerenteDoCliente(clientId);
  if (gerente) return { id: gerente, caiuNoDono: false };
  return { id: await idDoDono(), caiuNoDono: true };
}

/** Aviso no sino quando tarefas automáticas foram para o dono por falta de responsável pela conta (1 por cliente e dia). */
export async function avisarSemResponsavel(clientId: string, quantas: number, origem: string): Promise<void> {
  if (quantas <= 0) return;
  const [c] = await rawQuery<{ name: string }>("select name from avanteza.clients where id = $1", [clientId]);
  const { notificar } = await import("../notificacoes");
  const hoje = new Date().toISOString().slice(0, 10);
  await notificar({
    tipo: "cliente_sem_responsavel",
    titulo: `${c?.name ?? "Cliente"} está sem responsável pela conta`,
    corpo: `${quantas} tarefa(s) de ${origem} ficaram com o dono. Escolha o responsável pela conta na ficha do cliente.`,
    link: `/clientes/${clientId}?aba=entregas`,
    para: "admin",
    clientId,
    dedupKey: `sem-responsavel:${clientId}:${hoje}`,
  }).catch(() => undefined);
}
