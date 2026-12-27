// Metodologia: o documento de UM slide, para o iframe isolado (sandbox="", sem script e sem a origem da Central).
// A política de conteúdo é uma segunda trava: mesmo que algo passe pela validação da importação, o slide não carrega
// nada de fora, não executa código e não envia dados; só estilo embutido, imagem e fonte em data:.
// O slide é sempre desenhado em 1920 × 1080; quem mostra é que aumenta ou diminui.
export const SLIDE_LARGURA = 1920;
export const SLIDE_ALTURA = 1080;
export const POLITICA_SLIDE = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

const BASE = `html,body{margin:0;padding:0;width:${SLIDE_LARGURA}px;height:${SLIDE_ALTURA}px;overflow:hidden}
section{position:relative;box-sizing:border-box;width:${SLIDE_LARGURA}px;height:${SLIDE_ALTURA}px;overflow:hidden}`;

/** O texto não pode fechar a etiqueta <style> onde ele entra. */
const semFecharEstilo = (css: string) => css.replace(/<\/(?=style)/gi, "<\\/");

export function documentoDoSlide(o: { css: string; html: string; fonte?: string }): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLITICA_SLIDE}">`
    + `<style>${semFecharEstilo(o.fonte ?? "")}\n${BASE}\n${semFecharEstilo(o.css)}</style></head><body>${o.html}</body></html>`;
}

/** Escala para o slide caber inteiro na caixa. */
export function escalaDoSlide(largura: number, altura: number): number {
  if (!(largura > 0) || !(altura > 0)) return 0;
  return Math.min(largura / SLIDE_LARGURA, altura / SLIDE_ALTURA);
}

/** Seção em que o slide `i` está (−1 = antes da primeira). `inicios` = posição do primeiro slide de cada seção, em ordem. */
export function secaoDoSlide(inicios: number[], i: number): number {
  let s = -1;
  for (let k = 0; k < inicios.length; k++) if (inicios[k] <= i) s = k;
  return s;
}

/** Onde a aula abre: no último slide visto; aula concluída (ou slide que saiu da aula) recomeça do primeiro. */
export function slideInicial(ids: string[], ultimo: string | null, concluida: boolean): number {
  if (concluida || !ultimo) return 0;
  return Math.max(0, ids.indexOf(ultimo));
}

export type Comando = "proximo" | "anterior" | "primeiro" | "ultimo" | "apresentar" | "notas" | "sair";

/** Tecla → comando. Espaço, N e Esc só valem apresentando (fora dela, espaço rola a página). */
export function comandoDaTecla(t: { key: string; shiftKey?: boolean }, apresentando: boolean): Comando | null {
  switch (t.key) {
    case "ArrowRight": case "PageDown": return "proximo";
    case "ArrowLeft": case "PageUp": return "anterior";
    case "Home": return apresentando ? "primeiro" : null;
    case "End": return apresentando ? "ultimo" : null;
    case "f": case "F": return "apresentar";
    case " ": return apresentando ? (t.shiftKey ? "anterior" : "proximo") : null;
    case "ArrowDown": return apresentando ? "proximo" : null;
    case "ArrowUp": return apresentando ? "anterior" : null;
    case "n": case "N": return apresentando ? "notas" : null;
    case "Escape": return apresentando ? "sair" : null;
    default: return null;
  }
}
