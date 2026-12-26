// Markdown mínimo e SEGURO para o blog e os e-mails: tudo é escapado antes; só viram HTML os poucos elementos abaixo.
// Suporta: ## e ### títulos, parágrafos, **negrito**, *itálico*, listas (- e 1.), > citação e [texto](https://link).
// HTML digitado no texto aparece como texto. Links só http(s).
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function linkSeguro(u: string): string | null {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export interface EstiloInline {
  link?: string;
}

function inline(texto: string, estilo: EstiloInline = {}): string {
  // Links primeiro (sobre o texto cru), o resto escapado.
  const partes: string[] = [];
  let resto = texto;
  const re = /\[([^\]\n]{1,200})\]\(([^)\s]{1,600})\)/;
  for (let m = re.exec(resto); m; m = re.exec(resto)) {
    partes.push(enfase(esc(resto.slice(0, m.index))));
    const href = linkSeguro(m[2]);
    partes.push(href ? `<a href="${esc(href)}"${estilo.link ? ` style="${estilo.link}"` : ""} rel="noopener nofollow" target="_blank">${enfase(esc(m[1]))}</a>` : enfase(esc(m[1])));
    resto = resto.slice(m.index + m[0].length);
  }
  partes.push(enfase(esc(resto)));
  return partes.join("");
}

function enfase(s: string): string {
  return s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
}

export interface EstilosHtml {
  h2?: string;
  h3?: string;
  p?: string;
  ul?: string;
  li?: string;
  blockquote?: string;
  link?: string;
}

const st = (s?: string) => (s ? ` style="${s}"` : "");

/** Markdown → HTML. `estilos` põe style inline em cada elemento (necessário em e-mail). */
export function markdownParaHtml(md: string, estilos: EstilosHtml = {}): string {
  const linhas = String(md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let par: string[] = [];
  let lista: { tipo: "ul" | "ol"; itens: string[] } | null = null;
  let cit: string[] = [];
  const il = (t: string) => inline(t, { link: estilos.link });
  const fechar = () => {
    if (par.length) { out.push(`<p${st(estilos.p)}>${il(par.join(" "))}</p>`); par = []; }
    if (lista) { out.push(`<${lista.tipo}${st(estilos.ul)}>${lista.itens.map((i) => `<li${st(estilos.li)}>${il(i)}</li>`).join("")}</${lista.tipo}>`); lista = null; }
    if (cit.length) { out.push(`<blockquote${st(estilos.blockquote)}>${il(cit.join(" "))}</blockquote>`); cit = []; }
  };
  for (const bruta of linhas) {
    const l = bruta.trim();
    if (!l) { fechar(); continue; }
    let m: RegExpExecArray | null;
    if ((m = /^(#{1,4})\s+(.+)$/.exec(l))) {
      fechar();
      // "#" e "##" viram h2 (o h1 da página é o título do post); "###"+ vira h3.
      const nivel = m[1].length <= 2 ? "h2" : "h3";
      out.push(`<${nivel}${st(nivel === "h2" ? estilos.h2 : estilos.h3)}>${il(m[2].replace(/\s*#+\s*$/, ""))}</${nivel}>`);
    } else if ((m = /^[-*•]\s+(.+)$/.exec(l))) {
      if (par.length || cit.length || (lista && lista.tipo !== "ul")) fechar();
      (lista ??= { tipo: "ul", itens: [] }).itens.push(m[1]);
    } else if ((m = /^\d{1,2}[.)]\s+(.+)$/.exec(l))) {
      if (par.length || cit.length || (lista && lista.tipo !== "ol")) fechar();
      (lista ??= { tipo: "ol", itens: [] }).itens.push(m[1]);
    } else if ((m = /^>\s?(.*)$/.exec(l))) {
      if (par.length || lista) fechar();
      cit.push(m[1]);
    } else {
      if (lista || cit.length) fechar();
      par.push(l);
    }
  }
  fechar();
  return out.join("\n");
}

/** Markdown → texto simples (versão texto do e-mail, descrição para o Google). */
export function markdownParaTexto(md: string): string {
  return String(md ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/^>\s?/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Tempo de leitura em minutos (200 palavras por minuto, mínimo 1). */
export function minutosDeLeitura(md: string): number {
  const palavras = markdownParaTexto(md).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(palavras / 200));
}
