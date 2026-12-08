// Operações → Agenda (07/12, substitui o Calendário no menu): o Google Agenda de quem está logado, semana a semana,
// com "+ Nova reunião" (Meet e convites pelo Google). Cada pessoa conecta a própria conta. O Calendário de entregas
// antigo continua em /operacoes/calendario (só saiu do menu).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { spDate } from "@/lib/dates";
import { rawQuery } from "@/lib/db/client";
import { PageHeader } from "@/components/shell/GlassCard";
import { podeTrabalharMotor, podeVerMotor } from "@/lib/motor/acesso";
import { GoogleDesconectado, VARIAVEIS_GOOGLE, estadoGoogle, listarEventos, type EstadoGoogle } from "@/lib/agenda/google";
import { diasDaSemana, isData, segundaDa, type Evento } from "@/lib/agenda/google-base";
import { corDaEmpresa } from "@/lib/operacoes/quadro-base";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { Agenda, BotaoDesconectar } from "@/components/operacoes/Agenda";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agenda — Operações — Avanteza" };

const AVISOS: Record<string, { txt: string; ok?: boolean }> = {
  ok: { txt: "Google Agenda conectado.", ok: true },
  negado: { txt: "A conexão foi cancelada na tela do Google." },
  expirou: { txt: "A conexão demorou demais. Clique em Conectar de novo." },
  erro: { txt: "O Google não concluiu a conexão. Tente de novo; se repetir, avise o administrador." },
  sem_config: { txt: `O app do Google ainda não foi configurado na Central (${VARIAVEIS_GOOGLE.join(" e ")}).` },
  sem_acesso: { txt: "Seu perfil só pode ver a Agenda." },
};

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const sp = await searchParams;
  const hoje = spDate();
  const segunda = segundaDa(isData(sp.semana) ? sp.semana : hoje);
  const dias = diasDaSemana(segunda);
  const passo = (n: number) => diasDaSemana(segundaDa(new Date(new Date(`${segunda}T12:00:00Z`).getTime() + n * 7 * 86_400_000).toISOString().slice(0, 10)))[0];
  const aviso = sp.google ? AVISOS[sp.google] : undefined;
  const pode = podeTrabalharMotor(sess);

  let estado: EstadoGoogle = { configurado: false, conectado: false, googleEmail: null };
  let eventos: Evento[] = [];
  let erro: string | null = null;
  try {
    estado = await estadoGoogle(sess.email);
    if (estado.conectado && estado.configurado) {
      try { eventos = await listarEventos(sess.email, dias[0], dias[6]); }
      catch (e) {
        if (e instanceof GoogleDesconectado) estado = { ...estado, conectado: false };
        erro = e instanceof Error ? e.message : "Não foi possível ler a agenda.";
      }
    }
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    erro = AVISO_BANCO;
  }
  const empresas = estado.conectado
    ? (await rawQuery<{ id: string; name: string; cor: number | null }>("select id, name, cor from avanteza.clients where active order by name")).map((c) => ({ id: c.id, nome: c.name, cor: corDaEmpresa(c.id, c.cor) }))
    : [];

  return (
    <div className="op-tela">
      <PageHeader title="Agenda">
        <p className="muted" style={{ marginTop: 6 }}>Sua agenda do Google: reuniões da semana e nova reunião com link do Meet e convite aos participantes.</p>
      </PageHeader>
      {aviso && <div className={aviso.ok ? "notice ok" : "notice"} role="status" style={{ marginTop: 12 }}>{aviso.txt}</div>}
      {erro && <div className="notice" role="alert" style={{ marginTop: 12 }}>{erro}</div>}

      {!estado.configurado ? (
        <div className="card stack" style={{ marginTop: 16, maxWidth: 640 }}>
          <h2 style={{ margin: 0 }}>Falta configurar o Google</h2>
          <p className="muted" style={{ margin: 0 }}>
            Para conectar a agenda, o administrador precisa cadastrar na Vercel (projeto da Central) as variáveis{" "}
            <b>{VARIAVEIS_GOOGLE[0]}</b> e <b>{VARIAVEIS_GOOGLE[1]}</b>, do app OAuth do Google Cloud com a API do Google Agenda ativada.
          </p>
        </div>
      ) : !estado.conectado ? (
        <div className="card stack" style={{ marginTop: 16, maxWidth: 640 }}>
          <h2 style={{ margin: 0 }}>Conecte seu Google Agenda</h2>
          <p className="muted" style={{ margin: 0 }}>Você entra com a sua conta do Google e autoriza a Central a ver e criar eventos na sua agenda. Dá para desconectar quando quiser.</p>
          {pode
            ? <div><a className="btn btn-orange" href="/api/google/conectar">Conectar Google Agenda</a></div>
            : <p className="small muted" style={{ margin: 0 }}>Seu perfil é somente leitura: peça a um administrador.</p>}
        </div>
      ) : (
        <>
          <div className="op-barra" style={{ alignItems: "center" }}>
            <nav className="chips" aria-label="Semana" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link className="chip" href={`/operacoes/agenda?semana=${passo(-1)}`}>← Anterior</Link>
              <Link className="chip" aria-current={dias.includes(hoje) ? "true" : undefined} href="/operacoes/agenda">Esta semana</Link>
              <Link className="chip" href={`/operacoes/agenda?semana=${passo(1)}`}>Próxima →</Link>
            </nav>
            <span className="small muted" style={{ marginLeft: "auto" }}>Conectado como <b>{estado.googleEmail ?? "sua conta Google"}</b></span>
            {pode && <BotaoDesconectar />}
          </div>
          <Agenda dias={dias} hoje={hoje} eventos={eventos} empresas={empresas} leitura={!pode} />
        </>
      )}
    </div>
  );
}
