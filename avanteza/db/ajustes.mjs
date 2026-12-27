// Ajustes de dados pedidos pelo dono. Cada um roda uma única vez no build de produção, dentro de uma transação, e guarda em
// avanteza.ajustes as contagens e o necessário para desfazer. Nada é apagado: tarefa sai por archived_at, usuário por active.
// O log só mostra contagens e e-mails mascarados.
export const mascara = (e) => String(e ?? "").replace(/^(.{2})[^@]*(@.*)$/, "$1***$2");

const EQUIPE = { dono: "pedro@avanteza.com.br", operacao: "aline@avanteza.com.br" };

async function limpeza20261227(c, log) {
  const { rows: gente } = await c.query(
    `select u.id, lower(u.email) email, u.name, u.role, u.active, u.password_hash is not null com_senha, u.trocar_senha,
            (select count(*)::int from avanteza.plan_actions a where a.assignee_id = u.id and a.archived_at is null and a.status <> 'concluida') tarefas,
            (select count(*)::int from avanteza.clients x where x.manager_id = u.id) contas,
            (select max(l.created_at) from avanteza.login_attempts l where lower(l.email) = lower(u.email) and l.success) ultimo_login,
            exists (select 1 from avanteza.google_agenda g where lower(g.user_email) = lower(u.email)) agenda
       from avanteza.admins u order by u.role, u.email`);
  for (const u of gente) log(`usuário ${mascara(u.email)} papel=${u.role} ativo=${u.active} senha=${u.com_senha} trocar=${u.trocar_senha} tarefas=${u.tarefas} contas=${u.contas} agenda=${u.agenda} último login=${u.ultimo_login ? new Date(u.ultimo_login).toISOString().slice(0, 16) : "—"}`);
  const dono = gente.find((u) => u.email === EQUIPE.dono), op = gente.find((u) => u.email === EQUIPE.operacao);
  if (!op?.active) throw new Error("a conta da operação não está ativa");

  // 1) as que estão em andamento sem responsável passam para a operação
  const passou = (await c.query(
    `update avanteza.plan_actions a set assignee_id = $1, edited_at = now(), updated_at = now() from avanteza.clients c
      where c.id = a.client_id and c.active and a.status = 'em_execucao' and a.assignee_id is null and a.archived_at is null returning a.id, a.title`, [op.id])).rows;
  for (const p of passou) log(`em andamento → operação: ${p.title.slice(0, 60)}`);
  if (passou.length > 5) throw new Error(`esperava 2 em andamento sem responsável, achei ${passou.length}`);

  // 2) o resto do que está aberto e não é da operação sai do quadro (arquiva)
  const { rows: porDono } = await c.query(
    `select coalesce(u.name, 'sem responsável') quem, a.status, a.origin, a.owner, count(*)::int n from avanteza.plan_actions a left join avanteza.admins u on u.id = a.assignee_id
      where a.archived_at is null and a.status <> 'concluida' and a.assignee_id is distinct from $1 group by 1,2,3,4 order by 5 desc`, [op.id]);
  for (const r of porDono) log(`sai: ${r.n} (${r.quem}, ${r.status}, origem ${r.origin}, de ${r.owner})`);
  const saiu = (await c.query(
    `update avanteza.plan_actions set archived_at = now(), updated_at = now()
      where archived_at is null and status <> 'concluida' and assignee_id is distinct from $1 returning id`, [op.id])).rows.map((r) => r.id);
  const { rows: [fica] } = await c.query("select count(*)::int n from avanteza.plan_actions where archived_at is null and status <> 'concluida'");

  // 3) só dois usuários na equipe. Sem a conta do dono pronta para entrar, nenhuma outra é desligada (ninguém fica trancado fora).
  let desligados = [];
  if (dono?.active && dono.role === "admin" && dono.com_senha) {
    const outros = gente.filter((u) => u.active && u.role !== "client" && u.id !== dono.id && u.id !== op.id);
    for (const u of outros) {
      await c.query("update avanteza.clients set manager_id = $2 where manager_id = $1", [u.id, dono.id]);
      await c.query("update avanteza.admins set active = false where id = $1", [u.id]);
    }
    desligados = outros.map((u) => u.id);
  } else log("ATENÇÃO: a conta do dono não está pronta; nenhum usuário foi desligado");
  return {
    resumo: { passou: passou.length, arquivadas: saiu.length, ficam: fica.n, usuarios_desligados: desligados.length, usuarios_de_cliente: gente.filter((u) => u.role === "client" && u.active).length },
    desfazer: { passou: passou.map((p) => p.id), arquivadas: saiu, usuarios: desligados },
  };
}

export const AJUSTES = [["2026-12-27-limpeza-operacoes", limpeza20261227]];

export async function rodarAjustes(db, { simular = false, log = (m) => console.log(`[ajuste] ${m}`) } = {}) {
  for (const [id, fn] of AJUSTES) {
    const jaFoi = await db.query("select 1 from avanteza.ajustes where id = $1", [id]).then((r) => r.rows.length > 0, () => false);
    if (jaFoi) { log(`${id}: já aplicado`); continue; }
    const c = db.connect ? await db.connect() : db;
    try {
      await c.query("begin");
      const r = await fn(c, log);
      log(`${id}: ${JSON.stringify(r.resumo)}${simular ? " (SIMULAÇÃO, desfeita)" : ""}`);
      if (simular) await c.query("rollback");
      else {
        await c.query("insert into avanteza.ajustes (id, resumo, desfazer) values ($1,$2,$3)", [id, JSON.stringify(r.resumo), JSON.stringify(r.desfazer)]);
        await c.query("insert into avanteza.audit_log (event, actor, details) values ('ajuste_de_dados', 'dono', $1)", [JSON.stringify({ id, ...r.resumo })]);
        await c.query("commit");
      }
    } catch (e) {
      await c.query("rollback").catch(() => {});
      throw e;
    } finally { c.release?.(); }
  }
}
