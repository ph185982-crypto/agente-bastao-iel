import { userDb, adminDb } from "@/lib/db";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import { CopyButton } from "@/components/CopyButton";
import { saveSettings, savePolicy, changePassword, sendTestEmail } from "@/app/actions";
import { ACTION_LABEL, ACTION_TYPES } from "@/lib/executor/policy";
import { appUrl, missingConfig } from "@/lib/env";
import { redirectUri } from "@/lib/oauth";
import { dt } from "@/lib/format";
import { pillEstado, rotuloEstado, rotulosEstados } from "@/lib/rotulos/estados";
import { rotuloRotina } from "@/lib/rotulos/auditoria";
import { consumoDoMes, HORAS_DO_PLANO, ECONOMIA } from "@/lib/consumo-banco";

export default async function Configuracoes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = await userDb();
  const [{ data: settings }, { data: policies }, { data: runs }] = await Promise.all([
    db.from("settings").select("*").maybeSingle(),
    db.from("action_policies").select("*").is("client_id", null),
    adminDb().from("job_runs").select("job, status, started_at, details").order("started_at", { ascending: false }).limit(12),
  ]);
  const consumo = await consumoDoMes().catch(() => null);
  const missing = missingConfig();
  const optional = ["RESEND_API_KEY", "ALERT_EMAIL_FROM", "ALERT_EMAIL_TO", "ANTHROPIC_API_KEY", "SHOPEE_PARTNER_ID", "SHOPEE_PARTNER_KEY", "TIKTOK_APP_KEY", "TIKTOK_APP_SECRET", "TIKTOK_SERVICE_ID"].filter((k) => !process.env[k]);
  const urls = [
    ["Redirect URI (callback OAuth)", redirectUri()],
    ["URL de notificações (webhook)", `${appUrl()}/api/webhooks/mercadolivre`],
    ["Shopee · Redirect URL", redirectUri("shopee")],
    ["Shopee · Push (notificações)", `${appUrl()}/api/webhooks/shopee`],
    ["TikTok Shop · Redirect URL", redirectUri("tiktok")],
    ["TikTok Shop · Webhook", `${appUrl()}/api/webhooks/tiktok`],
  ];
  return (
    <>
      <Flash sp={sp} />
      <div className="page-head"><div><div className="eyebrow">Sistema</div><h1>Ajustes</h1></div></div>

      {missing.length > 0 && <div className="notice danger" style={{ marginTop: 12 }}>Falta configuração no servidor: veja <strong>Avançado</strong>, no fim da página.</div>}

      <h2>Travas globais</h2>
      <form action={saveSettings} className="card stack">
        <label className="check"><input type="checkbox" name="global_pause" defaultChecked={settings?.global_pause} /> Pausa geral (nenhuma escrita é executada)</label>
        <label className="check"><input type="checkbox" name="dry_run" defaultChecked={settings?.dry_run} /> Modo simulação: aprova e registra, mas não altera nada no marketplace</label>
        <label className="check"><input type="checkbox" name="ai_enabled" defaultChecked={settings?.ai_enabled !== false} /> Agente de IA diário ligado</label>
        <div className="field"><label htmlFor="ma">Máximo de ações automáticas por cliente/dia (acima disso, vira pedido de aprovação)</label><input id="ma" name="max_auto_actions_per_day" inputMode="numeric" defaultValue={settings?.max_auto_actions_per_day ?? 20} /></div>
        <div className="field"><label htmlFor="ae">E-mail para alertas</label><input id="ae" name="alert_email" type="email" defaultValue={settings?.alert_email ?? ""} placeholder="Se vazio, vai para o e-mail padrão da equipe" /></div>
        <Submit className="btn">Salvar</Submit>
      </form>
      <form action={sendTestEmail} style={{ marginTop: 8 }}>
        <Submit className="btn btn-sm btn-ghost">Enviar e-mail de teste</Submit>
      </form>

      {consumo && (
        <>
          <h2>Consumo do banco de dados</h2>
          <div className={consumo.nivel === "normal" ? "card" : "notice"}>
            <strong>Cerca de {Math.round(consumo.minutos / 60)} de {HORAS_DO_PLANO} horas neste mês</strong>
            <p className="small muted" style={{ margin: "4px 0 0" }}>
              {consumo.nivel === "economia"
                ? "Modo econômico ligado: as rotinas rodam às 7h, 13h e 19h até o mês virar. Marketing, agenda e anúncios só pelo botão de atualizar."
                : `É uma estimativa. Ao chegar a ${Math.round(HORAS_DO_PLANO * ECONOMIA)} horas, a Central reduz as rotinas sozinha para o banco não parar.`}
            </p>
          </div>
        </>
      )}

      <h2>Modos padrão por tipo de ação</h2>
      <div className="card">
        <p className="small muted">Padrão inicial: pedir aprovação para tudo. Cada cliente pode sobrescrever na própria página. Limites valem por anúncio/campanha, acumulados no dia.</p>
        <ul className="list">
          {ACTION_TYPES.map((t) => {
            const p = (policies ?? []).find((x) => x.action_type === t);
            const hasLimit = t === "update_price" || t === "update_ads_budget";
            return (
              <li key={t}>
                <form action={savePolicy} className="row">
                  <input type="hidden" name="action_type" value={t} />
                  <input type="hidden" name="back" value="/configuracoes" />
                  <strong style={{ minWidth: 180 }}>{ACTION_LABEL[t]}</strong>
                  <div className="btn-row">
                    <select name="mode" defaultValue={p?.mode ?? "approval"} style={{ width: 160 }}>
                      <option value="approval">Pedir aprovação</option>
                      <option value="auto">Automático</option>
                      <option value="blocked">Bloqueado</option>
                    </select>
                    {hasLimit && <input name="max_change_pct_per_day" placeholder="máx %/dia" defaultValue={p?.max_change_pct_per_day ?? ""} style={{ width: 110 }} inputMode="decimal" />}
                    <Submit className="btn btn-sm btn-ghost">Salvar</Submit>
                  </div>
                </form>
              </li>
            );
          })}
        </ul>
      </div>

      <h2>Minha senha</h2>
      <form action={changePassword} className="card stack">
        <div className="field"><label htmlFor="cp">Senha atual</label><input id="cp" name="current_password" type="password" autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="np">Nova senha (mínimo 10 caracteres)</label><input id="np" name="new_password" type="password" autoComplete="new-password" minLength={10} required /></div>
        <Submit className="btn btn-sm">Trocar senha</Submit>
      </form>

      <h2>Últimas rotinas</h2>
      <div className="card">
        {(runs ?? []).length === 0 && <div className="empty">Nenhuma execução registrada.</div>}
        <ul className="list">
          {(runs ?? []).map((r, i) => (
            <li key={i} className="row">
              <span><strong>{rotuloRotina(r.job)}</strong> <span className="small muted">{dt(r.started_at)}</span></span>
              <span className={`pill ${pillEstado(r.status)}`}>{rotuloEstado(r.status)}</span>
            </li>
          ))}
        </ul>
      </div>
      <details className="card avancado" style={{ marginTop: 16 }}>
        <summary><strong>Avançado</strong> <span className="small muted">endereços para os marketplaces e configuração do servidor</span></summary>
        <h3>Endereços para cadastrar nos marketplaces</h3>
        <div className="card stack">
          {urls.map(([label, url]) => (
            <div key={label} className="row">
              <div><div className="small muted">{label}</div><div className="mono">{url}</div></div>
              <CopyButton text={url} />
            </div>
          ))}
          <div className="small muted">Tópicos de notificação: orders_v2, questions, items, messages (opcionais: shipments, payments).</div>
        </div>

        <h3>Configuração do servidor</h3>
        <div className="card">
          {missing.length === 0 ? (
            <div className="notice ok">Todas as variáveis obrigatórias estão configuradas.</div>
          ) : (
            <div className="notice danger">Faltam na Vercel: <strong>{missing.join(", ")}</strong></div>
          )}
          {optional.length > 0 && <p className="small muted" style={{ marginTop: 8 }}>Opcionais ainda vazias: {optional.join(", ")}</p>}
        </div>
      </details>
    </>
  );
}
