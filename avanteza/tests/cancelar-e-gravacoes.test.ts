// Dez/2026: cancelar/reativar o cadastro de um cliente e Reuniões gravadas na Metodologia. Dados fictícios; Google simulado.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
process.env.ADMIN_EMAILS = "dono@avanteza.test";
process.env.SESSION_SECRET = "s".repeat(40);
process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
import { HAS_DB, resetSchema, closeDb, mkClient, mkData, mkUser } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import type { Session } from "../src/lib/session";
import { gravadasNaAgenda, idDoDrive, validarGravacao } from "../src/lib/metodo/gravacoes-base";
import { listarGravacoes, rotaGravadasNaAgenda, rotaSalvarGravacao, rotaTirarGravacao } from "../src/lib/metodo/gravacoes";
import { rotaImportarPorLink } from "../src/lib/metodo/rotas";
import { assinarLinkImportacao } from "../src/lib/metodo/link";
import { cancelarCliente, listarCancelados, reativarCliente } from "../src/lib/operacoes/cancelar-cliente";
import { listarClientes } from "../src/lib/operacoes/clientes";
import { listarSemanais } from "../src/lib/agenda/integrada";
import { listarCanaisParaColeta } from "../src/lib/channels/store";
import { activeCompanyIds } from "../src/lib/login";

const V = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345", N = "1ZyXwVuTsRqPoNmLkJiHgFeDcBa543210";
const video = `https://drive.google.com/file/d/${V}/view?usp=drivesdk`, notas = `https://docs.google.com/document/d/${N}/edit?ouid=1`;
const s = (role: Session["role"]) => ({ email: role === "admin" ? "dono@avanteza.test" : `${role}@avanteza.test`, role, apps: [], name: role }) as Session;
const BASE = "https://app.avanteza.test";
const pedido = (corpo: unknown, o: { origem?: string; url?: string; auth?: string } = {}) =>
  new Request(o.url ?? `${BASE}/x`, { method: "POST", headers: { "content-type": "application/json", origin: o.origem ?? BASE, host: "app.avanteza.test", ...(o.auth && { authorization: o.auth }) }, body: JSON.stringify(corpo) });

test("link do Drive: só arquivo do Google; outro endereço, pasta e http não passam", () => {
  assert.equal(idDoDrive(video), V); assert.equal(idDoDrive(notas), N);
  assert.equal(idDoDrive(`https://drive.google.com/open?id=${V}`), V);
  for (const x of ["", "oi", `https://drive.google.com/drive/folders/${V}`, `https://drive.google.com.golpe.test/file/d/${V}/view`, `http://drive.google.com/file/d/${V}/view`, "javascript:alert(1)", `https://drive.google.com/file/d/${V}"onload=x/view`]) assert.equal(idDoDrive(x), null, x);
});

test("reunião gravada: nome, data e pelo menos um link válido", () => {
  assert.deepEqual(validarGravacao({ titulo: " Treino ", dia: "2026-12-28", video, anotacoes: "" }), { ok: true, dados: { titulo: "Treino", dia: "2026-12-28", video_id: V, anotacoes_id: null } });
  for (const d of [{ dia: "2026-12-28", video }, { titulo: "A", dia: "2026-02-31", video }, { titulo: "A", dia: "2026-12-28" }, { titulo: "A", dia: "2026-12-28", video: "https://x.test/v" }]) assert.equal(validarGravacao(d).ok, false);
});

test("agenda: só eventos com vídeo do Meet, do mais novo para o mais antigo", () => {
  const r = gravadasNaAgenda([
    { summary: "Antiga", start: { dateTime: "2026-12-20T10:00:00-03:00" }, attachments: [{ fileUrl: video, title: "Antiga - Recording" }, { fileUrl: notas, title: "Anotações do Gemini" }] },
    { summary: "Só notas", start: { dateTime: "2026-12-21T10:00:00-03:00" }, attachments: [{ fileUrl: notas, title: "Anotações do Gemini" }] },
    { summary: "Sem nada", start: { date: "2026-12-22" } },
    { summary: "Nova", start: { dateTime: "2026-12-23T10:00:00-03:00" }, attachments: [{ fileUrl: video, mimeType: "video/mp4" }] },
  ]);
  assert.deepEqual(r.map((x) => [x.titulo, x.dia, idDoDrive(x.video), idDoDrive(x.anotacoes)]), [["Nova", "2026-12-23", V, null], ["Antiga", "2026-12-20", V, N]]);
});

if (HAS_DB) {
  before(async () => {
    await resetSchema();
    await rawQuery("insert into avanteza.admins (email, role, password_hash) values ('dono@avanteza.test','admin','x')");
  });
  after(closeDb);

  test("reuniões gravadas: administrador cria, põe o vídeo depois e tira; a equipe só vê; cliente nada", async () => {
    for (const r of ["operador", "member", "reviewer", "client"] as const) assert.equal((await rotaSalvarGravacao(s(r), pedido({ titulo: "A", dia: "2026-12-28", video }))).status, 403, r);
    assert.equal((await rotaSalvarGravacao(null, pedido({}))).status, 401);
    assert.equal((await rotaSalvarGravacao(s("admin"), pedido({ titulo: "A", dia: "2026-12-28", video }, { origem: "https://golpe.test" }))).status, 403);
    assert.equal((await rotaGravadasNaAgenda(s("operador"), new Request(`${BASE}/x`))).status, 403);
    assert.deepEqual(await (await rotaGravadasNaAgenda(s("admin"), new Request(`${BASE}/x`))).json(), { reunioes: [] }, "sem Google conectado a janela continua funcionando");
    const g = (await (await rotaSalvarGravacao(s("admin"), pedido({ titulo: "Treino", dia: "2026-12-28", anotacoes: notas }))).json()).gravacao;
    assert.equal(g.video_id, null);
    await rotaSalvarGravacao(s("admin"), pedido({ id: g.id, titulo: "Treino", dia: "2026-12-28", video, anotacoes: notas }));
    assert.deepEqual((await listarGravacoes(s("operador"))).map((x) => [x.id, x.video_id, x.dia]), [[g.id, V, "2026-12-28"]]);
    assert.deepEqual(await listarGravacoes(s("client")), []);
    assert.equal((await rotaTirarGravacao(s("operador"), pedido({}), g.id)).status, 403);
    assert.equal((await rotaTirarGravacao(s("admin"), pedido({}), g.id)).status, 200);
    assert.equal((await rotaTirarGravacao(s("admin"), pedido({}), g.id)).status, 404);
  });

  test("link do conector guarda a reunião; link inválido não", async () => {
    const url = `${BASE}/api/metodo/importar-link?gravacao=1`, corpo = { titulo: "Pelo link", dia: "2026-12-28", video };
    const quem = async () => s("admin");
    assert.equal((await rotaImportarPorLink(pedido(corpo, { url, auth: "Bearer x.y" }), quem)).status, 401);
    const auth = `Bearer ${assinarLinkImportacao("dono@avanteza.test").token}`;
    assert.equal((await rotaImportarPorLink(pedido(corpo, { url, auth }), async () => s("operador"))).status, 403);
    assert.equal((await rotaImportarPorLink(pedido(corpo, { url, auth }), quem)).status, 200);
    assert.deepEqual((await listarGravacoes(s("admin"))).map((x) => x.titulo), ["Pelo link"]);
  });

  test("cancelar: sai da lista, da agenda, da coleta e do Portal; os dados ficam; reativar volta tudo", async () => {
    const id = await mkClient("Loja Aurora"), fica = await mkClient("Loja Brisa");
    await mkData(id, "a"); await mkUser("cliente@aurora.test", id);
    await rawQuery("insert into avanteza.reuniao_semanal (client_id,dia_semana,hora,duracao) values ($1,2,'15:00',45)", [id]);
    for (const c of [id, fica]) await rawQuery("insert into avanteza.client_channels (client_id, provider, status, ads_source, ad_account_id, use_platform_token) values ($1,'meta','ativo','meta','act_1',true)", [c]);
    const vendo = async () => ({
      lista: (await listarClientes("2026-12-28")).map((c) => c.nome).sort(), semanais: (await listarSemanais()).length,
      canais: (await listarCanaisParaColeta(false)).map((c) => c.clientId).includes(id), portal: (await activeCompanyIds("cliente@aurora.test", id)).length, cancelados: (await listarCancelados()).map((c) => [c.nome, c.motivo]),
    });
    const antes = { lista: ["Loja Aurora", "Loja Brisa"], semanais: 1, canais: true, portal: 1, cancelados: [] };
    assert.deepEqual(await vendo(), antes);
    await cancelarCliente("dono@avanteza.test", id, "  fechou a loja ");
    assert.deepEqual(await vendo(), { lista: ["Loja Brisa"], semanais: 0, canais: false, portal: 0, cancelados: [["Loja Aurora", "fechou a loja"]] });
    const [{ n }] = await rawQuery<{ n: number }>("select ((select count(*) from avanteza.plan_actions where client_id = $1) + (select count(*) from avanteza.marketplace_accounts where client_id = $1))::int n", [id]);
    assert.equal(n, 3, "nada é apagado");
    await assert.rejects(cancelarCliente("dono@avanteza.test", id, ""), /já cancelado/);
    await assert.rejects(cancelarCliente("dono@avanteza.test", "x", ""), /não encontrado/);
    await reativarCliente("dono@avanteza.test", id);
    assert.deepEqual(await vendo(), antes);
    assert.deepEqual((await rawQuery<{ event: string }>("select event from avanteza.audit_log where client_id = $1 order by created_at", [id])).map((x) => x.event).filter((e) => e.startsWith("cliente_")), ["cliente_cancelado", "cliente_reativado"]);
  });
}
