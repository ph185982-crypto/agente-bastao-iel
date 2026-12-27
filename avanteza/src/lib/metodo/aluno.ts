// Método: o lado de quem estuda. Aula (sem gabarito e, para quem não é administrador, sem as notas restritas), slides
// com as imagens embutidas (data:, porque dentro do iframe isolado o cookie não acompanha), progresso e provas.
// Regra de ouro: a pessoa vem SEMPRE da sessão (sess.email), nunca do corpo da requisição; toda leitura e gravação de
// progresso e prova filtra por ela. Revisor só lê. Metodologia (27/12/2026): toda aula importada abre para toda a equipe
// (a coluna `publicada` não limita mais) e o check-in fica em metodo_progresso.concluida_em.
import { rawQuery } from "@/lib/db/client";
import { notificar } from "@/lib/notificacoes";
import type { Session } from "@/lib/session";
import { podeAdministrarMetodo, podeEstudarMetodo, podeVerMetodo } from "./acesso";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ID_SLIDE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;

export class ErroMetodo extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface Prova { tempo_min: number; instrucao: string; caso: string; tarefas: string[]; pontos_por_tarefa: number; minimo: number; regra: string }
export interface SlideResumo { id: string; titulo: string }
export interface SlideCompleto { id: string; titulo: string; html: string; notas: string | null; restrita: boolean }
export interface AulaVista {
  id: string; numero: number; slug: string; titulo: string; plataforma: string; objetivo: string; conferido_em: string | null;
  versao_conteudo: number; publicada: boolean; css: string;
  secoes: { titulo: string; primeiro_slide: string }[];
  slides: SlideResumo[];
  cartoes_introducao: string;
  cartoes: { titulo: string; corpo_md: string }[];
  prova: Prova;
}

/** A aula que a sessão pode abrir (por id ou endereço), sem gabarito e sem o HTML dos slides. Null = não existe ou não pode. */
export async function aulaVisivel(sess: Session | null, chave: { id?: string; slug?: string }): Promise<AulaVista | null> {
  if (!podeVerMetodo(sess)) return null;
  const porId = chave.id !== undefined;
  const valor = porId ? chave.id! : chave.slug!;
  if (porId ? !UUID.test(valor) : !SLUG.test(valor ?? "")) return null;
  const [a] = await rawQuery<AulaVista & { slides: SlideResumo[] }>(
    `select id, numero, slug, titulo, plataforma, objetivo, conferido_em, versao_conteudo, publicada, css, secoes,
            (select coalesce(jsonb_agg(jsonb_build_object('id', s->>'id', 'titulo', coalesce(s->>'titulo', ''))), '[]'::jsonb) from jsonb_array_elements(slides) s) as slides,
            cartoes_introducao, cartoes, prova
       from avanteza.metodo_aulas where ${porId ? "id = $1::uuid" : "slug = $1"}`,
    [valor],
  );
  if (!a) return null;
  return { ...a, css: await comImagens(a.id, a.css) };
}

/** Troca {{img:nome}} pelas imagens da aula em data: (só as que aparecem no texto). */
async function comImagens(aulaId: string, texto: string): Promise<string> {
  const nomes = [...new Set([...texto.matchAll(/\{\{img:([a-z0-9][a-z0-9_-]*)\}\}/gi)].map((m) => m[1]))];
  if (!nomes.length) return texto;
  const imgs = await rawQuery<{ nome: string; tipo: string; base64: string }>(
    "select nome, tipo, base64 from avanteza.metodo_imagens where aula_id = $1 and nome = any($2::text[])", [aulaId, nomes]);
  const mapa = new Map(imgs.map((i) => [i.nome, `data:${i.tipo};base64,${i.base64}`]));
  return texto.replace(/\{\{img:([a-z0-9][a-z0-9_-]*)\}\}/gi, (t, n) => mapa.get(n) ?? "");
}

/** Os slides pedidos (no máximo 3: o atual e os vizinhos), com as imagens embutidas. Notas restritas só para administrador. */
export async function slidesDaAula(sess: Session | null, aulaId: string, ids: string[]): Promise<SlideCompleto[] | null> {
  const aula = await aulaVisivel(sess, { id: aulaId });
  if (!aula) return null;
  const pedidos = [...new Set(ids.filter((x) => ID_SLIDE.test(x)))].slice(0, 3);
  if (!pedidos.length) return [];
  const admin = podeAdministrarMetodo(sess);
  const linhas = await rawQuery<{ id: string; titulo: string; html: string; notas: string; restrita: boolean }>(
    `select s->>'id' as id, coalesce(s->>'titulo', '') as titulo, s->>'html' as html, coalesce(s->>'notas', '') as notas,
            coalesce((s->>'notas_restritas')::boolean, false) as restrita
       from avanteza.metodo_aulas a, jsonb_array_elements(a.slides) s where a.id = $1 and s->>'id' = any($2::text[])`,
    [aulaId, pedidos],
  );
  const out: SlideCompleto[] = [];
  for (const id of pedidos) {
    const l = linhas.find((x) => x.id === id);
    if (!l) continue;
    const podeNota = admin || !l.restrita;
    out.push({ id: l.id, titulo: l.titulo, html: await comImagens(aulaId, l.html), notas: podeNota && l.notas ? l.notas : null, restrita: admin ? l.restrita : false });
  }
  return out;
}

// ─── Progresso ───────────────────────────────────────────────────────────────

export interface Progresso { ultimo_slide: string | null; slides_vistos: string[]; itens_marcados: Record<string, string[]>; atualizado_em: string | null; concluida_em: string | null }
const VAZIO: Progresso = { ultimo_slide: null, slides_vistos: [], itens_marcados: {}, atualizado_em: null, concluida_em: null };
const COLS_PROGRESSO = "ultimo_slide, slides_vistos, itens_marcados, atualizado_em, concluida_em";

export async function lerProgresso(sess: Session, aulaId: string): Promise<Progresso> {
  if (!UUID.test(aulaId)) return VAZIO;
  const [p] = await rawQuery<Progresso>(`select ${COLS_PROGRESSO} from avanteza.metodo_progresso where pessoa = $1 and aula_id = $2`, [sess.email, aulaId]);
  return p ?? VAZIO;
}

export type MudancaProgresso =
  | { slide: string; vistos?: string[] }
  | { cartao: number; item: string; marcado: boolean }
  | { cartao: number; recomecar: true };

/** Grava o progresso DA PRÓPRIA pessoa (sess.email). Revisor não grava. */
export async function salvarProgresso(sess: Session, aulaId: string, m: MudancaProgresso): Promise<Progresso> {
  if (!podeEstudarMetodo(sess)) throw new ErroMetodo("Seu acesso é só de leitura.", 403);
  const aula = await aulaVisivel(sess, { id: aulaId });
  if (!aula) throw new ErroMetodo("Aula não encontrada.", 404);
  if ("slide" in m) {
    const existe = new Set(aula.slides.map((s) => s.id));
    if (!existe.has(m.slide)) throw new ErroMetodo("Slide não encontrado.", 404);
    // Junta os vistos no próprio banco: dois pedidos ao mesmo tempo (duas abas) não apagam o que o outro gravou.
    const vistos = [...new Set([...(m.vistos ?? []).filter((x) => existe.has(x)), m.slide])];
    const [r] = await rawQuery<Progresso>(
      `insert into avanteza.metodo_progresso as p (pessoa, aula_id, ultimo_slide, slides_vistos) values ($1, $2, $3, $4)
       on conflict (pessoa, aula_id) do update set ultimo_slide = excluded.ultimo_slide,
         slides_vistos = p.slides_vistos || array(select x from unnest(excluded.slides_vistos) x where x <> all(p.slides_vistos)), atualizado_em = now()
       returning ${COLS_PROGRESSO}`,
      [sess.email, aulaId, m.slide, vistos],
    );
    return r;
  }
  const atual = await lerProgresso(sess, aulaId);
  const novo: Progresso = { ...atual, slides_vistos: [...atual.slides_vistos], itens_marcados: { ...atual.itens_marcados } };
  if (!Number.isInteger(m.cartao) || m.cartao < 0 || m.cartao >= aula.cartoes.length) throw new ErroMetodo("Cartão não encontrado.", 404);
  const chave = String(m.cartao);
  if ("recomecar" in m) delete novo.itens_marcados[chave];
  else {
    if (!/^[0-9]{1,3}$/.test(m.item)) throw new ErroMetodo("Item inválido.");
    const lista = new Set(novo.itens_marcados[chave] ?? []);
    if (m.marcado) lista.add(m.item); else lista.delete(m.item);
    novo.itens_marcados[chave] = [...lista].sort((a, b) => Number(a) - Number(b));
  }
  const [r] = await rawQuery<Progresso>(
    `insert into avanteza.metodo_progresso (pessoa, aula_id, ultimo_slide, slides_vistos, itens_marcados) values ($1,$2,$3,$4,$5::jsonb)
     on conflict (pessoa, aula_id) do update set ultimo_slide = excluded.ultimo_slide, slides_vistos = excluded.slides_vistos,
       itens_marcados = excluded.itens_marcados, atualizado_em = now()
     returning ${COLS_PROGRESSO}`,
    [sess.email, aulaId, novo.ultimo_slide, novo.slides_vistos, JSON.stringify(novo.itens_marcados)],
  );
  return r;
}

/** Check-in da aula, DA PRÓPRIA pessoa. Concluir pede ter chegado ao último slide; concluir de novo mantém a data.
 *  `concluir = false` desfaz (os slides vistos ficam). */
export async function marcarConclusao(sess: Session, aulaId: string, concluir: boolean): Promise<Progresso> {
  if (!podeEstudarMetodo(sess)) throw new ErroMetodo("Seu acesso é só de leitura.", 403);
  if (!UUID.test(aulaId)) throw new ErroMetodo("Aula não encontrada.", 404);
  const [a] = await rawQuery<{ ultimo: string }>("select slides->-1->>'id' as ultimo from avanteza.metodo_aulas where id = $1", [aulaId]);
  if (!a) throw new ErroMetodo("Aula não encontrada.", 404);
  const [r] = concluir
    ? await rawQuery<Progresso>(
      `update avanteza.metodo_progresso set concluida_em = coalesce(concluida_em, now()), atualizado_em = now()
        where pessoa = $1 and aula_id = $2 and $3 = any(slides_vistos) returning ${COLS_PROGRESSO}`, [sess.email, aulaId, a.ultimo])
    : await rawQuery<Progresso>(`update avanteza.metodo_progresso set concluida_em = null where pessoa = $1 and aula_id = $2 returning ${COLS_PROGRESSO}`, [sess.email, aulaId]);
  if (r) return r;
  if (concluir) throw new ErroMetodo("Veja até o último slide para concluir a aula.", 409);
  return VAZIO;
}

// ─── Prova ───────────────────────────────────────────────────────────────────

export type Situacao = "rascunho" | "enviada" | "aprovada" | "refazer";
export interface Resposta { texto: string; link: string }
export interface Tentativa {
  id: string; tentativa: number; versao_conteudo: number; caso: string; tarefas: string[]; respostas: Resposta[];
  situacao: Situacao; notas: number[] | null; total: number | null; reprovacao_direta: boolean; comentario: string | null;
  corrigida_em: string | null; iniciada_em: string; enviada_em: string | null;
}
const COLS_PROVA = `id, tentativa, versao_conteudo, caso, tarefas, respostas, situacao, notas, total, reprovacao_direta, comentario,
  corrigida_em, iniciada_em, enviada_em`;

/** As tentativas DA PRÓPRIA pessoa nesta aula (a mais recente primeiro). */
export async function minhasProvas(sess: Session, aulaId: string): Promise<Tentativa[]> {
  if (!UUID.test(aulaId)) return [];
  return rawQuery<Tentativa>(`select ${COLS_PROVA} from avanteza.metodo_provas where pessoa = $1 and aula_id = $2 order by tentativa desc`, [sess.email, aulaId]);
}

/** "Começar": devolve o rascunho aberto ou abre a próxima tentativa (copiando o caso e as tarefas da versão atual). */
export async function iniciarProva(sess: Session, aulaId: string): Promise<Tentativa> {
  if (!podeEstudarMetodo(sess)) throw new ErroMetodo("Seu acesso é só de leitura.", 403);
  const aula = await aulaVisivel(sess, { id: aulaId });
  if (!aula) throw new ErroMetodo("Aula não encontrada.", 404);
  const [ultima] = await minhasProvas(sess, aulaId);
  if (ultima?.situacao === "rascunho") return ultima;
  if (ultima?.situacao === "enviada") throw new ErroMetodo("Sua prova já foi enviada e está esperando a correção.", 409);
  if (ultima?.situacao === "aprovada") throw new ErroMetodo("Você já passou na prova desta aula.", 409);
  const respostas = aula.prova.tarefas.map(() => ({ texto: "", link: "" }));
  const [t] = await rawQuery<Tentativa>(
    `insert into avanteza.metodo_provas (pessoa, aula_id, tentativa, versao_conteudo, caso, tarefas, respostas)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb) on conflict (pessoa, aula_id, tentativa) do nothing returning ${COLS_PROVA}`,
    [sess.email, aulaId, (ultima?.tentativa ?? 0) + 1, aula.versao_conteudo, aula.prova.caso, JSON.stringify(aula.prova.tarefas), JSON.stringify(respostas)],
  );
  if (!t) throw new ErroMetodo("Tente de novo.", 409);
  return t;
}

function respostasValidas(entrada: unknown, quantas: number): Resposta[] {
  if (!Array.isArray(entrada) || entrada.length !== quantas) throw new ErroMetodo("Respostas inválidas.");
  return entrada.map((r) => {
    const texto = typeof r?.texto === "string" ? r.texto.slice(0, 20_000) : "";
    const link = typeof r?.link === "string" ? r.link.trim().slice(0, 1000) : "";
    if (link && !/^https:\/\/[^\s]+$/i.test(link)) throw new ErroMetodo("O link do print precisa começar com https://");
    return { texto, link };
  });
}

/** Salva o rascunho DA PRÓPRIA pessoa. Prova enviada não se edita. */
export async function salvarRespostas(sess: Session, provaId: string, respostas: unknown): Promise<Tentativa> {
  if (!podeEstudarMetodo(sess)) throw new ErroMetodo("Seu acesso é só de leitura.", 403);
  if (!UUID.test(provaId)) throw new ErroMetodo("Prova não encontrada.", 404);
  const [p] = await rawQuery<{ situacao: Situacao; n: number }>(
    "select situacao, jsonb_array_length(tarefas)::int as n from avanteza.metodo_provas where id = $1 and pessoa = $2", [provaId, sess.email]);
  if (!p) throw new ErroMetodo("Prova não encontrada.", 404);
  if (p.situacao !== "rascunho") throw new ErroMetodo("Esta prova já foi enviada e não pode mais ser editada.", 409);
  const [t] = await rawQuery<Tentativa>(
    `update avanteza.metodo_provas set respostas = $3::jsonb, atualizada_em = now() where id = $1 and pessoa = $2 and situacao = 'rascunho' returning ${COLS_PROVA}`,
    [provaId, sess.email, JSON.stringify(respostasValidas(respostas, p.n))],
  );
  if (!t) throw new ErroMetodo("Esta prova já foi enviada e não pode mais ser editada.", 409);
  return t;
}

/** Envia (com as respostas finais, se vierem) e avisa o administrador. Depois de enviada, não edita. */
export async function enviarProva(sess: Session, provaId: string, respostas?: unknown): Promise<Tentativa> {
  if (respostas !== undefined) await salvarRespostas(sess, provaId, respostas);
  if (!podeEstudarMetodo(sess)) throw new ErroMetodo("Seu acesso é só de leitura.", 403);
  if (!UUID.test(provaId)) throw new ErroMetodo("Prova não encontrada.", 404);
  const [t] = await rawQuery<Tentativa & { aula_id: string }>(
    `update avanteza.metodo_provas set situacao = 'enviada', enviada_em = now(), atualizada_em = now()
      where id = $1 and pessoa = $2 and situacao = 'rascunho' returning ${COLS_PROVA}, aula_id`,
    [provaId, sess.email],
  );
  if (!t) throw new ErroMetodo("Prova não encontrada ou já enviada.", 409);
  const [a] = await rawQuery<{ numero: number; titulo: string; slug: string }>("select numero, titulo, slug from avanteza.metodo_aulas where id = $1", [t.aula_id]);
  await notificar({
    tipo: "metodo_prova_enviada", para: "admin", dedupKey: `metodo-prova-${t.id}`,
    titulo: `Prova para corrigir: aula ${a?.numero ?? ""}`.trim(),
    corpo: `${sess.name || sess.email} enviou a prova da aula “${a?.titulo ?? ""}” (tentativa ${t.tentativa}).`,
    link: a ? `/operacoes/metodo/${a.slug}?parte=prova` : "/operacoes/metodo",
  }).catch(() => null);
  const { aula_id: _omit, ...out } = t;
  return out;
}

/** Gabarito: só administrador. Para qualquer outro papel devolve null (a rota responde 403). */
export async function lerGabarito(sess: Session | null, aulaId: string): Promise<string | null> {
  if (!podeAdministrarMetodo(sess) || !UUID.test(aulaId)) return null;
  const [g] = await rawQuery<{ gabarito_md: string }>("select gabarito_md from avanteza.metodo_gabaritos where aula_id = $1", [aulaId]);
  return g?.gabarito_md ?? "";
}
