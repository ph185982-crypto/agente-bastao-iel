// Copia o schema `avanteza` inteiro de um Postgres para outro (Neon → Supabase) e confere linha a linha.
//   ORIGEM_URL=… DESTINO_URL=… node db/copiar-banco.mjs --relatorio   só conta (não grava nada)
//   … --copiar [--refazer]   cria as tabelas no destino (db/schema.sql) e copia numa transação: ou entra tudo, ou nada
//   … --verificar            compara contagem e impressão digital de cada tabela nos dois lados
// A origem é aberta em transação SOMENTE LEITURA. O destino só é esvaziado com --refazer (sem ele, destino com dados é recusado).
// Nunca imprime dados nem endereços: só nomes de tabela, contagens e tamanhos.
import { readFileSync } from "node:fs";
import pg from "pg";
import { opcoesPg } from "./destino.mjs";

const S = "avanteza";
const LOTE = 100;
const q = (n) => `"${n.replace(/"/g, '""')}"`;
const t = (n) => `${S}.${q(n)}`;

// Mesma escrita de datas e números nos dois lados: o texto vai e volta sem perda. `set local` porque, no pooler do
// Supabase (modo transação), um `set` fora da transação pode cair em outra conexão.
const AJUSTES = "set local timezone = 'UTC'; set local datestyle = 'ISO, YMD'; set local intervalstyle = 'postgres'; set local extra_float_digits = 1; set local bytea_output = 'hex'; set local statement_timeout = 0; set local idle_in_transaction_session_timeout = 0";

async function abrir(url, inicio) {
  const c = new pg.Client(opcoesPg(url));
  await c.connect();
  await c.query(inicio);
  await c.query(AJUSTES);
  return c;
}

export async function estrutura(c) {
  const { rows } = await c.query(
    `select c.relname as tabela, a.attname as coluna, format_type(a.atttypid, a.atttypmod) as tipo, a.attgenerated <> '' as gerada
       from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      where n.nspname = $1 and c.relkind = 'r' order by c.relname, a.attname`, [S]);
  const m = new Map();
  for (const r of rows) (m.get(r.tabela) ?? m.set(r.tabela, []).get(r.tabela)).push({ nome: r.coluna, tipo: r.tipo, gerada: r.gerada });
  return m;
}

/** Tabela ou coluna da origem que não existe (ou tem outro tipo) no destino: copiar perderia dado, então para. */
export function diferencas(origem, destino) {
  const out = [];
  for (const [tab, cols] of origem) {
    const d = destino.get(tab);
    if (!d) { out.push(`tabela ${tab} não existe no destino`); continue; }
    for (const c of cols) {
      const x = d.find((y) => y.nome === c.nome);
      if (!x) out.push(`coluna ${tab}.${c.nome} não existe no destino`);
      else if (x.tipo !== c.tipo) out.push(`coluna ${tab}.${c.nome}: ${c.tipo} na origem, ${x.tipo} no destino`);
    }
  }
  return out;
}

async function resumo(c, tab, cols) {
  const linha = `row(${cols.map((x) => q(x.nome)).join(", ")})::text`;
  const { rows: [r] } = await c.query(`select count(*)::int as n, coalesce(md5(string_agg(h, '' order by h)), '') as digital from (select md5(${linha}) as h from ${t(tab)}) x`);
  return r;
}

export async function verificar(o, d, colsOrigem) {
  const erros = [];
  let linhas = 0;
  for (const [tab, cols] of colsOrigem) {
    const a = await resumo(o, tab, cols), b = await resumo(d, tab, cols);
    linhas += a.n;
    if (a.n !== b.n) erros.push(`${tab}: ${a.n} linhas na origem, ${b.n} no destino`);
    else if (a.digital !== b.digital) erros.push(`${tab}: mesma quantidade (${a.n}), conteúdo diferente`);
  }
  return { tabelas: colsOrigem.size, linhas, erros };
}

async function copiarTabela(o, d, tab, cols) {
  const reais = cols.filter((c) => !c.gerada);
  const lista = reais.map((c) => q(c.nome)).join(", ");
  const inserir = `insert into ${t(tab)} (${lista}) overriding system value select ${reais.map((c, i) => `v.c${i}::${c.tipo}`).join(", ")} from unnest(${reais.map((_, i) => `$${i + 1}::text[]`).join(", ")}) as v(${reais.map((_, i) => `c${i}`).join(", ")})`;
  await o.query(`declare cur no scroll cursor for select ${reais.map((c, i) => `${q(c.nome)}::text as c${i}`).join(", ")} from ${t(tab)}`);
  let n = 0;
  for (;;) {
    const { rows } = await o.query(`fetch ${LOTE} from cur`);
    if (!rows.length) break;
    await d.query(inserir, reais.map((_, i) => rows.map((r) => r[`c${i}`])));
    n += rows.length;
  }
  await o.query("close cur");
  return n;
}

export async function copiar({ origemUrl, destinoUrl, modo, refazer = false, log = console.log }) {
  const alvo = (u) => { const x = new URL(u); return `${x.hostname}:${x.port}${x.pathname}`; };
  if (alvo(origemUrl) === alvo(destinoUrl)) throw new Error("Origem e destino são o mesmo banco.");
  const o = await abrir(origemUrl, "begin isolation level repeatable read read only"); // retrato único da origem, sem gravar nela
  const d = await abrir(destinoUrl, modo === "copiar" ? "begin" : "begin isolation level repeatable read read only");
  try {
    const colsO = await estrutura(o);
    if (!colsO.size) throw new Error("A origem não tem tabelas.");
    const { rows: [tam] } = await o.query("select round(sum(pg_total_relation_size(c.oid)) / 1048576.0, 1)::float8 as mb from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relkind = 'r'", [S]);

    if (modo === "relatorio") {
      for (const [tab, cols] of colsO) {
        const { rows: [r] } = await o.query(`select (select count(*)::int from ${t(tab)}) as n, round(pg_total_relation_size('${t(tab)}') / 1048576.0, 2)::float8 as mb`);
        if (r.n) log(`[copia] ${tab}: ${r.n} linhas, ${r.mb} MB, ${cols.length} colunas`);
      }
      log(`[copia] origem: ${colsO.size} tabelas, ${tam.mb} MB`);
      return { tabelas: colsO.size, mb: tam.mb };
    }

    if (modo === "copiar") {
      try {
        await d.query(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
        const colsD = await estrutura(d);
        const dif = diferencas(colsO, colsD);
        if (dif.length) throw new Error(`Estruturas diferentes:\n  ${dif.join("\n  ")}`);
        const { rows: [ja] } = await d.query(`select (select count(*) from ${t("clients")})::int + (select count(*) from ${t("admins")})::int as n`);
        if (ja.n && !refazer) throw new Error("O destino já tem dados. Use --refazer para trocar tudo pela cópia nova.");
        // Sem as chaves estrangeiras durante a carga a ordem das tabelas não importa; elas voltam (e são conferidas) no fim.
        const { rows: fks } = await d.query(
          `select r.relname as tabela, c.conname as nome, pg_get_constraintdef(c.oid) as def from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace where n.nspname = $1 and c.contype = 'f'`, [S]);
        for (const f of fks) await d.query(`alter table ${t(f.tabela)} drop constraint ${q(f.nome)}`);
        for (const tab of colsD.keys()) await d.query(`alter table ${t(tab)} disable trigger user`);
        await d.query(`truncate ${[...colsD.keys()].map(t).join(", ")}`); // só as linhas padrão do schema.sql (ou a cópia anterior, com --refazer)
        let linhas = 0;
        for (const [tab, cols] of colsO) linhas += await copiarTabela(o, d, tab, cols);
        for (const f of fks) await d.query(`alter table ${t(f.tabela)} add constraint ${q(f.nome)} ${f.def}`);
        for (const tab of colsD.keys()) await d.query(`alter table ${t(tab)} enable trigger user`);
        // No Supabase, sem RLS uma tabela pode ficar legível pela API pública. O app entra como dono e não é afetado.
        for (const tab of colsD.keys()) await d.query(`alter table ${t(tab)} enable row level security`);
        const { rows: seqs } = await d.query(
          `select c.relname as tabela, a.attname as coluna, pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) as seq
             from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
            where n.nspname = $1 and c.relkind = 'r' and pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) is not null`, [S]);
        for (const s of seqs) {
          // Continua de onde a origem parou (mesmo que as últimas linhas tenham sido apagadas lá).
          const { rows: [v] } = await o.query("select last_value::text as v, is_called as u from " + s.seq);
          await d.query("select setval($1::regclass, $2::bigint, $3)", [s.seq, v.v, v.u]);
        }
        const r = await verificar(o, d, colsO); // confere ANTES de confirmar
        if (r.erros.length) throw new Error(`A conferência não bateu:\n  ${r.erros.join("\n  ")}`);
        await d.query("commit");
        log(`[copia] ok: ${r.tabelas} tabelas, ${linhas} linhas, ${tam.mb} MB, ${fks.length} vínculos e ${seqs.length} contadores; conferência idêntica`);
        return { ...r, mb: tam.mb };
      } catch (e) {
        await d.query("rollback").catch(() => {});
        throw e;
      }
    }

    if (modo === "verificar") {
      const dif = diferencas(colsO, await estrutura(d));
      if (dif.length) throw new Error(`Estruturas diferentes:\n  ${dif.join("\n  ")}`);
      const r = await verificar(o, d, colsO);
      log(r.erros.length ? `[copia] ${r.erros.length} diferenças:\n  ${r.erros.join("\n  ")}` : `[copia] idênticos: ${r.tabelas} tabelas, ${r.linhas} linhas`);
      return r;
    }
    throw new Error("Use --relatorio, --copiar ou --verificar.");
  } finally {
    for (const c of [o, d]) await c.query("rollback").catch(() => {}); // depois do commit não faz nada
    await o.end();
    await d.end();
  }
}

async function principal() {
  const modo = ["relatorio", "copiar", "verificar"].find((m) => process.argv.includes(`--${m}`));
  const { ORIGEM_URL: origemUrl, DESTINO_URL: destinoUrl } = process.env;
  if (!modo || !origemUrl || !destinoUrl) throw new Error("uso: ORIGEM_URL=… DESTINO_URL=… node db/copiar-banco.mjs --relatorio | --copiar [--refazer] | --verificar");
  const r = await copiar({ origemUrl, destinoUrl, modo, refazer: process.argv.includes("--refazer") });
  if (r.erros?.length) process.exitCode = 2;
}
if (/copiar-banco\.mjs$/.test(process.argv[1] ?? "")) principal().catch((e) => { console.error(`[copia] parou: ${e.message}`); process.exitCode = 1; });
