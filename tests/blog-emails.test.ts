// Blog e e-mails (12/2026): IA em cascata (gratuita primeiro, DeepSeek de reserva), leitor de RSS, Markdown seguro, motor de posts, inscritos com
// confirmação, fila de campanhas com limite diário e freio, webhook assinado. Sem chamada real: IA, feeds e envio de
// e-mail são falsos. Banco opcional (TEST_DATABASE_URL).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { extrairJson, iaGratuitaLigada, pedirIaGratis, IaIndisponivel, PROVEDORES_GRATIS, resumoTentativas } from "../src/lib/blog/ia";
import { lerFeed, textoLimpo, urlPublica } from "../src/lib/blog/rss";
import { markdownParaHtml, markdownParaTexto, minutosDeLeitura } from "../src/lib/blog/markdown";
import { slugDe, criarPost, publicarPost, postPublicado, postsPublicados, editarPost, mudarStatusPost, validarPost } from "../src/lib/blog/posts";
import { adicionarFonte, coletarNoticias, gerarPost, limparCorpo, rotinaBlog, salvarConfigBlog, lerConfigBlog, listarFontes, promptDoPost } from "../src/lib/blog/motor";
import { montarEmail } from "../src/lib/emails/modelo";
import { criarEnviadorAvulso, criarEnviadorDe, criarEnviadorResend, limiteDiario, provedoresDeEnvio, separarRemetente, pendenciasDeEnvio, remetenteMarketing, type EmailMarketing, type ResultadoEnvio } from "../src/lib/emails/provedor";
import { confirmar, contarInscritos, importarInscritos, inscrever, marcarProblema, normalizarEmail, sair } from "../src/lib/emails/inscritos";
import { agendarCampanha, cancelarCampanha, criarCampanha, criarCampanhaDoPost, deveFrear, enviarTeste, obterCampanha, processarFila, saldoDoDia, RESERVA_CONFIRMACOES } from "../src/lib/emails/campanhas";
import { assinaturaValida, marcaDoAviso, tokenAviso, tokenAvisoValido, tratarAviso, tratarEvento } from "../src/lib/emails/webhook";

const ENV_ENVIO = { RESEND_API_KEY: "re_teste", MKT_EMAIL_FROM: "Avanteza <novidades@news.avanteza.test>", MKT_EMAIL_LIMITE_DIA: "100" } as unknown as NodeJS.ProcessEnv;

function respostaIa(conteudo: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content: conteudo } }] }), { status, headers: { "Content-Type": "application/json" } });
}

// ─── IA gratuita ─────────────────────────────────────────────────────────────

test("IA do blog: gratuitas primeiro e DeepSeek por último (único pago); Anthropic e OpenAI fora; sem chave fica desligada", async () => {
  assert.deepEqual(PROVEDORES_GRATIS.map((p) => p.nome), ["groq", "gemini", "cerebras", "openrouter", "deepseek", "vercel-gateway"]);
  assert.deepEqual(PROVEDORES_GRATIS.filter((p) => p.pago).map((p) => p.nome), ["deepseek", "vercel-gateway"], "os pagos (DeepSeek direto e pelo gateway) ficam por último");
  assert.ok(PROVEDORES_GRATIS.find((p) => p.nome === "vercel-gateway")!.modelos.every((m) => m.startsWith("deepseek/")), "no gateway só DeepSeek");
  const fonte = readFileSync(new URL("../src/lib/blog/ia.ts", import.meta.url), "utf8");
  assert.ok(!/api\.anthropic\.com|api\.openai\.com|ANTHROPIC_API_KEY|OPENAI_API_KEY/i.test(fonte), "Anthropic e OpenAI não entram na IA do blog");
  assert.ok(PROVEDORES_GRATIS.find((p) => p.nome === "openrouter")!.modelos.every((m) => m.endsWith(":free")), "no OpenRouter só modelos :free");
  assert.equal(iaGratuitaLigada({} as NodeJS.ProcessEnv), false);
  assert.equal(iaGratuitaLigada({ ANTHROPIC_API_KEY: "x" } as unknown as NodeJS.ProcessEnv), false, "chave paga não liga o motor do blog");
  await assert.rejects(() => pedirIaGratis({ sistema: "s", usuario: "u" }, { env: {} as NodeJS.ProcessEnv }), IaIndisponivel);
});

test("IA do blog na Vercel sem chave nenhuma: usa o AI Gateway com o token OIDC; sem token ou sem crédito (402) não trava", async () => {
  const naVercel = { VERCEL: "1" } as unknown as NodeJS.ProcessEnv;
  assert.equal(iaGratuitaLigada(naVercel), true);
  const chamadas: { url: string; modelo: string; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    chamadas.push({ url: String(url), modelo: JSON.parse(String(init.body)).model, auth: new Headers(init.headers).get("authorization") });
    return respostaIa("texto");
  }) as unknown as typeof fetch;
  const r = await pedirIaGratis({ sistema: "s", usuario: "u" }, { env: naVercel, fetchImpl, tokenOidc: () => "oidc-do-pedido" });
  assert.deepEqual(r, { texto: "texto", provedor: "vercel-gateway", modelo: "deepseek/deepseek-v3.2" });
  assert.equal(chamadas[0].url, "https://ai-gateway.vercel.sh/v1/chat/completions");
  assert.equal(chamadas[0].auth, "Bearer oidc-do-pedido");

  chamadas.length = 0;
  await assert.rejects(() => pedirIaGratis({ sistema: "s", usuario: "u" }, { env: naVercel, fetchImpl, tokenOidc: () => null }), IaIndisponivel);
  assert.equal(chamadas.length, 0, "sem token OIDC nem chama o gateway");

  const semCredito = (async () => new Response("{}", { status: 402 })) as unknown as typeof fetch;
  await assert.rejects(() => pedirIaGratis({ sistema: "s", usuario: "u" }, { env: naVercel, fetchImpl: semCredito, tokenOidc: () => "t" }), IaIndisponivel);

  // O motivo de cada provedor vai no aviso, sem chave nem corpo da resposta.
  const motivo = async (deps: Parameters<typeof pedirIaGratis>[1]) =>
    pedirIaGratis({ sistema: "s", usuario: "u" }, deps).then(() => "", (e: IaIndisponivel) => resumoTentativas(e.tentativas));
  assert.equal(await motivo({ env: naVercel, fetchImpl, tokenOidc: () => null }), "vercel-gateway: sem chave ou token");
  assert.equal(await motivo({ env: naVercel, fetchImpl: semCredito, tokenOidc: () => "t" }), "vercel-gateway: sem crédito (402)");
  const foraDoAr = (async () => { throw new Error("timeout"); }) as unknown as typeof fetch;
  assert.equal(
    await motivo({ env: { VERCEL: "1", GROQ_API_KEY: "g" } as unknown as NodeJS.ProcessEnv, fetchImpl: foraDoAr, tokenOidc: () => "t" }),
    "groq: sem resposta; vercel-gateway: sem resposta",
  );

  // Com a chave do DeepSeek também configurada, o DeepSeek direto vem antes do gateway.
  chamadas.length = 0;
  await pedirIaGratis({ sistema: "s", usuario: "u" }, { env: { VERCEL: "1", DEEPSEEK_API_KEY: "k" } as unknown as NodeJS.ProcessEnv, fetchImpl, tokenOidc: () => "t" });
  assert.equal(chamadas[0].url, "https://api.deepseek.com/chat/completions");
});

test("IA gratuita: cai para o próximo modelo em 404, pula o provedor em 429 e usa o primeiro que responde", async () => {
  const chamadas: { url: string; modelo: string; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const modelo = JSON.parse(String(init.body)).model as string;
    chamadas.push({ url: String(url), modelo, auth: new Headers(init.headers).get("authorization") });
    if (String(url).includes("groq.com")) return new Response("{}", { status: modelo === "openai/gpt-oss-120b" ? 404 : 429 });
    return respostaIa("  olá  ");
  }) as unknown as typeof fetch;
  const env = { GROQ_API_KEY: "g", GEMINI_API_KEY: "m" } as unknown as NodeJS.ProcessEnv;
  const r = await pedirIaGratis({ sistema: "s", usuario: "u", json: true }, { env, fetchImpl });
  assert.deepEqual(r, { texto: "olá", provedor: "gemini", modelo: "gemini-3.5-flash" });
  assert.deepEqual(chamadas.map((c) => c.modelo), ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "gemini-3.5-flash"], "404 tenta o modelo seguinte; 429 abandona o Groq");
  assert.equal(chamadas[2].auth, "Bearer m");
  assert.ok(chamadas[2].url.startsWith("https://generativelanguage.googleapis.com/"));

  const tudoFora = (async () => new Response("erro com segredo", { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(() => pedirIaGratis({ sistema: "s", usuario: "u" }, { env, fetchImpl: tudoFora }), (e: unknown) => e instanceof IaIndisponivel && !/segredo/.test(e.message));
});

test("IA do blog: só com a chave do DeepSeek ele escreve, sem raciocínio; com gratuita configurada ele é a reserva; sem saldo (402) não trava", async () => {
  const chamadas: { url: string; corpo: Record<string, unknown>; auth: string | null }[] = [];
  const responder = (porUrl: (url: string) => Response) => (async (url: string, init: RequestInit) => {
    chamadas.push({ url: String(url), corpo: JSON.parse(String(init.body)), auth: new Headers(init.headers).get("authorization") });
    return porUrl(String(url));
  }) as unknown as typeof fetch;

  const soDeepseek = { DEEPSEEK_API_KEY: "chave-ds" } as unknown as NodeJS.ProcessEnv;
  assert.equal(iaGratuitaLigada(soDeepseek), true);
  const r = await pedirIaGratis({ sistema: "s", usuario: "u", json: true }, { env: soDeepseek, fetchImpl: responder(() => respostaIa("ok")) });
  assert.deepEqual(r, { texto: "ok", provedor: "deepseek", modelo: "deepseek-flash" });
  assert.equal(chamadas[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(chamadas[0].auth, "Bearer chave-ds");
  assert.deepEqual(chamadas[0].corpo.thinking, { type: "disabled" }, "raciocínio desligado para gastar menos");
  assert.deepEqual(chamadas[0].corpo.response_format, { type: "json_object" });

  // Gratuita configurada e respondendo: o DeepSeek nem é chamado.
  chamadas.length = 0;
  const comGratis = { GROQ_API_KEY: "g", DEEPSEEK_API_KEY: "chave-ds" } as unknown as NodeJS.ProcessEnv;
  assert.equal((await pedirIaGratis({ sistema: "s", usuario: "u" }, { env: comGratis, fetchImpl: responder(() => respostaIa("grátis")) })).provedor, "groq");
  assert.ok(chamadas.every((c) => !c.url.includes("deepseek")));
  assert.equal(chamadas[0].corpo.thinking, undefined, "o campo do DeepSeek não vai para os outros provedores");

  // Gratuita no limite (429): cai para o DeepSeek.
  chamadas.length = 0;
  const reserva = await pedirIaGratis({ sistema: "s", usuario: "u" }, { env: comGratis, fetchImpl: responder((u) => (u.includes("groq") ? new Response("{}", { status: 429 }) : respostaIa("reserva"))) });
  assert.equal(reserva.provedor, "deepseek");

  // DeepSeek sem saldo (402): erro claro, sem ecoar o corpo da resposta.
  await assert.rejects(
    () => pedirIaGratis({ sistema: "s", usuario: "u" }, { env: soDeepseek, fetchImpl: responder(() => new Response("saldo insuficiente chave-ds", { status: 402 })) }),
    (e: unknown) => e instanceof IaIndisponivel && e.tentativas[0].status === 402 && !/chave-ds/.test(e.message),
  );
});

test("extrairJson: aceita JSON puro, cercado por ```json e com texto em volta", () => {
  assert.deepEqual(extrairJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extrairJson('```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(extrairJson('Claro! Aqui está:\n{"a":3}\nEspero ter ajudado.'), { a: 3 });
  assert.throws(() => extrairJson("sem json"));
});

// ─── RSS ─────────────────────────────────────────────────────────────────────

const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Feed</title>
<item><title><![CDATA[Receita muda regra do Simples &amp; MEI]]></title><link>https://exemplo.com.br/noticia/simples?utm=1#topo</link>
<description><![CDATA[<p>O <b>governo</b> publicou&nbsp;nova regra.</p><script>alert(1)</script>]]></description><pubDate>Thu, 10 Dec 2026 12:00:00 -0300</pubDate></item>
<item><title>Link inseguro</title><link>http://exemplo.com.br/x</link></item>
<item><title>Endereço interno</title><link>https://192.168.0.1/x</link></item>
<item><title>Repetida</title><link>https://exemplo.com.br/noticia/simples?utm=1</link></item>
<item><title>Vendas do varejo sobem 2%</title><link>https://exemplo.com.br/varejo</link><description>Resumo &lt;i&gt;curto&lt;/i&gt;</description></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Post Atom</title><link rel="alternate" href="https://blog.exemplo.com/atom-1"/><summary>Resumo</summary><updated>2026-12-09T10:00:00Z</updated></entry></feed>`;

test("RSS: lê título, link https, resumo sem HTML e data; descarta http, IP e repetidos; entende Atom", () => {
  const itens = lerFeed(RSS);
  assert.deepEqual(itens.map((i) => i.titulo), ["Receita muda regra do Simples & MEI", "Vendas do varejo sobem 2%"]);
  assert.equal(itens[0].url, "https://exemplo.com.br/noticia/simples?utm=1");
  assert.equal(itens[0].resumo, "O governo publicou nova regra.");
  assert.equal(itens[0].publicadoEm, "2026-12-10T15:00:00.000Z");
  assert.equal(itens[1].resumo, "Resumo curto");
  assert.deepEqual(lerFeed(ATOM).map((i) => [i.titulo, i.url, i.publicadoEm]), [["Post Atom", "https://blog.exemplo.com/atom-1", "2026-12-09T10:00:00.000Z"]]);
  assert.equal(textoLimpo("a".repeat(500)).length, 400);
  for (const ruim of ["http://x.com/a", "https://localhost/a", "https://10.0.0.1/a", "https://interno/a", "https://u:s@x.com/a", "https://x.com:8443/a", "javascript:alert(1)", "https://servidor.internal/a"]) assert.equal(urlPublica(ruim), null, ruim);
  assert.equal(urlPublica("https://agenciasebrae.com.br/feed/"), "https://agenciasebrae.com.br/feed/");
});

// ─── Markdown ────────────────────────────────────────────────────────────────

test("Markdown seguro: HTML digitado vira texto, link só http(s), títulos, listas e ênfase", () => {
  const html = markdownParaHtml("# Título\n\nTexto com **negrito**, *itálico* e <script>alert(1)</script>.\n\n- um\n- dois\n\n1. passo\n2. outro\n\n> citação\n\n[ok](https://x.com/a?b=1&c=2) e [ruim](javascript:alert(1))\n\n### Sub");
  assert.match(html, /<h2>Título<\/h2>/);
  assert.match(html, /<strong>negrito<\/strong>, <em>itálico<\/em> e &lt;script&gt;alert\(1\)&lt;\/script&gt;\./);
  assert.match(html, /<ul><li>um<\/li><li>dois<\/li><\/ul>/);
  assert.match(html, /<ol><li>passo<\/li><li>outro<\/li><\/ol>/);
  assert.match(html, /<blockquote>citação<\/blockquote>/);
  assert.match(html, /<a href="https:\/\/x\.com\/a\?b=1&amp;c=2" rel="noopener nofollow" target="_blank">ok<\/a> e ruim/);
  assert.match(html, /<h3>Sub<\/h3>/);
  assert.ok(!/<script|javascript:/i.test(html));
  assert.equal(markdownParaHtml('<img src=x onerror="alert(1)">'), "<p>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>", "tag digitada não vira elemento");
  assert.equal(markdownParaTexto("## Oi\n\n**a** [b](https://c.com)"), "Oi\n\na b (https://c.com)");
  assert.equal(minutosDeLeitura("palavra ".repeat(450)), 2);
});

test("limparCorpo: tira links e endereços que a IA escreveu e o título de nível 1", () => {
  assert.equal(limparCorpo("# Título\n\nVeja [aqui](https://inventado.com/x) e https://outro.com/y agora.\n\n\n\n## Seção"), "Veja aqui e  agora.\n\n## Seção");
});

test("slug e validação do post", () => {
  assert.equal(slugDe("Receita muda o Simples: o que fazer? (2026)"), "receita-muda-o-simples-o-que-fazer-2026");
  assert.equal(slugDe("!!!"), "post");
  assert.ok(slugDe("a".repeat(200)).length <= 70);
  assert.match(validarPost({ titulo: "curto", resumo: "", corpoMd: "x".repeat(300) })!, /título/);
  assert.match(validarPost({ titulo: "Título bom o bastante", resumo: "", corpoMd: "curto" })!, /curto/);
  assert.equal(validarPost({ titulo: "Título bom o bastante", resumo: "r", corpoMd: "x".repeat(300) }), null);
});

test("prompt do post: manchetes numeradas, regras contra invenção e cópia, assuntos já publicados", () => {
  const p = promptDoPost("Linha X", [{ id: "1", fonte: "Sebrae", titulo: "MEI tem novo limite", resumo: "Resumo", url: "https://a.com/1" }], ["Post antigo"]);
  assert.match(p.sistema, /Linha editorial: Linha X/);
  assert.match(p.sistema, /Não invente número/);
  assert.match(p.sistema, /Não copie frases/);
  assert.match(p.usuario, /1\. \[Sebrae\] MEI tem novo limite\n {3}Resumo: Resumo/);
  assert.match(p.usuario, /não repita o assunto\):\n- Post antigo/);
  assert.ok(!p.usuario.includes("https://a.com/1"), "o endereço da fonte não vai para a IA (ela não escreve links)");
});

// ─── E-mail: modelo, provedor, webhook ───────────────────────────────────────

test("modelo do e-mail: escapa assunto, traz botão, link de saída e versão em texto; laranja só como fundo", () => {
  const { html, texto } = montarEmail({ assunto: "Novo <limite> do MEI", previa: "Prévia & tal", corpoMd: "Olá.\n\n## Seção\n\n- item", botao: { texto: "Ler no blog", url: "https://app.avanteza.com.br/blog/x" }, sairUrl: "https://app.avanteza.com.br/blog/sair?t=abc" });
  assert.match(html, /<h1[^>]*>Novo &lt;limite&gt; do MEI<\/h1>/);
  assert.match(html, /Prévia &amp; tal/);
  assert.match(html, /href="https:\/\/app\.avanteza\.com\.br\/blog\/x"[^>]*>Ler no blog</);
  assert.match(html, /href="https:\/\/app\.avanteza\.com\.br\/blog\/sair\?t=abc"[^>]*>Sair da lista</);
  assert.match(html, /background:#FF6A1F;border-radius:999px/);
  assert.ok(!/color:#FF6A1F[^"]*"[^>]*>[^<]*[a-zA-Z]{2,}/.test(html.replace(/<span style="color:#FF6A1F">\.<\/span>/, "")), "laranja nunca é cor de texto (só o ponto da marca)");
  assert.ok(!/Manrope|Poppins|Inter\b/.test(html));
  assert.match(texto, /Ler no blog: https:\/\/app\.avanteza\.com\.br\/blog\/x/);
  assert.match(texto, /Sair da lista: https:\/\/app\.avanteza\.com\.br\/blog\/sair\?t=abc/);
  assert.equal(montarEmail({ assunto: "Assunto", corpoMd: "x", botao: { texto: "b", url: "javascript:alert(1)" }, sairUrl: "https://a.b/s" }).html.includes("javascript:"), false);
});

test("provedor: sem MKT_EMAIL_FROM usa novidades@ (nunca o remetente dos alertas); sem chave não envia; cabeçalhos de saída com um clique", async () => {
  const soChave = { RESEND_API_KEY: "x", ALERT_EMAIL_FROM: "Avanteza <alertas@avanteza.com.br>" } as unknown as NodeJS.ProcessEnv;
  assert.deepEqual(pendenciasDeEnvio(soChave), []);
  assert.equal(remetenteMarketing(soChave), "Avanteza <novidades@avanteza.com.br>");
  assert.equal(remetenteMarketing({ MKT_EMAIL_FROM: "Avanteza <news@news.avanteza.com.br>" } as unknown as NodeJS.ProcessEnv), "Avanteza <news@news.avanteza.com.br>");
  assert.deepEqual(pendenciasDeEnvio({} as NodeJS.ProcessEnv), ["RESEND_API_KEY"]);
  let deFrom = "";
  await criarEnviadorResend({ env: soChave, fetchImpl: (async (_u: string, init: RequestInit) => { deFrom = JSON.parse(String(init.body)).from; return new Response(JSON.stringify({ id: "x" })); }) as unknown as typeof fetch })({ para: "a@b.com", assunto: "s", html: "h", texto: "t" });
  assert.equal(deFrom, "Avanteza <novidades@avanteza.com.br>");
  assert.equal(limiteDiario({} as NodeJS.ProcessEnv), 100);
  assert.equal(limiteDiario({ MKT_EMAIL_LIMITE_DIA: "3000" } as unknown as NodeJS.ProcessEnv), 3000);
  let chamou = 0;
  const semChave = criarEnviadorResend({ env: { ALERT_EMAIL_FROM: "alertas@avanteza.com.br" } as unknown as NodeJS.ProcessEnv, fetchImpl: (async () => { chamou++; return new Response("{}"); }) as unknown as typeof fetch });
  assert.equal((await semChave({ para: "a@b.com", assunto: "s", html: "h", texto: "t" })).ok, false);
  assert.equal(chamou, 0);

  let corpo: Record<string, unknown> = {};
  const enviar = criarEnviadorResend({ env: ENV_ENVIO, fetchImpl: (async (_u: string, init: RequestInit) => { corpo = JSON.parse(String(init.body)); return new Response(JSON.stringify({ id: "em_1" }), { status: 200 }); }) as unknown as typeof fetch });
  assert.deepEqual(await enviar({ para: "a@b.com", assunto: "s", html: "h", texto: "t", sairUrl: "https://x.y/api/blog/sair?t=1" }), { ok: true, id: "em_1" });
  assert.equal(corpo.from, "Avanteza <novidades@news.avanteza.test>");
  assert.deepEqual(corpo.headers, { "List-Unsubscribe": "<https://x.y/api/blog/sair?t=1>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  const com = (status: number) => criarEnviadorResend({ env: ENV_ENVIO, fetchImpl: (async () => new Response("{}", { status })) as unknown as typeof fetch })({ para: "a@b.com", assunto: "s", html: "h", texto: "t" });
  assert.equal((await com(429)).limite, true);
  assert.equal((await com(422)).definitivo, true);
  assert.equal((await com(403)).limite, true, "chave ou remetente recusado para a fila em vez de queimar os envios");
});

test("webhook: assinatura Svix conferida (segredo, corpo e relógio); freio da campanha", () => {
  const segredo = "whsec_" + Buffer.from("chave-de-teste-123").toString("base64");
  const corpo = JSON.stringify({ type: "email.bounced" });
  const ts = "1796990000";
  const sig = "v1," + createHmac("sha256", Buffer.from("chave-de-teste-123")).update(`msg_1.${ts}.${corpo}`).digest("base64");
  const h = { id: "msg_1", timestamp: ts, assinatura: `v1,invalida ${sig}` };
  assert.equal(assinaturaValida(segredo, h, corpo, Number(ts) + 10), true);
  assert.equal(assinaturaValida(segredo, h, corpo + " ", Number(ts) + 10), false, "corpo alterado");
  assert.equal(assinaturaValida("whsec_" + Buffer.from("outra").toString("base64"), h, corpo, Number(ts) + 10), false, "segredo errado");
  assert.equal(assinaturaValida(segredo, h, corpo, Number(ts) + 3600), false, "pedido antigo (repetição)");
  assert.equal(assinaturaValida(segredo, { ...h, assinatura: null }, corpo, Number(ts)), false);

  assert.equal(deveFrear({ fila: 0, enviados: 30, erros: 0, devolvidos: 10, reclamacoes: 0 }), null, "amostra pequena não freia");
  assert.match(deveFrear({ fila: 0, enviados: 100, erros: 0, devolvidos: 5, reclamacoes: 0 })!, /devoluções/);
  assert.match(deveFrear({ fila: 0, enviados: 1000, erros: 0, devolvidos: 10, reclamacoes: 4 })!, /spam/);
  assert.equal(deveFrear({ fila: 0, enviados: 1000, erros: 0, devolvidos: 30, reclamacoes: 2 }), null);
});

test("e-mail: normalização recusa endereço malformado", () => {
  assert.equal(normalizarEmail("  Fulano@Empresa.COM.br "), "fulano@empresa.com.br");
  for (const ruim of ["", "a@b", "a b@c.com", "a@@b.com", "a..b@c.com", "@b.com", "a@b.c", "<script>@x.com"]) assert.equal(normalizarEmail(ruim), null, ruim);
});

// ─── Com banco ───────────────────────────────────────────────────────────────

const db = { skip: !HAS_DB && "sem TEST_DATABASE_URL" } as const;
before(async () => { if (HAS_DB) await resetSchema(); });
after(async () => { if (HAS_DB) await closeDb(); });

const CORPO_IA = "A Receita publicou uma regra nova para o Simples, segundo a Agência Sebrae. Veja [o texto](https://inventado.com/lei).\n\n## O que muda\n\n" + "A mudança afeta o cálculo mensal das empresas e a fonte não informa a data de início. ".repeat(6) + "\n\n## O que fazer agora\n\n- Fale com o contador\n- Confira o faturamento\n- Revise os preços";
const saidaIa = (noticias: number[]) => JSON.stringify({ noticias, titulo: "Simples Nacional tem regra nova: o que muda", resumo: "A Receita mudou uma regra do Simples. Entenda o efeito no seu caixa.", corpo: CORPO_IA });
const ENV_IA = { GROQ_API_KEY: "g" } as unknown as NodeJS.ProcessEnv;
const FEED = [
  { titulo: "Receita muda regra do Simples", url: "https://fonte.com.br/simples", resumo: "Nova regra publicada.", publicadoEm: new Date().toISOString() },
  { titulo: "Varejo cresce 2% no mês", url: "https://fonte.com.br/varejo", resumo: "Dados do IBGE.", publicadoEm: new Date().toISOString() },
  { titulo: "Pix parcelado chega às lojas", url: "https://fonte.com.br/pix", resumo: "Novidade do BC.", publicadoEm: new Date().toISOString() },
];

test("motor: coleta sem repetir, gera post como rascunho com fontes reais e sem link inventado; nada público até aprovar", db, async () => {
  assert.equal((await gerarPost({ env: {} as NodeJS.ProcessEnv })).ok, false, "sem chave de IA o motor não escreve");
  assert.deepEqual(await adicionarFonte({ nome: "Ruim", url: "http://inseguro.com/feed" }), { ok: false, erro: "Endereço inválido. Use o link https do feed (RSS)." });
  assert.equal((await adicionarFonte({ nome: "Fonte Teste", url: "https://fonte.com.br/feed" })).ok, true);
  assert.equal((await adicionarFonte({ nome: "Fonte Fora", url: "https://fora.com.br/feed" })).ok, true);
  const baixar = async (u: string) => { if (u.includes("fora.com.br")) throw new Error("O feed respondeu 500."); return FEED; };
  assert.deepEqual(await coletarNoticias({ baixar }), { fontes: 2, novas: 3, falhas: 1 });
  assert.deepEqual(await coletarNoticias({ baixar }), { fontes: 2, novas: 0, falhas: 1 }, "segunda coleta não duplica");
  const fontes = await listarFontes();
  assert.equal(fontes.find((f) => f.nome === "Fonte Fora")!.erro, "O feed respondeu 500.");
  assert.equal(fontes.find((f) => f.nome === "Fonte Teste")!.erro, null);

  let pedido = "";
  const fetchImpl = (async (_u: string, init: RequestInit) => { pedido = String(init.body); return respostaIa("```json\n" + saidaIa([1, 99]) + "\n```"); }) as unknown as typeof fetch;
  const r = await gerarPost({ env: ENV_IA, fetchImpl }, { por: "dono@avanteza.test" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.publicado, false);
  assert.equal(r.post.status, "rascunho");
  assert.equal(r.post.origem, "ia");
  assert.equal(r.post.modelo, "groq/openai/gpt-oss-120b");
  assert.equal(r.post.fontes.length, 1, "número de manchete que não existe é ignorado");
  assert.ok(FEED.some((f) => f.url === r.post.fontes[0].url), "a fonte é uma manchete real da lista");
  assert.ok(!r.post.corpoMd.includes("inventado.com") && !/\]\(/.test(r.post.corpoMd), "links escritos pela IA saem do texto");
  assert.match(JSON.parse(pedido).messages[1].content, /Receita muda regra do Simples/);
  assert.equal(await postPublicado(r.post.slug), null, "rascunho não aparece no blog");
  assert.equal((await postsPublicados()).length, 0);
  const [{ n }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.blog_noticias where post_id = $1", [r.post.id]);
  assert.equal(n, 1, "a manchete usada fica marcada e não é reaproveitada");

  const fora = (async () => respostaIa("não sei")) as unknown as typeof fetch;
  await rawQuery("update avanteza.blog_noticias set post_id = null");
  const ruim = await gerarPost({ env: ENV_IA, fetchImpl: fora });
  assert.deepEqual([ruim.ok, !ruim.ok && ruim.motivo], [false, "resposta_invalida"]);
  const semFonte = await gerarPost({ env: ENV_IA, fetchImpl: (async () => respostaIa(saidaIa([42]))) as unknown as typeof fetch });
  assert.deepEqual([semFonte.ok, !semFonte.ok && semFonte.motivo], [false, "resposta_invalida"], "post sem fonte real é recusado");

  const pub = await publicarPost(r.post.id, "dono@avanteza.test");
  assert.equal(pub!.status, "publicado");
  assert.equal((await postPublicado(r.post.slug))!.titulo, "Simples Nacional tem regra nova: o que muda");
  const editado = await editarPost(r.post.id, { titulo: "Outro título depois de publicado", resumo: "r", corpoMd: CORPO_IA });
  assert.equal(editado!.slug, r.post.slug, "o endereço não muda depois de publicado");
  await mudarStatusPost(r.post.id, "descartado");
  assert.equal(await postPublicado(r.post.slug), null, "tirado do ar some do blog");
  assert.equal(await postPublicado("../../etc"), null);
});

test("rotina do blog: respeita posts por dia, é idempotente no dia e só publica sozinha se o dono ligar", db, async () => {
  await rawQuery("delete from avanteza.blog_posts");
  await rawQuery("update avanteza.blog_noticias set post_id = null");
  const MAIS = ["Juros caem pela terceira vez", "Crédito para pequenas empresas cresce", "Nova regra de nota fiscal em janeiro"].map((titulo, i) => ({ titulo, url: `https://fonte.com.br/mais-${i}`, resumo: "Resumo.", publicadoEm: new Date().toISOString() }));
  const baixar = async () => [...FEED, ...MAIS];
  let chamadasIa = 0;
  const fetchImpl = (async () => { chamadasIa++; return respostaIa(saidaIa([chamadasIa])); }) as unknown as typeof fetch;
  const deps = { env: ENV_IA, fetchImpl, baixar };
  const cfg = await lerConfigBlog();
  assert.deepEqual([cfg.motorAtivo, cfg.postsPorDia, cfg.publicarSozinho], [true, 1, false], "padrão: 1 post por dia, parado em Para aprovar");

  const r1 = await rotinaBlog(deps);
  assert.equal(r1.gerados, 1);
  const r2 = await rotinaBlog(deps);
  assert.equal(r2.gerados, 0, "segunda rodada no mesmo dia não escreve de novo");
  assert.equal(chamadasIa, 1);
  assert.equal((await postsPublicados()).length, 0);
  const [aviso] = await rawQuery<{ titulo: string; link: string }>("select titulo, link from avanteza.notificacoes where tipo = 'blog_para_aprovar'");
  assert.deepEqual(aviso, { titulo: "Post do blog para aprovar", link: "/marketing/blog" });

  await salvarConfigBlog({ ...cfg, postsPorDia: 2, publicarSozinho: true }, "dono@avanteza.test");
  const r3 = await rotinaBlog(deps);
  assert.equal(r3.gerados, 1, "completa até 2 no dia: " + JSON.stringify(r3));

  // Com menos de 3 manchetes novas o motor não escreve (não força assunto).
  await rawQuery("update avanteza.blog_noticias set post_id = (select id from avanteza.blog_posts limit 1) where id in (select id from avanteza.blog_noticias where post_id is null offset 2)");
  await salvarConfigBlog({ ...cfg, postsPorDia: 5 }, "dono@avanteza.test");
  const pouco = await rotinaBlog({ ...deps, baixar: async () => [] });
  assert.equal(pouco.gerados, 0);
  assert.match(pouco.erro!, /Poucas notícias/);
  const falhas = await rawQuery<{ titulo: string; corpo: string }>("select titulo, corpo from avanteza.notificacoes where tipo = 'blog_motor_falhou'");
  assert.equal(falhas.length, 1, "falha sem nenhum post avisa no sino");
  assert.match(falhas[0].corpo, /Poucas notícias/);
  await rotinaBlog({ ...deps, baixar: async () => [] });
  assert.equal((await rawQuery("select 1 from avanteza.notificacoes where tipo = 'blog_motor_falhou'")).length, 1, "um aviso por dia");
  assert.equal((await postsPublicados()).length, 1, "com a chave ligada pelo dono, publica sozinho");
  await salvarConfigBlog({ ...cfg, motorAtivo: false }, "dono@avanteza.test");
  assert.equal((await rotinaBlog(deps)).pulado, "motor desligado");
  await salvarConfigBlog(cfg, "dono@avanteza.test");
});

test("inscrição: pendente até confirmar; resposta igual para repetido; sair vale para sempre; importação não ressuscita quem saiu", db, async () => {
  const enviados: EmailMarketing[] = [];
  const enviar = async (m: EmailMarketing): Promise<ResultadoEnvio> => { enviados.push(m); return { ok: true, id: `em_${enviados.length}` }; };
  assert.deepEqual(await inscrever({ email: "não é e-mail" }, { enviar }), { ok: false, erro: "Confira o e-mail digitado." });
  assert.deepEqual(await inscrever({ email: " Ana@Loja.com.br ", nome: "Ana" }, { enviar }), { ok: true, estado: "confirmar" });
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].para, "ana@loja.com.br");
  assert.match(enviados[0].html, /Confirmar inscrição/);
  const [linha] = await rawQuery<{ status: string; token: string }>("select status, token from avanteza.email_inscritos where email = 'ana@loja.com.br'");
  assert.equal(linha.status, "pendente");
  assert.ok(enviados[0].html.includes(`/blog/confirmar?t=${linha.token}`));
  await inscrever({ email: "ana@loja.com.br" }, { enviar });
  assert.equal(enviados.length, 1, "clique repetido em menos de 10 min não reenvia a confirmação");

  assert.equal(await confirmar("token-que-nao-existe-123"), false);
  assert.equal(await confirmar("x"), false);
  assert.equal(await confirmar(linha.token), true);
  assert.deepEqual(await inscrever({ email: "ana@loja.com.br" }, { enviar }), { ok: true, estado: "ja_ativo" });
  assert.equal((await contarInscritos()).ativo, 1);

  assert.equal(await sair(linha.token), true);
  assert.equal((await contarInscritos()).descadastrado, 1);
  assert.equal(await confirmar(linha.token), false, "link de confirmação antigo não reativa quem saiu");

  const imp = await importarInscritos("bia@x.com; CAIO@y.com.br, ana@loja.com.br\nlixo@ bia@x.com <dani@z.com>", "dono@avanteza.test");
  assert.deepEqual(imp, { novos: 3, ignorados: 1, invalidos: 1 });
  assert.equal((await contarInscritos()).ativo, 3);
  assert.equal((await rawQuery<{ status: string }>("select status from avanteza.email_inscritos where email = 'ana@loja.com.br'"))[0].status, "descadastrado");

  assert.equal(await marcarProblema("bia@x.com", "devolvido"), true);
  assert.equal((await importarInscritos("bia@x.com", "dono@avanteza.test")).novos, 0, "devolvido não volta por importação");
});

test("fila: só inscritos ativos, uma vez por pessoa, limite diário, freio por devolução e cabeçalho de saída", db, async () => {
  await rawQuery("delete from avanteza.email_inscritos");
  const lista = Array.from({ length: 130 }, (_, i) => `pessoa${i}@empresa${i}.com.br`).join("\n");
  assert.equal((await importarInscritos(lista, "dono@avanteza.test")).novos, 130);
  await inscrever({ email: "pendente@x.com" }, {});
  const enviados: EmailMarketing[] = [];
  const enviar = async (m: EmailMarketing): Promise<ResultadoEnvio> => { enviados.push(m); return { ok: true, id: `em_${enviados.length}` }; };

  const c = await criarCampanha({ assunto: "Novidades da semana", corpoMd: "Olá, veja o que mudou para a sua empresa nesta semana.", por: "dono@avanteza.test" });
  assert.match((await agendarCampanha(c.id, new Date(), "dono@avanteza.test", {} as NodeJS.ProcessEnv)).erro!, /RESEND_API_KEY/, "sem chave da Resend não agenda");
  assert.equal((await enviarTeste(c.id, "dono@avanteza.test", { enviar })).ok, true);
  assert.match(enviados[0].assunto, /^\[Teste\] /);
  enviados.length = 0;
  assert.deepEqual(await processarFila(5000, { enviar, env: ENV_ENVIO }), { campanhas: 0, enviados: 0, erros: 0, pausadas: 0, concluidas: 0, saldo: 100 - RESERVA_CONFIRMACOES }, "rascunho não é enviado");

  assert.equal((await agendarCampanha(c.id, new Date(Date.now() + 3600_000), "dono@avanteza.test", ENV_ENVIO)).ok, true);
  assert.equal((await processarFila(5000, { enviar, env: ENV_ENVIO })).enviados, 0, "agendada para o futuro espera");
  assert.equal((await agendarCampanha(c.id, new Date(Date.now() - 1000), "dono@avanteza.test", ENV_ENVIO)).ok, true);

  const r1 = await processarFila(20_000, { enviar, env: ENV_ENVIO });
  assert.equal(r1.enviados, 100 - RESERVA_CONFIRMACOES, "para no limite do dia (com a reserva das confirmações)");
  assert.equal(r1.saldo, 0);
  assert.equal(new Set(enviados.map((e) => e.para)).size, 90, "ninguém recebe duas vezes");
  assert.ok(!enviados.some((e) => e.para === "pendente@x.com"), "quem não confirmou não recebe");
  assert.match(enviados[0].sairUrl!, /\/api\/blog\/sair\?t=/);
  assert.match(enviados[0].html, /\/blog\/sair\?t=/);
  let camp = (await obterCampanha(c.id))!;
  assert.deepEqual([camp.status, camp.numeros.enviados, camp.numeros.fila], ["enviando", 90, 40]);
  assert.equal((await processarFila(5000, { enviar, env: ENV_ENVIO })).enviados, 0, "mesmo dia: não passa do limite");
  assert.equal((await saldoDoDia(ENV_ENVIO)).saldo, 0);

  // Quem sai da lista com a campanha em andamento deixa a fila na hora.
  const [naFila] = await rawQuery<{ token: string; email: string }>("select i.token, i.email from avanteza.email_envios e join avanteza.email_inscritos i on i.id = e.inscrito_id where e.campanha_id = $1 and e.status = 'fila' limit 1", [c.id]);
  await sair(naFila.token);
  assert.equal((await obterCampanha(c.id))!.numeros.fila, 39);

  // Dia seguinte: o resto sai e a campanha conclui.
  const amanha = () => new Date(Date.now() + 25 * 3600_000);
  const r2 = await processarFila(20_000, { enviar, env: ENV_ENVIO, agora: amanha });
  assert.deepEqual([r2.enviados, r2.concluidas], [39, 1]);
  assert.ok(!enviados.some((e) => e.para === naFila.email));
  camp = (await obterCampanha(c.id))!;
  assert.deepEqual([camp.status, camp.numeros.enviados, camp.numeros.fila], ["enviada", 129, 0]);

  // Freio: devoluções acima de 4% pausam a campanha em andamento e avisam o dono.
  await rawQuery("delete from avanteza.email_envios");
  const c2 = await criarCampanha({ assunto: "Segunda campanha", corpoMd: "Texto da segunda campanha, com tamanho suficiente para passar.", por: "dono@avanteza.test" });
  await agendarCampanha(c2.id, new Date(Date.now() - 1000), "dono@avanteza.test", { ...ENV_ENVIO, MKT_EMAIL_LIMITE_DIA: "60" } as unknown as NodeJS.ProcessEnv);
  const r3 = await processarFila(20_000, { enviar, env: { ...ENV_ENVIO, MKT_EMAIL_LIMITE_DIA: "60" } as unknown as NodeJS.ProcessEnv });
  assert.equal(r3.enviados, 50);
  const alvos = await rawQuery<{ email: string; provedor_id: string }>("select i.email, e.provedor_id from avanteza.email_envios e join avanteza.email_inscritos i on i.id = e.inscrito_id where e.campanha_id = $1 and e.status = 'enviado' limit 3", [c2.id]);
  for (const a of alvos) assert.deepEqual(await tratarEvento({ type: "email.bounced", data: { email_id: a.provedor_id, to: [a.email], bounce: { type: "Permanent" } } }), { tratado: true, tipo: "email.bounced", afetados: 1 });
  assert.deepEqual(await tratarEvento({ type: "email.bounced", data: { to: ["pessoa99@empresa99.com.br"], bounce: { type: "Transient" } } }), { tratado: false, tipo: "email.bounced" }, "devolução temporária não tira da lista");
  assert.deepEqual(await tratarEvento({ type: "email.delivered", data: { to: ["x@y.com"] } }), { tratado: false, tipo: "email.delivered" });
  camp = (await obterCampanha(c2.id))!;
  assert.equal(camp.status, "pausada", "3 devoluções em 50 (6%) pausam a campanha");
  assert.match(camp.motivoPausa!, /devoluções/);
  assert.equal(camp.numeros.devolvidos, 3);
  assert.equal((await contarInscritos()).devolvido, 3);
  assert.equal((await processarFila(5000, { enviar, env: ENV_ENVIO, agora: amanha })).enviados, 0, "pausada não envia");
  assert.equal((await rawQuery("select 1 from avanteza.notificacoes where tipo = 'email_campanha_pausada'")).length, 1);
  assert.equal(await cancelarCampanha(c2.id, "dono@avanteza.test"), true);
  assert.equal((await obterCampanha(c2.id))!.numeros.fila, 0);

  // Reclamação de spam tira da lista para sempre.
  await tratarEvento({ type: "email.complained", data: { to: "pessoa100@empresa100.com.br" } });
  assert.equal((await rawQuery<{ status: string }>("select status from avanteza.email_inscritos where email = 'pessoa100@empresa100.com.br'"))[0].status, "reclamou");
});

test("fila: limite do provedor (429) para a rodada sem marcar erro; endereço recusado sai como erro", db, async () => {
  await rawQuery("delete from avanteza.email_envios");
  await rawQuery("delete from avanteza.email_inscritos");
  await importarInscritos("a@um.com b@dois.com c@tres.com", "dono@avanteza.test");
  const c = await criarCampanha({ assunto: "Campanha com falhas", corpoMd: "Texto da campanha com tamanho suficiente para a validação.", por: "dono@avanteza.test" });
  await agendarCampanha(c.id, new Date(Date.now() - 1000), "dono@avanteza.test", ENV_ENVIO);
  const limite = await processarFila(5000, { env: ENV_ENVIO, enviar: async () => ({ ok: false, limite: true }) });
  assert.deepEqual([limite.enviados, limite.erros], [0, 0]);
  assert.equal((await obterCampanha(c.id))!.numeros.fila, 3, "ninguém perde a vez por causa do limite");
  const r = await processarFila(5000, { env: ENV_ENVIO, enviar: async (m) => (m.para === "b@dois.com" ? { ok: false, definitivo: true, erro: "Endereço recusado (422)." } : { ok: true, id: "x" }) });
  assert.deepEqual([r.enviados, r.erros, r.concluidas], [2, 1, 1]);
  assert.deepEqual((await obterCampanha(c.id))!.numeros, { fila: 0, enviados: 2, erros: 1, devolvidos: 0, reclamacoes: 0 });
});

test("fila: duas rodadas ao mesmo tempo não mandam em dobro; reserva presa vira erro e não é reenviada", db, async () => {
  await rawQuery("delete from avanteza.email_envios");
  await rawQuery("delete from avanteza.email_inscritos");
  await importarInscritos(Array.from({ length: 30 }, (_, i) => `dupla${i}@empresa.com.br`).join(" "), "dono@avanteza.test");
  const c = await criarCampanha({ assunto: "Campanha em paralelo", corpoMd: "Texto da campanha com tamanho suficiente para a validação passar.", por: "dono@avanteza.test" });
  await agendarCampanha(c.id, new Date(Date.now() - 1000), "dono@avanteza.test", ENV_ENVIO);
  const recebidos: string[] = [];
  const enviar = async (m: EmailMarketing): Promise<ResultadoEnvio> => { await new Promise((r) => setTimeout(r, 5)); recebidos.push(m.para); return { ok: true, id: "x" }; };
  const [a, b] = await Promise.all([processarFila(20_000, { enviar, env: ENV_ENVIO }), processarFila(20_000, { enviar, env: ENV_ENVIO })]);
  assert.equal(a.enviados + b.enviados, 30);
  assert.equal(new Set(recebidos).size, recebidos.length, "ninguém recebeu duas vezes");
  assert.equal(recebidos.length, 30);
  assert.equal((await obterCampanha(c.id))!.status, "enviada");

  // Rodada interrompida no meio de um envio: a reserva antiga vira erro, sem reenviar.
  const c2 = await criarCampanha({ assunto: "Campanha interrompida", corpoMd: "Texto da campanha com tamanho suficiente para a validação passar.", por: "dono@avanteza.test" });
  await agendarCampanha(c2.id, new Date(Date.now() - 1000), "dono@avanteza.test", ENV_ENVIO);
  await processarFila(5000, { env: ENV_ENVIO, enviar: async () => ({ ok: false, limite: true }) });
  await rawQuery("update avanteza.email_envios set status = 'enviando', enviado_em = now() - interval '20 minutes' where campanha_id = $1 and inscrito_id = (select inscrito_id from avanteza.email_envios where campanha_id = $1 limit 1)", [c2.id]);
  recebidos.length = 0;
  await processarFila(20_000, { enviar, env: ENV_ENVIO });
  assert.equal(recebidos.length, 29);
  assert.deepEqual((await obterCampanha(c2.id))!.numeros, { fila: 0, enviados: 29, erros: 1, devolvidos: 0, reclamacoes: 0 });
});

test("campanha a partir do post: resumo + botão para o blog, uma por post", db, async () => {
  const post = await criarPost({ titulo: "Como organizar o caixa da empresa em dezembro", resumo: "Três passos para fechar o ano no azul.", corpoMd: "Dezembro aperta o caixa de quase toda empresa.\n\nO décimo terceiro e os impostos chegam juntos.\n\n## Passo 1\n\n" + "Separe as contas. ".repeat(20) });
  const pub = (await publicarPost(post.id, "dono@avanteza.test"))!;
  const c = await criarCampanhaDoPost(pub, "dono@avanteza.test");
  assert.equal(c.assunto, pub.titulo);
  assert.match(c.corpoMd, /^Três passos para fechar o ano no azul\.\n\nDezembro aperta/);
  assert.ok(!c.corpoMd.includes("Passo 1"), "o e-mail traz a abertura, não o post inteiro");
  assert.equal((await criarCampanhaDoPost(pub, "dono@avanteza.test")).id, c.id, "não duplica a campanha do mesmo post");
  let html = "";
  await enviarTeste(c.id, "dono@avanteza.test", { enviar: async (m) => { html = m.html; return { ok: true }; } });
  assert.match(html, new RegExp(`/blog/${pub.slug}"[^>]*>Ler no blog<`));
});

test("rotas novas: cron exige CRON_SECRET, webhook sem segredo responde 503, crons registrados e blog público no middleware", async () => {
  const cron = readFileSync(new URL("../src/app/api/cron/[job]/route.ts", import.meta.url), "utf8");
  assert.match(cron, /blog: \(\) => rotinaBlog\(\)/);
  assert.match(cron, /emails: \(\) => processarFila\(/);
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { crons: { path: string }[] };
  for (const p of ["/api/cron/blog", "/api/cron/emails"]) assert.ok(vercel.crons.some((c) => c.path === p), p);
  const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
  assert.ok(mw.includes("/^\\/blog(\\/|$)/") && mw.includes("/^\\/api\\/blog\\//"));
  assert.ok(!/\/\^\\\/marketing/.test(mw.split("const PUBLIC")[1].split("];")[0]), "as telas da equipe continuam exigindo sessão");

  const antes = process.env.RESEND_WEBHOOK_SECRET;
  delete process.env.RESEND_WEBHOOK_SECRET;
  const { POST } = await import("../src/app/api/webhooks/resend/route");
  const { NextRequest } = await import("next/server");
  assert.equal((await POST(new NextRequest("https://app.test/api/webhooks/resend", { method: "POST", body: "{}" }))).status, 503);
  process.env.RESEND_WEBHOOK_SECRET = "whsec_" + Buffer.from("k").toString("base64");
  assert.equal((await POST(new NextRequest("https://app.test/api/webhooks/resend", { method: "POST", body: "{}" }))).status, 401, "sem assinatura válida: 401");
  if (antes === undefined) delete process.env.RESEND_WEBHOOK_SECRET; else process.env.RESEND_WEBHOOK_SECRET = antes;
});


// ─── Rodízio de provedores gratuitos (Resend → Brevo → Mailjet) ────────────────────────────────────────────────

const ENV_RODIZIO = { RESEND_API_KEY: "re", BREVO_API_KEY: "br", MAILJET_API_KEY: "mj", MAILJET_SECRET_KEY: "mjs" } as unknown as NodeJS.ProcessEnv;

test("rodízio: só entra quem tem chave; tetos padrão 100/300/200; Brevo e Mailjet no formato de cada API", async () => {
  assert.deepEqual(provedoresDeEnvio(ENV_RODIZIO).map((p) => p.nome), ["resend", "brevo", "mailjet"]);
  assert.deepEqual(provedoresDeEnvio({ BREVO_API_KEY: "b", MAILJET_API_KEY: "só a pública" } as unknown as NodeJS.ProcessEnv).map((p) => p.nome), ["brevo"], "Mailjet precisa das duas chaves");
  assert.equal(limiteDiario(ENV_RODIZIO), 600);
  assert.equal(limiteDiario({ ...ENV_RODIZIO, BREVO_LIMITE_DIA: "50" } as unknown as NodeJS.ProcessEnv), 350);
  assert.deepEqual(pendenciasDeEnvio({ BREVO_API_KEY: "b" } as unknown as NodeJS.ProcessEnv), [], "basta um provedor");
  assert.deepEqual(separarRemetente("Avanteza <novidades@avanteza.com.br>"), { nome: "Avanteza", email: "novidades@avanteza.com.br" });

  const pedidos: { url: string; headers: Headers; corpo: any }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    pedidos.push({ url: String(url), headers: new Headers(init.headers), corpo: JSON.parse(String(init.body)) });
    if (String(url).includes("brevo")) return new Response(JSON.stringify({ messageId: "<b1@smtp-relay>" }), { status: 201 });
    return new Response(JSON.stringify({ Messages: [{ Status: "success", To: [{ MessageID: 123456 }] }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const m = { para: "a@b.com", assunto: "Assunto", html: "<p>h</p>", texto: "t", sairUrl: "https://x/api/blog/sair?t=1" };
  assert.deepEqual(await criarEnviadorDe("brevo", { env: ENV_RODIZIO, fetchImpl })(m), { ok: true, id: "<b1@smtp-relay>" });
  assert.equal(pedidos[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(pedidos[0].headers.get("api-key"), "br");
  assert.deepEqual(pedidos[0].corpo.sender, { name: "Avanteza", email: "novidades@avanteza.com.br" });
  assert.deepEqual(pedidos[0].corpo.to, [{ email: "a@b.com" }]);
  assert.equal(pedidos[0].corpo.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.deepEqual(await criarEnviadorDe("mailjet", { env: ENV_RODIZIO, fetchImpl })(m), { ok: true, id: "123456" });
  assert.equal(pedidos[1].url, "https://api.mailjet.com/v3.1/send");
  assert.equal(pedidos[1].headers.get("authorization"), `Basic ${Buffer.from("mj:mjs").toString("base64")}`);
  assert.equal(pedidos[1].corpo.Messages[0].From.Email, "novidades@avanteza.com.br");
  assert.equal(pedidos[1].corpo.Messages[0].Headers["List-Unsubscribe"], "<https://x/api/blog/sair?t=1>");

  // Remetente ainda não verificado (400 da Brevo): o serviço sai da rodada, o inscrito não vira erro.
  const naoVerificado = await criarEnviadorDe("brevo", { env: ENV_RODIZIO, fetchImpl: (async () => new Response(JSON.stringify({ code: "invalid_parameter", message: "Sending has been rejected because the sender you used novidades@avanteza.com.br is not valid. Validate your sender or authenticate your domain" }), { status: 400 })) as unknown as typeof fetch })(m);
  assert.deepEqual([naoVerificado.ok, naoVerificado.limite, naoVerificado.definitivo], [false, true, undefined]);
  const enderecoRuim = await criarEnviadorDe("brevo", { env: ENV_RODIZIO, fetchImpl: (async () => new Response(JSON.stringify({ code: "invalid_parameter", message: "email is not valid in to" }), { status: 400 })) as unknown as typeof fetch })(m);
  assert.equal(enderecoRuim.definitivo, true, "endereço inválido continua definitivo");

  // Avulso (confirmação, teste): Resend no limite → Brevo assume; endereço recusado não tenta o próximo.
  const usados: string[] = [];
  const avulso = (statusResend: number) => criarEnviadorAvulso({ env: ENV_RODIZIO, fetchImpl: (async (url: string) => {
    usados.push(String(url));
    return String(url).includes("resend") ? new Response("{}", { status: statusResend }) : new Response(JSON.stringify({ messageId: "b" }), { status: 201 });
  }) as unknown as typeof fetch });
  assert.deepEqual(await avulso(429)(m), { ok: true, id: "b" });
  assert.deepEqual(usados.map((u) => new URL(u).hostname), ["api.resend.com", "api.brevo.com"]);
  usados.length = 0;
  assert.equal((await avulso(422)(m)).definitivo, true);
  assert.equal(usados.length, 1);
});

test("rodízio na fila: Resend até o teto, depois Brevo e Mailjet; limite de um não para os outros; provedor gravado", db, async () => {
  await rawQuery("delete from avanteza.email_envios");
  await rawQuery("delete from avanteza.email_inscritos");
  await importarInscritos(Array.from({ length: 40 }, (_, i) => `rod${i}@empresa.com.br`).join(" "), "dono@avanteza.test");
  const env = { ...ENV_RODIZIO, MKT_EMAIL_LIMITE_DIA: "15", BREVO_LIMITE_DIA: "10", MAILJET_LIMITE_DIA: "30" } as unknown as NodeJS.ProcessEnv;
  const por: Record<string, number> = { resend: 0, brevo: 0, mailjet: 0 };
  const ok = (nome: string) => async (): Promise<ResultadoEnvio> => { por[nome]++; return { ok: true, id: `${nome}-${por[nome]}` }; };
  const c = await criarCampanha({ assunto: "Campanha do rodízio", corpoMd: "Texto da campanha com tamanho suficiente para a validação passar.", por: "dono@avanteza.test" });
  await agendarCampanha(c.id, new Date(Date.now() - 1000), "dono@avanteza.test", env);

  const s0 = await saldoDoDia(env);
  assert.deepEqual(s0.provedores.map((p) => [p.nome, p.saldo]), [["resend", 15 - RESERVA_CONFIRMACOES], ["brevo", 10], ["mailjet", 30]]);
  // Brevo recusa (limite) logo no primeiro: sai da rodada e a Mailjet assume.
  const r = await processarFila(20_000, { env, enviadores: { resend: ok("resend"), brevo: async () => ({ ok: false, limite: true }), mailjet: ok("mailjet") } });
  assert.equal(r.enviados, 35, "5 (Resend, já sem a reserva) + 30 (Mailjet); a Brevo saiu da rodada");
  assert.deepEqual(por, { resend: 5, brevo: 0, mailjet: 30 });
  const grav = await rawQuery<{ provedor: string; n: number }>("select provedor, count(*)::int n from avanteza.email_envios where campanha_id = $1 and status = 'enviado' group by 1 order by 1", [c.id]);
  assert.deepEqual(grav, [{ provedor: "mailjet", n: 30 }, { provedor: "resend", n: 5 }]);
  assert.equal((await obterCampanha(c.id))!.numeros.fila, 5, "o resto espera o dia seguinte, sem erro");
  const s1 = await saldoDoDia(env);
  assert.deepEqual(s1.provedores.map((p) => [p.nome, p.enviados24h, p.saldo]), [["resend", 5, 0], ["brevo", 0, 10], ["mailjet", 30, 0]], "a Brevo volta a ter vez na próxima rodada");
  // Próxima rodada: a Brevo responde e leva o que faltava.
  const r2 = await processarFila(20_000, { env, enviadores: { resend: ok("resend"), brevo: ok("brevo"), mailjet: ok("mailjet") } });
  assert.deepEqual([r2.enviados, r2.concluidas, por.brevo], [5, 1, 5]);
});

test("avisos da Brevo e da Mailjet: token do endereço, só devolução definitiva e spam contam", db, async () => {
  const t = tokenAviso("brevo", "segredo-de-teste");
  assert.equal(t.length, 32);
  assert.notEqual(t, tokenAviso("mailjet", "segredo-de-teste"), "um token por provedor");
  assert.equal(tokenAvisoValido("brevo", "segredo-de-teste", t), true);
  assert.equal(tokenAvisoValido("brevo", "segredo-de-teste", "x".repeat(32)), false);
  assert.equal(tokenAvisoValido("brevo", undefined, t), false);

  assert.deepEqual(marcaDoAviso("brevo", { event: "hard_bounce", email: "a@b.com", "message-id": "<m1>" }), { email: "a@b.com", marca: "devolvido", id: "<m1>" });
  assert.equal(marcaDoAviso("brevo", { event: "soft_bounce", email: "a@b.com" }), null, "temporária não tira da lista");
  assert.deepEqual(marcaDoAviso("brevo", { event: "spam", email: "a@b.com" })?.marca, "reclamou");
  assert.deepEqual(marcaDoAviso("mailjet", { event: "bounce", hard_bounce: true, email: "c@d.com", MessageID: 99 }), { email: "c@d.com", marca: "devolvido", id: "99" });
  assert.equal(marcaDoAviso("mailjet", { event: "bounce", hard_bounce: false, email: "c@d.com" }), null);
  assert.equal(marcaDoAviso("mailjet", { event: "open", email: "c@d.com" }), null);

  await rawQuery("delete from avanteza.email_inscritos");
  await importarInscritos("aviso1@x.com aviso2@y.com", "dono@avanteza.test");
  assert.deepEqual(await tratarAviso("mailjet", [{ event: "spam", email: "aviso1@x.com" }, { event: "sent", email: "aviso2@y.com" }]), { tratados: 1 });
  assert.deepEqual(await tratarAviso("brevo", { event: "hard_bounce", email: "aviso2@y.com" }), { tratados: 1 });
  const st = await rawQuery<{ email: string; status: string }>("select email, status from avanteza.email_inscritos order by email");
  assert.deepEqual(st, [{ email: "aviso1@x.com", status: "reclamou" }, { email: "aviso2@y.com", status: "devolvido" }]);
});

test("rota dos avisos: provedor desconhecido 404, token errado 401", async () => {
  process.env.SESSION_SECRET = process.env.SESSION_SECRET ?? "s".repeat(40);
  const { POST } = await import("../src/app/api/webhooks/email/[provedor]/route");
  const { NextRequest } = await import("next/server");
  const req = (url: string) => new NextRequest(url, { method: "POST", body: "[]" });
  assert.equal((await POST(req("https://app.avanteza.com.br/api/webhooks/email/sendgrid?t=x"), { params: Promise.resolve({ provedor: "sendgrid" }) })).status, 404);
  assert.equal((await POST(req("https://app.avanteza.com.br/api/webhooks/email/brevo?t=errado"), { params: Promise.resolve({ provedor: "brevo" }) })).status, 401);
  const t = tokenAviso("brevo", process.env.SESSION_SECRET!);
  assert.equal((await POST(req(`https://app.avanteza.com.br/api/webhooks/email/brevo?t=${t}`), { params: Promise.resolve({ provedor: "brevo" }) })).status, 200, "token certo, lista vazia de eventos");
});
