// Qual item do menu corresponde ao endereço aberto. Sem dependências: usado no servidor (areas.ts) e no menu (AppShell).

/**
 * Tamanho do casamento do endereço com o link (0 = não casa): exato, ou prefixo seguido de "/".
 * Link com "?" (ex.: /comercial?aba=funil) só casa no mesmo caminho e com os mesmos parâmetros em `busca`.
 * `tambem`: endereços fora do menu que contam como o mesmo item.
 */
export function casa(path: string, a: { href: string; exact?: boolean; tambem?: string[] }, busca = ""): number {
  if (a.tambem) return Math.max(...[a.href, ...a.tambem].map((href) => casa(path, { href, exact: a.exact }, busca)));
  const [base, q] = a.href.split("?");
  if (q) {
    const atual = new URLSearchParams(busca);
    return path === base && [...new URLSearchParams(q)].every(([k, v]) => atual.get(k) === v) ? a.href.length : 0;
  }
  if (a.exact) return path === base ? base.length : 0;
  return path === base || path.startsWith(base === "/" ? "/" : base + "/") ? base.length : 0;
}
