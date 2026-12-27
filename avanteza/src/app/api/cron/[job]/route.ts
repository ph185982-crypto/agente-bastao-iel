// Rotinas agendadas. Protegidas por CRON_SECRET (Authorization: Bearer ...).
// Chamadas pela Vercel Cron, todas nos primeiros 6 minutos da hora, para o banco dormir no resto (tests/consumo-banco.test.ts).
import { NextResponse, type NextRequest } from "next/server";
import { authorizeCron, runJob } from "@/lib/cron";
import { adminDb } from "@/lib/db";
import { refreshAccount, REFRESH_WINDOW_MS, type AccountRow } from "@/lib/accounts";
import { collectBatch } from "@/lib/collector";
import { processWebhookQueue } from "@/lib/webhooks";
import { runAlerts } from "@/lib/alerts/engine";
import { runApprovedQueue } from "@/lib/executor/executor";
import { runDailyAgent } from "@/lib/ai/agent";
import { rotinaAnunciosLeve, rotinaCanais } from "@/lib/channels/servico";
import { rotinaEntregas } from "@/lib/motor/rotina";
import { spDate } from "@/lib/dates";
import { processarPendentes } from "@/lib/eventos/barramento";
import { gerarRelatoriosDaSemana, publicarVencidos } from "@/lib/relatorios/gerar";
import { rotinaLembretes } from "@/lib/relatorios/lembretes";
import { sincronizarAgenda } from "@/lib/agenda/integrada";
import { sincronizarMarketing } from "@/lib/marketing/sync";
import { rotinaBlog } from "@/lib/blog/motor";
import { limparBlog } from "@/lib/blog/leitura";
import { processarFila } from "@/lib/emails/campanhas";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // Fluid compute (Hobby permite até 300 s)

async function refreshTokens() {
  const db = adminDb();
  const soon = new Date(Date.now() + REFRESH_WINDOW_MS).toISOString();
  const { data } = await db
    .from("marketplace_accounts")
    .select("*")
    .eq("status", "active")
    .lt("token_expires_at", soon);
  const out = { refreshed: 0, failed: 0 };
  for (const acc of (data ?? []) as AccountRow[]) {
    try {
      await refreshAccount(acc);
      out.refreshed++;
    } catch {
      out.failed++;
    }
  }
  // limpeza de states expirados
  await db.from("oauth_states").delete().lt("expires_at", new Date().toISOString());
  return out;
}

const JOBS: Record<string, () => Promise<unknown>> = {
  "refresh-tokens": refreshTokens,
  collect: () => collectBatch(180_000),
  webhooks: () => processWebhookQueue(40_000),
  alerts: runAlerts,
  execute: () => runApprovedQueue(40_000),
  // "tick": rotina leve, de hora em hora das 6h às 22h (inclui os eventos entre sistemas)
  tick: async () => ({
    tokens: await refreshTokens(),
    webhooks: await processWebhookQueue(20_000),
    execute: await runApprovedQueue(10_000),
    eventos: await processarPendentes({ tempoMaxMs: 60_000 }),
    relatorios: await publicarVencidos(),
  }),
  // Fase 2: agente de IA + relatório diário (um cliente por vez)
  "ai-daily": () => runDailyAgent(200_000),
  // Canais dos clientes (Meta, somente leitura): coleta 1×/dia, um canal por vez, com tempo máximo.
  channels: () => rotinaCanais(240_000),
  // Anúncios (leve, a cada 2 h): campanhas dos últimos 3 dias nos canais com alerta de recarga + checagem do alerta (80 % / 100 %).
  anuncios: () => rotinaAnunciosLeve({ maxMs: 200_000 }),
  // Motor de Entregas (1×/dia, cedo): recorrências dos próximos 30 dias, saúde da carteira, resumo matinal e alerta de risco.
  entregas: () => rotinaEntregas(spDate()),
  // Barramento de eventos (contrato.assinado…): processa os pendentes vencidos, com retentativa e backoff.
  eventos: () => processarPendentes({ tempoMaxMs: 240_000 }),
  // Mapa (F7): relatório semanal do cliente (segunda cedo; idempotente por cliente e semana) e lembretes (1×/dia, máx. 1 por cliente).
  relatorios: () => gerarRelatoriosDaSemana(spDate()),
  lembretes: () => rotinaLembretes(spDate()),
  // Agenda integrada: reuniões semanais e ligações da IA → Google (idempotente; de hora em hora).
  agenda: () => sincronizarAgenda("cron"),
  // Marketing próprio (a cada 3 h e pelo botão "Atualizar agora"): completa, 90 dias, criativos e alcance.
  marketing: () => sincronizarMarketing("auto"),
  // Blog (2×/dia): coleta as fontes de notícia e escreve o post do dia com a IA do blog (gratuita primeiro, DeepSeek de reserva); o post fica "Para aprovar".
  blog: () => rotinaBlog().finally(limparBlog),
  // Newsletter (de hora em hora): inicia campanhas agendadas e envia o que couber no limite diário. Só para inscritos ativos.
  emails: () => processarFila(200_000),
  // "daily": fallback diário da Vercel Cron
  daily: async () => ({
    tokens: await refreshTokens(),
    collect: await collectBatch(35_000),
    alerts: await runAlerts(),
    ai: await runDailyAgent(150_000),
  }),
};

async function handle(req: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  const denied = authorizeCron(req);
  if (denied) return denied;
  const { job } = await params;
  const fn = JOBS[job];
  if (!fn) return NextResponse.json({ error: "rotina desconhecida" }, { status: 404 });
  return runJob(job, fn);
}

export const GET = handle;
export const POST = handle;
