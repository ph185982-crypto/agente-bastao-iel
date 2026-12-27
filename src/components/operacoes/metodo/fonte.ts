// Metodologia: a fonte da Central (Manrope, já baixada pela página) embutida para os slides. O iframe isolado não tem a
// origem da Central e não pode buscar arquivo nenhum; por isso a fonte entra como data:. Sem ela, os slides usam Arial.
let guardada: Promise<string> | null = null;

export function fonteDosSlides(): Promise<string> {
  guardada ??= montar().catch(() => "");
  return guardada;
}

async function montar(): Promise<string> {
  const pilha = getComputedStyle(document.documentElement).getPropertyValue("--font-manrope") || getComputedStyle(document.body).getPropertyValue("--font-manrope");
  const familia = limpa(pilha.split(",")[0] ?? "");
  if (!familia) return "";
  const pesos = new Map<string, string[]>(); // endereço → pesos
  for (const folha of Array.from(document.styleSheets)) {
    let regras: CSSRuleList;
    try { regras = folha.cssRules; } catch { continue; }
    for (const r of Array.from(regras)) {
      if (!(r instanceof CSSFontFaceRule) || limpa(r.style.getPropertyValue("font-family")) !== familia) continue;
      if (!/U\+0+(-|0)/i.test(r.style.getPropertyValue("unicode-range"))) continue; // só o alfabeto latino
      const url = r.style.getPropertyValue("src").match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      if (!url) continue;
      const abs = new URL(url, folha.href ?? location.href).href;
      pesos.set(abs, [...(pesos.get(abs) ?? []), r.style.getPropertyValue("font-weight") || "400"]);
    }
  }
  const partes = await Promise.all([...pesos].map(async ([url, ps]) => {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let bin = "";
    for (let k = 0; k < bytes.length; k += 8192) bin += String.fromCharCode(...bytes.subarray(k, k + 8192));
    const n = ps.flatMap((x) => x.split(/\s+/)).map(Number).filter((x) => x > 0);
    const peso = n.length > 1 ? `${Math.min(...n)} ${Math.max(...n)}` : `${n[0] ?? 400}`;
    return `@font-face{font-family:'Manrope';font-style:normal;font-weight:${peso};src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}`;
  }));
  return partes.join("\n");
}

const limpa = (s: string) => s.trim().replace(/^["']|["']$/g, "");
