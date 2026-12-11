// Apoio das páginas públicas do blog (/blog): datas em português, leitura que nunca derruba a página e o XML do RSS e
// do sitemap. Sem acesso ao banco aqui: as rotas buscam os posts e passam para estas funções (fáceis de testar).
import type { Post } from "./posts";

const TZ = "America/Sao_Paulo";
const fmtExtenso = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const fmtDataHora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtData = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });

/** "11 de dezembro de 2026" (horário de São Paulo). */
export function dataPorExtenso(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? fmtExtenso.format(d) : "";
}

/** "11/12/2026, 09:30" (horário de São Paulo), para as telas da equipe. */
export function dataHoraSp(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? fmtDataHora.format(d) : "";
}

/** "11/12/2026" (horário de São Paulo). */
export function dataSp(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? fmtData.format(d) : "";
}

/**
 * Leitura pública que nunca vira erro 500: qualquer falha do banco (tabela que ainda não existe na prévia, banco fora
 * do ar) devolve o valor padrão e a página mostra o estado vazio.
 */
export async function tentar<T>(fn: () => Promise<T>, padrao: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return padrao;
  }
}

/** Escapa texto para XML e tira os caracteres de controle que o XML 1.0 não aceita. */
export function escXml(v: string): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

type PostDoFeed = Pick<Post, "slug" | "titulo" | "resumo" | "publicadoEm" | "atualizadoEm">;

/** RSS 2.0 dos posts publicados. `base` é o endereço do blog, sem barra no fim. */
export function montarRss(posts: PostDoFeed[], base: string): string {
  const itens = posts.map((p) => {
    const link = `${base}/${p.slug}`;
    const data = new Date(p.publicadoEm ?? p.atualizadoEm);
    return [
      "<item>",
      `<title>${escXml(p.titulo)}</title>`,
      `<link>${escXml(link)}</link>`,
      `<guid isPermaLink="true">${escXml(link)}</guid>`,
      Number.isNaN(data.getTime()) ? "" : `<pubDate>${data.toUTCString()}</pubDate>`,
      `<description>${escXml(p.resumo)}</description>`,
      "</item>",
    ].filter(Boolean).join("");
  });
  const ultima = posts.map((p) => new Date(p.publicadoEm ?? p.atualizadoEm)).filter((d) => !Number.isNaN(d.getTime())).sort((a, b) => b.getTime() - a.getTime())[0];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    "<title>Blog da Avanteza</title>",
    `<link>${escXml(base)}</link>`,
    `<atom:link href="${escXml(`${base}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    "<description>Notícias para quem tem empresa, explicadas de forma simples.</description>",
    "<language>pt-BR</language>",
    ultima ? `<lastBuildDate>${ultima.toUTCString()}</lastBuildDate>` : "",
    ...itens,
    "</channel></rss>",
  ].filter(Boolean).join("\n");
}

/** Sitemap: a lista do blog e cada post publicado. */
export function montarSitemap(posts: PostDoFeed[], base: string): string {
  const url = (loc: string, mod?: string | null) => {
    const d = mod ? new Date(mod) : null;
    return `<url><loc>${escXml(loc)}</loc>${d && !Number.isNaN(d.getTime()) ? `<lastmod>${d.toISOString()}</lastmod>` : ""}</url>`;
  };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url(base, posts[0]?.publicadoEm ?? null),
    ...posts.map((p) => url(`${base}/${p.slug}`, p.atualizadoEm ?? p.publicadoEm)),
    "</urlset>",
  ].join("\n");
}
