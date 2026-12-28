// Método: o miolo das rotas /api/metodo/*. Recebe a sessão já lida (a rota só busca o cookie), para que os
// testes confiram as permissões sem servidor. Toda escrita confere a mesma origem.
import type { Session } from "@/lib/session";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { podeAdministrarMetodo, podeEstudarMetodo, podeVerMetodo } from "./acesso";
import { enviarProva, ErroMetodo, iniciarProva, lerGabarito, marcarConclusao, salvarProgresso, salvarRespostas, slidesDaAula, type MudancaProgresso } from "./aluno";
import { importarAula, publicarAula, simularImportacao } from "./aulas";
import { gravarPedido } from "./gravacoes";
import { conferirLinkImportacao } from "./link";

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
const msg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível.");

/** Maior arquivo aceito por requisição (a Vercel corta em 4,5 MB). */
export const LIMITE_BYTES = 4_400_000;

function mesmaOrigem(req: Request): boolean {
  const origem = req.headers.get("origin");
  if (!origem) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  try { return new URL(origem).host === host; } catch { return false; }
}

function soAdmin(sess: Session | null, req: Request): Response | null {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeAdministrarMetodo(sess)) return json({ error: "Só o administrador pode fazer isto." }, 403);
  if (!mesmaOrigem(req)) return json({ error: "origem recusada" }, 403);
  return null;
}

function erroDeBanco(e: unknown): Response {
  if (faltaAtualizarBanco(e)) return json({ error: AVISO_BANCO }, 503);
  return json({ error: msg(e) }, 400);
}

/** POST { aula, simular? }: uma aula por requisição. simular = só valida e mostra o resumo. */
export async function rotaImportar(sess: Session | null, req: Request): Promise<Response> {
  const negado = soAdmin(sess, req);
  if (negado) return negado;
  const tam = Number(req.headers.get("content-length") ?? 0);
  if (tam > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  const corpo = (await req.json().catch(() => null)) as { aula?: unknown; simular?: boolean } | null;
  if (!corpo || typeof corpo !== "object" || !corpo.aula) return json({ error: "Envie o conteúdo do arquivo da aula." }, 400);
  try {
    if (corpo.simular) {
      const r = await simularImportacao(corpo.aula);
      return r.ok ? json({ ok: true, resumo: r.resumo }) : json({ ok: false, erros: r.erros }, 422);
    }
    return json({ ok: true, aula: await importarAula(sess!.email, corpo.aula) });
  } catch (e) {
    return erroDeBanco(e);
  }
}

/** PATCH { publicada }: guarda a marca na aula (não muda quem vê: a trilha é aberta para toda a equipe). */
export async function rotaPublicar(sess: Session | null, req: Request, id: string): Promise<Response> {
  const negado = soAdmin(sess, req);
  if (negado) return negado;
  const corpo = (await req.json().catch(() => null)) as { publicada?: unknown } | null;
  if (typeof corpo?.publicada !== "boolean") return json({ error: "Informe se a aula fica liberada." }, 400);
  try {
    const a = await publicarAula(sess!.email, id, corpo.publicada);
    return a ? json({ ok: true, aula: a }) : json({ error: "Aula não encontrada." }, 404);
  } catch (e) {
    return erroDeBanco(e);
  }
}

// ─── Quem estuda: slides, progresso e prova (sempre da própria pessoa) ───────

function sessaoDeLeitura(sess: Session | null): Response | null {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeVerMetodo(sess)) return json({ error: "sem acesso" }, 403);
  return null;
}
function sessaoDeEstudo(sess: Session | null, req: Request): Response | null {
  const negado = sessaoDeLeitura(sess);
  if (negado) return negado;
  if (!podeEstudarMetodo(sess)) return json({ error: "Seu acesso é só de leitura." }, 403);
  if (!mesmaOrigem(req)) return json({ error: "origem recusada" }, 403);
  return null;
}
function erroDoAluno(e: unknown): Response {
  if (e instanceof ErroMetodo) return json({ error: e.message }, e.status);
  return erroDeBanco(e);
}

/** GET ?ids=a,b,c — o slide atual e os vizinhos (no máximo 3), com as imagens embutidas. */
export async function rotaSlides(sess: Session | null, req: Request, aulaId: string): Promise<Response> {
  const negado = sessaoDeLeitura(sess);
  if (negado) return negado;
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  try {
    const slides = await slidesDaAula(sess, aulaId, ids);
    return slides ? json({ slides }) : json({ error: "Aula não encontrada." }, 404);
  } catch (e) { return erroDoAluno(e); }
}

/** POST { slide, vistos? } | { concluir: true | false } (check-in) | { cartao, item, marcado } | { cartao, recomecar: true }. A pessoa vem da sessão; "pessoa" no corpo é ignorado. */
export async function rotaProgresso(sess: Session | null, req: Request, aulaId: string): Promise<Response> {
  const negado = sessaoDeEstudo(sess, req);
  if (negado) return negado;
  const c = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof c?.concluir === "boolean") {
    try { return json({ ok: true, progresso: await marcarConclusao(sess!, aulaId, c.concluir) }); } catch (e) { return erroDoAluno(e); }
  }
  let m: MudancaProgresso;
  if (typeof c?.slide === "string") m = { slide: c.slide, vistos: Array.isArray(c.vistos) ? c.vistos.filter((x): x is string => typeof x === "string").slice(0, 300) : [] };
  else if (typeof c?.cartao === "number" && c.recomecar === true) m = { cartao: c.cartao, recomecar: true };
  else if (typeof c?.cartao === "number" && typeof c.item === "string" && typeof c.marcado === "boolean") m = { cartao: c.cartao, item: c.item, marcado: c.marcado };
  else return json({ error: "Pedido inválido." }, 400);
  try { return json({ ok: true, progresso: await salvarProgresso(sess!, aulaId, m) }); } catch (e) { return erroDoAluno(e); }
}

/** POST na aula: { acao: "iniciar" } abre (ou devolve) o rascunho da própria pessoa. */
export async function rotaIniciarProva(sess: Session | null, req: Request, aulaId: string): Promise<Response> {
  const negado = sessaoDeEstudo(sess, req);
  if (negado) return negado;
  try { return json({ ok: true, prova: await iniciarProva(sess!, aulaId) }); } catch (e) { return erroDoAluno(e); }
}

/** POST na prova: { acao: "salvar", respostas } | { acao: "enviar", respostas? }. Só a dona da prova. */
export async function rotaProva(sess: Session | null, req: Request, provaId: string): Promise<Response> {
  const negado = sessaoDeEstudo(sess, req);
  if (negado) return negado;
  const c = (await req.json().catch(() => null)) as { acao?: unknown; respostas?: unknown } | null;
  try {
    if (c?.acao === "salvar") return json({ ok: true, prova: await salvarRespostas(sess!, provaId, c.respostas) });
    if (c?.acao === "enviar") return json({ ok: true, prova: await enviarProva(sess!, provaId, c.respostas) });
    return json({ error: "Pedido inválido." }, 400);
  } catch (e) { return erroDoAluno(e); }
}

/** GET do gabarito: só administrador. */
export async function rotaGabarito(sess: Session | null, _req: Request, aulaId: string): Promise<Response> {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeAdministrarMetodo(sess)) return json({ error: "Só o administrador vê o gabarito." }, 403);
  try {
    const g = await lerGabarito(sess, aulaId);
    return g === null ? json({ error: "Aula não encontrada." }, 404) : json({ gabarito_md: g });
  } catch (e) { return erroDeBanco(e); }
}

/** POST do arquivo da aula (o JSON cru, como está no arquivo) com "Authorization: Bearer <link do conector>".
 *  ?simular=1 só valida. ?gravacao=1 guarda uma reunião gravada: { id?, titulo, dia, video, anotacoes }. Sem cookie: quem autoriza é o link (30 min) + o cadastro de administrador ativo, conferido agora. */
export async function rotaImportarPorLink(req: Request, quem: (email: string) => Promise<Session | null>): Promise<Response> {
  const bearer = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  const email = conferirLinkImportacao(bearer);
  if (!email) return json({ error: "Link de importação inválido ou vencido. Peça um novo ao conector." }, 401);
  const sess = await quem(email).catch(() => null);
  if (!sess || !podeAdministrarMetodo(sess)) return json({ error: "Só o administrador pode importar aulas." }, 403);
  const tam = Number(req.headers.get("content-length") ?? 0);
  if (tam > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  const texto = await req.text().catch(() => "");
  if (texto.length > LIMITE_BYTES) return json({ error: "Arquivo grande demais para uma requisição (máximo 4,4 MB)." }, 413);
  let aula: unknown;
  try { aula = JSON.parse(texto); } catch { return json({ error: "O arquivo não é um JSON válido." }, 400); }
  try {
    if (new URL(req.url).searchParams.get("gravacao") === "1") return await gravarPedido(sess.email, aula as Record<string, unknown> | null);
    if (new URL(req.url).searchParams.get("simular") === "1") {
      const r = await simularImportacao(aula);
      return r.ok ? json({ ok: true, resumo: r.resumo }) : json({ ok: false, erros: r.erros }, 422);
    }
    return json({ ok: true, aula: await importarAula(sess.email, aula) });
  } catch (e) {
    return erroDeBanco(e);
  }
}
