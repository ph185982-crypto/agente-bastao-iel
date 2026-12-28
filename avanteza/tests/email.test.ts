// E-mail (Operações → E-mail, 27/12). Puras sempre; banco opcional (TEST_DATABASE_URL).
// O Gmail é sempre falso (cliente injetado ou fetch simulado): nenhum e-mail real é lido nem enviado em teste.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HAS_DB, resetSchema, closeDb } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { QUADRO_SANDBOX, assuntoDaResposta, destinatariosDaResposta, documentoDoEmail, emailValido, lerCaixa, lerPessoas } from "../src/lib/email/base";
import { htmlParaTexto, limparHtml, linkSeguro } from "../src/lib/email/html";
import { codificar, montarMensagem, nomeNoCabecalho } from "../src/lib/email/mime";
import { abrirConversa, agirNaConversa, baixarAnexo, enviarEmail, erroDoGoogle, listarConversas, type ClienteGmail } from "../src/lib/email/gmail";
import { areasVisiveis } from "../src/lib/shell/areas";
import type { Session } from "../src/lib/session";

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.APP_URL = "https://app.avanteza.com.br";
const EU = "aline@avanteza.com.br";
const b64 = (s: string | Buffer) => Buffer.from(s as string).toString("base64url");

// ---------- HTML não confiável ----------
test("HTML do e-mail: script, evento, quadro, formulário, svg e link perigoso não passam", () => {
  const maus = [
    `<script>alert(1)</script>oi`, `<SCRIPT src=//x.com/a.js></SCRIPT >oi`, `<img src=x onerror=alert(1)>oi`, `<img/src="x"/onerror="alert(1)">oi`,
    `<iframe src="https://x.com"></iframe>oi`, `<iframe srcdoc="<script>alert(1)</script>">oi</iframe>oi`, `<svg><script>alert(1)</script></svg>oi`, `<svg onload=alert(1)></svg>oi`,
    `<form action="https://x.com"><input name=senha><button>Entrar</button></form>oi`, `<a href="javascript:alert(1)">oi</a>`, `<a href="java&#x73;cript&colon;alert(1)">oi</a>`,
    `<a href=" jAva\nscript:alert(1)">oi</a>`, `<a href="data:text/html,<script>alert(1)</script>">oi</a>`, `<meta http-equiv="refresh" content="0;url=https://x.com">oi`,
    `<base href="https://x.com/">oi`, `<link rel=stylesheet href="https://x.com/a.css">oi`, `<object data="x"></object>oi`, `<math><mi xlink:href="javascript:alert(1)">x</mi></math>oi`,
    `<style>@import "https://x.com/a.css"; p{width:expression(alert(1))}</style>oi`, `<!--><script>alert(1)</script>-->oi`, `<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>oi`,
    `oi<img src="x" onerror="alert(1)`, `oi<script>alert(1)`, `<div style="background:url(javascript:alert(1))">oi</div>`, `<video src=x onerror=alert(1)></video>oi`, `<x-tag onclick=alert(1)>oi</x-tag>`,
  ];
  for (const m of maus) {
    const { html } = limparHtml(m);
    assert.match(html, /oi/, m);
    assert.doesNotMatch(html, /<(script|iframe|object|embed|svg|math|form|input|button|meta|base|link|video)\b/i, m);
    assert.doesNotMatch(html.replace(/>[^<]*</g, "><"), /\son\w+\s*=/i, m);
    assert.doesNotMatch(html, /href="(?!https?:|mailto:|tel:)|javascript:|@import|expression\(/i, m);
  }
});

test("HTML do e-mail: o que é bom continua; link abre fora com noopener; atributo não escapa das aspas", () => {
  const r = limparHtml(`<html><head><title>x</title><style>p > b{color:red}</style></head><body bgcolor="#eee"><p class='a"b'>Olá &amp; até <b>já</b> 1 < 2</p><a href="https://x.com/?a=1&amp;b=2" onclick="x()" target=_self>link</a><table width=600><tr><td>1</td></tr></table></body></html>`);
  assert.equal(r.html, `<style>p > b{color:red}</style><div bgcolor="#eee"><p class="a&quot;b">Olá &amp; até <b>já</b> 1 &lt; 2</p><a href="https://x.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">link</a><table width="600"><tr><td>1</td></tr></table></div>`);
  assert.equal(r.imagens, false);
  assert.equal(linkSeguro("mailto:ana@x.com"), "mailto:ana@x.com");
  assert.equal(linkSeguro("//x.com"), null);
  assert.equal(htmlParaTexto("<style>p{}</style><p>Oi,<br>tudo bem?</p><p>Ana&nbsp;Silva</p>"), "Oi,\ntudo bem?\nAna Silva");
});

test("imagens de fora ficam bloqueadas até pedir; a embutida (cid) aparece; o documento tem CSP e nenhum script", () => {
  const r = limparHtml(`<img src="https://rastreio.x/p.gif?u=1" alt="a>b"><img src="cid:logo@1"><img src="cid:nao-existe"><div style="background:url('http://x.com/f.png')">oi</div>`, new Map([["logo@1", "data:image/png;base64,AAAA"]]));
  assert.equal(r.imagens, true);
  const fechado = documentoDoEmail(r.html, false), aberto = documentoDoEmail(r.html, true);
  assert.match(fechado, /default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'/);
  assert.doesNotMatch(fechado, /rastreio/, "o endereço nem vai para o quadro");
  assert.match(fechado, /src="data:image\/png;base64,AAAA"/);
  assert.match(aberto, /img-src data: https: http:;/);
  assert.match(aberto, /src="https:\/\/rastreio\.x\/p\.gif\?u=1"/);
  assert.ok(fechado.indexOf("Content-Security-Policy") < fechado.indexOf("<body>"), "a CSP vem antes do conteúdo");
  assert.ok(!/allow-scripts|allow-same-origin|allow-forms|allow-top-navigation/.test(QUADRO_SANDBOX));
});

// ---------- destinatários ----------
test("destinatários: nomes com vírgula, resposta, resposta a todos (sem mim, sem repetir) e mensagem que eu mandei", () => {
  assert.deepEqual(lerPessoas(`"Silva, Ana" <Ana@X.com>; bia@y.com\nCaio <caio@z.com>,`), [{ nome: "Silva, Ana", email: "ana@x.com" }, { nome: "", email: "bia@y.com" }, { nome: "Caio", email: "caio@z.com" }]);
  for (const ruim of ["ana", "ana@x", "ana@x..com", "a b@x.com", "ana@x.com\r\nBcc: z@z.com", "<ana@x.com>", "ana@@x.com"]) assert.equal(emailValido(ruim), false, ruim);
  const p = (email: string) => ({ nome: "", email });
  const m = { de: p("ana@x.com"), para: [p(EU), p("bia@y.com")], cc: [p("caio@z.com"), p("ana@x.com")], responderPara: [] };
  assert.deepEqual(destinatariosDaResposta(m, EU, false), { para: [p("ana@x.com")], cc: [] });
  assert.deepEqual(destinatariosDaResposta(m, "Aline@avanteza.com.br", true), { para: [p("ana@x.com")], cc: [p("bia@y.com"), p("caio@z.com")] });
  assert.deepEqual(destinatariosDaResposta({ ...m, responderPara: [p("sac@x.com")] }, EU, false).para, [p("sac@x.com")]);
  assert.deepEqual(destinatariosDaResposta({ de: p(EU), para: [p("bia@y.com")], cc: [], responderPara: [] }, EU, false).para, [p("bia@y.com")]);
  assert.equal(assuntoDaResposta("RE: Oi"), "RE: Oi");
  assert.equal(assuntoDaResposta("Oi"), "Re: Oi");
  assert.equal(lerCaixa("bia@avanteza.com.br"), "entrada", "pasta desconhecida cai na Entrada");
});

// ---------- mensagem que sai ----------
const base = { de: { nome: "Aline", email: EU }, para: [{ nome: "", email: "ana@x.com" }], cc: [], cco: [], assunto: "Oi", texto: "Olá", anexos: [] };
const decodificarPalavras = (s: string) => s.replace(/\r\n /g, "").replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => Buffer.from(b, "base64").toString("utf8"));

test("cabeçalhos à prova de injeção: CR/LF no assunto, nome, arquivo e referência não criam linha nova", () => {
  const mau = "x\r\nBcc: ladrao@mal.com\n\nCorpo falso\u2028";
  const m = montarMensagem({ ...base, de: { nome: mau, email: EU }, para: [{ nome: mau, email: "ana@x.com" }], assunto: mau, emResposta: "<a@b>\r\nBcc: ladrao@mal.com", referencias: "<c@d>\r\nX-Mau: 1", anexos: [{ nome: `a${mau}.pdf"`, tipo: "text/html\r\nX-Mau: 1", bytes: Buffer.from("1") }] }).toString("utf8");
  const cab = m.slice(0, m.indexOf("\r\n\r\n"));
  assert.doesNotMatch(m, /^(Bcc|X-Mau):/mi);
  assert.deepEqual(cab.split(/\r\n(?! )/).map((l) => l.split(":")[0]), ["From", "To", "Subject", "In-Reply-To", "References", "MIME-Version", "Content-Type"]);
  assert.match(cab, /References: <c@d>\r\n <a@b>/);
  assert.match(m, /Content-Type: application\/octet-stream/, "tipo de arquivo inválido vira genérico");
  assert.ok(m.split("\r\n").every((l) => l.length <= 998));
  assert.throws(() => montarMensagem({ ...base, para: [{ nome: "", email: "ana@x.com\r\nBcc: z@z.com" }] }), /inválido/);
});

test("RFC 2047 e UTF-8: assunto longo com acento e emoji volta igual; corpo em base64 com texto e HTML escapado", () => {
  const assunto = "Reunião de alinhamento da operação 🚀 — próximos passos, prazos e ações para São João da Boa Vista";
  assert.ok(codificar(assunto).split("\r\n ").every((p) => p.length <= 75 && /^=\?UTF-8\?B\?[\w+/=]+\?=$/.test(p)));
  assert.equal(decodificarPalavras(codificar(assunto)), assunto);
  assert.equal(codificar("Oi"), "Oi");
  const m = montarMensagem({ ...base, assunto, texto: "Olá, <b>Ana</b> & cia\nAté já", citacao: { cabecalho: "Em 01/01, Ana escreveu:", texto: "Um\nDois" } }).toString("utf8");
  const partes = [...m.matchAll(/Content-Type: (text\/\w+); charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\w+/=\r\n]+?)\r\n--/g)].map((x) => [x[1], Buffer.from(x[2], "base64").toString("utf8")]);
  assert.deepEqual(partes.map((p) => p[0]), ["text/plain", "text/html"]);
  assert.equal(partes[0][1], "Olá, <b>Ana</b> & cia\nAté já\n\nEm 01/01, Ana escreveu:\n> Um\n> Dois");
  assert.match(partes[1][1], /Olá, &lt;b&gt;Ana&lt;\/b&gt; &amp; cia<br>Até já/);
  const h = nomeNoCabecalho('Relatório "final".pdf');
  assert.equal(h, `filename="Relatorio _final_.pdf"; filename*=UTF-8''Relat%C3%B3rio%20_final_.pdf`);
  assert.doesNotThrow(() => nomeNoCabecalho("\ud83d" + "🚀".repeat(200)));
});

// ---------- Gmail falso ----------
interface Pedido { metodo: string; caminho: string; corpo?: unknown }
function falso(respostas: Record<string, unknown>): ClienteGmail & { pedidos: Pedido[]; saidas: { mime: string; threadId?: string }[] } {
  const pedidos: Pedido[] = [], saidas: { mime: string; threadId?: string }[] = [];
  return {
    pedidos, saidas,
    async get<T>(caminho: string) {
      pedidos.push({ metodo: "GET", caminho });
      const k = Object.keys(respostas).filter((x) => caminho.startsWith(x)).sort((a, b) => b.length - a.length)[0];
      if (!k) throw erroDoGoogle(404, null);
      return respostas[k] as T;
    },
    async post<T>(caminho: string, corpo?: unknown) { pedidos.push({ metodo: "POST", caminho, corpo }); return {} as T; },
    async enviar(mime, threadId) { saidas.push({ mime: mime.toString("utf8"), threadId }); return { id: "e1", threadId: threadId ?? "novo" }; },
  };
}
const h = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ name, value }));
const T1 = {
  id: "aaa111", messages: [
    { id: "bbb001", threadId: "aaa111", labelIds: ["INBOX"], snippet: "Bom dia &amp; tudo", internalDate: "1798300000000", payload: { mimeType: "text/plain", headers: h({ From: "Ana <ana@x.com>", To: EU, Subject: "Pedido" }), body: { size: 5, data: b64("Texto") } } },
    { id: "bbb002", threadId: "aaa111", labelIds: ["INBOX", "UNREAD"], snippet: "Segue", internalDate: "1798303600000", payload: {
      mimeType: "multipart/mixed", headers: h({ From: "Ana <ana@x.com>", To: `${EU}, bia@y.com`, Subject: "Re: Pedido", "Message-ID": "<m2@x.com>", References: "<m1@x.com>" }), body: { size: 0 }, parts: [
        { partId: "0", mimeType: "multipart/related", body: { size: 0 }, parts: [
          { partId: "0.0", mimeType: "text/html", headers: h({ "Content-Type": "text/html; charset=iso-8859-1" }), body: { size: 90, data: b64(Buffer.from(`<p onclick="x()">Preço é bom</p><img src="cid:logo"><script>alert(1)</script><img src="https://t.co/p.gif">`, "latin1")) } },
          { partId: "0.1", mimeType: "image/png", filename: "logo.png", headers: h({ "Content-ID": "<logo>", "Content-Disposition": "inline" }), body: { size: 3, attachmentId: "ANEXO-LOGO" } },
        ] },
        { partId: "1", mimeType: "application/pdf", filename: "Relatório.pdf", headers: h({ "Content-Disposition": "attachment" }), body: { size: 4, attachmentId: "ANEXO-PDF" } },
      ],
    } },
  ],
};
const GMAIL = {
  "/threads?": { threads: [{ id: "aaa111" }, { id: "ccc333" }], nextPageToken: "p2" }, "/labels/INBOX": { threadsUnread: 4 }, "/threads/aaa111": T1, "/messages/bbb002?": T1.messages[1],
  "/messages/bbb002/attachments/ANEXO-LOGO": { data: b64("png") }, "/messages/bbb002/attachments/ANEXO-PDF": { data: b64("%PDF") },
  "/settings/sendAs": { sendAs: [{ sendAsEmail: EU, displayName: "Aline Avanteza" }] },
};

test("lista: filtro de cada pasta, não lidas, conversa que sumiu é pulada e busca vai junto", async () => {
  const g = falso(GMAIL);
  const r = await listarConversas(EU, { caixa: "entrada", busca: "pedido" }, g);
  assert.deepEqual(r, { conversas: [{ id: "aaa111", assunto: "Pedido", quem: "Ana", trecho: "Segue", data: 1798303600000, naoLida: true, mensagens: 2 }], proxima: "p2", naoLidas: 4 });
  const q = (i: number, x = g) => new URLSearchParams(x.pedidos[i].caminho.split("?")[1]);
  assert.equal(q(0).get("labelIds"), "INBOX"); assert.equal(q(0).get("q"), "pedido");
  const a = falso(GMAIL);
  assert.deepEqual((await listarConversas(EU, { caixa: "arquivados", busca: "a OR b" }, a)).conversas, [], "quem voltou para a Entrada não está arquivado");
  assert.equal(q(0, a).get("q"), "-in:inbox -in:sent -in:drafts -in:chats (a OR b)");
  await assert.rejects(listarConversas(EU, { caixa: "todos", pagina: "x&userId=bia" }, falso(GMAIL)), /Página inválida/);
});

test("conversa: HTML limpo com a imagem embutida, charset antigo, anexos sem a imagem embutida; id estranho é recusado", async () => {
  const c = await abrirConversa(EU, "aaa111", falso(GMAIL));
  assert.deepEqual([c.assunto, c.naoLida, c.naEntrada, c.naLixeira, c.mensagens.length], ["Pedido", true, true, false, 2]);
  assert.equal(c.mensagens[0].texto, "Texto"); assert.equal(c.mensagens[0].trecho, "Bom dia & tudo");
  const m = c.mensagens[1];
  assert.equal(m.html, `<p>Preço é bom</p><img src="data:image/png;base64,${Buffer.from("png").toString("base64")}"><img src="https://t.co/p.gif">`);
  assert.equal(m.imagens, true);
  assert.deepEqual(m.anexos, [{ parte: "1", nome: "Relatório.pdf", tamanho: 4 }]);
  for (const id of ["../labels", "aaa111/../../bia", "", "aaa111?x=1"]) {
    const g = falso(GMAIL);
    await assert.rejects(abrirConversa(EU, id, g), /inválida/); await assert.rejects(agirNaConversa(EU, id, "lixeira", g), /inválida/);
    assert.equal(g.pedidos.length, 0, "nem chega ao Gmail");
  }
  const a = await baixarAnexo(EU, "bbb002", "1", falso(GMAIL));
  assert.deepEqual([a.nome, a.bytes.toString()], ["Relatório.pdf", "%PDF"]);
  await assert.rejects(baixarAnexo(EU, "bbb002", "0.0", falso(GMAIL)), /não existe mais/, "o corpo não é anexo");
  await assert.rejects(baixarAnexo(EU, "bbb002", "../1", falso(GMAIL)), /Anexo inválido/);
});

test("organizar: cada ação vira o pedido certo do Gmail; nada apaga de vez", async () => {
  const g = falso({});
  for (const a of ["arquivar", "desarquivar", "lida", "nao_lida", "lixeira", "restaurar"] as const) await agirNaConversa(EU, "aaa111", a, g);
  assert.deepEqual(g.pedidos.map((p) => [p.caminho.replace("/threads/aaa111", ""), p.corpo]), [
    ["/modify", { removeLabelIds: ["INBOX"] }], ["/modify", { addLabelIds: ["INBOX"] }], ["/modify", { removeLabelIds: ["UNREAD"] }], ["/modify", { addLabelIds: ["UNREAD"] }], ["/trash", undefined], ["/untrash", undefined]]);
});

test("erros do Google viram mensagens simples, sem a resposta crua", () => {
  const e = (s: number, r: string) => erroDoGoogle(s, { error: { message: "segredo ya29", errors: [{ reason: r }] } });
  assert.equal(e(403, "accessNotConfigured").tipo, "api_desligada"); assert.match(e(403, "accessNotConfigured").message, /desligada no projeto/);
  assert.equal(erroDoGoogle(403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }).tipo, "api_desligada");
  assert.equal(erroDoGoogle(403, { error: { details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } }).tipo, "sem_permissao");
  assert.equal(e(403, "insufficientPermissions").tipo, "sem_permissao"); assert.equal(e(403, "domainPolicy").tipo, "bloqueado");
  assert.equal(e(403, "rateLimitExceeded").tipo, "limite"); assert.equal(e(429, "x").tipo, "limite"); assert.equal(e(400, "failedPrecondition").tipo, "bloqueado");
  assert.equal(e(404, "notFound").tipo, "nao_achou"); assert.equal(e(500, "backendError").tipo, "google");
  for (const [s, r] of [[403, "x"], [500, "x"], [400, "x"]] as const) assert.doesNotMatch(e(s, r).message, /ya29|segredo/);
});

test("rotas: sessão em todas, escrita com mesma origem, caixa sempre da sessão, download seguro", () => {
  const ler = (f: string) => readFileSync(new URL(`../src/app/${f}`, import.meta.url), "utf8");
  for (const f of ["conversas/route.ts", "conversas/[id]/route.ts", "anexo/route.ts", "enviar/route.ts", "desconectar/route.ts"]) {
    const src = ler(`api/email/${f}`);
    const hs = [...src.matchAll(/export async function (GET|POST)/g)].map((m) => m[1]);
    assert.equal((src.match(/sessaoDeTrabalho\(req, \{ escrita: (true|false) \}\)/g) ?? []).length, hs.length, f);
    if (hs.includes("POST")) assert.match(src, /function POST[\s\S]*?escrita: true/, f);
    for (const m of src.matchAll(/(listarConversas|abrirConversa|agirNaConversa|baixarAnexo|enviarEmail|desconectarEmail)\((?!\))([^,)]+)/g)) assert.equal(m[2], "s.sess.email", `${f}: ${m[1]}`);
  }
  const anexo = ler("api/email/anexo/route.ts");
  assert.match(anexo, /attachment; /); assert.match(anexo, /nosniff/); assert.match(anexo, /application\/octet-stream/);
  assert.match(ler("(equipe)/operacoes/email/page.tsx"), /if \(!podeTrabalharMotor\(sess\)\) redirect/);
  assert.match(ler("api/google/callback/route.ts"), /safeEqual\(state, guardado\)/);
  const leitura = readFileSync(new URL("../src/components/email/Leitura.tsx", import.meta.url), "utf8");
  assert.match(leitura, /sandbox=\{QUADRO_SANDBOX\}/);
  for (const c of ["CaixaEmail", "Leitura", "Escrever", "ConectarGmail"]) assert.doesNotMatch(readFileSync(new URL(`../src/components/email/${c}.tsx`, import.meta.url), "utf8"), /dangerouslySetInnerHTML/);
});

test("menu: E-mail logo depois do Quadro para a equipe; revisor e cliente não veem", () => {
  process.env.ADMIN_EMAILS = "dono@avanteza.com.br";
  const s = (role: Session["role"], email = "p@avanteza.com.br"): Session => ({ email, role, apps: [], name: "P" });
  const op = (x: Session) => areasVisiveis(x).find((a) => a.label === "Operações")?.abas.map((a) => a.label) ?? [];
  for (const x of [s("admin", "dono@avanteza.com.br"), s("member"), s("operador")]) assert.equal(op(x)[op(x).indexOf("Quadro") + 1], "E-mail", x.role);
  assert.ok(!op(s("reviewer")).includes("E-mail")); assert.ok(!op(s("client")).includes("E-mail"));
});

// ---------- banco + conexão com o Google simulado ----------
const original = globalThis.fetch;
type Chamada = { url: string; init?: RequestInit };
let chamadas: Chamada[] = [];
function simular(f: (c: Chamada) => { status?: number; body?: unknown }) {
  chamadas = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => { const c = { url: String(url), init }; chamadas.push(c); const r = f(c); return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 }); }) as typeof fetch;
}
afterEach(() => { globalThis.fetch = original; });
const GM = "https://www.googleapis.com/auth/gmail.modify";
const troca = (email: string, scope = `openid email ${GM} https://www.googleapis.com/auth/calendar.events`, extra = {}) => ({ body: { refresh_token: "1//gmail-secreto", id_token: `x.${b64(JSON.stringify({ email, email_verified: true, ...extra }))}.y`, scope } });
const linhas = () => rawQuery<{ user_email: string; google_email: string; refresh_token_enc: string }>("select user_email, google_email, refresh_token_enc from avanteza.email_conexao order by 1");

before(async () => {
  if (skip) return;
  await resetSchema();
  process.env.GOOGLE_CALENDAR_CLIENT_ID = "id-teste.apps.googleusercontent.com"; process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "segredo-teste";
});
after(async () => { if (!skip) await closeDb(); });

test("banco: conectar pede só o escopo a mais, recusa outra conta e falta de permissão, guarda cifrado e não mexe na Agenda", { skip }, async () => {
  const x = await import("../src/lib/email/conexao"); const ag = await import("../src/lib/agenda/google");
  const u = new URL(x.urlDeConexaoEmail("email.abc", EU)).searchParams;
  assert.deepEqual([u.get("scope"), u.get("include_granted_scopes"), u.get("login_hint"), u.get("access_type"), u.get("redirect_uri")], [`openid email ${GM}`, "true", EU, "offline", "https://app.avanteza.com.br/api/google/callback"]);
  simular(() => ({ body: { refresh_token: "1//agenda", scope: "https://www.googleapis.com/auth/calendar.events" } }));
  await ag.concluirConexao(EU, "c");
  const [agendaAntes] = await rawQuery("select * from avanteza.google_agenda where user_email = $1", [EU]);

  simular(() => troca("outra@gmail.com")); await assert.rejects(x.concluirConexaoEmail(EU, "c"), x.ContaErrada);
  simular(() => troca(EU, undefined, { email_verified: false })); await assert.rejects(x.concluirConexaoEmail(EU, "c"), x.ContaErrada);
  simular(() => ({ body: { refresh_token: "r", scope: GM } })); await assert.rejects(x.concluirConexaoEmail(EU, "c"), x.ContaErrada);
  simular(() => troca(EU, "openid email https://www.googleapis.com/auth/calendar.events")); await assert.rejects(x.concluirConexaoEmail(EU, "c"), x.SemEscopo);
  assert.equal((await linhas()).length, 0, "nada guardado nas recusas");

  simular(() => troca("Aline@Avanteza.com.br")); await x.concluirConexaoEmail("ALINE@avanteza.com.br", "c");
  const [l] = await linhas();
  assert.equal(l.user_email, EU); assert.ok(l.refresh_token_enc.startsWith("v1:") && !l.refresh_token_enc.includes("gmail-secreto"));
  assert.deepEqual(await x.estadoEmail(EU), { configurado: true, conectado: true, banco: true });
  assert.equal((await x.estadoEmail("bia@avanteza.com.br")).conectado, false);
  assert.deepEqual((await rawQuery("select * from avanteza.google_agenda where user_email = $1", [EU]))[0], agendaAntes);
});

test("banco: chamadas usam só o token de quem está logado; 401 renova uma vez; envio não repete; quem não conectou não lê nada", { skip }, async () => {
  let n = 0;
  simular((c) => (c.url.includes("/token") ? { body: { access_token: `ya29.${++n}`, expires_in: 3600 } } : c.url.includes("/threads?") ? (n < 2 ? { status: 401 } : { body: { threads: [] } }) : { body: {} }));
  assert.deepEqual((await listarConversas(EU, { caixa: "todos" })).conversas, []);
  assert.equal(n, 2, "token renovado uma vez");
  assert.equal((chamadas.at(-1)!.init!.headers as Record<string, string>).authorization, "Bearer ya29.2");
  assert.ok(chamadas.filter((c) => !c.url.includes("/token")).every((c) => c.url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/")), "sempre 'me'");
  chamadas = [];
  await assert.rejects(listarConversas("bia@avanteza.com.br", { caixa: "entrada" }), /Conecte seu Gmail/);
  assert.equal(chamadas.length, 0);

  simular((c) => (c.url.includes("/messages/send") ? { status: 503 } : { body: { sendAs: [] } }));
  const envio = { para: [{ nome: "", email: "ana@x.com" }], cc: [], cco: [], assunto: "Oi", texto: "Olá", responder: null, anexos: [] };
  await assert.rejects(enviarEmail(EU, envio), /Veja em Enviados/);
  assert.equal(chamadas.filter((c) => c.url.includes("/messages/send")).length, 1);
  const s = chamadas.find((c) => c.url.includes("/messages/send"))!;
  assert.match((s.init!.headers as Record<string, string>)["content-type"], /^multipart\/related; boundary=avz_/);
  assert.match(Buffer.from(s.init!.body as Uint8Array).toString(), /application\/json[\s\S]*Content-Type: message\/rfc822\r\n\r\nFrom: aline@avanteza\.com\.br\r\nTo: ana@x\.com\r\nSubject: Oi/);
});

test("banco: resposta entra na mesma conversa com a citação; anexos somados até 4 MB; auditoria sem assunto nem destinatário", { skip }, async () => {
  const g = falso(GMAIL);
  const r = await enviarEmail(EU, { para: [{ nome: "Ana", email: "ana@x.com" }], cc: [{ nome: "", email: "bia@y.com" }], cco: [], assunto: "Re: Pedido", texto: "Combinado", responder: "bbb002", anexos: [{ nome: "Ação.txt", tipo: "text/plain", bytes: Buffer.from("oi") }] }, g);
  assert.deepEqual(r, { id: "e1", conversa: "aaa111" });
  const { mime, threadId } = g.saidas[0];
  assert.equal(threadId, "aaa111");
  assert.match(mime, /^From: "Aline Avanteza" <aline@avanteza\.com\.br>\r\nTo: "Ana" <ana@x\.com>\r\nCc: bia@y\.com\r\nSubject: Re: Pedido\r\nIn-Reply-To: <m2@x\.com>\r\nReferences: <m1@x\.com>\r\n <m2@x\.com>\r\n/);
  const plano = Buffer.from(/text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\w+/=\r\n]+?)\r\n--/.exec(mime)![1], "base64").toString();
  assert.match(plano, /^Combinado\n\nEm \d\d\/12\/2026, \d\d:\d\d, Ana escreveu:\n> Preço é bom/);
  assert.match(mime, /filename="Acao\.txt"; filename\*=UTF-8''A%C3%A7%C3%A3o\.txt/);
  await assert.rejects(enviarEmail(EU, { para: [], cc: [], cco: [], assunto: "", texto: "x", responder: null, anexos: [{ nome: "a", tipo: "", bytes: Buffer.alloc(4 * 1024 * 1024 + 1) }] }, g), /4 MB/);
  assert.equal(g.saidas.length, 1);
  const aud = JSON.stringify(await rawQuery("select event, details from avanteza.audit_log where event like 'email_%'"));
  assert.match(aud, /email_enviado/); assert.doesNotMatch(aud, /ana@|bia@|Pedido|Combinado|ya29|secreto/);
});

test("banco: desligar o E-mail não derruba a Agenda (nem o contrário); token revogado pede para conectar de novo", { skip }, async () => {
  const x = await import("../src/lib/email/conexao"); const ag = await import("../src/lib/agenda/google");
  simular(() => ({}));
  await x.desconectarEmail(EU);
  assert.equal(chamadas.length, 0, "revogar no Google derrubaria a Agenda também");
  assert.equal((await ag.estadoGoogle(EU)).conectado, true);
  simular(() => troca(EU)); await x.concluirConexaoEmail(EU, "c");
  simular(() => ({})); await ag.desconectarGoogle(EU);
  assert.equal(chamadas.length, 0); assert.equal((await x.estadoEmail(EU)).conectado, true);
  simular((c) => (c.url.includes("/token") ? { status: 400, body: { error: "invalid_grant" } } : {}));
  await assert.rejects(listarConversas(EU, { caixa: "entrada" }), /Conecte de novo/);
  assert.equal((await linhas()).length, 0);
  simular(() => troca(EU)); await x.concluirConexaoEmail(EU, "c");
  simular(() => ({})); await x.desconectarEmail(EU);
  assert.match(chamadas[0].url, /oauth2\.googleapis\.com\/revoke/, "sem a Agenda, revoga no Google");
});

test("banco: sem a tabela (banco ainda não atualizado) a tela avisa e a Agenda continua desligando", { skip }, async () => {
  const x = await import("../src/lib/email/conexao"); const ag = await import("../src/lib/agenda/google");
  await rawQuery("drop table avanteza.email_conexao");
  assert.deepEqual(await x.estadoEmail(EU), { configurado: true, conectado: false, banco: false });
  simular(() => ({ body: { refresh_token: "1//agenda", scope: "https://www.googleapis.com/auth/calendar.events" } }));
  await ag.concluirConexao(EU, "c"); await ag.desconectarGoogle(EU);
  assert.match(chamadas.at(-1)!.url, /revoke/);
});
