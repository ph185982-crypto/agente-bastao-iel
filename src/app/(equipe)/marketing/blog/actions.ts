"use server";
// Ações do Blog (Marketing). Quem enxerga o Marketing lê; rascunho é do administrador e do membro; publicar, tirar do
// ar, fontes, configuração e escrever com IA são só do administrador (src/lib/marketing/acesso.ts). O que publica,
// tira do ar ou mexe em fontes e configuração vai para a auditoria.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { Session } from "@/lib/session";
import { rawQuery } from "@/lib/db/client";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { limparBlog } from "@/lib/blog/leitura";
import { criarPost, editarPost, mudarStatusPost, obterPost, publicarPost, validarPost, type Post } from "@/lib/blog/posts";
import { adicionarFonte, adicionarFontesSugeridas, coletarNoticias, gerarPost, lerConfigBlog, ligarFonte, removerFonte, salvarConfigBlog } from "@/lib/blog/motor";
import { criarCampanhaDoPost } from "@/lib/emails/campanhas";

const BASE = "/marketing/blog";
type Aba = "aprovar" | "publicados" | "descartados" | "fontes" | "config";
const Id = z.string().uuid();
const SO_ADMIN = "Só administradores fazem isso.";
const SO_LEITURA = "Seu acesso ao Blog é só de leitura.";

function voltar(aba: Aba, tipo: "ok" | "erro", msg: string): never {
  revalidatePath(BASE);
  redirect(`${BASE}?aba=${aba}&${tipo}=${encodeURIComponent(msg)}`);
}

async function sessao(): Promise<Session> {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  return sess;
}
async function admin(aba: Aba): Promise<Session> {
  const sess = await sessao();
  if (!podeGerirMarketing(sess)) voltar(aba, "erro", SO_ADMIN);
  return sess;
}
async function escritor(aba: Aba): Promise<Session> {
  const sess = await sessao();
  if (!podeEscreverMarketing(sess)) voltar(aba, "erro", SO_LEITURA);
  return sess;
}

async function auditar(por: string, evento: string, detalhes: Record<string, unknown>): Promise<void> {
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ($1, $2, $3)", [evento, por, JSON.stringify(detalhes)]);
}

const mensagemDeErro = (e: unknown, padrao: string) =>
  faltaAtualizarBanco(e) ? "Falta atualizar o banco deste ambiente antes de usar o Blog." : padrao;

/**
 * Publica e registra. Se "criar e-mail ao publicar" estiver ligado, a campanha nasce em RASCUNHO (nada é enviado
 * sem alguém agendar). Devolve o texto do aviso, ou null se o post não puder ser publicado.
 */
async function publicarComRegistro(id: string, sess: Session): Promise<{ post: Post; aviso: string } | null> {
  const post = await publicarPost(id, sess.email);
  if (!post) return null;
  await auditar(sess.email, "blog_post_publicado", { id: post.id, slug: post.slug, titulo: post.titulo });
  limparBlog();
  let aviso = "Post publicado.";
  const cfg = await lerConfigBlog();
  if (cfg.emailAoPublicar) {
    try {
      await criarCampanhaDoPost(post, sess.email);
      aviso += " O e-mail deste post ficou em rascunho em E-mails.";
    } catch {
      aviso += " O e-mail deste post não pôde ser criado; crie por “Criar e-mail deste post”.";
    }
  }
  return { post, aviso };
}

// ───── Lista ─────

export async function escreverComIaForm(): Promise<void> {
  const sess = await admin("aprovar");
  let r: Awaited<ReturnType<typeof gerarPost>>;
  try {
    r = await gerarPost({}, { por: sess.email });
  } catch (e) {
    voltar("aprovar", "erro", mensagemDeErro(e, "Não foi possível escrever o post agora."));
  }
  if (!r.ok) voltar("aprovar", "erro", r.mensagem);
  if (r.publicado) {
    await auditar(sess.email, "blog_post_publicado", { id: r.post.id, slug: r.post.slug, titulo: r.post.titulo, automatico: true });
    limparBlog();
    voltar("publicados", "ok", `Post escrito e publicado: “${r.post.titulo}”.`);
  }
  voltar("aprovar", "ok", `Post escrito: “${r.post.titulo}”. Revise antes de publicar.`);
}

export async function publicarForm(fd: FormData): Promise<void> {
  const sess = await admin("aprovar");
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) voltar("aprovar", "erro", "Post inválido.");
  const r = await publicarComRegistro(id.data, sess);
  if (!r) voltar("aprovar", "erro", "Este post não pode ser publicado.");
  voltar("publicados", "ok", r.aviso);
}

const Mudanca = z.object({ id: Id, para: z.enum(["descartar", "tirar", "rascunho"]) });

/** Descartar um rascunho, tirar um post do ar (volta para "Para aprovar") ou trazer um descartado de volta. */
export async function mudarStatusForm(fd: FormData): Promise<void> {
  const sess = await sessao();
  const v = Mudanca.safeParse({ id: fd.get("id"), para: fd.get("para") });
  if (!v.success) voltar("aprovar", "erro", "Pedido inválido.");
  const { id, para } = v.data;
  const post = await obterPost(id);
  if (!post) voltar("aprovar", "erro", "Post não encontrado.");
  if (para === "tirar") {
    if (!podeGerirMarketing(sess)) voltar("publicados", "erro", SO_ADMIN);
    if (post.status !== "publicado") voltar("publicados", "erro", "Este post não está no ar.");
    await mudarStatusPost(id, "rascunho");
    await auditar(sess.email, "blog_post_fora_do_ar", { id, slug: post.slug, titulo: post.titulo });
    limparBlog();
    voltar("aprovar", "ok", "Post fora do ar. Ele voltou para “Para aprovar”.");
  }
  if (!podeEscreverMarketing(sess)) voltar("aprovar", "erro", SO_LEITURA);
  if (para === "descartar") {
    if (post.status !== "rascunho") voltar("aprovar", "erro", "Só rascunhos podem ser descartados. Para um post no ar, use “Tirar do ar”.");
    await mudarStatusPost(id, "descartado");
    voltar("aprovar", "ok", "Rascunho descartado. Ele fica em “Descartados” e dá para trazer de volta.");
  }
  if (post.status !== "descartado") voltar("descartados", "erro", "Este post não está nos descartados.");
  await mudarStatusPost(id, "rascunho");
  voltar("aprovar", "ok", "O post voltou para “Para aprovar”.");
}

export async function criarEmailDoPostForm(fd: FormData): Promise<void> {
  const sess = await escritor("publicados");
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) voltar("publicados", "erro", "Post inválido.");
  const post = await obterPost(id.data);
  if (!post || post.status !== "publicado") voltar("publicados", "erro", "Só posts publicados viram e-mail.");
  let campanhaId: string;
  try {
    campanhaId = (await criarCampanhaDoPost(post, sess.email)).id;
  } catch (e) {
    voltar("publicados", "erro", e instanceof Error && !faltaAtualizarBanco(e) ? e.message : mensagemDeErro(e, "Não foi possível criar o e-mail."));
  }
  revalidatePath("/marketing/emails");
  redirect(`/marketing/emails/${campanhaId}?ok=${encodeURIComponent("E-mail criado em rascunho. Revise, envie um teste e agende.")}`);
}

// ───── Fontes ─────

const NovaFonte = z.object({ nome: z.string().trim().min(2).max(80), url: z.string().trim().min(10).max(500), tema: z.string().trim().max(60).optional() });

export async function adicionarFonteForm(fd: FormData): Promise<void> {
  const sess = await admin("fontes");
  const v = NovaFonte.safeParse({ nome: fd.get("nome"), url: fd.get("url"), tema: fd.get("tema") || undefined });
  if (!v.success) voltar("fontes", "erro", "Preencha o nome e o endereço do feed (link https do RSS).");
  const r = await adicionarFonte(v.data);
  if (!r.ok) voltar("fontes", "erro", r.erro ?? "Não foi possível adicionar a fonte.");
  await auditar(sess.email, "blog_fontes", { acao: "adicionar", nome: v.data.nome, url: v.data.url });
  voltar("fontes", "ok", "Fonte adicionada.");
}

export async function fontesSugeridasForm(): Promise<void> {
  const sess = await admin("fontes");
  const n = await adicionarFontesSugeridas();
  if (n > 0) await auditar(sess.email, "blog_fontes", { acao: "sugeridas", novas: n });
  voltar("fontes", "ok", n > 0 ? `${n} fonte(s) sugerida(s) adicionada(s).` : "As fontes sugeridas já estavam na lista.");
}

export async function ligarFonteForm(fd: FormData): Promise<void> {
  const sess = await admin("fontes");
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) voltar("fontes", "erro", "Fonte inválida.");
  const ativo = fd.get("ativo") === "1";
  await ligarFonte(id.data, ativo);
  await auditar(sess.email, "blog_fontes", { acao: ativo ? "ligar" : "desligar", id: id.data });
  voltar("fontes", "ok", ativo ? "Fonte ligada." : "Fonte desligada.");
}

export async function removerFonteForm(fd: FormData): Promise<void> {
  const sess = await admin("fontes");
  const id = Id.safeParse(fd.get("id"));
  if (!id.success) voltar("fontes", "erro", "Fonte inválida.");
  await removerFonte(id.data);
  await auditar(sess.email, "blog_fontes", { acao: "remover", id: id.data });
  voltar("fontes", "ok", "Fonte removida.");
}

export async function buscarNoticiasForm(): Promise<void> {
  await admin("fontes");
  let r: Awaited<ReturnType<typeof coletarNoticias>>;
  try {
    r = await coletarNoticias();
  } catch (e) {
    voltar("fontes", "erro", mensagemDeErro(e, "Não foi possível buscar as notícias agora."));
  }
  if (r.fontes === 0) voltar("fontes", "erro", "Nenhuma fonte ligada. Adicione ou ligue uma fonte antes.");
  voltar("fontes", r.falhas === r.fontes ? "erro" : "ok", `${r.novas} notícia(s) nova(s) em ${r.fontes} fonte(s)${r.falhas ? `; ${r.falhas} fonte(s) com falha (veja abaixo)` : ""}.`);
}

// ───── Configuração ─────

const Config = z.object({ postsPorDia: z.coerce.number().int().min(0).max(5), linhaEditorial: z.string().max(2000) });

export async function salvarConfigForm(fd: FormData): Promise<void> {
  const sess = await admin("config");
  const v = Config.safeParse({ postsPorDia: fd.get("posts_por_dia"), linhaEditorial: String(fd.get("linha_editorial") ?? "") });
  if (!v.success) voltar("config", "erro", "Confira os campos: posts por dia vai de 0 a 5 e a linha editorial tem até 2.000 letras.");
  const cfg = {
    motorAtivo: fd.get("motor_ativo") === "on",
    postsPorDia: v.data.postsPorDia,
    publicarSozinho: fd.get("publicar_sozinho") === "on",
    emailAoPublicar: fd.get("email_ao_publicar") === "on",
    linhaEditorial: v.data.linhaEditorial,
  };
  await salvarConfigBlog(cfg, sess.email);
  await auditar(sess.email, "blog_config", { motorAtivo: cfg.motorAtivo, postsPorDia: cfg.postsPorDia, publicarSozinho: cfg.publicarSozinho, emailAoPublicar: cfg.emailAoPublicar });
  voltar("config", "ok", "Configuração salva.");
}

// ───── Editor ─────

export type EstadoEditor = { erro?: string; ok?: string } | null;

const Edicao = z.object({
  id: z.union([Id, z.literal("")]),
  intencao: z.enum(["salvar", "publicar", "descartar"]),
  titulo: z.string().max(400),
  resumo: z.string().max(2000),
  corpoMd: z.string().max(60_000),
});

/**
 * Salvar, publicar ou descartar pelo editor. Devolve o erro para a própria tela (o texto digitado não se perde);
 * publicar salva antes o que está no formulário.
 */
export async function salvarPostAcao(_anterior: EstadoEditor, fd: FormData): Promise<EstadoEditor> {
  const sess = await sessao();
  if (!podeEscreverMarketing(sess)) return { erro: SO_LEITURA };
  const v = Edicao.safeParse({
    id: String(fd.get("post_id") ?? ""), intencao: String(fd.get("intencao") ?? "salvar"),
    titulo: String(fd.get("titulo") ?? ""), resumo: String(fd.get("resumo") ?? ""), corpoMd: String(fd.get("corpo_md") ?? ""),
  });
  if (!v.success) return { erro: "Texto grande demais ou pedido inválido." };
  const { id, intencao } = v.data;
  const dados = { titulo: v.data.titulo, resumo: v.data.resumo, corpoMd: v.data.corpoMd };
  const gestor = podeGerirMarketing(sess);
  if (intencao === "publicar" && !gestor) return { erro: "Só administradores publicam. Salve o rascunho e peça a aprovação." };

  const atual = id ? await obterPost(id) : null;
  if (id && !atual) return { erro: "Post não encontrado." };

  if (intencao === "descartar") {
    if (!atual) redirect(BASE);
    if (atual.status !== "rascunho") return { erro: "Só rascunhos podem ser descartados. Para um post no ar, use “Tirar do ar” na lista." };
    await mudarStatusPost(atual.id, "descartado");
    voltar("aprovar", "ok", "Rascunho descartado. Ele fica em “Descartados” e dá para trazer de volta.");
  }

  if (atual && atual.status === "descartado") return { erro: "Este post está nos descartados. Use “Voltar a rascunho” na lista antes de editar." };
  // Post no ar: o que for salvo aparece na hora no blog, então só o administrador mexe.
  if (atual && atual.status === "publicado" && !gestor) return { erro: "Este post está no ar: só administradores alteram." };
  const invalido = validarPost(dados);
  if (invalido) return { erro: invalido };

  let post: Post | null;
  try {
    post = atual ? await editarPost(atual.id, dados) : await criarPost({ ...dados, origem: "manual", criadoPor: sess.email });
  } catch (e) {
    return { erro: mensagemDeErro(e, "Não foi possível salvar agora. Tente de novo.") };
  }
  if (!post) return { erro: "Post não encontrado." };
  revalidatePath(BASE);
  if (post.status === "publicado") limparBlog();

  if (intencao === "publicar") {
    const r = await publicarComRegistro(post.id, sess);
    if (!r) return { erro: "Este post não pode ser publicado." };
    voltar("publicados", "ok", r.aviso);
  }
  if (!atual) redirect(`${BASE}/${post.id}?ok=${encodeURIComponent("Rascunho criado.")}`);
  revalidatePath(`${BASE}/${post.id}`);
  return { ok: post.status === "publicado" ? "Salvo. A mudança já está no blog." : "Rascunho salvo." };
}
