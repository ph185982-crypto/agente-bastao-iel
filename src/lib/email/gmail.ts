// E-mail: operações da caixa pela Gmail API. A caixa é sempre a de quem está logado ("me" com o token dessa pessoa);
// nenhuma função aceita outra caixa. O cliente HTTP é injetável: nos testes nada chega ao Gmail.
import {
  MAX_ANEXOS_BYTES, assuntoDaResposta, dataLonga, lerPessoas, mostrarPessoa,
  type Acao, type Anexo, type Caixa, type Conversa, type Mensagem, type Pessoa, type ResumoConversa,
} from "./base";
import { ErroEmail, auditar, esquecerToken, tokenDoGmail } from "./conexao";
import { decodificar, htmlParaTexto, limparHtml } from "./html";
import { montarMensagem, type AnexoSaida } from "./mime";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const ENVIO = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart";

export interface ClienteGmail {
  get<T>(caminho: string): Promise<T>;
  post<T>(caminho: string, corpo?: unknown): Promise<T>;
  enviar(mime: Buffer, threadId?: string): Promise<{ id?: string; threadId?: string }>;
}

export function erroDoGoogle(status: number, corpo: unknown): ErroEmail {
  const e = (corpo as { error?: { status?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } } | null)?.error;
  const motivos = [e?.status, ...(e?.errors ?? []).map((x) => x.reason), ...(e?.details ?? []).map((x) => x.reason)].filter(Boolean).join(" ");
  if (status === 401) return new ErroEmail("google", "O Google pediu nova autorização. Tente de novo.");
  if (/accessNotConfigured|SERVICE_DISABLED/.test(motivos)) return new ErroEmail("api_desligada", "A Gmail API está desligada no projeto do Google. O administrador precisa ligar.");
  if (/domainPolicy|admin_policy|ACCESS_BLOCKED/i.test(motivos)) return new ErroEmail("bloqueado", "O administrador do Google Workspace bloqueou este acesso.");
  if (/insufficientPermissions|SCOPE_INSUFFICIENT/i.test(motivos)) return new ErroEmail("sem_permissao", "Falta a permissão do Gmail. Conecte de novo e marque a permissão.");
  if (status === 429 || /rateLimitExceeded|quotaExceeded|dailyLimitExceeded|RESOURCE_EXHAUSTED/i.test(motivos)) return new ErroEmail("limite", "O Gmail pediu uma pausa. Tente de novo em um minuto.");
  if (/failedPrecondition|FAILED_PRECONDITION/.test(motivos)) return new ErroEmail("bloqueado", "Esta conta do Google não tem Gmail ativo.");
  if (status === 403) return new ErroEmail("sem_permissao", "O Google negou o acesso ao Gmail. Conecte de novo.");
  if (status === 404) return new ErroEmail("nao_achou", "Essa conversa não existe mais no Gmail.");
  if (status === 400) return new ErroEmail("invalido", "O Gmail recusou o pedido. Confira os destinatários e a busca.");
  return new ErroEmail("google", "O Gmail não respondeu. Tente de novo em instantes.");
}

export function clienteGmail(userEmail: string): ClienteGmail {
  async function chamar<T>(url: string, init: RequestInit, repetir: boolean): Promise<T> {
    const token = await tokenDoGmail(userEmail);
    const res = await fetch(url, { ...init, cache: "no-store", headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } })
      .catch(() => { throw new ErroEmail("google", "O Gmail não respondeu. Tente de novo em instantes."); });
    if (res.status === 204) return {} as T;
    const j = await res.json().catch(() => null);
    if (res.ok) return (j ?? {}) as T;
    if (res.status === 401) { esquecerToken(userEmail); if (repetir) return chamar<T>(url, init, false); }
    throw erroDoGoogle(res.status, j);
  }
  return {
    get: (c) => chamar(`${API}${c}`, { method: "GET" }, true),
    post: (c, corpo) => chamar(`${API}${c}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo ?? {}) }, true),
    async enviar(mime, threadId) {
      const b = `avz_${crypto.randomUUID().replace(/-/g, "")}`;
      const corpo = Buffer.concat([
        Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(threadId ? { threadId } : {})}\r\n--${b}\r\nContent-Type: message/rfc822\r\n\r\n`),
        mime, Buffer.from(`\r\n--${b}--\r\n`),
      ]);
      // Nunca repete sozinho: melhor avisar do que mandar duas vezes.
      try { return await chamar(ENVIO, { method: "POST", headers: { "content-type": `multipart/related; boundary=${b}` }, body: new Uint8Array(corpo) }, false); }
      catch (e) {
        if (e instanceof ErroEmail && e.tipo === "google") throw new ErroEmail("envio_incerto", "Não deu para confirmar o envio. Veja em Enviados antes de mandar de novo.");
        throw e;
      }
    },
  };
}

// ─── Leitura da resposta do Gmail ───────────────────────────────────────────────────────────────────────────────────
interface Parte { partId?: string; mimeType?: string; filename?: string; headers?: { name: string; value: string }[]; body?: { size?: number; data?: string; attachmentId?: string }; parts?: Parte[] }
interface MsgGmail { id: string; threadId?: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: Parte }
interface ThreadGmail { id: string; messages?: MsgGmail[] }

export const idValido = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{6,32}$/i.test(v);
const exigirId = (v: unknown) => { if (!idValido(v)) throw new ErroEmail("invalido", "Conversa inválida."); return v; };
const cab = (p: Parte | undefined, nome: string) => p?.headers?.find((h) => h.name.toLowerCase() === nome)?.value ?? "";
const tem = (m: MsgGmail, l: string) => m.labelIds?.includes(l) ?? false;
const SEM_ASSUNTO = "(sem assunto)";
const pessoa = (v: string): Pessoa => lerPessoas(v)[0] ?? { nome: "", email: "" };

function texto(bytes: Buffer, p: Parte): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { /* não é UTF-8: usa o que a parte declara */ }
  const c = /charset\s*=\s*"?([\w.:-]+)/i.exec(cab(p, "content-type"))?.[1] ?? "windows-1252";
  try { return new TextDecoder(c).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** Até `n` pedidos ao mesmo tempo: o Gmail limita os simultâneos por pessoa. */
async function emLotes<T, R>(l: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const r: R[] = new Array(l.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, l.length) }, async () => { while (i < l.length) { const k = i++; r[k] = await f(l[k]); } }));
  return r;
}

const FILTRO: Record<Caixa, { marca?: string; q?: string }> = {
  entrada: { marca: "INBOX" }, enviados: { marca: "SENT" }, lixeira: { marca: "TRASH" },
  arquivados: { q: "-in:inbox -in:sent -in:drafts -in:chats" }, todos: { q: "-in:chats" },
};

export async function listarConversas(eu: string, o: { caixa: Caixa; busca?: string; pagina?: string }, g: ClienteGmail = clienteGmail(eu)): Promise<{ conversas: ResumoConversa[]; proxima: string | null; naoLidas: number | null }> {
  const f = FILTRO[o.caixa];
  const p = new URLSearchParams({ maxResults: "25" });
  if (f.marca) p.set("labelIds", f.marca);
  const busca = (o.busca ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 300);
  const q = [f.q, busca && f.q ? `(${busca})` : busca].filter(Boolean).join(" ");
  if (q) p.set("q", q);
  if (o.caixa === "lixeira") p.set("includeSpamTrash", "true");
  if (o.pagina) { if (!/^[\w-]{1,200}$/.test(o.pagina)) throw new ErroEmail("invalido", "Página inválida."); p.set("pageToken", o.pagina); }
  const [lista, entrada] = await Promise.all([
    g.get<{ threads?: { id: string; snippet?: string }[]; nextPageToken?: string }>(`/threads?${p}`),
    o.caixa === "entrada" && !o.pagina ? g.get<{ threadsUnread?: number }>("/labels/INBOX") : null,
  ]);
  const meta = "format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject";
  const threads = await emLotes(lista.threads ?? [], 6, (t) => g.get<ThreadGmail>(`/threads/${exigirId(t.id)}?${meta}`).catch((e) => { if (e instanceof ErroEmail && e.tipo === "nao_achou") return null; throw e; }));
  const conversas = threads.flatMap((t): ResumoConversa[] => {
    const todas = t?.messages ?? [];
    // Uma resposta nova traz a conversa de volta para a Entrada: aí ela não está mais arquivada.
    if (!t || !todas.length || (o.caixa === "arquivados" && todas.some((m) => tem(m, "INBOX")))) return [];
    const ms = o.caixa === "lixeira" ? todas : todas.filter((m) => !tem(m, "TRASH"));
    if (!ms.length) return [];
    const ult = ms[ms.length - 1];
    const meu = eu.toLowerCase();
    const envio = [...ms].reverse().find((m) => tem(m, "SENT"));
    const nomes = o.caixa === "enviados" && envio
      ? `Para: ${lerPessoas(cab(envio.payload, "to")).map(mostrarPessoa).join(", ")}`
      : [...new Set(ms.map((m) => pessoa(cab(m.payload, "from"))).map((x) => (x.email === meu ? "eu" : mostrarPessoa(x))))].join(", ");
    return [{
      id: t.id, assunto: cab(ms[0].payload, "subject").trim() || SEM_ASSUNTO, quem: nomes, trecho: decodificar(ult.snippet ?? ""),
      data: Number((o.caixa === "enviados" && envio ? envio : ult).internalDate ?? 0), naoLida: ms.some((m) => tem(m, "UNREAD")), mensagens: ms.length,
    }];
  });
  return { conversas, proxima: lista.nextPageToken ?? null, naoLidas: entrada ? entrada.threadsUnread ?? 0 : null };
}

const LIMITE_HTML = 1_200_000, LIMITE_IMAGEM = 1_500_000, LIMITE_RESPOSTA = 3_300_000; // a resposta da Vercel para em 4,5 MB
const todasAsPartes = (p: Parte | undefined): Parte[] => (p ? [p, ...(p.parts ?? []).flatMap(todasAsPartes)] : []);
const ehAnexo = (p: Parte) => Boolean(p.filename) || /^attachment/i.test(cab(p, "content-disposition"));

async function bytesDaParte(g: ClienteGmail, msgId: string, p: Parte): Promise<Buffer> {
  if (p.body?.data) return Buffer.from(p.body.data, "base64url");
  if (!p.body?.attachmentId) return Buffer.alloc(0);
  const a = await g.get<{ data?: string }>(`/messages/${msgId}/attachments/${encodeURIComponent(p.body.attachmentId)}`);
  return Buffer.from(a.data ?? "", "base64url");
}

async function lerMensagem(g: ClienteGmail, m: MsgGmail, saldo: { resta: number }): Promise<Mensagem> {
  const partes = todasAsPartes(m.payload);
  const corpos = partes.filter((p) => !ehAnexo(p));
  const pHtml = corpos.find((p) => p.mimeType === "text/html"), pTexto = corpos.find((p) => p.mimeType === "text/plain");
  let html: string | null = null, plano = "", imagens = false, grande = false;
  const usadas = new Set<Parte>();
  if (pHtml && (pHtml.body?.size ?? 0) <= Math.min(LIMITE_HTML, saldo.resta)) {
    const bruto = texto(await bytesDaParte(g, m.id, pHtml), pHtml);
    const cid = new Map<string, string>();
    for (const p of partes) {
      const id = cab(p, "content-id").trim().replace(/^<|>$/g, "");
      const n = p.body?.size ?? 0;
      if (!id || !/^image\/(png|jpe?g|gif|webp)$/i.test(p.mimeType ?? "") || !bruto.includes(id) || n > LIMITE_IMAGEM || n * 1.4 > saldo.resta) continue;
      cid.set(id, `data:${p.mimeType!.toLowerCase()};base64,${(await bytesDaParte(g, m.id, p)).toString("base64")}`);
      usadas.add(p); saldo.resta -= n * 1.4;
    }
    const l = limparHtml(bruto, cid);
    html = l.html; imagens = l.imagens; saldo.resta -= pHtml.body?.size ?? 0;
  }
  if (html === null && pTexto) {
    const t = (pTexto.body?.size ?? 0) <= LIMITE_HTML ? texto(await bytesDaParte(g, m.id, pTexto), pTexto) : "";
    plano = t.slice(0, Math.max(0, Math.min(400_000, saldo.resta)));
    grande = plano.length < t.length || (pTexto.body?.size ?? 0) > LIMITE_HTML; saldo.resta -= plano.length;
  } else if (html === null && pHtml) grande = true;
  const anexos = partes.filter((p) => ehAnexo(p) && !usadas.has(p) && (p.body?.size ?? 0) > 0)
    .map((p): Anexo => ({ parte: p.partId ?? "", nome: p.filename || "anexo", tamanho: p.body?.size ?? 0 }));
  return {
    id: m.id, de: pessoa(cab(m.payload, "from")), para: lerPessoas(cab(m.payload, "to")), cc: lerPessoas(cab(m.payload, "cc")), responderPara: lerPessoas(cab(m.payload, "reply-to")),
    data: Number(m.internalDate ?? 0), trecho: decodificar(m.snippet ?? ""), enviada: tem(m, "SENT"), rascunho: tem(m, "DRAFT"), html, texto: plano, imagens, grande, anexos,
  };
}

export async function abrirConversa(eu: string, id: string, g: ClienteGmail = clienteGmail(eu)): Promise<Conversa> {
  const t = await g.get<ThreadGmail>(`/threads/${exigirId(id)}?format=full`);
  const todas = t.messages ?? [];
  const vivas = todas.filter((m) => !tem(m, "TRASH"));
  const ms = vivas.length ? vivas : todas;
  if (!ms.length) throw new ErroEmail("nao_achou", "Essa conversa não existe mais no Gmail.");
  const saldo = { resta: LIMITE_RESPOSTA };
  const mensagens: Mensagem[] = [];
  for (const m of [...ms].reverse()) mensagens.unshift(await lerMensagem(g, m, saldo)); // da mais nova para a mais antiga: o limite sobra para o que interessa
  return { id: t.id, assunto: cab(ms[0].payload, "subject").trim() || SEM_ASSUNTO, naoLida: ms.some((m) => tem(m, "UNREAD")), naEntrada: ms.some((m) => tem(m, "INBOX")), naLixeira: !vivas.length, mensagens };
}

export async function agirNaConversa(eu: string, id: string, acao: Acao, g: ClienteGmail = clienteGmail(eu)): Promise<void> {
  const t = `/threads/${exigirId(id)}`;
  if (acao === "lixeira") await g.post(`${t}/trash`);
  else if (acao === "restaurar") await g.post(`${t}/untrash`);
  else await g.post(`${t}/modify`, {
    arquivar: { removeLabelIds: ["INBOX"] }, desarquivar: { addLabelIds: ["INBOX"] },
    lida: { removeLabelIds: ["UNREAD"] }, nao_lida: { addLabelIds: ["UNREAD"] },
  }[acao]);
}

export async function baixarAnexo(eu: string, msgId: string, parte: string, g: ClienteGmail = clienteGmail(eu)): Promise<{ nome: string; bytes: Buffer }> {
  exigirId(msgId);
  if (!/^(\d{1,3}(\.\d{1,3}){0,20})?$/.test(parte)) throw new ErroEmail("invalido", "Anexo inválido.");
  const m = await g.get<MsgGmail>(`/messages/${msgId}?format=full`);
  const p = todasAsPartes(m.payload).find((x) => (x.partId ?? "") === parte && ehAnexo(x));
  if (!p) throw new ErroEmail("nao_achou", "Esse anexo não existe mais no Gmail.");
  return { nome: p.filename || "anexo", bytes: await bytesDaParte(g, msgId, p) };
}

export interface Envio { para: Pessoa[]; cc: Pessoa[]; cco: Pessoa[]; assunto: string; texto: string; responder: string | null; anexos: AnexoSaida[] }

export async function enviarEmail(eu: string, e: Envio, g: ClienteGmail = clienteGmail(eu)): Promise<{ id: string | null; conversa: string | null }> {
  if (e.anexos.reduce((s, a) => s + a.bytes.length, 0) > MAX_ANEXOS_BYTES) throw new ErroEmail("invalido", "Os anexos passam de 4 MB.");
  let threadId: string | undefined, assunto = e.assunto, emResposta = "", referencias = "", citacao: { cabecalho: string; texto: string } | undefined;
  if (e.responder) {
    const o = await g.get<MsgGmail>(`/messages/${exigirId(e.responder)}?format=full`);
    const lida = await lerMensagem(g, { ...o, payload: o.payload }, { resta: LIMITE_RESPOSTA });
    threadId = o.threadId; emResposta = cab(o.payload, "message-id"); referencias = cab(o.payload, "references");
    assunto ||= assuntoDaResposta(cab(o.payload, "subject"));
    citacao = { cabecalho: `Em ${dataLonga(lida.data)}, ${mostrarPessoa(lida.de)} escreveu:`, texto: (lida.html !== null ? htmlParaTexto(lida.html) : lida.texto).slice(0, 100_000) };
  }
  // Nome que aparece para quem recebe: o que a pessoa já usa no Gmail.
  const contas = await g.get<{ sendAs?: { sendAsEmail?: string; displayName?: string }[] }>("/settings/sendAs").catch(() => ({ sendAs: [] }));
  const nome = contas.sendAs?.find((s) => s.sendAsEmail?.toLowerCase() === eu.toLowerCase())?.displayName ?? "";
  const mime = montarMensagem({ de: { nome, email: eu.toLowerCase() }, para: e.para, cc: e.cc, cco: e.cco, assunto, texto: e.texto, citacao, emResposta, referencias, anexos: e.anexos });
  const r = await g.enviar(mime, threadId);
  // Auditoria sem conteúdo: nem destinatário, nem assunto.
  await auditar(eu, "email_enviado", { destinatarios: e.para.length + e.cc.length + e.cco.length, anexos: e.anexos.length, resposta: Boolean(e.responder) }).catch(() => { /* já saiu: não vira erro */ });
  return { id: r.id ?? null, conversa: r.threadId ?? threadId ?? null };
}
