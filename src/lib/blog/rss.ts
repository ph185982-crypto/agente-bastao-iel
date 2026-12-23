// Leitor de RSS/Atom sem dependência: só o que o motor do blog precisa (título, link, resumo curto e data).
// O texto da matéria NÃO é copiado: o resumo é cortado em 400 caracteres e serve só de pista para a IA.
export interface ItemFeed {
  titulo: string;
  url: string;
  resumo: string;
  publicadoEm: string | null;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”" };

export function decodificar(t: string): string {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m);
}

/** Tira CDATA, tags e entidades (duas passadas: feeds costumam escapar HTML dentro do XML). */
export function textoLimpo(bruto: string | null | undefined, max = 400): string {
  if (!bruto) return "";
  let t = bruto.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  t = decodificar(t).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  t = decodificar(t).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

function tag(bloco: string, nome: string): string | null {
  const m = new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`, "i").exec(bloco);
  return m ? m[1] : null;
}

/** Só https público (nada de IP, localhost ou porta diferente): as fontes são digitadas por gente e lidas pelo servidor. */
export function urlPublica(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(decodificar(u.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.port && url.port !== "443") return null;
    const h = url.hostname.toLowerCase();
    if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || h === "localhost" || /\.(local|internal|lan|home)$/.test(h)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function dataIso(t: string | null): string | null {
  if (!t) return null;
  const d = new Date(textoLimpo(t, 80));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function lerFeed(xml: string, limite = 30): ItemFeed[] {
  const itens: ItemFeed[] = [];
  const vistos = new Set<string>();
  const blocos = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  for (const b of blocos) {
    const titulo = textoLimpo(tag(b, "title"), 220);
    let link = tag(b, "link");
    if (!link || !link.trim()) {
      // Atom: <link href="..."/> (prefere rel="alternate")
      const alt = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(b) ?? /<link\b[^>]*href=["']([^"']+)["']/i.exec(b);
      link = alt ? alt[1] : null;
    }
    const url = urlPublica(link);
    if (!titulo || !url || vistos.has(url)) continue;
    vistos.add(url);
    itens.push({
      titulo,
      url,
      resumo: textoLimpo(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content"), 400),
      publicadoEm: dataIso(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? tag(b, "dc:date")),
    });
    if (itens.length >= limite) break;
  }
  return itens;
}

/** Baixa um feed (máx. 2 MB, 15 s, sem seguir para endereço que não seja https público). */
export async function baixarFeed(url: string, fetchImpl: typeof fetch = fetch): Promise<ItemFeed[]> {
  const segura = urlPublica(url);
  if (!segura) throw new Error("Endereço do feed inválido (use https).");
  const res = await fetchImpl(segura, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; leitor-de-feeds)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`O feed respondeu ${res.status}.`);
  if (res.url && !urlPublica(res.url)) throw new Error("O feed redirecionou para um endereço não permitido.");
  const texto = (await res.text()).slice(0, 2_000_000);
  const itens = lerFeed(texto);
  if (!itens.length) throw new Error("Nenhuma notícia encontrada neste endereço (não parece RSS/Atom).");
  return itens;
}
