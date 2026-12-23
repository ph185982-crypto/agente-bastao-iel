// Textos (etapa 7): estados das APIs em português, auditoria com nomes legíveis, rótulos internos fora da tela,
// campos técnicos em "Avançado" e notificações paradas há mais de 7 dias no topo com a idade escrita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rotuloEstado, tomEstado, pillEstado, ESTADOS_CONHECIDOS } from "../src/lib/rotulos/estados";
import { rotuloEvento, rotuloAutor, rotuloRotina, EVENTOS_CONHECIDOS } from "../src/lib/rotulos/auditoria";
import { prazoTexto } from "../src/lib/rotulos/prazo";
import { idadeTexto, estaParada, ordenarNotificacoes, DIAS_PARADA } from "../src/lib/notificacoes-idade";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
function arquivos(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const n of readdirSync(join(root, dir))) {
    const p = join(dir, n);
    if (statSync(join(root, p)).isDirectory()) arquivos(p, ext, out);
    else if (ext.test(n)) out.push(p);
  }
  return out;
}
const telas = [...arquivos("src/app", /\.tsx$/), ...arquivos("src/components", /\.tsx$/)];
// Texto visível: tira comentários de linha e de bloco (inclusive {/* … */} do JSX).
const semComentarios = (s: string) => s.replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/^\s*\/\/.*$/gm, "");

test("estados das APIs: os pedidos do dono em português", () => {
  assert.equal(rotuloEstado("active"), "Ativo");
  assert.equal(rotuloEstado("paused"), "Pausado");
  assert.equal(rotuloEstado("under_review"), "Em revisão");
  assert.equal(rotuloEstado("waiting_for_patch"), "Aguardando correção");
  // Meta devolve em maiúsculas
  assert.equal(rotuloEstado("ACTIVE"), "Ativo");
  assert.equal(rotuloEstado("PAUSED"), "Pausado");
  assert.equal(rotuloEstado("WITH_ISSUES"), rotuloEstado("with_issues"));
  assert.notEqual(rotuloEstado("WITH_ISSUES"), "WITH_ISSUES");
  assert.equal(rotuloEstado(null), "—");
});

test("estados: todo estado cadastrado tem texto em português (não o código) e tom", () => {
  assert.ok(ESTADOS_CONHECIDOS.length >= 40, `só ${ESTADOS_CONHECIDOS.length} estados`);
  for (const e of ESTADOS_CONHECIDOS) {
    const r = rotuloEstado(e);
    assert.notEqual(r, e, `estado ${e} sem tradução`);
    assert.doesNotMatch(r, /_/, `estado ${e} → ${r}`);
    assert.ok(["ok", "atencao", "perigo", "neutro"].includes(tomEstado(e)));
  }
  assert.equal(tomEstado("active"), "ok");
  assert.equal(tomEstado("under_review"), "atencao");
  assert.equal(tomEstado("error"), "perigo");
  assert.match(pillEstado("active"), /pill/);
});

test("estados: desconhecido vira texto legível, nunca o código cru", () => {
  assert.equal(rotuloEstado("novo_estado_da_api"), "Novo estado da api");
  assert.equal(rotuloEstado("SOME_NEW_STATE"), "Some new state");
});

test("telas não mostram status cru: {x.status} só dentro de rotuloEstado/ROTULO_*", () => {
  const cru = /\{[a-zA-Z_.?]+\.(status|effective_status|sub_status)\}/;
  const problemas = telas.filter((f) => semComentarios(read(f)).split("\n").some((l) => cru.test(l) && !/defaultValue=\{[a-zA-Z_.?]+\.status\}/.test(l)));
  assert.deepEqual(problemas, []);
});

test("auditoria: exemplos do dono com nome legível", () => {
  assert.equal(rotuloEvento("sso_login"), "Login");
  assert.equal(rotuloEvento("lembrete_cliente"), "Lembrete enviado ao cliente");
  assert.equal(rotuloEvento("motor_playbooks_aplicados"), "Rotina aplicada");
  assert.equal(rotuloEvento("financeiro_receita_baixar"), "Financeiro: recebimento confirmado");
  assert.equal(rotuloEvento("entregas_cartao_mover"), "Funil de entrega: cartão movido");
  assert.equal(rotuloEvento("algo_novo"), "Algo novo");
  assert.equal(rotuloAutor("rotina"), "Rotina automática");
  assert.equal(rotuloAutor("barramento"), "Integração entre sistemas");
  assert.equal(rotuloAutor("evento:contrato.assinado"), "Contrato assinado");
  assert.equal(rotuloAutor("dono@teste.local"), "dono@teste.local");
  assert.equal(rotuloRotina("ai-daily"), "Análise do dia (IA)");
});

test("auditoria: todo evento gravado no código tem nome cadastrado", () => {
  const codigo = [...arquivos("src", /\.tsx?$/)].map((f) => read(f)).join("\n");
  const achados = new Set<string>();
  for (const m of codigo.matchAll(/insert into avanteza\.audit_log \(event[^)]*\) values \('([a-z_]+)'/g)) achados.add(m[1]);
  for (const m of codigo.matchAll(/\bevent: "([a-z_]+)"/g)) achados.add(m[1]);
  for (const m of codigo.matchAll(/\b(?:audit|auditar)\([^,()]+, "([a-z_]+)"/g)) achados.add(m[1]);
  for (const m of codigo.matchAll(/\? "((?:mapa_)?aprovacao_[a-z]+)" : "((?:mapa_)?aprovacao_[a-z]+)"/g)) { achados.add(m[1]); achados.add(m[2]); }
  for (const m of codigo.matchAll(/"(onboarding_[a-z_]+)"/g)) achados.add(m[1]);
  // ações rápidas das tarefas gravam `motor_${tipo}`
  const tipos = read("src/lib/motor/repo.ts").match(/export type AcaoRapida =([\s\S]*?);\n/)?.[1] ?? "";
  for (const m of tipos.matchAll(/tipo: "([a-z]+)"/g)) achados.add(`motor_${m[1]}`);
  assert.ok(achados.size >= 40, `só ${achados.size} eventos achados`);
  const conhecidos = new Set(EVENTOS_CONHECIDOS);
  const faltam = [...achados].filter((e) => !conhecidos.has(e));
  assert.deepEqual(faltam, [], "eventos sem nome legível em src/lib/rotulos/auditoria.ts");
});

test("auditoria: a tela usa os rótulos", () => {
  const p = read("src/app/(painel)/auditoria/page.tsx");
  assert.match(p, /rotuloEvento\(e\.event\)/);
  assert.match(p, /rotuloAutor\(e\.actor\)/);
  assert.doesNotMatch(p, /EVENT\[e\.event\] \?\? e\.event/);
});

test("prazo relativo: D+n vira 'n dias após o contrato'", () => {
  assert.equal(prazoTexto(1), "1 dia após o contrato");
  assert.equal(prazoTexto(7), "7 dias após o contrato");
  assert.equal(prazoTexto(0), "no dia do contrato");
  const vistos = telas.filter((f) => /D\+(\d|\$\{)/.test(semComentarios(read(f))));
  assert.deepEqual(vistos, []);
});

test("rótulos internos fora da tela", () => {
  const proibidos = [/npm run|npx |node db\/|db:seed/, /Fase 2 · Agente/, />\s*Executor\s*</, /"Executor"/, /ALERT_EMAIL_TO se vazio/, /\(dry-run\)/, /Kickoff em D\+/];
  for (const f of telas) {
    const s = semComentarios(read(f));
    for (const r of proibidos) assert.doesNotMatch(s, r, `${f}: ${r}`);
  }
});

test("campos técnicos ficam em 'Avançado' fechado", () => {
  const mapa = read("src/app/(painel)/clientes/[id]/AbaMapa.tsx");
  for (const campo of ['name="slug"', 'name="drive_folder_id"', 'name="drive_file_id"']) {
    const i = mapa.indexOf(campo);
    assert.ok(i > 0, campo);
    const antes = mapa.slice(0, i);
    const abre = antes.lastIndexOf('<details className="avancado">');
    assert.ok(abre > 0 && antes.lastIndexOf("</details>") < abre, `${campo} fora de Avançado`);
  }
  assert.doesNotMatch(mapa, /<details className="avancado" open/);
  const ajustes = read("src/app/(painel)/configuracoes/page.tsx");
  const av = ajustes.indexOf('<details className="card avancado"');
  assert.ok(av > 0);
  assert.ok(ajustes.indexOf("Endereços para cadastrar nos marketplaces") > av);
  assert.ok(ajustes.indexOf("Configuração do servidor") > av);
});

test("notificações: idade escrita", () => {
  const agora = Date.parse("2026-12-07T12:00:00Z");
  const antes = (ms: number) => new Date(agora - ms).toISOString();
  assert.equal(idadeTexto(antes(10_000), agora), "agora");
  assert.equal(idadeTexto(antes(5 * 60_000), agora), "há 5 min");
  assert.equal(idadeTexto(antes(3 * 3_600_000), agora), "há 3 h");
  assert.equal(idadeTexto(antes(86_400_000), agora), "há 1 dia");
  assert.equal(idadeTexto(antes(15 * 86_400_000), agora), "há 15 dias");
});

test("notificações: mais de 7 dias sem ação sobem para o topo, a mais antiga primeiro", () => {
  const agora = Date.parse("2026-12-07T12:00:00Z");
  const d = (dias: number) => new Date(agora - dias * 86_400_000).toISOString();
  const itens = [
    { id: "nova", lida: false, criado_em: d(0.1) },
    { id: "lida-antiga", lida: true, criado_em: d(20) },
    { id: "parada-8", lida: false, criado_em: d(8) },
    { id: "recente-3", lida: false, criado_em: d(3) },
    { id: "parada-15", lida: false, criado_em: d(15) },
  ];
  assert.equal(DIAS_PARADA, 7);
  assert.deepEqual(ordenarNotificacoes(itens, agora).map((n) => n.id), ["parada-15", "parada-8", "nova", "lida-antiga", "recente-3"]);
  assert.equal(estaParada({ lida: false, criado_em: d(7) }, agora), true);
  assert.equal(estaParada({ lida: false, criado_em: d(6.9) }, agora), false);
  assert.equal(estaParada({ lida: true, criado_em: d(30) }, agora), false);
});

test("sino: mostra o selo 'Sem ação há N dias' nas paradas", () => {
  const s = read("src/components/shell/NotificacoesSino.tsx");
  assert.match(s, /ordenarNotificacoes/);
  assert.match(s, /Sem ação \{/);
  assert.match(read("src/components/shell/sino.css"), /li\.parada/);
});
