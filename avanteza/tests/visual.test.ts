// Visual plano (etapa 6): tokens únicos do kit (cópia idêntica), contraste AA nos dois temas sobre o fundo e o cartão,
// Manrope, escala 12/14/16/20/28, raios 8/14/pílula, sem desfoque nem degradê, laranja só na ação principal e no menu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { THEME_INIT_SCRIPT, THEME_KEY } from "../src/lib/theme";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const kit = read("src/styles/avanteza-tokens.css");

type RGB = [number, number, number];
const block = (src: string, sel: string) => {
  const i = src.indexOf(sel + " {");
  assert.ok(i >= 0, `bloco ${sel} ausente`);
  return src.slice(i, src.indexOf("\n}", i));
};
const darkBlock = block(kit, ':root, :root[data-theme="dark"]');
const lightBlock = block(kit, ':root[data-theme="light"]');
/** Token do kit: o bloco do tema vale mais; o que o claro não redefine vem do escuro (base). */
const tokIn = (theme: "dark" | "light") => (n: string) => {
  for (const b of theme === "light" ? [lightBlock, darkBlock] : [darkBlock]) {
    const m = b.match(new RegExp(`--avz-${n}:\\s*([^;]+);`));
    if (m) return m[1].trim();
  }
  assert.fail(`token --avz-${n} ausente (${theme})`);
};
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const rgbTriplet = (v: string): RGB => v.split(/\s+/).map(Number) as RGB;
const over = (bg: RGB, fg: RGB, a: number): RGB => bg.map((c, i) => c * (1 - a) + fg[i] * a) as RGB;
const lum = ([r, g, b]: RGB) => {
  const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("kit: cópia idêntica ao packages/avanteza-kit, importada antes do globals.css, e o globals só aponta para ela", () => {
  assert.match(kit.slice(0, 200), /cópia do kit.*não editar aqui/i);
  const origem = join(root, "../packages/avanteza-kit/tokens.css");
  if (existsSync(origem)) assert.ok(kit.endsWith(readFileSync(origem, "utf8")), "a cópia difere do kit: copie de novo");
  const layout = read("src/app/layout.tsx");
  const iTok = layout.indexOf('import "@/styles/avanteza-tokens.css"');
  assert.ok(iTok >= 0 && iTok < layout.indexOf('import "./globals.css"'), "tokens antes do globals");
  const aliases = block(css, ':root, :root[data-theme="dark"], :root[data-theme="light"]');
  for (const n of ["bg", "text", "muted", "heading", "orange", "sand", "radius", "radius-md", "font"]) {
    assert.match(aliases, new RegExp(`--${n}: var\\(--avz-${n}\\)`), `--${n} vem do kit`);
  }
  assert.doesNotMatch(css.slice(0, css.indexOf("*, *::before")), /#[0-9A-Fa-f]{6}/, "sem valores próprios: só o kit tem cor");
});

for (const theme of ["dark", "light"] as const) {
  const t = tokIn(theme);
  const bg = hex(t("bg"));
  const card = rgbTriplet(t("glass-rgb"));
  const navy = hex(t("navy"));

  test(`[${theme}] fundo liso e cartão sólido: sem orbes, sem transparência, sem desfoque, sem sombra`, () => {
    assert.equal(Number(t("orb-orange-a")), 0);
    assert.equal(Number(t("orb-blue-a")), 0);
    assert.equal(Number(t("glass-a")), 1);
    assert.equal(Number(t("glass-strong-a")), 1);
    assert.equal(t("blur"), "0px");
    assert.equal(t("shadow"), "none");
    assert.equal(t("glow"), "none");
  });

  test(`[${theme}] texto sobre fundo e cartão: contraste mínimo AA (4,5:1)`, () => {
    for (const n of ["text", "muted", "heading", "ok", "danger", "warn"]) {
      for (const [nome, sup] of [["fundo", bg], ["cartão", card]] as const) {
        const r = ratio(hex(t(n)), sup);
        assert.ok(r >= 4.5, `--avz-${n} sobre ${nome}: ${r.toFixed(2)}`);
      }
    }
    assert.ok(ratio(hex(t("accent-text")), bg) >= 3 && ratio(hex(t("accent-text")), card) >= 3, "contorno de foco visível (3:1)");
  });

  test(`[${theme}] texto marinho sobre laranja e areia (botão principal, item ativo, etiquetas)`, () => {
    assert.ok(ratio(navy, hex(t("orange"))) >= 4.5);
    assert.ok(ratio(navy, hex(t("orange-hover"))) >= 4.5, "hover do laranja");
    assert.ok(ratio(navy, hex(t("sand"))) >= 4.5);
  });

  test(`[${theme}] etiquetas de estado tingidas sobre o cartão`, () => {
    const okBg = over(card, rgbTriplet(t("ok-rgb")) as RGB, theme === "dark" ? 0.2 : 0.15);
    const bad = over(card, theme === "dark" ? [239, 68, 68] : [220, 38, 38], theme === "dark" ? 0.3 : 0.18);
    assert.ok(ratio(hex(t("ok")), over(card, [16, 185, 129], theme === "dark" ? 0.2 : 0.15)) >= 4.5, "pill-ok");
    assert.ok(ratio(hex(t("ok")), okBg) >= 4.5, "pill-ok (ok-rgb)");
    assert.ok(ratio(hex(t("danger")), bad) >= 4.5, "pill/btn-danger");
  });

  test(`[${theme}] campos: texto e placeholder legíveis (também em foco)`, () => {
    const shade = rgbTriplet(t("shade"));
    for (const base of [bg, card]) {
      for (const a of [Number(t("field-a")), Math.min(1, Number(t("field-a")) + 0.15)]) {
        const f = over(base, shade, a);
        assert.ok(ratio(hex(t("text")), f) >= 4.5, "texto");
        assert.ok(ratio(hex(t("placeholder")), f) >= 4.5, "placeholder");
      }
    }
  });
}

test("tema claro: fundo creme, texto marinho; escuro continua o padrão", () => {
  assert.equal(tokIn("light")("bg").toUpperCase(), "#F5F0E6");
  assert.equal(tokIn("light")("text").toUpperCase(), "#0B1B33");
  assert.equal(tokIn("light")("solid").toUpperCase(), "#FFFFFF", "cartões brancos no claro");
  assert.equal(tokIn("dark")("bg").toUpperCase(), "#0B1B33");
  assert.equal(tokIn("dark")("sand").toUpperCase(), "#EAD9C2");
  assert.equal(tokIn("dark")("orange").toUpperCase(), "#FF6A1F");
});

test("sem cores fixas nos componentes: telas e componentes só usam tokens (nada de #hex, rgb(), white)", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
      const p = join(d, e.name);
      // Marcas de terceiros (Meta, Facebook, Instagram) têm cores oficiais fixas por definição: só src/components/brand fica de fora.
      if (e.isDirectory()) { if (p !== join("src/components", "brand")) walk(p); }
      else if (/\.tsx$/.test(e.name)) files.push(p);
    }
  };
  walk("src/app"); walk("src/components");
  for (const f of files) {
    const src = read(f).replace(/themeColor: "#[0-9A-Fa-f]{6}"/, "");
    assert.doesNotMatch(src, /#[0-9A-Fa-f]{3,8}\b(?![\w-])/, `${f}: cor fixa`);
    assert.doesNotMatch(src, /\brgba?\(\s*\d/, `${f}: rgb() fixo`);
    assert.doesNotMatch(src, /color:\s*"?(white|black)\b/i, `${f}: white/black fixo`);
    assert.doesNotMatch(src, /var\(--(cream|sand|navy|white)\)/, `${f}: token de marca fixo em vez de token de tema`);
  }
});

test("CSS: só tokens de marca fixos nos pontos com texto marinho sobre laranja; o resto usa tokens do tema", () => {
  const body = css.slice(css.indexOf("*, *::before")).replace(/background: var\(--navy\); color: var\(--cream\)/g, "");
  assert.doesNotMatch(body, /rgba\(255, 255, 255/, "vidro/realces claros devem vir de --tint/--glass-rgb");
  assert.doesNotMatch(body, /rgba\(7, 15, 30/, "superfícies afundadas devem vir de --shade");
  assert.doesNotMatch(body, /color:\s*var\(--(cream|sand)\)/, "texto usa --text/--heading, que mudam com o tema");
});

test("seletor de tema: botão acessível nas telas com AppShell (não no login), aplicado antes da hidratação", () => {
  const toggle = read("src/components/ThemeToggle.tsx");
  assert.match(toggle, /aria-label=\{label\}/);
  assert.match(toggle, /Mudar para o tema (claro|escuro)/);
  assert.match(toggle, /localStorage\.setItem/);
  assert.match(toggle, /document\.cookie/);
  assert.match(read("src/lib/theme.ts"), /prefers-color-scheme: light/);
  assert.match(toggle, /try \{ localStorage\.setItem/);
  assert.match(read("src/app/layout.tsx"), /THEME_INIT_SCRIPT/);
  assert.match(read("src/app/layout.tsx"), /suppressHydrationWarning/);
  assert.match(read("src/components/shell/AppShell.tsx"), /<ThemeToggle/);
  assert.doesNotMatch(read("src/app/login/LoginForm.tsx"), /ThemeToggle/, "login sem botão de tema");
});

test("script de tema: escolha lembrada vence; sem escolha segue o sistema; falhas de storage não quebram", () => {
  const run = (store: Record<string, string> | "throw", cookie: string, light: boolean) => {
    const attrs: Record<string, string> = {};
    const g: any = {
      document: { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) }, cookie },
      window: { matchMedia: () => ({ matches: light }) },
      localStorage: store === "throw" ? { getItem() { throw new Error("bloqueado"); } } : { getItem: (k: string) => store[k] ?? null },
    };
    new Function("document", "window", "localStorage", THEME_INIT_SCRIPT)(g.document, g.window, g.localStorage);
    return attrs["data-theme"];
  };
  assert.equal(run({ [THEME_KEY]: "light" }, "", false), "light");
  assert.equal(run({}, `${THEME_KEY}=light`, false), "light", "cookie quando não há localStorage");
  assert.equal(run("throw", `x=1; ${THEME_KEY}=dark`, true), "dark", "localStorage bloqueado → cookie");
  assert.equal(run({}, "", true), "light", "primeira visita: prefers-color-scheme");
  assert.equal(run({}, "", false), "dark");
  assert.equal(run({ [THEME_KEY]: "lixo" }, "", true), "light", "valor inválido é ignorado");
});

test("fonte: Manrope via next/font, sem Jakarta nem Instrument Serif", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /import \{ Manrope \} from "next\/font\/google"/);
  assert.match(layout, /variable: "--font-manrope"/);
  assert.match(tokIn("dark")("font"), /^var\(--font-manrope\), "Manrope"/);
  assert.doesNotMatch(layout + css, /Jakarta|Instrument/i);
  assert.doesNotMatch(layout, /fonts\.googleapis/);
});

const todosCss = () => {
  const out: Array<[string, string]> = [];
  const walk = (d: string) => {
    for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith(".css") && !e.name.startsWith("avanteza-tokens")) out.push([p, read(p)]);
    }
  };
  walk("src");
  return out;
};

test("tipografia: escala 12/14/16/20/28, corpo 14, nada abaixo de 12 (CSS e estilos inline)", () => {
  for (const [f, src] of todosCss()) {
    for (const m of src.matchAll(/font-size:\s*([0-9.]+)px/g)) {
      assert.ok([12, 14, 16, 20, 28].includes(Number(m[1])), `${f}: font-size ${m[1]}px fora da escala`);
    }
    assert.doesNotMatch(src, /font-size:\s*0?\.[0-9]+(rem|em)/, `${f}: tamanho relativo pequeno`);
  }
  assert.match(css, /body \{[^}]*font-size: var\(--avz-fs-body\)/);
  assert.equal(tokIn("dark")("fs-body"), "14px");
  assert.equal(tokIn("dark")("fs-label"), "12px");
  const tsx: string[] = [];
  const walk = (d: string) => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".tsx")) tsx.push(p); } };
  walk("src");
  for (const f of tsx) for (const m of read(f).matchAll(/fontSize:\s*"?([0-9.]+)(px)?"?/g)) {
    if (f.endsWith("Logo.tsx")) continue;
    assert.ok(Number(m[1]) >= 12, `${f}: fontSize ${m[1]} abaixo de 12`);
  }
});

test("formas: cartões 14, campos 8, botões, etiquetas e itens do menu em pílula", () => {
  const t = tokIn("dark");
  assert.equal(t("radius"), "14px");
  assert.equal(t("radius-md"), "8px");
  assert.equal(t("radius-pill"), "999px");
  assert.equal(t("radius-item"), "999px");
  assert.match(css, /\.btn \{[^}]*border-radius: var\(--radius-pill\)/);
  assert.match(css, /\.pill \{[^}]*border-radius: var\(--radius-pill\)/);
  for (const [f, src] of todosCss()) {
    for (const m of src.matchAll(/border-radius:\s*([0-9]+)px/g)) assert.ok(Number(m[1]) <= 14, `${f}: raio ${m[1]}px (use os tokens)`);
  }
});

test("plano: sem desfoque, sem degradê nas superfícies, títulos numa cor só; animações respeitam reduced-motion", () => {
  for (const [f, src] of todosCss()) {
    assert.doesNotMatch(src, /backdrop-filter:\s*blur/, `${f}: desfoque`);
    assert.doesNotMatch(src.replace(/radial-gradient\(closest-side[^;]*;/g, ""), /linear-gradient\(/, `${f}: degradê`);
  }
  assert.match(css, /body::before, body::after \{ display: none; \}/, "orbes desligadas");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.accent \{ color: inherit; \}/);
  assert.match(css, /h2 \{[^}]*color: var\(--text\)/);
  assert.doesNotMatch(css, /h2::before/, "sem barra laranja nos títulos");
});

test("laranja: só na ação principal e no item ativo do menu (e na marca/gráficos); etiquetas e abas não", () => {
  for (const [f, src] of todosCss()) {
    assert.doesNotMatch(src, /(^|[;{\s])color:\s*var\(--(orange|orange-2|avz-orange|avz-accent-text)\)/m, `${f}: laranja como cor de texto`);
  }
  const regra = (sel: string) => { const i = css.indexOf("\n" + sel + " {"); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf("}", i)); };
  for (const sel of [".eyebrow", ".pill-orange", '.tabs a[aria-current="page"]', '.chip[aria-current="true"]', ".notice", ".sb-link .sb-badge"]) {
    assert.doesNotMatch(regra(sel), /var\(--orange/, `${sel} não usa laranja`);
  }
  assert.match(regra(".btn-orange"), /background: var\(--orange\)/);
  assert.match(regra('.sb-link[aria-current="page"]'), /background: var\(--orange\)/);
});

test("alvo de toque: 44 px no celular e 40 px no computador em botões, campos, abas e chips", () => {
  assert.equal(tokIn("dark")("tap"), "44px");
  assert.match(kit, /@media \(min-width: 768px\) \{ :root, :root\[data-theme="dark"\], :root\[data-theme="light"\] \{ --avz-tap: 40px; \} \}/);
  for (const sel of [".btn", ".btn-sm", ".tabs a", ".chip"]) {
    const i = css.indexOf("\n" + sel + " {");
    assert.ok(i >= 0, sel);
    assert.match(css.slice(i, css.indexOf("}", i)), /min-height: var\(--avz-tap\)/, sel);
  }
  for (const [f, src] of todosCss()) {
    for (const m of src.matchAll(/min-height:\s*([0-9]+)px/g)) assert.ok(Number(m[1]) === 0 || Number(m[1]) < 10 || Number(m[1]) >= 44, `${f}: min-height ${m[1]}px`);
  }
});

test("login: Esqueci minha senha, mostrar senha, frase das tarefas de hoje, sem botão de tema", () => {
  const f = read("src/app/login/LoginForm.tsx");
  assert.match(f, /Entre para ver suas tarefas de hoje/);
  assert.match(f, /href="\/login\/esqueci"[^>]*>Esqueci minha senha/);
  assert.match(f, /aria-pressed=\{ver\}/);
  assert.match(f, /type=\{ver \? "text" : "password"\}/);
  assert.doesNotMatch(f, /ThemeToggle/);
  const e = read("src/app/login/esqueci/page.tsx");
  assert.match(e, /Usuários e acessos/);
  assert.doesNotMatch(e, /e-mail com|enviamos/i, "não promete e-mail que não existe");
});

test("menu lateral: AppShell com sidebar e gaveta, usado por painel, Mapa, Central e Usuários", () => {
  const shell = read("src/components/shell/AppShell.tsx");
  assert.match(shell, /className="sidebar"/);
  assert.match(shell, /aria-label="Abrir menu"/);
  assert.match(css, /\.sidebar \{[^}]*position: fixed/);
  for (const f of ["src/components/shell/EquipeShell.tsx", "src/app/mapa/layout.tsx"]) {
    assert.match(read(f), /AppShell/, f);
  }
  for (const f of ["src/components/Shell.tsx", "src/app/central/page.tsx", "src/app/usuarios/page.tsx"]) {
    assert.match(read(f), /EquipeShell/, f);
  }
  assert.match(read("src/app/mapa/layout.tsx"), /top=\{[^}]*CompanySwitch/, "seletor de empresa no topo da sidebar");
  assert.match(read("src/app/mapa/layout.tsx"), /Visualizando como/);
});
