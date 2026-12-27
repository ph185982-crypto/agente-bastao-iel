// Operações → Quadro: tipos, colunas e regras puras (sem banco), usados pela tela (navegador) e pelo servidor.
import { isDateStr } from "../mapa/plan";
import { lerRepetir, type Repetir } from "./repeticao";

export type StatusQuadro = "planejada" | "em_execucao" | "bloqueada" | "concluida";
export const COLUNAS: { status: StatusQuadro; rotulo: string }[] = [
  { status: "planejada", rotulo: "A fazer" },
  { status: "em_execucao", rotulo: "Em andamento" },
  { status: "bloqueada", rotulo: "Bloqueado" },
  { status: "concluida", rotulo: "Concluído" },
];
export const isStatusQuadro = (v: unknown): v is StatusQuadro => typeof v === "string" && COLUNAS.some((c) => c.status === v);

/** Cores das empresas no quadro (matiz HSL). A tela pinta o cartão com um tom claro dessa cor e uma faixa à esquerda. */
export const CORES: { hue: number; nome: string }[] = [
  { hue: 212, nome: "Azul" }, { hue: 4, nome: "Vermelho" }, { hue: 142, nome: "Verde" }, { hue: 30, nome: "Laranja" },
  { hue: 272, nome: "Roxo" }, { hue: 176, nome: "Turquesa" }, { hue: 330, nome: "Rosa" }, { hue: 48, nome: "Amarelo" },
  { hue: 236, nome: "Anil" }, { hue: 96, nome: "Lima" }, { hue: 196, nome: "Céu" }, { hue: 14, nome: "Terracota" },
];
export const isCor = (v: unknown): v is number => typeof v === "number" && CORES.some((c) => c.hue === v);
/** Cor da empresa: a escolhida na Carteira ou, sem escolha, uma fixa calculada pelo id (sempre a mesma para a empresa). Pura. */
export function corDaEmpresa(clientId: string | null, cor?: number | null): number {
  if (isCor(cor)) return cor;
  let h = 0;
  for (const ch of String(clientId ?? "avanteza")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length].hue;
}

export interface ItemChecklist { t: string; ok: boolean }
export interface Anexo { titulo: string; url: string }
export interface Atividade {
  /** null = atividade interna da Avanteza (sem empresa). */
  id: string; client_id: string | null; client_name: string; client_cor: number | null; title: string; description: string | null; status: StatusQuadro;
  due_date: string | null; assignee_id: string | null; assignee_name: string | null; priority: number; origin: string;
  checklist: ItemChecklist[]; attachments: Anexo[]; blocked_reason: string | null; completed_at: string | null; visible_to_client: boolean; repetir: Repetir | null;
}
export interface DadosAtividade {
  title: string; description?: string | null; client_id: string | null; assignee_id?: string | null; due_date?: string | null;
  status?: StatusQuadro; priority?: number; checklist?: ItemChecklist[]; attachments?: Anexo[]; visible_to_client?: boolean; repetir?: Repetir | null;
}
/** Rótulo das atividades sem empresa. */
export const INTERNA = "Avanteza (interna)";

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const httpUrl = (u: string) => /^https?:\/\/[^\s]+$/i.test(u) && u.length <= 2000;

/** Confere e limpa os dados de uma atividade. Pura (testada sem banco). */
export function validarAtividade(d: DadosAtividade): { ok: true; dados: Required<DadosAtividade> } | { ok: false; erro: string } {
  const title = String(d.title ?? "").trim();
  if (!title) return { ok: false, erro: "Dê um nome para a atividade." };
  // null (escolhido na tela) = interna da Avanteza; vazio ou inválido = faltou escolher
  if (d.client_id !== null && !isUuid(d.client_id)) return { ok: false, erro: "Escolha a empresa." };
  if (d.assignee_id && !isUuid(d.assignee_id)) return { ok: false, erro: "Responsável inválido." };
  if (d.due_date && !isDateStr(d.due_date)) return { ok: false, erro: "Prazo inválido." };
  const status = d.status ?? "planejada";
  if (!isStatusQuadro(status)) return { ok: false, erro: "Coluna inválida." };
  const checklist = (d.checklist ?? []).map((i) => ({ t: String(i?.t ?? "").trim().slice(0, 200), ok: i?.ok === true })).filter((i) => i.t).slice(0, 30);
  const attachments: Anexo[] = [];
  for (const a of d.attachments ?? []) {
    const url = String(a?.url ?? "").trim();
    if (!url) continue;
    if (!httpUrl(url)) return { ok: false, erro: "Arquivo: use um link que comece com http (Drive, planilha, imagem)." };
    attachments.push({ titulo: String(a?.titulo ?? "").trim().slice(0, 120) || nomeDoLink(url), url });
  }
  if (attachments.length > 20) return { ok: false, erro: "No máximo 20 arquivos por atividade." };
  const repetir = lerRepetir(d.repetir);
  if (repetir && !d.due_date) return { ok: false, erro: "Escolha o prazo da primeira vez." };
  const priority = [1, 2, 3].includes(Number(d.priority)) ? Number(d.priority) : 2;
  return {
    ok: true,
    dados: {
      title: title.slice(0, 200), description: String(d.description ?? "").trim().slice(0, 5000) || null, client_id: d.client_id,
      assignee_id: d.assignee_id || null, due_date: d.due_date || null, status, priority, checklist, attachments, visible_to_client: d.client_id !== null && d.visible_to_client === true, repetir,
    },
  };
}

/** Nome curto para um link sem título ("docs.google.com", "drive.google.com"). */
export function nomeDoLink(url: string): string {
  try { const u = new URL(url); return /drive\.google|docs\.google/.test(u.hostname) ? "Arquivo no Drive" : u.hostname.replace(/^www\./, ""); } catch { return "Link"; }
}

/** Separa as atividades pelas quatro colunas, na ordem: atrasadas e com prazo primeiro; concluídas, as mais recentes. Pura. */
export function agruparPorColuna(itens: Atividade[]): Record<StatusQuadro, Atividade[]> {
  const out = { planejada: [], em_execucao: [], bloqueada: [], concluida: [] } as Record<StatusQuadro, Atividade[]>;
  for (const a of itens) (out[a.status] ?? out.planejada).push(a);
  const porPrazo = (x: Atividade, y: Atividade) => (x.due_date ?? "9999") < (y.due_date ?? "9999") ? -1 : (x.due_date ?? "9999") > (y.due_date ?? "9999") ? 1 : x.priority - y.priority;
  out.planejada.sort(porPrazo); out.em_execucao.sort(porPrazo); out.bloqueada.sort(porPrazo);
  out.concluida.sort((x, y) => String(y.completed_at ?? "").localeCompare(String(x.completed_at ?? "")));
  return out;
}

