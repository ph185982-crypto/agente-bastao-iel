"use server";
// Ações dos E-mails (Marketing). Quem enxerga o Marketing lê; o rascunho da campanha é do administrador e do membro;
// enviar teste, agendar, enviar agora, cancelar, importar inscritos e tirar alguém da lista são só do administrador
// (src/lib/marketing/acesso.ts). Agendar, cancelar e importar já gravam a auditoria dentro de src/lib/emails; teste e
// retirada da lista gravam aqui.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { Session } from "@/lib/session";
import { rawQuery } from "@/lib/db/client";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { horaSpParaDate } from "@/lib/marketing/horario";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { agendarCampanha, cancelarCampanha, criarCampanha, editarCampanha, enviarTeste, obterCampanha, validarCampanha, type Campanha } from "@/lib/emails/campanhas";
import { importarInscritos, removerInscrito } from "@/lib/emails/inscritos";

const BASE = "/marketing/emails";
const Id = z.string().uuid();
const SO_ADMIN = "Só administradores fazem isso.";
const SO_LEITURA = "Seu acesso aos E-mails é só de leitura.";
/** Estados em que o texto da campanha ainda pode mudar (o mesmo critério de `editarCampanha`). */
const EDITAVEL = new Set<Campanha["status"]>(["rascunho", "agendada", "pausada"]);

function irPara(caminho: string, tipo: "ok" | "erro", msg: string): never {
  revalidatePath(BASE);
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}
const daCampanha = (id: string) => `${BASE}/${id}`;
const INSCRITOS = `${BASE}?aba=inscritos`;

async function sessao(): Promise<Session> {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  return sess;
}
async function admin(voltarPara: string): Promise<Session> {
  const sess = await sessao();
  if (!podeGerirMarketing(sess)) irPara(voltarPara, "erro", SO_ADMIN);
  return sess;
}

async function auditar(por: string, evento: string, detalhes: Record<string, unknown>): Promise<void> {
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ($1, $2, $3)", [evento, por, JSON.stringify(detalhes)]);
}

// ───── Campanha: texto ─────

export type EstadoCampanha = { erro?: string; ok?: string } | null;

const Texto = z.object({ id: z.union([Id, z.literal("")]), assunto: z.string().max(400), previa: z.string().max(400), corpoMd: z.string().max(40_000) });

/** Salva o rascunho (ou cria a campanha). O erro volta para a própria tela, sem perder o que foi digitado. */
export async function salvarCampanhaAcao(_anterior: EstadoCampanha, fd: FormData): Promise<EstadoCampanha> {
  const sess = await sessao();
  if (!podeEscreverMarketing(sess)) return { erro: SO_LEITURA };
  const v = Texto.safeParse({ id: String(fd.get("id") ?? ""), assunto: String(fd.get("assunto") ?? ""), previa: String(fd.get("previa") ?? ""), corpoMd: String(fd.get("corpo_md") ?? "") });
  if (!v.success) return { erro: "Texto grande demais ou pedido inválido." };
  const dados = { assunto: v.data.assunto, previa: v.data.previa, corpoMd: v.data.corpoMd };
  const invalido = validarCampanha(dados);
  if (invalido) return { erro: invalido };

  if (!v.data.id) {
    let nova: Campanha;
    try {
      nova = await criarCampanha({ ...dados, por: sess.email });
    } catch (e) {
      return { erro: faltaAtualizarBanco(e) ? "Falta atualizar o banco deste ambiente antes de usar os E-mails." : "Não foi possível criar a campanha agora." };
    }
    revalidatePath(BASE);
    redirect(`${daCampanha(nova.id)}?ok=${encodeURIComponent("Campanha criada em rascunho.")}`);
  }

  const atual = await obterCampanha(v.data.id);
  if (!atual) return { erro: "Campanha não encontrada." };
  if (!EDITAVEL.has(atual.status)) return { erro: "Esta campanha já saiu ou foi cancelada: o texto não muda mais." };
  // Agendada ou pausada: o que for salvo é o que será enviado, então só o administrador mexe.
  if (atual.status !== "rascunho" && !podeGerirMarketing(sess)) return { erro: "Esta campanha já está agendada: só administradores alteram." };
  try {
    await editarCampanha(atual.id, dados);
  } catch {
    return { erro: "Não foi possível salvar agora. Tente de novo." };
  }
  revalidatePath(BASE);
  revalidatePath(daCampanha(atual.id));
  return { ok: "Salvo. A pré-visualização abaixo já mostra o texto novo." };
}

// ───── Campanha: envio ─────

export async function enviarTesteForm(fd: FormData): Promise<void> {
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) irPara(BASE, "erro", "Campanha inválida.");
  const sess = await admin(daCampanha(id.data));
  const r = await enviarTeste(id.data, sess.email);
  if (!r.ok) irPara(daCampanha(id.data), "erro", r.erro ?? "Não foi possível enviar o teste.");
  await auditar(sess.email, "email_campanha_teste", { id: id.data, para: sess.email });
  irPara(daCampanha(id.data), "ok", `Teste enviado para ${sess.email}. Confira a caixa de entrada (e o spam).`);
}

export async function agendarForm(fd: FormData): Promise<void> {
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) irPara(BASE, "erro", "Campanha inválida.");
  const sess = await admin(daCampanha(id.data));
  const quando = horaSpParaDate(String(fd.get("quando") ?? ""));
  if (!quando) irPara(daCampanha(id.data), "erro", "Escolha o dia e a hora do envio.");
  if (quando.getTime() < Date.now() - 60_000) irPara(daCampanha(id.data), "erro", "Esse horário já passou. Escolha um horário à frente ou use “Enviar agora”.");
  const r = await agendarCampanha(id.data, quando, sess.email);
  if (!r.ok) irPara(daCampanha(id.data), "erro", r.erro ?? "Não foi possível agendar.");
  const texto = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(quando);
  irPara(daCampanha(id.data), "ok", `Campanha agendada para ${texto} (horário de São Paulo).`);
}

export async function enviarAgoraForm(fd: FormData): Promise<void> {
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) irPara(BASE, "erro", "Campanha inválida.");
  const sess = await admin(daCampanha(id.data));
  const r = await agendarCampanha(id.data, new Date(), sess.email);
  if (!r.ok) irPara(daCampanha(id.data), "erro", r.erro ?? "Não foi possível liberar o envio.");
  irPara(daCampanha(id.data), "ok", "Envio liberado. Os e-mails começam a sair na próxima hora cheia (das 6h às 22h), dentro do limite do dia.");
}

export async function cancelarForm(fd: FormData): Promise<void> {
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) irPara(BASE, "erro", "Campanha inválida.");
  const sess = await admin(daCampanha(id.data));
  const ok = await cancelarCampanha(id.data, sess.email);
  irPara(daCampanha(id.data), ok ? "ok" : "erro", ok ? "Campanha cancelada. Quem ainda estava na fila não recebe." : "Esta campanha não pode mais ser cancelada.");
}

// ───── Inscritos ─────

export async function removerInscritoForm(fd: FormData): Promise<void> {
  const sess = await admin(INSCRITOS);
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) irPara(INSCRITOS, "erro", "Pessoa inválida.");
  await removerInscrito(id.data);
  await auditar(sess.email, "email_inscrito_removido", { id: id.data });
  irPara(INSCRITOS, "ok", "Pronto: essa pessoa não recebe mais os e-mails.");
}

const Importacao = z.object({ lista: z.string().trim().min(5).max(400_000), consentimento: z.literal("on") });

export async function importarForm(fd: FormData): Promise<void> {
  const sess = await admin(INSCRITOS);
  const v = Importacao.safeParse({ lista: String(fd.get("lista") ?? ""), consentimento: fd.get("consentimento") });
  if (!v.success) {
    irPara(INSCRITOS, "erro", fd.get("consentimento") !== "on"
      ? "Para importar, marque a confirmação de que estas pessoas pediram para receber e-mails da Avanteza."
      : "Cole pelo menos um e-mail na lista.");
  }
  let r: Awaited<ReturnType<typeof importarInscritos>>;
  try {
    r = await importarInscritos(v.data.lista, sess.email);
  } catch (e) {
    irPara(INSCRITOS, "erro", faltaAtualizarBanco(e) ? "Falta atualizar o banco deste ambiente antes de importar." : "Não foi possível importar agora.");
  }
  irPara(INSCRITOS, "ok", `${r.novos} e-mail(s) entraram na lista. ${r.ignorados} já estavam ou saíram antes${r.invalidos ? `; ${r.invalidos} inválido(s)` : ""}.`);
}
