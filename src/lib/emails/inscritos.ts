// Inscritos da newsletter. Entrada com confirmação por e-mail (dupla confirmação): a pessoa só vira "ativo" depois de
// clicar no link. Sair é com um clique e vale para sempre (quem saiu, devolveu ou reclamou nunca volta para a fila;
// só a própria pessoa se reinscreve pelo formulário).
import { rawQuery } from "@/lib/db/client";
import { randomToken } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { blogUrl } from "@/lib/blog/posts";
import { montarEmail } from "./modelo";
import { criarEnviadorResend, envioLigado, type Enviador } from "./provedor";

export type StatusInscrito = "pendente" | "ativo" | "descadastrado" | "devolvido" | "reclamou";

export interface Inscrito {
  id: string;
  email: string;
  nome: string | null;
  origem: string;
  status: StatusInscrito;
  criadoEm: string;
  confirmadoEm: string | null;
}

const RE_EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/;

export function normalizarEmail(v: unknown): string | null {
  const e = String(v ?? "").trim().toLowerCase();
  return e.length <= 160 && RE_EMAIL.test(e) && !e.includes("..") ? e : null;
}

export const urlConfirmar = (token: string) => `${blogUrl()}/confirmar?t=${encodeURIComponent(token)}`;
export const urlSair = (token: string) => `${blogUrl()}/sair?t=${encodeURIComponent(token)}`;
/** Endereço que os provedores chamam por POST no descadastro de um clique (RFC 8058). */
export const urlSairUmClique = (token: string) => `${appUrl()}/api/blog/sair?t=${encodeURIComponent(token)}`;

export interface DepsInscricao {
  enviar?: Enviador;
  env?: NodeJS.ProcessEnv;
}

export type ResultadoInscricao = { ok: true; estado: "confirmar" | "ja_ativo" | "ativo_sem_confirmacao" } | { ok: false; erro: string };

/**
 * Inscrição pelo formulário do blog. A resposta é a mesma para e-mail novo e repetido (não revela quem já está na lista).
 * Sem envio configurado (MKT_EMAIL_FROM), a pessoa entra como "pendente" e fica aguardando: nada é ativado sem confirmação.
 */
export async function inscrever(dados: { email: unknown; nome?: unknown; origem?: string }, deps: DepsInscricao = {}): Promise<ResultadoInscricao> {
  const email = normalizarEmail(dados.email);
  if (!email) return { ok: false, erro: "Confira o e-mail digitado." };
  const nome = String(dados.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const [atual] = await rawQuery<{ id: string; status: StatusInscrito; token: string; criado_em: Date }>("select id, status, token, criado_em from avanteza.email_inscritos where email = $1", [email]);
  if (atual?.status === "ativo") return { ok: true, estado: "ja_ativo" };

  let token: string;
  let reenviar = true;
  if (atual) {
    token = atual.token;
    // Quem saiu pode voltar pelo próprio formulário (pede confirmação de novo). Devolvido/reclamou também, por escolha da pessoa.
    await rawQuery("update avanteza.email_inscritos set status = 'pendente', nome = coalesce($2, nome), saiu_em = null where id = $1", [atual.id, nome]);
    // Pendente recente: não reenvia a confirmação a cada clique (evita usar o formulário para encher a caixa de alguém).
    if (atual.status === "pendente" && Date.now() - new Date(atual.criado_em).getTime() < 10 * 60_000) reenviar = false;
  } else {
    token = randomToken(24);
    await rawQuery("insert into avanteza.email_inscritos (email, nome, origem, token) values ($1,$2,$3,$4) on conflict (email) do nothing", [email, nome, (dados.origem ?? "blog").slice(0, 40), token]);
  }
  if (reenviar && (deps.enviar || envioLigado(deps.env))) {
    const enviar = deps.enviar ?? criarEnviadorResend({ env: deps.env });
    const { html, texto } = montarEmail({
      assunto: "Confirme sua inscrição no blog da Avanteza",
      previa: "Falta um clique para você receber as novidades.",
      corpoMd: `${nome ? `Olá, ${nome}.` : "Olá."}\n\nRecebemos um pedido para inscrever este e-mail nas novidades do blog da Avanteza: notícias para quem tem empresa, explicadas de forma simples.\n\nPara confirmar, clique no botão abaixo. Se não foi você, é só ignorar este e-mail: nada será enviado.`,
      botao: { texto: "Confirmar inscrição", url: urlConfirmar(token) },
      sairUrl: urlSair(token),
      motivo: "Você recebe este e-mail porque alguém informou este endereço no blog da Avanteza.",
    });
    await enviar({ para: email, assunto: "Confirme sua inscrição no blog da Avanteza", html, texto }).catch(() => null);
  }
  return { ok: true, estado: "confirmar" };
}

export async function confirmar(token: unknown): Promise<boolean> {
  const t = String(token ?? "");
  if (!/^[\w-]{16,80}$/.test(t)) return false;
  const r = await rawQuery<{ id: string }>(
    "update avanteza.email_inscritos set status = 'ativo', confirmado_em = coalesce(confirmado_em, now()), saiu_em = null where token = $1 and status in ('pendente','ativo') returning id",
    [t],
  );
  return r.length > 0;
}

export async function sair(token: unknown): Promise<boolean> {
  const t = String(token ?? "");
  if (!/^[\w-]{16,80}$/.test(t)) return false;
  const r = await rawQuery<{ id: string }>(
    "update avanteza.email_inscritos set status = case when status in ('devolvido','reclamou') then status else 'descadastrado' end, saiu_em = coalesce(saiu_em, now()) where token = $1 returning id",
    [t],
  );
  if (r.length) await rawQuery("delete from avanteza.email_envios where inscrito_id = $1 and status = 'fila'", [r[0].id]);
  return r.length > 0;
}

/** Marca devolução ou reclamação de spam (webhook do provedor). Nunca mais recebe. */
export async function marcarProblema(email: unknown, tipo: "devolvido" | "reclamou", provedorId?: string | null): Promise<boolean> {
  const e = normalizarEmail(email);
  if (!e) return false;
  const r = await rawQuery<{ id: string }>("update avanteza.email_inscritos set status = $2, saiu_em = coalesce(saiu_em, now()) where email = $1 and status <> 'reclamou' returning id", [e, tipo]);
  if (!r.length) return false;
  await rawQuery("delete from avanteza.email_envios where inscrito_id = $1 and status = 'fila'", [r[0].id]);
  if (provedorId) await rawQuery("update avanteza.email_envios set status = $2 where provedor_id = $1", [provedorId, tipo]);
  return true;
}

/**
 * Importação pelo admin (cola uma lista). Só para contatos que JÁ deram permissão (clientes, leads que pediram).
 * Entra como ativo com origem "importado"; quem já saiu, devolveu ou reclamou é ignorado (não volta).
 */
export async function importarInscritos(textoBruto: string, por: string): Promise<{ novos: number; ignorados: number; invalidos: number }> {
  const pedacos = textoBruto.split(/[\s,;]+/).map((p) => p.replace(/^<|>$/g, "")).filter(Boolean).slice(0, 5000);
  const emails = new Set<string>();
  let invalidos = 0;
  for (const p of pedacos) {
    const e = normalizarEmail(p);
    if (e) emails.add(e);
    else if (p.includes("@")) invalidos++;
  }
  let novos = 0;
  for (const e of emails) {
    const r = await rawQuery<{ id: string }>(
      `insert into avanteza.email_inscritos as i (email, origem, status, token, confirmado_em) values ($1,'importado','ativo',$2, now())
       on conflict (email) do update set status = 'ativo', confirmado_em = coalesce(i.confirmado_em, now())
         where i.status = 'pendente' returning id`,
      [e, randomToken(24)],
    );
    novos += r.length;
  }
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ('email_importar_inscritos', $1, $2)", [por, JSON.stringify({ novos, ignorados: emails.size - novos, invalidos })]);
  return { novos, ignorados: emails.size - novos, invalidos };
}

export async function contarInscritos(): Promise<Record<StatusInscrito, number>> {
  const r = await rawQuery<{ status: StatusInscrito; n: number }>("select status, count(*)::int n from avanteza.email_inscritos group by status");
  const out: Record<StatusInscrito, number> = { pendente: 0, ativo: 0, descadastrado: 0, devolvido: 0, reclamou: 0 };
  for (const l of r) out[l.status] = l.n;
  return out;
}

export async function listarInscritos(o: { status?: StatusInscrito; busca?: string; limite?: number } = {}): Promise<Inscrito[]> {
  const params: unknown[] = [];
  const cond: string[] = [];
  if (o.status) { params.push(o.status); cond.push(`status = $${params.length}`); }
  if (o.busca?.trim()) { params.push(`%${o.busca.trim().toLowerCase().replace(/[%_\\]/g, "\\$&")}%`); cond.push(`(email like $${params.length} or lower(coalesce(nome,'')) like $${params.length})`); }
  params.push(Math.min(Math.max(o.limite ?? 100, 1), 500));
  const r = await rawQuery<{ id: string; email: string; nome: string | null; origem: string; status: StatusInscrito; criado_em: Date; confirmado_em: Date | null }>(
    `select id, email, nome, origem, status, criado_em, confirmado_em from avanteza.email_inscritos ${cond.length ? `where ${cond.join(" and ")}` : ""} order by criado_em desc limit $${params.length}`,
    params,
  );
  return r.map((l) => ({ id: l.id, email: l.email, nome: l.nome, origem: l.origem, status: l.status, criadoEm: new Date(l.criado_em).toISOString(), confirmadoEm: l.confirmado_em ? new Date(l.confirmado_em).toISOString() : null }));
}

/** Tira alguém da lista pela tela (pedido da pessoa por outro canal). */
export async function removerInscrito(id: string): Promise<void> {
  await rawQuery("update avanteza.email_inscritos set status = 'descadastrado', saiu_em = coalesce(saiu_em, now()) where id = $1 and status in ('pendente','ativo')", [id]);
  await rawQuery("delete from avanteza.email_envios where inscrito_id = $1 and status = 'fila'", [id]);
}
