// E-mail: limpeza do HTML recebido. O conteúdo é de terceiros e NÃO é confiável: passa uma lista fechada de etiquetas e
// atributos, sem script, formulário, quadro, svg nem eventos. A tela ainda mostra num iframe sandbox com CSP (base.ts).
const INTEIRAS = new Set(["script", "iframe", "object", "embed", "applet", "noscript", "noembed", "noframes", "template", "svg", "math", "textarea", "select", "title", "xmp", "audio", "video", "canvas", "frameset"]);
const VAZIAS_FORA = new Set(["embed"]); // não têm fechamento: só a etiqueta some
const ACEITAS = new Set("a abbr address article b bdo big blockquote br caption center cite code col colgroup dd del dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark nav ol p pre q s samp section small span strike strong sub sup table tbody td tfoot th thead time tr tt u ul var wbr".split(" "));
const ATRIBUTOS = new Set("align alt bgcolor border cellpadding cellspacing class color cols colspan dir face height hspace id lang nowrap rowspan rules size span start style title type valign vspace width".split(" "));

const NOMES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", colon: ":", tab: "\t", newline: "\n", copy: "©", reg: "®", hellip: "…", ndash: "–", mdash: "—", bull: "•", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", agrave: "à", acirc: "â", ecirc: "ê", ocirc: "ô", zwnj: "", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
export function decodificar(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (tudo, n: string) => {
    if (n[0] === "#") {
      const c = /^#x/i.test(n) ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
      return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : "";
    }
    const v = NOMES[n] ?? NOMES[n.toLowerCase()];
    return v === undefined ? tudo : v;
  });
}
export const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function limparCss(css: string): string {
  return css.replace(/<!--|-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@import[^;]*;?/gi, "").replace(/expression\s*\(|javascript:|-moz-binding|behavior\s*:/gi, "").replace(/</g, "");
}

/** Endereço de link aceito: só http(s), mailto e tel. */
export function linkSeguro(v: string): string | null {
  const u = decodificar(v).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  return /^(https?:\/\/|mailto:|tel:)/i.test(u) ? u : null;
}

export interface HtmlLimpo { html: string; imagens: boolean }

/** `cid`: imagens embutidas no próprio e-mail, já como data:. `imagens` = há imagem de fora (fica bloqueada até a pessoa pedir). */
export function limparHtml(entrada: string, cid: ReadonlyMap<string, string> = new Map()): HtmlLimpo {
  const s = entrada.replace(/\u0000/g, "");
  const baixo = s.toLowerCase();
  let saida = "", i = 0, imagens = false;
  const css = (v: string) => { const c = limparCss(v); if (/url\(\s*['"]?\s*(https?:)?\/\//i.test(decodificar(c))) imagens = true; return c; };
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt < 0) { saida += s.slice(i).replace(/>/g, "&gt;"); break; }
    saida += s.slice(i, lt).replace(/>/g, "&gt;");
    if (s.startsWith("<!--", lt)) { const f = s.indexOf("-->", lt + 4); i = f < 0 ? s.length : f + 3; continue; }
    if (s[lt + 1] === "!" || s[lt + 1] === "?") { const f = s.indexOf(">", lt); i = f < 0 ? s.length : f + 1; continue; }
    const m = /^<(\/?)([a-z][a-z0-9:-]*)/i.exec(s.slice(lt, lt + 60));
    if (!m) { saida += "&lt;"; i = lt + 1; continue; }
    const fecha = m[1] === "/", nome = m[2].toLowerCase();
    // atributos, respeitando aspas
    let p = lt + m[0].length;
    const atrs: [string, string][] = [];
    while (p < s.length && s[p] !== ">") {
      if (/[\s/]/.test(s[p])) { p++; continue; }
      let n = "";
      while (p < s.length && !/[\s=>/]/.test(s[p])) n += s[p++];
      if (!n) { p++; continue; }
      while (p < s.length && /\s/.test(s[p])) p++;
      let v = "";
      if (s[p] === "=") {
        p++;
        while (p < s.length && /\s/.test(s[p])) p++;
        if (s[p] === '"' || s[p] === "'") { const f = s.indexOf(s[p], p + 1); if (f < 0) { p = s.length; break; } v = s.slice(p + 1, f); p = f + 1; }
        else while (p < s.length && !/[\s>]/.test(s[p])) v += s[p++];
      }
      atrs.push([n.toLowerCase(), v]);
    }
    if (p >= s.length) break; // etiqueta sem fim: o resto é descartado
    i = p + 1;
    if (nome === "style" && !fecha) {
      const f = baixo.indexOf("</style", i);
      saida += `<style>${css(s.slice(i, f < 0 ? s.length : f))}</style>`;
      const g = f < 0 ? -1 : s.indexOf(">", f);
      i = g < 0 ? s.length : g + 1;
      continue;
    }
    if (INTEIRAS.has(nome)) {
      if (!fecha && !VAZIAS_FORA.has(nome)) { const f = baixo.indexOf(`</${nome}`, i); const g = f < 0 ? -1 : s.indexOf(">", f); i = g < 0 ? s.length : g + 1; }
      continue;
    }
    const tag = nome === "body" ? "div" : nome; // cor e estilo do <body> do e-mail continuam valendo
    if (!ACEITAS.has(tag)) continue;
    if (fecha) { saida += `</${tag}>`; continue; }
    let t = `<${tag}`;
    const vistos = new Set<string>();
    for (const [n, v] of atrs) {
      if (vistos.has(n)) continue;
      vistos.add(n);
      if (tag === "a" && n === "href") { const u = linkSeguro(v); if (u) t += ` href="${escapar(u)}"`; }
      else if (tag === "img" && n === "src") {
        const u = decodificar(v).trim();
        if (/^cid:/i.test(u)) { const d = cid.get(u.slice(4).replace(/^<|>$/g, "")); if (d) t += ` src="${escapar(d)}"`; }
        else if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(u)) t += ` src="${escapar(u)}"`;
        else if (/^(https?:)?\/\//i.test(u)) { imagens = true; t += ` src="${escapar(u.startsWith("//") ? `https:${u}` : u)}"`; }
      } else if (n === "style") t += ` style="${css(decodificar(v)).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/>/g, "&gt;")}"`;
      else if (ATRIBUTOS.has(n)) t += ` ${n}="${escapar(decodificar(v))}"`;
    }
    if (tag === "a") t += ' target="_blank" rel="noopener noreferrer nofollow"';
    saida += `${t}>`;
  }
  return { html: saida, imagens };
}

/** Texto simples a partir do HTML (citação na resposta e e-mail sem parte de texto). */
export function htmlParaTexto(html: string): string {
  const limpo = limparHtml(html).html.replace(/<style>[\s\S]*?<\/style>/gi, "").replace(/\s+/g, " ");
  return decodificar(limpo.replace(/<br\b[^>]*>/gi, "\n").replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/(p|div|tr|h[1-6]|table|blockquote|ul|ol)>/gi, "\n").replace(/<[^>]*>/g, ""))
    .replace(/\u00a0/g, " ").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
