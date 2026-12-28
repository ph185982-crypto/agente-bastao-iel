// Agenda integrada (09/12/2026; quadro novo em 28/12/2026): a tela de /agenda (menu principal). 7 dias, 14 dias ou o mês, com três
// fontes, cada uma com sua cor: Google Agenda de quem está vendo (e das pessoas da equipe escolhidas em "Agendas", só para consulta), reuniões semanais dos clientes ativos e ligações que a IA marcou
// no Vendedor IA. "Sincronizar agora" leva reuniões semanais e ligações para o Google (o cron da Central repete de hora em hora).
import { cookies } from "next/headers";
import { spDate } from "@/lib/dates";
import { rawQuery } from "@/lib/db/client";
import { appUrl } from "@/lib/env";
import type { Session } from "@/lib/session";
import { canUseApp } from "@/lib/session";
import { podeTrabalharMotor } from "@/lib/motor/acesso";
import { GoogleDesconectado, VARIAVEIS_GOOGLE, estadoGoogle, listarEventos, type EstadoGoogle } from "@/lib/agenda/google";
import { FUSO, somarDias } from "@/lib/agenda/google-base";
import { diaIndice, periodoDaAgenda } from "@/lib/agenda/periodo-base";
import { versoesImagens } from "@/lib/imagens";
import { equipeDaAgenda } from "@/lib/agenda/equipe";
import { COOKIE_AGENDAS, agendasEscolhidas, juntarAgendas, semanaisDe, type EventoDaEquipe, type PessoaAgenda } from "@/lib/agenda/equipe-base";
import { donoDaAgenda, estadoSync, idsSincronizados, ligacoesDoVendedor, listarSemanais, type EstadoSync } from "@/lib/agenda/integrada";
import { itemDaLigacao, juntarFontes, ocorrenciasDaSemana, type ItemAgenda, type ReuniaoSemanal } from "@/lib/agenda/integrada-base";
import { corDaEmpresa } from "@/lib/operacoes/quadro-base";
import { faltaAtualizarBanco, AVISO_BANCO } from "@/lib/operacoes/banco";
import { BotaoDesconectar, BotaoSincronizar } from "@/components/operacoes/Agenda";
import { Quadro } from "@/components/agenda/Quadro";
import { EscolherAgendas } from "@/components/agenda/Equipe";
import "@/components/operacoes/operacoes.css";
import "./agenda.css";

const AVISOS: Record<string, { txt: string; ok?: boolean }> = {
  ok: { txt: "Google Agenda conectado.", ok: true },
  negado: { txt: "A conexão foi cancelada na tela do Google." },
  expirou: { txt: "A conexão demorou demais. Clique em Conectar de novo." },
  erro: { txt: "O Google não concluiu a conexão. Tente de novo; se repetir, avise o administrador." },
  sem_config: { txt: `O app do Google ainda não foi configurado na Central (${VARIAVEIS_GOOGLE.join(" e ")}).` },
  sem_acesso: { txt: "Seu perfil só pode ver a Agenda." },
};

export async function AgendaIntegrada({ sess, base, ver, dia, google }: { sess: Session; base: string; ver?: string; dia?: string; google?: string }) {
  const hoje = spDate();
  const agora = new Intl.DateTimeFormat("en-GB", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date());
  const periodo = periodoDaAgenda(ver, dia, hoje);
  const { dias } = periodo, ultimo = dias[dias.length - 1];
  const aviso = google ? AVISOS[google] : undefined;
  const pode = podeTrabalharMotor(sess);
  const veLigacoes = canUseApp(sess, "vendas");

  let estado: EstadoGoogle = { configurado: false, conectado: false, googleEmail: null };
  let eventos: EventoDaEquipe[] = [];
  let equipe: PessoaAgenda[] = [];
  let escolhidas: PessoaAgenda[] = [];
  let semanais: ReuniaoSemanal[] = [];
  let sync: EstadoSync = { ultima_em: null, resumo: null, erro: null };
  let sincronizados = new Set<string>();
  let ligacoes: ItemAgenda[] = [];
  let lidas: PessoaAgenda[] = []; // agendas que o Google entregou: só delas dá para dizer o que está livre
  const erros: string[] = [];
  try {
    const [est, eq, fotos] = await Promise.all([estadoGoogle(sess.email), pode ? equipeDaAgenda(sess.email) : Promise.resolve([]), versoesImagens("usuario")]);
    estado = est; equipe = eq.map((p) => ({ ...p, foto: fotos[p.id] ?? null })).sort((a, b) => Number(b.eu) - Number(a.eu));
    escolhidas = agendasEscolhidas((await cookies()).get(COOKIE_AGENDAS)?.value, equipe);
    if (!escolhidas.length) escolhidas = [{ id: "eu", nome: "Você", email: sess.email.toLowerCase(), convite: sess.email, conectado: estado.conectado, eu: true }]; // perfil só de leitura
    const minha = escolhidas.some((p) => p.eu);
    const dono = veLigacoes && !minha ? await donoDaAgenda() : null; // as consultorias são da agenda de quem atende
    const mostraLigacoes = veLigacoes && (minha || escolhidas.some((p) => p.email === dono));
    const de = new Date(`${dias[0]}T00:00:00-03:00`); const ate = new Date(`${somarDias(ultimo, 1)}T00:00:00-03:00`);
    const [g, s, st, ids, lig, guardadas] = await Promise.all([
      Promise.all(escolhidas.filter((p) => p.conectado && estado.configurado).map((p) => listarEventos(p.email, dias[0], ultimo)
        .then((lista) => { lidas.push(p); return { pessoa: p, eventos: lista }; })
        .catch((e) => {
          const caiu = e instanceof GoogleDesconectado;
          if (p.eu && caiu) estado = { ...estado, conectado: false };
          erros.push(p.eu ? (e instanceof Error ? e.message : "Não foi possível ler o Google Agenda.")
            : caiu ? `A conexão de ${p.nome} com o Google expirou. Peça para abrir a Agenda e conectar de novo.` : `Não foi possível ler a agenda de ${p.nome} agora.`);
          return { pessoa: p, eventos: [] };
        }))),
      listarSemanais(),
      estadoSync(),
      idsSincronizados(veLigacoes),
      mostraLigacoes ? ligacoesDoVendedor(de, ate) : Promise.resolve({ ligacoes: [], erro: null }),
      rawQuery<{ ligacao_id: string; google_evento_id: string }>("select ligacao_id, google_evento_id from avanteza.agenda_ligacao where google_evento_id is not null and not cancelada"),
    ]);
    eventos = juntarAgendas(g); semanais = s; sync = st; sincronizados = ids;
    if (lig.erro) { erros.push(lig.erro); lidas = []; }
    const gid = new Map(guardadas.map((x) => [x.ligacao_id, x.google_evento_id]));
    const central = appUrl();
    ligacoes = lig.ligacoes.flatMap((l): ItemAgenda[] => { const i = itemDaLigacao(l, central); return i ? [{ ...i, google_id: gid.get(l.id) ?? null }] : []; });
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    erros.push(AVISO_BANCO); lidas = [];
  }
  const itens = juntarFontes(eventos, dias.filter((d) => diaIndice(d) === 0).flatMap((segunda) => ocorrenciasDaSemana(semanaisDe(semanais, escolhidas), segunda)), ligacoes, sincronizados);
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

      {equipe.length > 1 && <EscolherAgendas equipe={equipe} escolhidas={escolhidas.map((p) => p.id)} admin={sess.role === "admin"} />}
      {escolhidas.filter((p) => !p.eu && !p.conectado).map((p) => (
        <p key={p.id} className="small muted" role="status" style={{ margin: "8px 0 0" }}>{p.nome} ainda não conectou o Google Agenda. Para os compromissos aparecerem aqui, {p.nome} entra na Central, abre a Agenda e clica em Conectar Google Agenda.</p>
      ))}

      <Quadro
        periodo={periodo} base={base} hoje={hoje} agora={agora} itens={itens} empresas={empresas} leitura={!pode} podeCriar={pode && estado.conectado && estado.configurado}
        semanais={semanais.map((s) => ({ id: s.id, client_id: s.client_id, cliente: s.cliente, dia_semana: s.dia_semana, hora: s.hora, duracao: s.duracao, ativo: s.ativo, convidar_cliente: s.convidar_cliente, contato_email: s.contato_email, erro: s.erro, equipe: s.equipe }))}
        equipe={equipe} escolhidas={escolhidas} lidas={lidas}
      />

      <footer className="agn-rodape">
        <ul className="ag-legenda" aria-label="Legenda">
          <li className="f-google">Google Agenda</li>
          <li className="f-cliente">Reunião semanal do cliente</li>
          {escolhidas.filter((p) => !p.eu).length > 0 && <li className="de-outra">Agenda de {escolhidas.filter((p) => !p.eu).map((p) => p.nome).join(" e ")}</li>}
          {veLigacoes && <li className="f-ligacao">Consultoria marcada pela IA</li>}
        </ul>
        <details className="agn-conexao" open={Boolean(sync.erro || r?.avisos?.length)}>
          <summary>{sync.ultima_em ? `Google sincronizado: ${sync.ultima_em}` : "Ainda não sincronizado com o Google"}</summary>
          <div>
            {r && <span>{mudou ? `${mudou} mudança(s) no Google na última vez.` : "Nada novo na última vez."}</span>}
            {sync.erro && <span className="down">{sync.erro}</span>}
            {r?.avisos?.map((a) => <span key={a}>{a}</span>)}
            {pode && estado.configurado && <BotaoSincronizar />}
            {estado.conectado && <span>Conectado como <b>{estado.googleEmail ?? "sua conta Google"}</b></span>}
            {estado.conectado && pode && <BotaoDesconectar />}
          </div>
        </details>
      </footer>
    </>
  );
}
