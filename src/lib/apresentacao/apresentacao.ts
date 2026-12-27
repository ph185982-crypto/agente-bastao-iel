// Reunião comercial: a apresentação mostrada ao cliente. Só quem usa o Comercial vê; só administrador troca.
// A página roda num iframe isolado (sandbox sem allow-same-origin): os scripts dela não alcançam a sessão da Central. Por isso
// as fotos e vídeos não recebem o cookie: cada um sai por um endereço com o SHA-256 do conteúdo, que não dá para adivinhar.
import { rawQuery } from "@/lib/db/client";
import { conferirLinkImportacao, PROPOSITO_APRESENTACAO } from "@/lib/metodo/link";
import { canUseApp, type Session } from "@/lib/session";
import { HASH, hashesDaPagina, LIMITE_ARQUIVO, LIMITE_HTML, MIMES, sha256 } from "./dividir";
import { POLITICA_APRESENTACAO } from "./politica";

const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
export const podeVerApresentacao = (s: Session) => s.role !== "client" && s.role !== "operador" && canUseApp(s, "vendas");
export const podeTrocarApresentacao = (s: Session) => s.role === "admin";

export async function infoApresentacao(): Promise<{ nome: string; versao: string } | null> {
  const r = await rawQuery<{ nome: string; versao: string }>("select nome, (extract(epoch from atualizado_em) * 1000)::bigint::text as versao from avanteza.apresentacoes where id = 'comercial'").catch(() => []);
  return r[0] ?? null;
}

/** Ponte com a Central: teclas vindas da barra de controle e, de volta, a tela atual e o pedido de seguir depois da última. */
const PONTE = `<script>(function(){var P=parent;if(P===window)return;var ant="",desde=0;
function est(){try{return{n:cur+1,t:S.length}}catch(e){return null}}
function conta(){var e=est();if(!e)return;var k=e.n+"/"+e.t;if(k!==ant){ant=k;desde=Date.now();P.postMessage({avz:"tela",n:e.n,total:e.t},"*")}}
setInterval(conta,250);
addEventListener("keydown",function(ev){if(ev.key==="Escape")P.postMessage({avz:"esc"},"*");if(ev.repeat||/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test((ev.target&&ev.target.tagName)||""))return;
if(["ArrowRight","PageDown"," "].indexOf(ev.key)<0)return;var e=est();if(e&&ant===e.n+"/"+e.t&&e.n===e.t&&Date.now()-desde>800)P.postMessage({avz:"fim"},"*")},true);
addEventListener("message",function(m){if(m.source!==P||!m.data||m.data.avz!=="tecla")return;dispatchEvent(new KeyboardEvent("keydown",{key:String(m.data.tecla),bubbles:true,cancelable:true}))});
})()</script>`;
export const comPonte = (html: string) => { const i = html.toLowerCase().lastIndexOf("</body>"); return i < 0 ? html + PONTE : html.slice(0, i) + PONTE + html.slice(i); };

export async function rotaTela(sess: Session | null): Promise<Response> {
  if (!sess) return json({ error: "não autorizado" }, 401);
  if (!podeVerApresentacao(sess)) return json({ error: "sem acesso" }, 403);
  const [a] = await rawQuery<{ html: string }>("select html from avanteza.apresentacoes where id = 'comercial'");
  if (!a) return json({ error: "não encontrada" }, 404);
  return new Response(comPonte(a.html), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-cache", "content-security-policy": POLITICA_APRESENTACAO, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } });
}

/** Foto, vídeo ou fonte pelo hash. Atende pedaços (Range): o Safari só toca vídeo assim. */
export async function rotaArquivo(req: Request, hash: string): Promise<Response> {
  if (!HASH.test(hash)) return new Response(null, { status: 404 });
  const [a] = await rawQuery<{ mime: string; dados: string }>("select mime, dados from avanteza.apresentacao_arquivos where hash = $1", [hash]);
  if (!a) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const bytes = new Uint8Array(Buffer.from(a.dados, "base64"));
  const h: Record<string, string> = {
    "content-type": a.mime, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin", "x-robots-tag": "noindex",
  };
  // A cache da Vercel devolve o vídeo inteiro (200) a quem pede um pedaço, e o Safari não toca: vídeo só fica no navegador.
  if (a.mime.startsWith("video/")) h["vercel-cdn-cache-control"] = "no-store";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(bytes, { headers: { ...h, "content-length": String(bytes.length) } });
  const ini = m[1] ? Number(m[1]) : Math.max(0, bytes.length - Number(m[2]));
  const fim = m[1] && m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
  if (ini > fim) return new Response(null, { status: 416, headers: { "content-range": `bytes */${bytes.length}` } });
  return new Response(bytes.slice(ini, fim + 1), { status: 206, headers: { ...h, "content-range": `bytes ${ini}-${fim}/${bytes.length}`, "content-length": String(fim - ini + 1) } });
}

async function salvarArquivo(mime: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await sha256(bytes);
  await rawQuery("insert into avanteza.apresentacao_arquivos (hash, mime, dados) values ($1,$2,$3) on conflict (hash) do nothing", [hash, mime, Buffer.from(bytes).toString("base64")]);
  return hash;
}

/** Recebe uma parte (?parte=arquivo&mime= | ?parte=pagina&nome=). A página só entra quando todos os arquivos dela já chegaram. */
async function receber(req: Request, sess: Session): Promise<Response> {
  if (!podeTrocarApresentacao(sess)) return json({ error: "Só o administrador troca a apresentação." }, 403);
  const q = new URL(req.url).searchParams, parte = q.get("parte");
  const limite = parte === "arquivo" ? LIMITE_ARQUIVO : LIMITE_HTML;
  if (Number(req.headers.get("content-length") ?? 0) > limite) return json({ error: "Arquivo grande demais." }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) return json({ error: "Arquivo vazio." }, 400);
  if (bytes.length > limite) return json({ error: "Arquivo grande demais." }, 413);
  if (parte === "arquivo") {
    const mime = q.get("mime") ?? "";
    if (!(MIMES as readonly string[]).includes(mime)) return json({ error: "Tipo de arquivo não aceito." }, 400);
    return json({ ok: true, hash: await salvarArquivo(mime, bytes) });
  }
  if (parte !== "pagina") return json({ error: "Informe a parte: arquivo ou pagina." }, 400);
  const html = new TextDecoder().decode(bytes);
  if (!/<(html|body)\b/i.test(html)) return json({ error: "O arquivo não é uma apresentação em HTML." }, 400);
  const usados = hashesDaPagina(html);
  const tem = new Set((await rawQuery<{ hash: string }>("select hash from avanteza.apresentacao_arquivos where hash = any($1::text[])", [usados])).map((x) => x.hash));
  const faltam = usados.filter((h) => !tem.has(h));
  if (faltam.length) return json({ error: "Faltam arquivos da apresentação.", faltam }, 409);
  const nome = (q.get("nome") ?? "").trim().slice(0, 120) || "Apresentação";
  await rawQuery(
    `insert into avanteza.apresentacoes (id, nome, html, atualizado_por) values ('comercial',$1,$2,$3)
     on conflict (id) do update set nome = excluded.nome, html = excluded.html, atualizado_por = excluded.atualizado_por, atualizado_em = now()`,
    [nome, html, sess.email],
  );
  // Arquivos da versão anterior que a nova não usa (com folga de um dia para quem está com a antiga aberta).
  await rawQuery("delete from avanteza.apresentacao_arquivos where not (hash = any($1::text[])) and criado_em < now() - interval '1 day'", [usados]);
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ('apresentacao_trocada',$1,$2)", [sess.email, JSON.stringify({ nome, arquivos: usados.length })]);
  return json({ ok: true, arquivos: usados.length });
}

const falhou = (e: unknown) => { console.error("[apresentacao] envio falhou:", e instanceof Error ? e.message.slice(0, 200) : "erro"); return json({ error: "Não foi possível salvar. Tente de novo." }, 500); };

/** Pela tela (sessão). */
export async function rotaEnviar(req: Request, sess: Session | null): Promise<Response> {
  if (!sess) return json({ error: "não autorizado" }, 401);
  const o = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  let mesma = true;
  if (o) try { mesma = new URL(o).host === host; } catch { mesma = false; }
  if (!mesma) return json({ error: "sem acesso" }, 403);
  return receber(req, sess).catch(falhou);
}

/** Pelo link de 30 min do conector do Claude (sem cookie): confere a assinatura e, no cadastro, que ainda é administrador. */
export async function rotaEnviarPorLink(req: Request, quem: (email: string) => Promise<Session | null>): Promise<Response> {
  const email = conferirLinkImportacao((req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1], undefined, undefined, PROPOSITO_APRESENTACAO);
  if (!email) return json({ error: "Link inválido ou vencido. Peça um novo ao conector." }, 401);
  const sess = await quem(email).catch(() => null);
  if (!sess) return json({ error: "Só o administrador troca a apresentação." }, 403);
  return receber(req, sess).catch(falhou);
}
