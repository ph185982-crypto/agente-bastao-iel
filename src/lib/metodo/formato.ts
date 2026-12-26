// Método (trilha da equipe): formato do arquivo de aula (versão 1) e as checagens de segurança. Sem dependência de
// servidor: roda no navegador (prévia da importação) e no servidor (a validação que vale é a do servidor).
// O HTML de cada slide é mostrado num iframe isolado (sandbox=""), mas mesmo assim recusamos aqui tudo que executa
// código, carrega algo de fora ou envia dados: script, evento on…, javascript:, iframe, object, embed, form, link, meta,
// base, @import e endereço externo (src, href, url(), srcset…). Imagens só JPEG ou PNG, embutidas no arquivo.
import { z } from "zod";

export const TIPOS_IMAGEM = ["image/jpeg", "image/png"] as const;
export const NIVEIS = [
  { nivel: 1, nome: "Executa" },
  { nivel: 2, nome: "Opera" },
  { nivel: 3, nome: "Analisa" },
  { nivel: 4, nome: "Sênior" },
] as const;

const texto = (max: number) => z.string().max(max);
const ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const NOME_IMG = /^[a-z0-9][a-z0-9_-]{0,79}$/i;

export const esquemaAula = z.object({
  versao: z.literal(1),
  numero: z.number().int().min(1).max(999),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: só letras minúsculas, números e hífen").max(80),
  titulo: z.string().trim().min(1).max(200),
  plataforma: z.string().trim().min(1).max(60),
  objetivo: texto(4000).default(""),
  conferido_em: z.string().max(40).nullish(),
  css: texto(300_000).default(""),
  secoes: z.array(z.object({ titulo: z.string().trim().min(1).max(300), primeiro_slide: z.string().regex(ID) })).max(100),
  slides: z.array(z.object({
    id: z.string().regex(ID, "id de slide inválido"),
    titulo: texto(300).default(""),
    html: z.string().min(1).max(400_000),
    notas: texto(30_000).default(""),
    notas_restritas: z.boolean().default(false),
  })).min(1).max(300),
  imagens: z.record(z.string().regex(NOME_IMG, "nome de imagem inválido"), z.object({
    tipo: z.string(),
    largura: z.number().int().positive().max(20_000).nullish(),
    altura: z.number().int().positive().max(20_000).nullish(),
    base64: z.string().min(8).max(4_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, "imagem: base64 inválido"),
  })).default({}),
  cartoes_introducao: texto(50_000).default(""),
  cartoes: z.array(z.object({ titulo: z.string().trim().min(1).max(300), corpo_md: z.string().max(100_000) })).max(100),
  prova: z.object({
    tempo_min: z.number().int().min(1).max(600),
    instrucao: texto(20_000),
    caso: texto(50_000),
    tarefas: z.array(z.string().trim().min(1).max(10_000)).length(5),
    pontos_por_tarefa: z.literal(2),
    minimo: z.number().int().min(1).max(10),
    regra: texto(20_000),
  }),
  gabarito_md: texto(200_000).default(""),
});

export type AulaArquivo = z.infer<typeof esquemaAula>;

/** Desfaz entidades (&#106; &#x61; &colon; …) antes de procurar, para não passar "jav&#x61;script:". */
function decodificar(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d) || 32))
    .replace(/&colon;/gi, ":").replace(/&tab;|&newline;/gi, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

const PROIBIDOS: [RegExp, string][] = [
  [/<\s*script\b/i, "<script>"],
  [/<\s*i?frame\b/i, "<iframe>"],
  [/<\s*object\b/i, "<object>"],
  [/<\s*embed\b/i, "<embed>"],
  [/<\s*form\b/i, "<form>"],
  [/<\s*(link|meta|base)\b/i, "<link>, <meta> ou <base>"],
  [/<[^>]*\son[a-z]+\s*=/i, "atributo de evento (on…)"],
  [/(java|vb)script\s*:/i, "javascript:"],
  [/@import\b/i, "@import"],
  [/expression\s*\(/i, "expression()"],
];

/** Endereço permitido num src/href/url(): a imagem do próprio arquivo, âncora ou imagem embutida JPEG/PNG. */
function enderecoPermitido(v: string): boolean {
  const s = v.trim();
  return s === "" || /^\{\{img:[a-z0-9][a-z0-9_-]*\}\}$/i.test(s) || /^#[\w-]*$/.test(s) || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=\s]+$/i.test(s);
}

const ATRIBUTOS_URL = /\b(src|href|srcset|poster|action|formaction|background|xlink:href|ping|cite|longdesc|lowsrc|dynsrc)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;

/** Problemas de segurança num trecho de HTML ou CSS (lista vazia = passou). `onde` entra na mensagem. */
export function problemasDeSeguranca(bruto: string, onde: string): string[] {
  const s = decodificar(bruto);
  const out: string[] = [];
  for (const [re, nome] of PROIBIDOS) if (re.test(s)) out.push(`${onde}: tem ${nome}`);
  for (const m of s.matchAll(ATRIBUTOS_URL)) {
    const v = m[3] ?? m[4] ?? m[5] ?? "";
    if (!enderecoPermitido(v)) { out.push(`${onde}: endereço externo em ${m[1]} (${v.slice(0, 60)})`); break; }
  }
  for (const m of s.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
    if (!enderecoPermitido(m[2])) { out.push(`${onde}: endereço externo em url() (${m[2].slice(0, 60)})`); break; }
  }
  // Endereço solto no CSS ou num style (ex.: src: "//cdn…" sem url()).
  // O texto visível do slide pode citar um site (não carrega nada); olhamos só as tags e o CSS, sem as imagens embutidas.
  const estilos = [...s.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
  const tags = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "<style>").replace(/>[^<]*</g, "><");
  const semTexto = `${tags}\n${estilos}`.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, "");
  if (!out.some((x) => x.includes("endereço externo")) && /(^|[\s:("'=,])(https?:)?\/\/[a-z0-9]/i.test(semTexto)) out.push(`${onde}: endereço externo`);
  return out;
}

/** Os primeiros bytes da imagem batem com o tipo declarado? (JPEG FF D8 FF; PNG 89 50 4E 47). */
export function assinaturaConfere(tipo: string, base64: string): boolean {
  const ini = base64.slice(0, 8);
  if (tipo === "image/jpeg") return ini.startsWith("/9j/");
  if (tipo === "image/png") return ini.startsWith("iVBORw0K");
  return false;
}

export type ResultadoValidacao = { ok: true; aula: AulaArquivo } | { ok: false; erros: string[] };

/** Valida o arquivo inteiro: formato (zod), coerência (ids, seções, imagens) e segurança do HTML e do CSS. */
export function validarAula(entrada: unknown): ResultadoValidacao {
  const p = esquemaAula.safeParse(entrada);
  if (!p.success) {
    const erros = p.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "arquivo"}: ${i.message}`);
    return { ok: false, erros };
  }
  const a = p.data;
  const erros: string[] = [];
  const ids = new Set<string>();
  for (const s of a.slides) {
    if (ids.has(s.id)) erros.push(`slide repetido: ${s.id}`);
    ids.add(s.id);
  }
  for (const sec of a.secoes) if (!ids.has(sec.primeiro_slide)) erros.push(`seção "${sec.titulo}": o slide ${sec.primeiro_slide} não existe`);
  for (const [nome, img] of Object.entries(a.imagens)) {
    if (!(TIPOS_IMAGEM as readonly string[]).includes(img.tipo)) erros.push(`imagem ${nome}: tipo ${img.tipo} não aceito (só JPEG ou PNG)`);
    else if (!assinaturaConfere(img.tipo, img.base64)) erros.push(`imagem ${nome}: o conteúdo não é ${img.tipo === "image/png" ? "PNG" : "JPEG"}`);
  }
  erros.push(...problemasDeSeguranca(a.css, "CSS"));
  for (const s of a.slides) {
    erros.push(...problemasDeSeguranca(s.html, `slide ${s.id}`));
    if (!/^\s*<section\b/i.test(s.html)) erros.push(`slide ${s.id}: o HTML deve começar com <section>`);
    for (const m of s.html.matchAll(/\{\{img:([a-z0-9_-]+)\}\}/gi)) if (!a.imagens[m[1]]) erros.push(`slide ${s.id}: a imagem ${m[1]} não está no arquivo`);
  }
  if (a.prova.minimo > a.prova.tarefas.length * a.prova.pontos_por_tarefa) erros.push("prova: o mínimo passa do total de pontos");
  const unicos = [...new Set(erros)];
  return unicos.length ? { ok: false, erros: unicos.slice(0, 12) } : { ok: true, aula: a };
}

export interface ResumoAula {
  numero: number; slug: string; titulo: string; plataforma: string;
  slides: number; secoes: number; cartoes: number; imagens: number;
}

export function resumoAula(a: AulaArquivo): ResumoAula {
  return { numero: a.numero, slug: a.slug, titulo: a.titulo, plataforma: a.plataforma, slides: a.slides.length, secoes: a.secoes.length, cartoes: a.cartoes.length, imagens: Object.keys(a.imagens).length };
}
