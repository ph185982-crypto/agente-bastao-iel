// Agenda integrada (09/12/2026) — parte com banco e rede. Junta numa semana só: o Google Agenda de quem está vendo, as
// reuniões semanais de cada cliente ativo (configuração em avanteza.reuniao_semanal) e as ligações que a IA marcou no
// Vendedor IA (API de serviço com AVANTEZA_CRM_KEY). Sincroniza para o Google:
//   - reunião semanal → evento recorrente no Google do responsável (Meet, sem convidados salvo "convidar o cliente");
//   - ligação da IA → evento no Google do dono (sem convidados; nenhum e-mail sai).
// Idempotente: guarda o id do evento e a assinatura do que foi enviado; só cria/atualiza/apaga quando algo mudou.
// Livre/ocupado do dono para o Vendedor IA sai dos eventos do Google (escopo calendar.events já basta: sem reconectar).
import { randomUUID } from "node:crypto";
import { rawQuery } from "@/lib/db/client";
import { spDate } from "@/lib/dates";
import { origemVendedoria } from "@/lib/comercial/zona";
import { appUrl } from "@/lib/env";
import { segundaDa } from "./google-base";
import { apagarEventoBruto, atualizarEventoBruto, criarEventoBruto, eventosBrutos, googleConfigurado } from "./google";
import {
  comMeet, caminhoDoComercial, convidadosDaSemanal, corpoLigacao, corpoSemanal, diaDaSemana, hashLigacao, hashSemanal, idDaOcorrencia, ocupadosDeEventos, planoLigacoes, planoSemanal,
  type DadosSemanal, type Intervalo, type LigacaoGuardada, type LigacaoIA, type ReuniaoSemanal,
} from "./integrada-base";

async function audit(actor: string, event: string, clientId: string | null, details: Record<string, unknown> = {}) {
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,$3,$4)", [event, actor, clientId, JSON.stringify(details)]);
}

const SELECT_SEMANAL = `
  select r.id, r.client_id, c.name as cliente, r.dia_semana, r.hora, r.duracao, r.ativo, r.convidar_cliente,
         c.contact_email as contato_email, r.responsavel_email, r.google_evento_id, r.google_email,
         to_char(r.sincronizado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI') as sincronizado_em, r.sincronizado_hash, r.puladas, r.equipe,
         array(select coalesce(lower(g.google_email), lower(a.email)) from avanteza.admins a left join avanteza.google_agenda g on g.user_email = lower(a.email)
                where a.active and a.role <> 'client' and lower(a.email) = any(r.equipe) and lower(a.email) is distinct from r.responsavel_email order by 1) as equipe_convites, r.erro
    from avanteza.reuniao_semanal r join avanteza.clients c on c.id = r.client_id`;

/** Reuniões semanais dos clientes ativos (para a semana e para a sincronização). */
export async function listarSemanais(): Promise<ReuniaoSemanal[]> {
  return rawQuery<ReuniaoSemanal>(`${SELECT_SEMANAL} where c.active order by r.dia_semana, r.hora, c.name`);
}

export async function semanalDoCliente(clientId: string): Promise<ReuniaoSemanal | null> {
  return (await rawQuery<ReuniaoSemanal>(`${SELECT_SEMANAL} where r.client_id = $1`, [clientId]))[0] ?? null;
}

/** Quem tem o Google conectado na Central. */
async function conectados(): Promise<Set<string>> {
  return new Set((await rawQuery<{ user_email: string }>("select user_email from avanteza.google_agenda")).map((r) => r.user_email));
}

/**
 * Dono da agenda (ligações da IA e livre/ocupado): AGENDA_DONO_EMAIL, se tiver o Google conectado; senão, o primeiro
 * administrador que conectou o Google. Null = ninguém conectado (nada é sincronizado e a Júlia segue como antes).
 */
export async function donoDaAgenda(env: Record<string, string | undefined> = process.env): Promise<string | null> {
  const fixo = env.AGENDA_DONO_EMAIL?.trim().toLowerCase();
  if (fixo) {
    const r = await rawQuery<{ user_email: string }>("select user_email from avanteza.google_agenda where user_email = $1", [fixo]);
    if (r.length) return r[0].user_email;
  }
  const r = await rawQuery<{ user_email: string }>(
    `select g.user_email from avanteza.google_agenda g join avanteza.admins a on lower(a.email) = g.user_email
      where a.role = 'admin' and a.active order by g.conectado_em asc limit 1`,
  );
  return r[0]?.user_email ?? null;
}

/**
 * Salva a reunião semanal do cliente (cria ou altera). Responsável = gestor do cliente se ele tiver o Google conectado,
 * senão quem salvou. Depois tenta sincronizar só esse cliente (falha no Google não desfaz o que foi salvo).
 */
export async function salvarSemanal(ator: string, d: DadosSemanal): Promise<{ semanal: ReuniaoSemanal; sync: ResultadoItem }> {
  const c = await rawQuery<{ id: string; gestor: string | null }>(
    `select c.id, lower(a.email) as gestor from avanteza.clients c left join avanteza.admins a on a.id = c.manager_id where c.id = $1`, [d.client_id],
  );
  if (!c.length) throw new Error("Cliente não encontrado.");
  if (d.equipe?.length) {
    const [{ n }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.admins where active and role in ('admin','member','operador') and lower(email) = any($1::text[])", [d.equipe]);
    if (n !== new Set(d.equipe).size) throw new Error("Pessoa da equipe não encontrada.");
  }
  const con = await conectados();
  const responsavel = c[0].gestor && con.has(c[0].gestor) ? c[0].gestor : ator.toLowerCase();
  await rawQuery(
    `insert into avanteza.reuniao_semanal (client_id, dia_semana, hora, duracao, ativo, convidar_cliente, responsavel_email, equipe)
     values ($1,$2,$3,$4,$5,$6,$7,coalesce($8::text[], '{}'))
     on conflict (client_id) do update set dia_semana = excluded.dia_semana, hora = excluded.hora, duracao = excluded.duracao,
       ativo = excluded.ativo, convidar_cliente = excluded.convidar_cliente, responsavel_email = excluded.responsavel_email,
       equipe = coalesce($8::text[], reuniao_semanal.equipe), atualizado_em = now()`,
    [d.client_id, d.dia_semana, d.hora, d.duracao, d.ativo, d.convidar_cliente, responsavel, d.equipe ?? null],
  );
  await audit(ator, "reuniao_semanal_salva", d.client_id, { dia: d.dia_semana, hora: d.hora, duracao: d.duracao, ativo: d.ativo, convidar: d.convidar_cliente });
  const s = (await semanalDoCliente(d.client_id))!;
  const sync = await sincronizarSemanal(s, con);
  return { semanal: (await semanalDoCliente(d.client_id))!, sync };
}

/** Exclui a reunião semanal: só a do dia (as outras semanas seguem) ou todas, se `dia` não vier. */
export async function excluirSemanal(ator: string, clientId: string, dia?: string | null): Promise<{ sync: ResultadoItem }> {
  const s = await semanalDoCliente(clientId);
  if (!s) throw new Error("Reunião semanal não encontrada.");
  if (!dia) return salvarSemanal(ator, { client_id: clientId, dia_semana: s.dia_semana, hora: s.hora, duracao: s.duracao, ativo: false, convidar_cliente: s.convidar_cliente });
  if (diaDaSemana(segundaDa(dia), s.dia_semana) !== dia) throw new Error("Essa reunião não acontece nesse dia.");
  await rawQuery("update avanteza.reuniao_semanal set puladas = array_append(puladas, $2), atualizado_em = now() where id = $1 and not ($2 = any(puladas))", [s.id, dia]);
  await audit(ator, "reuniao_semanal_pulada", clientId, { dia });
  if (!s.google_evento_id || !s.google_email) return { sync: "nada" };
  if (!googleConfigurado() || !(await conectados()).has(s.google_email)) return { sync: "sem_google" };
  if (await pularNoGoogle(s.google_email, s.google_evento_id, { ...s, puladas: [dia] }, "", convidadosDaSemanal(s).length > 0)) return { sync: "apagado" };
  await rawQuery("update avanteza.reuniao_semanal set sincronizado_hash = null where id = $1", [s.id]); // a próxima sincronização tenta de novo
  return { sync: "erro" };
}

export type ResultadoItem = "criado" | "atualizado" | "apagado" | "nada" | "erro" | "sem_google";

/** Um cliente: cria, atualiza, muda de dono ou apaga o evento recorrente no Google. */
/** Tira do Google as semanas excluídas (criar ou mudar a série traz de volta). false = o Google falhou; tenta na próxima. */
async function pularNoGoogle(dono: string, serie: string, s: ReuniaoSemanal, hoje: string, avisar: boolean): Promise<boolean> {
  try {
    for (const d of s.puladas ?? []) if (d >= hoje && diaDaSemana(segundaDa(d), s.dia_semana) === d) await apagarEventoBruto(dono, idDaOcorrencia(serie, d, s.hora), { avisar });
    return true;
  } catch { return false; }
}

export async function sincronizarSemanal(s: ReuniaoSemanal, con?: Set<string>, hoje = spDate()): Promise<ResultadoItem> {
  if (!googleConfigurado()) return "sem_google";
  const ligados = con ?? (await conectados());
  const marcar = (campos: { google_evento_id?: string | null; google_email?: string | null; hash?: string | null; erro: string | null }) =>
    rawQuery(
      `update avanteza.reuniao_semanal set google_evento_id = $2, google_email = $3, sincronizado_hash = $4, erro = $5,
         sincronizado_em = case when $5::text is null then now() else sincronizado_em end where id = $1`,
      [s.id, campos.google_evento_id === undefined ? s.google_evento_id : campos.google_evento_id, campos.google_email === undefined ? s.google_email : campos.google_email,
        campos.hash === undefined ? s.sincronizado_hash : campos.hash, campos.erro],
    );
  try {
    // Responsável mudou: o evento sai da agenda antiga e nasce na nova.
    if (s.google_evento_id && s.google_email && s.responsavel_email && s.google_email !== s.responsavel_email) {
      if (ligados.has(s.google_email)) await apagarEventoBruto(s.google_email, s.google_evento_id);
      s = { ...s, google_evento_id: null, google_email: null, sincronizado_hash: null };
      await marcar({ google_evento_id: null, google_email: null, hash: null, erro: null });
    }
    const p = planoSemanal(s);
    if (p.acao === "nada") { if (s.erro) await marcar({ erro: null }); return "nada"; }
    const dono = p.acao === "apagar" ? (s.google_email ?? s.responsavel_email) : s.responsavel_email;
    if (!dono || !ligados.has(dono)) {
      await marcar({ erro: "O responsável ainda não conectou o Google Agenda na Central." });
      return "erro";
    }
    const avisar = convidadosDaSemanal(s).length > 0;
    if (p.acao === "apagar") {
      await apagarEventoBruto(dono, p.googleId, { avisar });
      await marcar({ google_evento_id: null, google_email: null, hash: null, erro: null });
      await audit(dono, "reuniao_semanal_google_cancelada", s.client_id, { evento: p.googleId });
      return "apagado";
    }
    const corpo = corpoSemanal(s, hoje, randomUUID());
    if (p.acao === "criar") {
      const g = await criarEventoBruto(dono, corpo, { meet: true, avisar });
      await marcar({ google_evento_id: g.id, google_email: dono, hash: (await pularNoGoogle(dono, g.id, s, hoje, avisar)) ? hashSemanal(s) : null, erro: null });
      await audit(dono, "reuniao_semanal_google_criada", s.client_id, { evento: g.id, convidar: avisar });
      return "criado";
    }
    // Atualizar: sem recriar o Meet (o link continua o mesmo).
    const { conferenceData: _semMeetNovo, ...semMeet } = corpo;
    void _semMeetNovo;
    if (!avisar) semMeet.attendees = [];
    try {
      await atualizarEventoBruto(dono, p.googleId, semMeet, { avisar });
    } catch (e) {
      if (!(e instanceof Error && /não existe mais/.test(e.message))) throw e;
      // Apagado à mão no Google: cria de novo.
      const g = await criarEventoBruto(dono, corpo, { meet: true, avisar });
      await marcar({ google_evento_id: g.id, google_email: dono, hash: (await pularNoGoogle(dono, g.id, s, hoje, avisar)) ? hashSemanal(s) : null, erro: null });
      return "criado";
    }
    await marcar({ google_email: dono, hash: (await pularNoGoogle(dono, p.googleId, s, hoje, avisar)) ? hashSemanal(s) : null, erro: null });
    return "atualizado";
  } catch (e) {
    await marcar({ erro: (e instanceof Error ? e.message : "Falha no Google.").slice(0, 300) });
    return "erro";
  }
}

// ─── Ligações da IA (Vendedor IA) ─────────────────────────────────────────────────────────────────────────────────
export interface FonteLigacoes { ligacoes: LigacaoIA[]; erro: string | null }

const STATUS = new Set(["SCHEDULED", "CANCELLED", "COMPLETED"]);

function lerLigacoes(j: unknown): LigacaoIA[] | null {
  const lista = (j as { ligacoes?: unknown })?.ligacoes;
  if (!Array.isArray(lista)) return null;
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
  const out: LigacaoIA[] = [];
  for (const x of lista.slice(0, 500) as Record<string, unknown>[]) {
    const id = s(x.id), lead = s(x.lead_id), inicio = s(x.inicio), fim = s(x.fim);
    if (!id || !lead || !inicio || !fim || Number.isNaN(Date.parse(inicio)) || Number.isNaN(Date.parse(fim))) continue;
    const card = s(x.card), op = s(x.oportunidade);
    out.push({
      id, lead_id: lead, inicio, fim, status: (STATUS.has(String(x.status)) ? x.status : "SCHEDULED") as LigacaoIA["status"],
      nome: s(x.nome) ?? "Lead", empresa: s(x.empresa), telefone: s(x.telefone),
      faturamento: typeof x.faturamento === "number" && Number.isFinite(x.faturamento) ? x.faturamento : null,
      card: card && card.startsWith("/comercial/") ? card : null, oportunidade: caminhoDoComercial(op), no_google: x.no_google === true,
      meet: (() => { const m = s(x.meet); return m && /^https:\/\/meet\.google\.com\//.test(m) ? m : null; })(),
      tipo: x.tipo === "consultoria" ? "consultoria" : "ligacao",
    });
  }
  return out;
}

/** Ligações marcadas pela IA entre dois instantes. Sem chave ou com o Vendedor IA fora: lista vazia e o motivo (nunca quebra a tela). */
export async function ligacoesDoVendedor(
  de: Date, ate: Date,
  o: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<FonteLigacoes> {
  const env = o.env ?? process.env;
  const chave = env.AVANTEZA_CRM_KEY?.trim();
  if (!chave) return { ligacoes: [], erro: "Ligações da IA indisponíveis: falta AVANTEZA_CRM_KEY na Central." };
  try {
    const q = new URLSearchParams({ de: de.toISOString(), ate: ate.toISOString() });
    const res = await (o.fetchImpl ?? fetch)(`${origemVendedoria(env)}/api/integracoes/avanteza/agenda?${q}`, {
      headers: { authorization: `Bearer ${chave}`, accept: "application/json" }, signal: AbortSignal.timeout(o.timeoutMs ?? 6_000), cache: "no-store",
    });
    if (res.status === 401) return { ligacoes: [], erro: "O Vendedor IA recusou a chave AVANTEZA_CRM_KEY (diferente nos dois projetos)." };
    if (res.status === 404) return { ligacoes: [], erro: "O Vendedor IA ainda não tem a API da agenda (publique a versão nova)." };
    if (!res.ok) return { ligacoes: [], erro: `O Vendedor IA não respondeu as ligações (${res.status}).` };
    const l = lerLigacoes(await res.json().catch(() => null));
    return l ? { ligacoes: l, erro: null } : { ligacoes: [], erro: "Resposta inesperada do Vendedor IA." };
  } catch {
    return { ligacoes: [], erro: "Não consegui falar com o Vendedor IA agora." };
  }
}

/**
 * Ids dos eventos do Google que são cópias feitas aqui (não aparecem duas vezes na semana). Quem não tem o Comercial não vê as
 * consultorias como item próprio (`comLigacoes` false): na agenda de quem atende, elas aparecem pela cópia do Google.
 */
export async function idsSincronizados(comLigacoes = true): Promise<Set<string>> {
  const r = await rawQuery<{ id: string }>(
    `select google_evento_id as id from avanteza.reuniao_semanal where google_evento_id is not null
     union select google_evento_id from avanteza.agenda_ligacao where google_evento_id is not null and not cancelada and $1`,
    [comLigacoes],
  );
  return new Set(r.map((x) => x.id));
}

// ─── Editar e excluir a consultoria (o Vendedor IA é a fonte; o Google recebe a mudança logo depois) ─────────────────
export class ErroVendedor extends Error { constructor(m: string, readonly status: number) { super(m); } }

export interface MudancaConsultoria { inicio?: string; duracao?: number; nome?: string }

/**
 * Muda ou exclui no Vendedor IA (lá mudam o lead, a confirmação e os lembretes; nenhuma mensagem sai para o cliente) e leva
 * ao Google do dono. Quem tinha convite por e-mail é avisado pelo Google. `google: false` = salvo, mas o Google fica para a
 * próxima sincronização.
 */
export async function mudarConsultoria(
  ator: string, id: string, m: MudancaConsultoria | "excluir",
  o: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; agora?: Date } = {},
): Promise<{ google: boolean }> {
  const env = o.env ?? process.env;
  const chave = env.AVANTEZA_CRM_KEY?.trim();
  if (!chave) throw new ErroVendedor("Falta AVANTEZA_CRM_KEY na Central.", 503);
  const excluir = m === "excluir";
  let res: Response;
  try {
    res = await (o.fetchImpl ?? fetch)(`${origemVendedoria(env)}/api/integracoes/avanteza/agenda`, {
      method: excluir ? "DELETE" : "PATCH", headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify(excluir ? { id } : { id, ...m }), signal: AbortSignal.timeout(45_000), cache: "no-store", // a IA pode estar no meio de uma resposta
    });
  } catch { throw new ErroVendedor("Não consegui falar com o Vendedor IA agora. Atualize a página e confira antes de tentar de novo.", 502); }
  const j = (await res.json().catch(() => null)) as { ligacao?: unknown; erro?: string } | null;
  if (!res.ok) throw new ErroVendedor(j?.erro ? `${j.erro.replace(/\.$/, "")}.` : `O Vendedor IA não aceitou (${res.status}).`, [400, 404, 409].includes(res.status) ? res.status : 502);
  const l = lerLigacoes({ ligacoes: [j?.ligacao ?? {}] })?.[0];
  await audit(ator, excluir ? "consultoria_excluida" : "consultoria_editada", null, { ligacao: id, ...(excluir ? {} : { inicio: m.inicio, duracao: m.duracao, nome: Boolean(m.nome) }) });
  try {
    const dono = googleConfigurado() ? await donoDaAgenda(o.env) : null;
    if (!l || !dono) return { google: false };
    return { google: !(await sincronizarLigacoes(dono, [l], o.agora ?? new Date(), true)).erro };
  } catch { return { google: false }; }
}

/** `avisar`: mudança pedida por uma pessoa; o Google manda e-mail a quem já era convidado. Na sincronização, nenhum sai. */
async function sincronizarLigacoes(dono: string, ligacoes: LigacaoIA[], agora: Date, avisar = false): Promise<Record<ResultadoItem, number>> {
  const cont: Record<ResultadoItem, number> = { criado: 0, atualizado: 0, apagado: 0, nada: 0, erro: 0, sem_google: 0 };
  if (!ligacoes.length) return cont;
  const guardadas = await rawQuery<LigacaoGuardada & { responsavel_email: string | null }>(
    "select ligacao_id, google_evento_id, sincronizado_hash, cancelada, meet, responsavel_email from avanteza.agenda_ligacao where ligacao_id = any($1::text[])",
    [ligacoes.map((l) => l.id)],
  );
  const dele = new Map(guardadas.map((g) => [g.ligacao_id, g.responsavel_email]));
  const central = appUrl();
  for (const p of planoLigacoes(ligacoes, guardadas, agora)) {
    const l = p.item;
    try {
      if (p.acao === "nada") { cont.nada++; continue; }
      const quem = dele.get(l.id) ?? dono;
      if (p.acao === "apagar") {
        await apagarEventoBruto(quem, p.googleId, { avisar });
        await rawQuery("update avanteza.agenda_ligacao set cancelada = true, sincronizado_em = now(), erro = null where ligacao_id = $1", [l.id]);
        cont.apagado++; continue;
      }
      if (p.acao === "atualizar") {
        try {
          // Consultoria que nasceu sem Meet: pede a sala agora (sem convidados novos; nenhum e-mail sai).
          const semMeet = l.tipo === "consultoria" && guardadas.find((x) => x.ligacao_id === l.id)?.meet === null;
          const corpo = corpoLigacao(l, central);
          const g = await atualizarEventoBruto(quem, p.googleId, semMeet ? comMeet(corpo, l.id) : corpo, { meet: semMeet, avisar });
          await rawQuery("update avanteza.agenda_ligacao set inicio = $2, sincronizado_hash = $3, meet = coalesce($4, meet), sincronizado_em = now(), erro = null where ligacao_id = $1", [l.id, l.inicio, hashLigacao(l), g.meet]);
          cont.atualizado++; continue;
        } catch (e) {
          if (!(e instanceof Error && /não existe mais/.test(e.message))) throw e; // apagado à mão no Google: cria de novo
        }
      }
      const comSala = l.tipo === "consultoria";
      const corpo = corpoLigacao(l, central);
      const g = await criarEventoBruto(dono, comSala ? comMeet(corpo, l.id) : corpo, { meet: comSala });
      await rawQuery(
        `insert into avanteza.agenda_ligacao (ligacao_id, lead_id, inicio, google_evento_id, responsavel_email, sincronizado_hash, cancelada, sincronizado_em, erro, meet)
         values ($1,$2,$3,$4,$5,$6,false,now(),null,$7)
         on conflict (ligacao_id) do update set inicio = excluded.inicio, google_evento_id = excluded.google_evento_id, responsavel_email = excluded.responsavel_email,
           sincronizado_hash = excluded.sincronizado_hash, cancelada = false, sincronizado_em = now(), erro = null, meet = excluded.meet`,
        [l.id, l.lead_id, l.inicio, g.id, dono, hashLigacao(l), g.meet],
      );
      cont.criado++;
    } catch (e) {
      cont.erro++;
      await rawQuery(
        `insert into avanteza.agenda_ligacao (ligacao_id, lead_id, inicio, erro) values ($1,$2,$3,$4)
         on conflict (ligacao_id) do update set erro = excluded.erro`,
        [l.id, l.lead_id, l.inicio, (e instanceof Error ? e.message : "Falha no Google.").slice(0, 300)],
      );
    }
  }
  return cont;
}

// ─── Consultoria marcada pela IA: evento com Meet na hora (o Vendedor IA chama ao marcar) ──────────────────────────────
export class SemGoogle extends Error {}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Cria (ou devolve, se já existe) o evento da consultoria no Google do dono, com Meet. Com `convidado`, põe o e-mail do
 * lead como convidado e o Google manda o convite (único caso em que sai e-mail). Idempotente por ligacao_id; grava em
 * agenda_ligacao com a mesma assinatura da sincronização, para ela não criar outro evento.
 */
export async function marcarConsultoriaNoGoogle(l: LigacaoIA, convidado?: string | null, o: { env?: Record<string, string | undefined> } = {}): Promise<{ google_evento_id: string; meet: string | null }> {
  const email = convidado?.trim().toLowerCase() || null;
  if (email && !EMAIL.test(email)) throw new Error("E-mail do convidado inválido.");
  const dono = googleConfigurado() ? await donoDaAgenda(o.env) : null;
  if (!dono) throw new SemGoogle("Nenhum administrador com o Google Agenda conectado na Central.");
  const item: LigacaoIA = { ...l, tipo: "consultoria" };
  const [ja] = await rawQuery<{ google_evento_id: string | null; cancelada: boolean; meet: string | null; responsavel_email: string | null }>(
    "select google_evento_id, cancelada, meet, responsavel_email from avanteza.agenda_ligacao where ligacao_id = $1", [l.id],
  );
  if (ja?.google_evento_id && !ja.cancelada) {
    if (email) {
      await atualizarEventoBruto(ja.responsavel_email ?? dono, ja.google_evento_id, { attendees: [{ email }] }, { avisar: true });
      await audit("vendedor-ia", "consultoria_convite", null, { ligacao: l.id });
    }
    if (!ja.meet) {
      const g = await atualizarEventoBruto(ja.responsavel_email ?? dono, ja.google_evento_id, comMeet({}, l.id), { meet: true });
      if (g.meet) await rawQuery("update avanteza.agenda_ligacao set meet = $2 where ligacao_id = $1", [l.id, g.meet]);
      return { google_evento_id: ja.google_evento_id, meet: g.meet };
    }
    return { google_evento_id: ja.google_evento_id, meet: ja.meet };
  }
  const corpo = { ...corpoLigacao(item, appUrl()), ...(email ? { attendees: [{ email }] } : {}) };
  const g = await criarEventoBruto(dono, comMeet(corpo, l.id), { meet: true, avisar: Boolean(email) });
  await rawQuery(
    `insert into avanteza.agenda_ligacao (ligacao_id, lead_id, inicio, google_evento_id, responsavel_email, sincronizado_hash, cancelada, sincronizado_em, erro, meet)
     values ($1,$2,$3,$4,$5,$6,false,now(),null,$7)
     on conflict (ligacao_id) do update set inicio = excluded.inicio, google_evento_id = excluded.google_evento_id, responsavel_email = excluded.responsavel_email,
       sincronizado_hash = excluded.sincronizado_hash, cancelada = false, sincronizado_em = now(), erro = null, meet = excluded.meet`,
    [l.id, l.lead_id, l.inicio, g.id, dono, hashLigacao(item), g.meet],
  );
  await audit("vendedor-ia", "consultoria_marcada", null, { ligacao: l.id, convite: Boolean(email) });
  return { google_evento_id: g.id, meet: g.meet };
}

export interface ResumoSync {
  em: string;
  semanais: Record<ResultadoItem, number>;
  ligacoes: Record<ResultadoItem, number>;
  dono: string | null;
  avisos: string[];
}

export interface EstadoSync { ultima_em: string | null; resumo: ResumoSync | null; erro: string | null }

export async function estadoSync(): Promise<EstadoSync> {
  const r = await rawQuery<{ ultima_em: string; resumo: ResumoSync; erro: string | null }>(
    "select to_char(ultima_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as ultima_em, resumo, erro from avanteza.agenda_sync where chave = 'agenda'",
  );
  return r[0] ? { ultima_em: r[0].ultima_em, resumo: r[0].resumo, erro: r[0].erro } : { ultima_em: null, resumo: null, erro: null };
}

/**
 * Sincronização completa (botão "Sincronizar agora" e cron da Central): reuniões semanais de todos os clientes ativos e
 * ligações da IA de ontem até +30 dias. Idempotente: rodar duas vezes seguidas não cria nada na segunda.
 */
export async function sincronizarAgenda(ator: string, o: { agora?: Date; fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {}): Promise<ResumoSync> {
  const agora = o.agora ?? new Date();
  const zero = (): Record<ResultadoItem, number> => ({ criado: 0, atualizado: 0, apagado: 0, nada: 0, erro: 0, sem_google: 0 });
  const resumo: ResumoSync = { em: agora.toISOString(), semanais: zero(), ligacoes: zero(), dono: null, avisos: [] };
  if (!googleConfigurado()) {
    resumo.avisos.push("O app do Google não está configurado na Central (GOOGLE_CALENDAR_CLIENT_ID e GOOGLE_CALENDAR_CLIENT_SECRET).");
  } else {
    const con = await conectados();
    // Inclui as desativadas com evento no Google (para cancelar) — e as de clientes inativos também.
    const semanais = await rawQuery<ReuniaoSemanal & { cliente_ativo: boolean }>(
      `${SELECT_SEMANAL.replace("r.erro\n", "r.erro, c.active as cliente_ativo\n")} where c.active or r.google_evento_id is not null`,
    );
    for (const s0 of semanais) {
      const s = s0.ativo && !s0.cliente_ativo ? { ...s0, ativo: false } : s0; // cliente desativado: o evento sai do Google
      resumo.semanais[await sincronizarSemanal(s, con, spDate(agora))]++;
    }
    resumo.dono = await donoDaAgenda(o.env);
    if (!resumo.dono) resumo.avisos.push("Ninguém da administração conectou o Google: as ligações da IA ficam só na Central.");
    else {
      const f = await ligacoesDoVendedor(new Date(agora.getTime() - 86_400_000), new Date(agora.getTime() + 30 * 86_400_000), { env: o.env, fetchImpl: o.fetchImpl });
      if (f.erro) resumo.avisos.push(f.erro);
      resumo.ligacoes = await sincronizarLigacoes(resumo.dono, f.ligacoes, agora);
    }
  }
  const erro = resumo.semanais.erro + resumo.ligacoes.erro ? `${resumo.semanais.erro + resumo.ligacoes.erro} item(ns) com erro no Google.` : null;
  await rawQuery(
    `insert into avanteza.agenda_sync (chave, ultima_em, resumo, erro) values ('agenda', now(), $1, $2)
     on conflict (chave) do update set ultima_em = now(), resumo = excluded.resumo, erro = excluded.erro`,
    [JSON.stringify(resumo), erro],
  );
  const mudou = resumo.semanais.criado + resumo.semanais.atualizado + resumo.semanais.apagado + resumo.ligacoes.criado + resumo.ligacoes.atualizado + resumo.ligacoes.apagado;
  if (mudou || erro) await audit(ator, "agenda_sincronizada", null, { semanais: resumo.semanais, ligacoes: resumo.ligacoes });
  return resumo;
}

/** Ocupado no Google do dono entre dois instantes (para os horários que a IA oferece). Null = sem dono conectado. */
export async function ocupadosDoDono(de: Date, ate: Date, env: Record<string, string | undefined> = process.env): Promise<Intervalo[] | null> {
  if (!googleConfigurado()) return null;
  const dono = await donoDaAgenda(env);
  if (!dono) return null;
  return ocupadosDeEventos((await eventosBrutos(dono, de.toISOString(), ate.toISOString())) as never);
}
