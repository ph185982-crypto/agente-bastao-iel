// Operações → Quadro: tipos, colunas e regras puras (sem banco), usados pela tela (navegador) e pelo servidor.
import { isDateStr } from "../mapa/plan";

export type StatusQuadro = "planejada" | "em_execucao" | "bloqueada" | "concluida";
export const COLUNAS: { status: StatusQuadro; rotulo: string }[] = [
  { status: "planejada", rotulo: "A fazer" },
  { status: "em_execucao", rotulo: "Em andamento" },
  { status: "bloqueada", rotulo: "Bloqueado" },
  { status: "concluida", rotulo: "Concluído" },
];
export const isStatusQuadro = (v: unknown): v is StatusQuadro => typeof v === "string" && COLUNAS.some((c) => c.status === v);

export interface ItemChecklist { t: string; ok: boolean }
export interface Anexo { titulo: string; url: string }
export interface Atividade {
  id: string; client_id: string; client_name: string; title: string; description: string | null; status: StatusQuadro;
  due_date: string | null; assignee_id: string | null; assignee_name: string | null; priority: number; origin: string;
  checklist: ItemChecklist[]; attachments: Anexo[]; blocked_reason: string | null; completed_at: string | null; visible_to_client: boolean;
}
export interface DadosAtividade {
  title: string; description?: string | null; client_id: string; assignee_id?: string | null; due_date?: string | null;
  status?: StatusQuadro; priority?: number; checklist?: ItemChecklist[]; attachments?: Anexo[]; visible_to_client?: boolean;
}

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const httpUrl = (u: string) => /^https?:\/\/[^\s]+$/i.test(u) && u.length <= 2000;

/** Confere e limpa os dados de uma atividade. Pura (testada sem banco). */
export function validarAtividade(d: DadosAtividade): { ok: true; dados: Required<DadosAtividade> } | { ok: false; erro: string } {
  const title = String(d.title ?? "").trim();
  if (!title) return { ok: false, erro: "Dê um nome para a atividade." };
  if (!isUuid(d.client_id)) return { ok: false, erro: "Escolha a empresa." };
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
  const priority = [1, 2, 3].includes(Number(d.priority)) ? Number(d.priority) : 2;
  return {
    ok: true,
    dados: {
      title: title.slice(0, 200), description: String(d.description ?? "").trim().slice(0, 5000) || null, client_id: d.client_id,
      assignee_id: d.assignee_id || null, due_date: d.due_date || null, status, priority, checklist, attachments, visible_to_client: d.visible_to_client === true,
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

