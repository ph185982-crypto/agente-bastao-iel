// Telas do Blog e dos E-mails: XML do RSS e do sitemap, hora de São Paulo do agendamento, quem vê e quem mexe, menu e
// regras das páginas públicas (sair só por POST, confirmar/sair fora do Google, campo-isca escondido). Sem banco.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";

process.env.SESSION_SECRET = "s".repeat(40);
process.env.ADMIN_EMAILS = "dono@avanteza.com.br";

import type { Session } from "../src/lib/session";
import { signSession, SESSION_COOKIE } from "../src/lib/session";
import { escXml, montarRss, montarSitemap, dataPorExtenso, tentar } from "../src/lib/blog/publico";
import { horaSpParaDate, dateParaHoraSp } from "../src/lib/marketing/horario";
import { podeEscreverMarketing, podeGerirMarketing, podeVerMarketing } from "../src/lib/marketing/acesso";
import { departamento } from "../src/lib/shell/departamentos";
import { areasVisiveis, areaDoCaminho } from "../src/lib/shell/areas";
import { paginasDoMenu } from "../src/lib/busca/paginas";
import { decisaoOperador } from "../src/lib/operador";
import { middleware } from "../src/middleware";

const ler = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const dono: Session = { email: "dono@avanteza.com.br", role: "admin", apps: [], name: "Dono" };
const revisor: Session = { email: "rev@avanteza.com.br", role: "reviewer", apps: [], name: "" };
const membroConteudo: Session = { email: "mk@avanteza.com.br", role: "member", apps: ["conteudo"], name: "" };
const membroSem: Session = { email: "m@avanteza.com.br", role: "member", apps: ["marketplaces"], name: "" };
const operador: Session = { email: "op@avanteza.com.br", role: "operador", apps: ["conteudo"], name: "" };
const cliente: Session = { email: "c@cliente.test", role: "client", apps: [], name: "", clientId: "x", clientIds: ["x"] };

test("XML: escapa os cinco caracteres e tira controles que o XML não aceita", () => {
  assert.equal(escXml(`A & B <tag> "aspas" 'simples'`), "A &amp; B &lt;tag&gt; &quot;aspas&quot; &apos;simples&apos;");
  assert.equal(escXml("a\u0000b\u000Bc\u001Fd\te\nf"), "abcd\te\nf");
  assert.equal(escXml("já &amp; escapado"), "já &amp;amp; escapado", "não confia em texto que parece escapado");
});

test("RSS 2.0: itens com link, guid, data e resumo escapados; feed vazio continua válido", () => {
  const posts = [
    { slug: "imposto-novo", titulo: "Imposto <novo> & o caixa", resumo: 'O que muda "na prática"', publicadoEm: "2026-12-10T12:00:00.000Z", atualizadoEm: "2026-12-10T13:00:00.000Z" },
    { slug: "vendas", titulo: "Vendas", resumo: "", publicadoEm: null, atualizadoEm: "2026-12-09T09:00:00.000Z" },
  ];
  const xml = montarRss(posts, "https://app.avanteza.com.br/blog");
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0"/);
  assert.match(xml, /<title>Imposto &lt;novo&gt; &amp; o caixa<\/title>/);
  assert.match(xml, /<link>https:\/\/app\.avanteza\.com\.br\/blog\/imposto-novo<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/app\.avanteza\.com\.br\/blog\/imposto-novo<\/guid>/);
  assert.match(xml, /<pubDate>Thu, 10 Dec 2026 12:00:00 GMT<\/pubDate>/);
  assert.match(xml, /<description>O que muda &quot;na prática&quot;<\/description>/);
  assert.match(xml, /<atom:link href="https:\/\/app\.avanteza\.com\.br\/blog\/rss\.xml" rel="self"/);
  assert.equal((xml.match(/<item>/g) ?? []).length, 2);
  assert.doesNotMatch(xml, /<novo>/);
  const vazio = montarRss([], "https://x.test/blog");
  assert.match(vazio, /<channel>[\s\S]*<\/channel><\/rss>$/);
  assert.doesNotMatch(vazio, /<item>|lastBuildDate/);
});

test("sitemap: a lista e cada post, com lastmod", () => {
  const xml = montarSitemap([{ slug: "a-b", titulo: "t", resumo: "", publicadoEm: "2026-12-10T12:00:00.000Z", atualizadoEm: "2026-12-11T08:00:00.000Z" }], "https://x.test/blog");
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<url><loc>https:\/\/x\.test\/blog<\/loc><lastmod>2026-12-10T12:00:00\.000Z<\/lastmod><\/url>/);
  assert.match(xml, /<url><loc>https:\/\/x\.test\/blog\/a-b<\/loc><lastmod>2026-12-11T08:00:00\.000Z<\/lastmod><\/url>/);
  assert.match(montarSitemap([], "https://x.test/blog"), /<url><loc>https:\/\/x\.test\/blog<\/loc><\/url>/);
});

test("datas por extenso em português, no dia de São Paulo; leitura pública nunca estoura", async () => {
  assert.equal(dataPorExtenso("2026-12-11T15:00:00.000Z"), "11 de dezembro de 2026");
  assert.equal(dataPorExtenso("2026-12-11T01:30:00.000Z"), "10 de dezembro de 2026", "01:30 UTC ainda é dia 10 em São Paulo");
  assert.equal(dataPorExtenso(null), "");
  assert.equal(dataPorExtenso("lixo"), "");
  assert.deepEqual(await tentar(async () => { throw Object.assign(new Error('relation "avanteza.blog_posts" does not exist'), { code: "42P01" }); }, []), []);
  assert.equal(await tentar(async () => 7, 0), 7);
});

test("agendamento: o campo datetime-local é o relógio de São Paulo, seja qual for o fuso do servidor", () => {
  assert.equal(horaSpParaDate("2026-12-15T09:30")!.toISOString(), "2026-12-15T12:30:00.000Z");
  assert.equal(horaSpParaDate("2026-12-31T22:00")!.toISOString(), "2027-01-01T01:00:00.000Z", "vira o ano em UTC");
  assert.equal(horaSpParaDate("2026-12-15T09:30:00")!.toISOString(), "2026-12-15T12:30:00.000Z", "com segundos");
  // Enquanto houve horário de verão (até 2019) o deslocamento era -02:00: a conta vem do fuso, não de um -3 fixo.
  assert.equal(horaSpParaDate("2018-12-15T09:30")!.toISOString(), "2018-12-15T11:30:00.000Z");
  for (const ruim of ["", "amanhã", "2026-12-15", "2026-13-01T10:00", "2026-02-31T10:00", "2026-12-15T25:00", "2026-12-15T09:30Z"]) assert.equal(horaSpParaDate(ruim), null, ruim);
  assert.equal(dateParaHoraSp(new Date("2026-12-15T12:30:00.000Z")), "2026-12-15T09:30");
  assert.equal(dateParaHoraSp(new Date("2027-01-01T01:05:00.000Z")), "2026-12-31T22:05");
  assert.equal(horaSpParaDate(dateParaHoraSp(new Date("2026-07-04T03:17:00.000Z")))!.toISOString(), "2026-07-04T03:17:00.000Z", "ida e volta");
});

test("acesso: quem vê o Marketing lê; rascunho é de administrador e membro; publicar e enviar só administrador", () => {
  const linha = (s: Session | null) => [podeVerMarketing(s), podeEscreverMarketing(s), podeGerirMarketing(s)];
  assert.deepEqual(linha(dono), [true, true, true]);
  assert.deepEqual(linha(membroConteudo), [true, true, false]);
  assert.deepEqual(linha(revisor), [true, false, false], "revisor só lê");
  assert.deepEqual(linha(membroSem), [false, false, false]);
  assert.deepEqual(linha(operador), [false, false, false]);
  assert.deepEqual(linha(cliente), [false, false, false]);
  assert.deepEqual(linha(null), [false, false, false]);
  // Os cartões do Blog e dos E-mails acompanham exatamente quem já via o departamento.
  for (const s of [dono, revisor, membroConteudo]) {
    const ids = departamento("marketing", s)!.modulos.map((m) => m.id);
    assert.ok(ids.includes("blog") && ids.includes("emails"), s.email);
  }
  for (const s of [membroSem, operador, cliente]) assert.equal(departamento("marketing", s), undefined, s.email);
  // As ações conferem o papel de novo (não confiam no botão escondido).
  const blog = ler("src/app/(equipe)/marketing/blog/actions.ts");
  const emails = ler("src/app/(equipe)/marketing/emails/actions.ts");
  for (const f of ["escreverComIaForm", "publicarForm", "adicionarFonteForm", "fontesSugeridasForm", "ligarFonteForm", "removerFonteForm", "buscarNoticiasForm", "salvarConfigForm"]) {
    assert.match(blog, new RegExp(`export async function ${f}\\([^)]*\\): Promise<void> \\{\\n  (const sess = )?await admin\\(`), `${f} exige administrador`);
  }
  for (const f of ["enviarTesteForm", "agendarForm", "enviarAgoraForm", "cancelarForm", "removerInscritoForm", "importarForm"]) {
    const corpo = emails.slice(emails.indexOf(`export async function ${f}(`));
    assert.match(corpo.slice(0, corpo.indexOf("\n}\n")), /const sess = await admin\(/, `${f} exige administrador`);
  }
  assert.match(emails, /consentimento: z\.literal\("on"\)/, "importar exige a confirmação também no servidor");
  assert.match(blog, /"blog_post_publicado"/);
  assert.match(blog, /"blog_post_fora_do_ar"/);
  assert.match(emails, /"email_campanha_teste"/);
});

test("menu: Blog e E-mails viram abas do Marketing e entram na busca; operador e cliente não veem", () => {
  const areas = areasVisiveis(dono);
  const onde = (p: string) => { const r = areaDoCaminho(areas, p); return r ? `${r.area.label}/${r.aba.label}` : null; };
  assert.equal(onde("/marketing"), "Marketing/Marketing");
  assert.equal(onde("/marketing/blog"), "Marketing/Blog");
  assert.equal(onde("/marketing/blog/0b1b33f5-f0e6-4ad9-8c2a-ff6a1f000001"), "Marketing/Blog");
  assert.equal(onde("/marketing/emails/nova"), "Marketing/E-mails");
  const hrefs = (s: Session) => paginasDoMenu(s).map((p) => p.href);
  for (const h of ["/marketing/blog", "/marketing/emails"]) {
    assert.ok(hrefs(dono).includes(h), h);
    assert.ok(hrefs(membroConteudo).includes(h), h);
    assert.ok(!hrefs(membroSem).includes(h), h);
    assert.ok(!hrefs(operador).includes(h), h);
  }
  assert.deepEqual(paginasDoMenu(cliente), []);
  assert.match(ler("src/app/(equipe)/marketing/blog/page.tsx"), /title="Blog"/);
  assert.match(ler("src/app/(equipe)/marketing/emails/page.tsx"), /<PageHeader title="E-mails"/);
  assert.match(ler("src/app/(equipe)/marketing/page.tsx"), /blogEmails\.map\(\(m\) => <ModuloCard/);
});

async function pedir(path: string, sess?: Session) {
  const headers: Record<string, string> = {};
  if (sess) headers.cookie = `${SESSION_COOKIE}=${await signSession(sess.email, undefined, undefined, sess.role, { name: sess.name, apps: sess.apps, clientIds: sess.clientIds })}`;
  return middleware(new NextRequest(new URL(path, "https://app.avanteza.com.br"), { headers }));
}

test("servidor: o blog é público; as telas da equipe pedem login; operador e cliente são barrados", async () => {
  for (const p of ["/blog", "/blog/um-post", "/blog/confirmar?t=abc", "/blog/sair?t=abc", "/blog/rss.xml", "/blog/sitemap.xml", "/api/blog/inscrever"]) {
    assert.equal((await pedir(p)).headers.get("location"), null, `${p} sem login`);
    assert.equal((await pedir(p, cliente)).headers.get("location"), null, `${p} com sessão de cliente`);
  }
  for (const p of ["/marketing/blog", "/marketing/blog/novo", "/marketing/emails", "/marketing/emails/nova"]) {
    assert.equal(new URL((await pedir(p)).headers.get("location")!).pathname, "/login", `${p} sem login`);
    assert.equal(decisaoOperador(p), "negar", p);
    assert.equal(new URL((await pedir(p, operador)).headers.get("location")!).pathname, "/sem-acesso", `${p} operador`);
    assert.equal(new URL((await pedir(p, cliente)).headers.get("location")!).pathname, "/mapa", `${p} cliente`);
    assert.equal((await pedir(p, dono)).headers.get("location"), null, `${p} administrador`);
  }
});

test("páginas públicas: sair só no envio do formulário, confirmar e sair fora do Google, campo-isca escondido", () => {
  const sair = ler("src/app/blog/sair/page.tsx");
  assert.doesNotMatch(sair, /@\/lib\/emails\/inscritos/, "abrir o link (GET) não descadastra: a página nem importa sair()");
  assert.match(sair, /<form action=\{sairDaLista\}>/);
  assert.match(sair, /Quer sair da lista\?/);
  assert.match(sair, /Pronto, você não recebe mais nossos e-mails\./);
  assert.match(sair, /robots: \{ index: false \}/);
  assert.match(ler("src/app/blog/sair/actions.ts"), /^"use server";[\s\S]*await sair\(/);
  const confirmar = ler("src/app/blog/confirmar/page.tsx");
  assert.match(confirmar, /robots: \{ index: false \}/);
  assert.match(confirmar, /Inscrição confirmada/);
  assert.match(confirmar, /Link inválido ou vencido/);
  assert.match(ler("src/app/blog/layout.tsx"), /robots: \{ index: true, follow: true \}/, "o blog aparece no Google (o resto da Central não)");

  const form = ler("src/components/blog/Inscricao.tsx");
  assert.match(form, /fetch\("\/api\/blog\/inscrever", \{\s*method: "POST"/);
  assert.match(form, /className="blog-isca" aria-hidden="true"/);
  assert.match(form, /name="site" type="text" tabIndex=\{-1\} autoComplete="off"/);
  assert.match(form, /Enviamos um e-mail para você confirmar a inscrição\./);
  assert.match(form, /Você recebe as novidades do blog e pode sair quando quiser\./);

  const post = ler("src/app/blog/[slug]/page.tsx");
  assert.match(post, /rel="noopener nofollow" target="_blank"/);
  assert.match(post, /"@type": "BlogPosting"/);
  assert.match(post, /replace\(\/<\/g, "\\\\u003c"\)/, "JSON-LD não deixa o texto fechar a tag script");
  assert.match(post, /alternates: \{ canonical: url \}/);
  assert.match(post, /Texto escrito com apoio de IA e revisado pela equipe Avanteza\./);
  assert.match(post, /if \(!post\) notFound\(\)/);
  // Leitura pública sempre por tentar(): tabela que não existe vira estado vazio, não erro 500.
  for (const f of ["src/app/blog/page.tsx", "src/app/blog/[slug]/page.tsx", "src/app/blog/confirmar/page.tsx", "src/app/blog/rss.xml/route.ts", "src/app/blog/sitemap.xml/route.ts"]) {
    assert.match(ler(f), /tentar(<[^>]+>)?\(/, f);
  }
  const campanha = ler("src/app/(equipe)/marketing/emails/[id]/page.tsx");
  assert.match(campanha, /<iframe[^>]*sandbox=""[^>]*srcDoc=\{previa\.html\}/, "prévia do e-mail isolada");
});

test("editor do post: os botões Salvar, Publicar e Descartar chegam à ação", () => {
  // Um campo chamado "id" esconde o `form.id`; o React então associa o botão clicado a um formulário que não existe
  // e o valor de `intencao` não vai no envio (tudo viraria "salvar"). Visto no navegador; o campo se chama post_id.
  const editor = ler("src/components/marketing/EditorPost.tsx");
  assert.doesNotMatch(editor, /<input[^>]*name="id"/, "campo \"id\" no formulário do editor some com o botão clicado");
  assert.match(editor, /name="post_id"/);
  for (const v of ["salvar", "publicar", "descartar"]) assert.match(editor, new RegExp(`name="intencao" value="${v}"`));
  assert.match(ler("src/app/(equipe)/marketing/blog/actions.ts"), /fd\.get\("post_id"\)[\s\S]{0,80}fd\.get\("intencao"\)/);
});

test("blog no site: em produção o endereço oficial é avanteza.com.br/blog; robots.txt só libera o blog e aponta o sitemap do site", async () => {
  const { blogUrl, BLOG_URL_SITE } = await import("../src/lib/blog/posts");
  assert.equal(BLOG_URL_SITE, "https://avanteza.com.br/blog");
  assert.equal(blogUrl({ VERCEL_ENV: "production" } as unknown as NodeJS.ProcessEnv), "https://avanteza.com.br/blog");
  assert.ok(blogUrl({ VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv).endsWith("/blog"));
  assert.notEqual(blogUrl({ VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv), BLOG_URL_SITE, "prévia não se passa pelo site");
  const robots = (await import("../src/app/robots")).default();
  assert.deepEqual(robots.rules, [{ userAgent: "*", allow: ["/blog", "/_next/static/"], disallow: "/" }]);
  assert.equal(robots.sitemap, "https://avanteza.com.br/blog/sitemap.xml");
  const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
  assert.ok(mw.includes("/^\\/robots\\.txt$/"), "robots.txt não pode cair no login");
});
