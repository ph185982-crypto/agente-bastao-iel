// Metodologia → Reuniões gravadas: parte pura (sem banco nem rede). O vídeo e as anotações ficam no Google Drive.
export interface Gravacao { id: string; titulo: string; dia: string; video_id: string | null; anotacoes_id: string | null }
export interface DadosGravacao { titulo: string; dia: string; video_id: string | null; anotacoes_id: string | null }
/** Reunião da agenda de quem está logado que o Google Meet gravou. */
export interface GravacaoDaAgenda { titulo: string; dia: string; video: string; anotacoes: string }

const ID = /^[A-Za-z0-9_-]{15,120}$/;

/** Link do Google Drive ou do Google Docs → id do arquivo. Null = não é um arquivo de lá (pasta também não serve). */
export function idDoDrive(link: unknown): string | null {
  let u: URL;
  try { u = new URL(String(link ?? "").trim()); } catch { return null; }
  if (u.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(u.hostname)) return null;
  const id = u.pathname.match(/\/(?:file|document)\/(?:u\/\d+\/)?d\/([^/]+)/)?.[1] ?? (/^\/(open|uc)$/.test(u.pathname) ? u.searchParams.get("id") : null);
  return id && ID.test(id) ? id : null;
}

export const linkDoVideo = (id: string) => `https://drive.google.com/file/d/${id}/view`;
export const videoNaTela = (id: string) => `https://drive.google.com/file/d/${id}/preview`;
export const linkDasAnotacoes = (id: string) => `https://docs.google.com/document/d/${id}/edit`;

export function validarGravacao(d: Record<string, unknown>): { ok: true; dados: DadosGravacao } | { ok: false; erro: string } {
  const titulo = String(d.titulo ?? "").trim().slice(0, 160), dia = String(d.dia ?? "");
  if (!titulo) return { ok: false, erro: "Dê um nome à reunião." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(`${dia}T00:00:00Z`)) || new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) !== dia) return { ok: false, erro: "Escolha a data." };
  const video = String(d.video ?? "").trim(), notas = String(d.anotacoes ?? "").trim();
  if (!video && !notas) return { ok: false, erro: "Cole o link da gravação ou das anotações." };
  const video_id = video ? idDoDrive(video) : null, anotacoes_id = notas ? idDoDrive(notas) : null;
  if (video && !video_id) return { ok: false, erro: "O link da gravação precisa ser de um arquivo do Google Drive." };
  if (notas && !anotacoes_id) return { ok: false, erro: "O link das anotações precisa ser de um arquivo do Google Drive." };
  return { ok: true, dados: { titulo, dia, video_id, anotacoes_id } };
}

type EventoComAnexo = { status?: string; summary?: string; start?: { date?: string; dateTime?: string }; attachments?: { fileUrl?: string; title?: string; mimeType?: string }[] };

/** Eventos do Google Agenda → reuniões com vídeo anexado pelo Meet, da mais nova para a mais antiga. */
export function gravadasNaAgenda(eventos: EventoComAnexo[]): GravacaoDaAgenda[] {
  const out: GravacaoDaAgenda[] = [];
  for (const e of eventos) {
    if (e.status === "cancelled") continue;
    const anexos = e.attachments ?? [];
    const video = anexos.find((a) => a.mimeType?.startsWith("video/") || / - (Recording|Gravação)$/i.test(a.title ?? ""));
    const id = idDoDrive(video?.fileUrl);
    if (!id) continue;
    const notas = idDoDrive(anexos.find((a) => a !== video && /anotaç|notes|gemini/i.test(a.title ?? ""))?.fileUrl);
    out.push({ titulo: e.summary?.trim() || "Reunião", dia: (e.start?.dateTime ?? e.start?.date ?? "").slice(0, 10), video: linkDoVideo(id), anotacoes: notas ? linkDasAnotacoes(notas) : "" });
  }
  return out.sort((a, b) => b.dia.localeCompare(a.dia));
}
