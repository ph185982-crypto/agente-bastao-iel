// Agenda integrada (09/12/2026): a mesma tela em Operações → Agenda e em Comercial → Calendário. Semana com três fontes,
// cada uma com sua cor: Google Agenda de quem está vendo, reuniões semanais dos clientes ativos e ligações que a IA marcou
// no Vendedor IA. "Sincronizar agora" leva reuniões semanais e ligações para o Google (o cron da Central repete de hora em hora).
import Link from "next/link";
import { spDate } from "@/lib/dates";
import { rawQuery } from "@/lib/db/client";
import { appUrl } from "@/lib/env";
import type { Session } from "@/lib/session";
import { canUseApp } from "@/lib/session";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { GoogleDesconectado, VARIAVEIS_GOOGLE, estadoGoogle, listarEventos, type EstadoGoogle } from "@/lib/agenda/google";
import { diasDaSemana, isData, segundaDa, type Evento } from "@/lib/agenda/google-base";
import { estadoSync, idsSincronizados, ligacoesDoVendedor, listarSemanais, type EstadoSync } from "@/lib/agenda/integrada";
import { itemDaLigacao, juntarFontes, ocorrenciasDaSemana, type ItemAgenda, type ReuniaoSemanal } from "@/lib/agenda/integrada-base";
import { corDaEmpresa } from "@/lib/operacoes/quadro-base";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { Agenda, BotaoDesconectar, BotaoSincronizar } from "@/components/operacoes/Agenda";
import "@/components/operacoes/operacoes.css";

const AVISOS: Record<string, { txt: string; ok?: boolean }> = {
  ok: { txt: "Google Agenda conectado.", ok: true },
  negado: { txt: "A conexão foi cancelada na tela do Google." },
  expirou: { txt: "A conexão demorou demais. Clique em Conectar de novo." },
  erro: { txt: "O Google não concluiu a conexão. Tente de novo; se repetir, avise o administrador." },
  sem_config: { txt: `O app do Google ainda não foi configurado na Central (${VARIAVEIS_GOOGLE.join(" e ")}).` },
  sem_acesso: { txt: "Seu perfil só pode ver a Agenda." },
};

/** Endereço da semana: `base` já pode ter "?" (Comercial usa /comercial?aba=calendario). */
const comSemana = (base: string, semana?: string) => (semana ? `${base}${base.includes("?") ? "&" : "?"}semana=${semana}` : base);

export async function AgendaIntegrada({ sess, base, semana, google }: { sess: Session; base: string; semana?: string; google?: string }) {
  const hoje = spDate();
  const segunda = segundaDa(isData(semana) ? semana : hoje);
  const dias = diasDaSemana(segunda);
  const passo = (n: number) => new Date(new Date(`${segunda}T12:00:00Z`).getTime() + n * 7 * 86_400_000).toISOString().slice(0, 10);
  const aviso = google ? AVISOS[google] : undefined;
  const pode = podeTrabalharMotor(sess);
  const veLigacoes = canUseApp(sess, "vendas");

  let estado: EstadoGoogle = { configurado: false, conectado: false, googleEmail: null };
  let eventos: Evento[] = [];
  let semanais: ReuniaoSemanal[] = [];
  let sync: EstadoSync = { ultima_em: null, resumo: null, erro: null };
  let sincronizados = new Set<string>();
  let ligacoes: ItemAgenda[] = [];
  const erros: string[] = [];
  try {
    estado = await estadoGoogle(sess.email);
    const de = new Date(`${dias[0]}T00:00:00-03:00`); const ate = new Date(new Date(`${dias[6]}T00:00:00-03:00`).getTime() + 86_400_000);
    const [g, s, st, ids, lig, guardadas] = await Promise.all([
      estado.conectado && estado.configurado
        ? listarEventos(sess.email, dias[0], dias[6]).catch((e) => {
          if (e instanceof GoogleDesconectado) estado = { ...estado, conectado: false };
          erros.push(e instanceof Error ? e.message : "Não foi possível ler o Google Agenda.");
          return [] as Evento[];
        })
        : Promise.resolve([] as Evento[]),
      listarSemanais(),
      estadoSync(),
      idsSincronizados(),
      veLigacoes ? ligacoesDoVendedor(de, ate) : Promise.resolve({ ligacoes: [], erro: null }),
      rawQuery<{ ligacao_id: string; google_evento_id: string }>("select ligacao_id, google_evento_id from avanteza.agenda_ligacao where google_evento_id is not null and not cancelada"),
    ]);
    eventos = g; semanais = s; sync = st; sincronizados = ids;
    if (lig.erro) erros.push(lig.erro);
    const gid = new Map(guardadas.map((x) => [x.ligacao_id, x.google_evento_id]));
    const central = appUrl();
    ligacoes = lig.ligacoes.flatMap((l): ItemAgenda[] => { const i = itemDaLigacao(l, central); return i ? [{ ...i, google_id: gid.get(l.id) ?? null }] : []; });
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    erros.push(AVISO_BANCO);
  }
  const itens = juntarFontes(eventos, ocorrenciasDaSemana(semanais, segunda), ligacoes, sincronizados);
  const empresas = (await rawQuery<{ id: string; name: string; cor: number | null }>("select id, name, cor from avanteza.clients where active order by name"))
    .map((c) => ({ id: c.id, nome: c.name, cor: corDaEmpresa(c.id, c.cor) }));
  const r = sync.resumo;
  const mudou = r ? r.semanais.criado + r.semanais.atualizado + r.semanais.apagado + r.ligacoes.criado + r.ligacoes.atualizado + r.ligacoes.apagado : 0;

  return (
    <>
      {aviso && <div className={aviso.ok ? "notice ok" : "notice"} role="status" style={{ marginTop: 12 }}>{aviso.txt}</div>}
      {erros.map((e) => <div key={e} className="notice" role="alert" style={{ marginTop: 12 }}>{e}</div>)}

      {!estado.configurado ? (
        <div className="card stack ag-conectar">
          <h2 style={{ margin: 0 }}>Falta configurar o Google</h2>
          <p className="muted" style={{ margin: 0 }}>
            O administrador precisa cadastrar na Vercel (projeto da Central) <b>{VARIAVEIS_GOOGLE[0]}</b> e <b>{VARIAVEIS_GOOGLE[1]}</b>.
            Enquanto isso, as reuniões semanais e as ligações da IA aparecem aqui, sem ir para o Google.
          </p>
        </div>
      ) : !estado.conectado ? (
        <div className="card stack ag-conectar">
          <h2 style={{ margin: 0 }}>Conecte seu Google Agenda</h2>
          <p className="muted" style={{ margin: 0 }}>Você entra com a sua conta do Google e autoriza a Central a ver e criar eventos na sua agenda. Dá para desconectar quando quiser.</p>
          {pode
            ? <div><a className="btn btn-orange" href="/api/google/conectar">Conectar Google Agenda</a></div>
            : <p className="small muted" style={{ margin: 0 }}>Seu perfil é somente leitura: peça a um administrador.</p>}
        </div>
      ) : null}

      <div className="op-barra ag-barra">
        <nav className="chips" aria-label="Semana">
          <Link className="chip" href={comSemana(base, passo(-1))}>← Anterior</Link>
          <Link className="chip" aria-current={dias.includes(hoje) ? "true" : undefined} href={base}>Esta semana</Link>
          <Link className="chip" href={comSemana(base, passo(1))}>Próxima →</Link>
        </nav>
        <div className="ag-sync">
          <span className="small muted" role="status">
            {sync.ultima_em
              ? <>Última sincronização: <b>{sync.ultima_em}</b>{r ? ` · ${mudou ? `${mudou} mudança(s) no Google` : "nada novo"}` : ""}{sync.erro ? ` · ${sync.erro}` : ""}</>
              : "Ainda não sincronizado com o Google."}
          </span>
          {pode && estado.configurado && <BotaoSincronizar />}
        </div>
        {estado.conectado && (
          <span className="small muted ag-conta">
            Conectado como <b>{estado.googleEmail ?? "sua conta Google"}</b>{pode && <> <BotaoDesconectar /></>}
          </span>
        )}
      </div>
      {r?.avisos?.length ? <p className="small muted" style={{ margin: "8px 0 0" }}>{r.avisos.join(" ")}</p> : null}

      <ul className="ag-legenda" aria-label="Legenda">
        <li className="f-google">Google Agenda</li>
        <li className="f-cliente">Reunião semanal do cliente</li>
        {veLigacoes && <li className="f-ligacao">Ligação marcada pela IA</li>}
      </ul>

      <Agenda
        dias={dias} hoje={hoje} itens={itens} empresas={empresas} leitura={!pode} podeCriar={pode && estado.conectado && estado.configurado}
        semanais={semanais.map((s) => ({ id: s.id, client_id: s.client_id, cliente: s.cliente, dia_semana: s.dia_semana, hora: s.hora, duracao: s.duracao, ativo: s.ativo, convidar_cliente: s.convidar_cliente, contato_email: s.contato_email, erro: s.erro }))}
      />
    </>
  );
}
