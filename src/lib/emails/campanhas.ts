// Campanhas de e-mail (newsletter) e a fila de envio.
//
// Ciclo: rascunho → agendada (com data) → enviando → enviada. `pausada` é o freio automático: se as devoluções ou
// reclamações de uma campanha passam do limite, a fila para sozinha (a Resend encerra a conta acima de 4% de devolução
// ou 0,08% de reclamação). Cada pessoa recebe uma campanha no máximo uma vez (chave campanha + inscrito).
// A fila respeita o limite diário (`MKT_EMAIL_LIMITE_DIA`, padrão 100): o que não couber hoje sai nos dias seguintes.
// Duas rodadas ao mesmo tempo (cron + botão "Enviar agora") não mandam em dobro: cada envio é reservado no banco
// (`fila` → `enviando`) antes de sair. Reserva que ficou presa (rodada interrompida) vira erro e NÃO é reenviada.
import { rawQuery } from "@/lib/db/client";
import { urlDoPost, type Post } from "@/lib/blog/posts";
import { montarEmail } from "./modelo";
import { criarEnviadorAvulso, envioLigado, limiteDoProvedor, pendenciasDeEnvio, provedoresDeEnvio, type Enviador, type ProvedorEmail } from "./provedor";
import { normalizarEmail, urlSair, urlSairUmClique } from "./inscritos";

export type StatusCampanha = "rascunho" | "agendada" | "enviando" | "pausada" | "enviada" | "cancelada";

export interface Campanha {
  id: string;
  assunto: string;
  previa: string;
  corpoMd: string;
  postId: string | null;
  status: StatusCampanha;
  motivoPausa: string | null;
  agendadaPara: string | null;
  criadaPor: string | null;
  criadaEm: string;
  iniciadaEm: string | null;
  concluidaEm: string | null;
  numeros: NumerosCampanha;
}

export interface NumerosCampanha {
  fila: number;
  enviados: number;
  erros: number;
  devolvidos: number;
  reclamacoes: number;
}

/** Freio: acima disso a campanha pausa sozinha (só depois de uma amostra mínima). */
export const FREIO = { amostraMinima: 40, devolucao: 0.04, reclamacao: 0.003 };
/** Reserva do limite diário para os e-mails de confirmação de inscrição. */
export const RESERVA_CONFIRMACOES = 10;

interface Linha {
  id: string; assunto: string; previa: string; corpo_md: string; post_id: string | null; status: StatusCampanha; motivo_pausa: string | null;
  agendada_para: Date | null; criada_por: string | null; criada_em: Date; iniciada_em: Date | null; concluida_em: Date | null;
  fila: number | null; enviados: number | null; erros: number | null; devolvidos: number | null; reclamacoes: number | null;
}

const iso = (v: Date | string | null) => (v == null ? null : new Date(v).toISOString());
const SELECT = `select c.id, c.assunto, c.previa, c.corpo_md, c.post_id, c.status, c.motivo_pausa, c.agendada_para, c.criada_por, c.criada_em, c.iniciada_em, c.concluida_em,
  n.fila, n.enviados, n.erros, n.devolvidos, n.reclamacoes
  from avanteza.email_campanhas c left join lateral (
    select count(*) filter (where status in ('fila','enviando'))::int fila, count(*) filter (where status in ('enviado','devolvido','reclamou'))::int enviados,
           count(*) filter (where status = 'erro')::int erros, count(*) filter (where status = 'devolvido')::int devolvidos,
           count(*) filter (where status = 'reclamou')::int reclamacoes
    from avanteza.email_envios e where e.campanha_id = c.id) n on true`;

function paraCampanha(l: Linha): Campanha {
  return {
    id: l.id, assunto: l.assunto, previa: l.previa, corpoMd: l.corpo_md, postId: l.post_id, status: l.status, motivoPausa: l.motivo_pausa,
    agendadaPara: iso(l.agendada_para), criadaPor: l.criada_por, criadaEm: iso(l.criada_em)!, iniciadaEm: iso(l.iniciada_em), concluidaEm: iso(l.concluida_em),
    numeros: { fila: l.fila ?? 0, enviados: l.enviados ?? 0, erros: l.erros ?? 0, devolvidos: l.devolvidos ?? 0, reclamacoes: l.reclamacoes ?? 0 },
  };
}

export function validarCampanha(c: { assunto: string; corpoMd: string }): string | null {
  const a = c.assunto.trim();
  if (a.length < 6) return "O assunto precisa de pelo menos 6 letras.";
  if (a.length > 120) return "O assunto passou de 120 letras.";
  if (c.corpoMd.trim().length < 40) return "O texto do e-mail está curto demais.";
  if (c.corpoMd.length > 30_000) return "O texto do e-mail passou de 30 mil letras.";
  return null;
}

export async function criarCampanha(c: { assunto: string; previa?: string; corpoMd: string; postId?: string | null; por: string }): Promise<Campanha> {
  const erro = validarCampanha(c);
  if (erro) throw new Error(erro);
  const [l] = await rawQuery<{ id: string }>(
    "insert into avanteza.email_campanhas (assunto, previa, corpo_md, post_id, criada_por) values ($1,$2,$3,$4,$5) returning id",
    [c.assunto.trim(), (c.previa ?? "").trim().slice(0, 200), c.corpoMd.trim(), c.postId ?? null, c.por],
  );
  return (await obterCampanha(l.id))!;
}

/** Campanha a partir de um post publicado: resumo + chamada para ler no blog (o e-mail não repete o post inteiro). */
export async function criarCampanhaDoPost(post: Post, por: string): Promise<Campanha> {
  const [ja] = await rawQuery<{ id: string }>("select id from avanteza.email_campanhas where post_id = $1 and status <> 'cancelada' limit 1", [post.id]);
  if (ja) return (await obterCampanha(ja.id))!;
  const abertura = post.corpoMd.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !p.startsWith("#")).slice(0, 2).join("\n\n");
  const corpoMd = [post.resumo, abertura].filter(Boolean).join("\n\n");
  return criarCampanha({ assunto: post.titulo.slice(0, 120), previa: post.resumo.slice(0, 200), corpoMd, postId: post.id, por });
}

export async function editarCampanha(id: string, c: { assunto: string; previa?: string; corpoMd: string }): Promise<Campanha | null> {
  const erro = validarCampanha(c);
  if (erro) throw new Error(erro);
  await rawQuery("update avanteza.email_campanhas set assunto = $2, previa = $3, corpo_md = $4 where id = $1 and status in ('rascunho','agendada','pausada')", [id, c.assunto.trim(), (c.previa ?? "").trim().slice(0, 200), c.corpoMd.trim()]);
  return obterCampanha(id);
}

export async function obterCampanha(id: string): Promise<Campanha | null> {
  const r = await rawQuery<Linha>(`${SELECT} where c.id = $1`, [id]);
  return r[0] ? paraCampanha(r[0]) : null;
}

export async function listarCampanhas(limite = 50): Promise<Campanha[]> {
  const r = await rawQuery<Linha>(`${SELECT} order by c.criada_em desc limit $1`, [Math.min(Math.max(limite, 1), 200)]);
  return r.map(paraCampanha);
}

/** Agenda (ou envia agora, com `quando` no passado). Só sai de rascunho/pausada; exige envio configurado. */
export async function agendarCampanha(id: string, quando: Date, por: string, env: NodeJS.ProcessEnv = process.env): Promise<{ ok: boolean; erro?: string }> {
  const falta = pendenciasDeEnvio(env);
  if (falta.length) return { ok: false, erro: `Envio ainda não configurado. Falta a variável ${falta.join(" e ")} na Vercel.` };
  if (Number.isNaN(quando.getTime())) return { ok: false, erro: "Data inválida." };
  if (quando.getTime() > Date.now() + 90 * 86_400_000) return { ok: false, erro: "Agende para até 90 dias à frente." };
  const r = await rawQuery<{ id: string }>(
    "update avanteza.email_campanhas set status = case when status = 'pausada' and iniciada_em is not null then 'enviando' else 'agendada' end, agendada_para = $2, motivo_pausa = null where id = $1 and status in ('rascunho','agendada','pausada') returning id",
    [id, quando.toISOString()],
  );
  if (!r.length) return { ok: false, erro: "Esta campanha não pode mais ser agendada." };
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ('email_campanha_agendada', $1, $2)", [por, JSON.stringify({ id, quando: quando.toISOString() })]);
  return { ok: true };
}

export async function cancelarCampanha(id: string, por: string): Promise<boolean> {
  const r = await rawQuery<{ id: string }>("update avanteza.email_campanhas set status = 'cancelada', concluida_em = now() where id = $1 and status in ('rascunho','agendada','enviando','pausada') returning id", [id]);
  if (!r.length) return false;
  await rawQuery("delete from avanteza.email_envios where campanha_id = $1 and status = 'fila'", [id]);
  await rawQuery("insert into avanteza.audit_log (event, actor, details) values ('email_campanha_cancelada', $1, $2)", [por, JSON.stringify({ id })]);
  return true;
}

async function botaoDaCampanha(c: { postId: string | null }): Promise<{ texto: string; url: string } | null> {
  if (!c.postId) return null;
  const [p] = await rawQuery<{ slug: string; status: string }>("select slug, status from avanteza.blog_posts where id = $1", [c.postId]);
  return p && p.status === "publicado" ? { texto: "Ler no blog", url: urlDoPost(p.slug) } : null;
}

export async function previaDaCampanha(id: string): Promise<{ html: string; texto: string; assunto: string } | null> {
  const c = await obterCampanha(id);
  if (!c) return null;
  const { html, texto } = montarEmail({ assunto: c.assunto, previa: c.previa, corpoMd: c.corpoMd, botao: await botaoDaCampanha(c), sairUrl: urlSair("exemplo-de-link-de-saida") });
  return { html, texto, assunto: c.assunto };
}

export interface DepsFila {
  enviar?: Enviador;
  /** Para testes: um enviador por provedor do rodízio (vale acima de `enviar`). */
  enviadores?: Partial<Record<ProvedorEmail["nome"], Enviador>>;
  env?: NodeJS.ProcessEnv;
  agora?: () => Date;
}

/** Envia a campanha só para um endereço (o de quem está testando). Não entra na conta da campanha. */
export async function enviarTeste(id: string, para: string, deps: DepsFila = {}): Promise<{ ok: boolean; erro?: string }> {
  const email = normalizarEmail(para);
  if (!email) return { ok: false, erro: "E-mail de teste inválido." };
  if (!deps.enviar && !envioLigado(deps.env)) return { ok: false, erro: `Envio ainda não configurado. Falta a variável ${pendenciasDeEnvio(deps.env).join(" e ")} na Vercel.` };
  const c = await obterCampanha(id);
  if (!c) return { ok: false, erro: "Campanha não encontrada." };
  const { html, texto } = montarEmail({ assunto: c.assunto, previa: c.previa, corpoMd: c.corpoMd, botao: await botaoDaCampanha(c), sairUrl: urlSair("teste-sem-efeito-0000"), motivo: "Este é um envio de TESTE da campanha, só para você." });
  const r = await (deps.enviar ?? criarEnviadorAvulso({ env: deps.env }))({ para: email, assunto: `[Teste] ${c.assunto}`, html, texto });
  return r.ok ? { ok: true } : { ok: false, erro: r.erro ?? "Falha no envio." };
}

export interface SaldoProvedor {
  nome: ProvedorEmail["nome"];
  rotulo: string;
  limite: number;
  enviados24h: number;
  saldo: number;
}

/**
 * Quantos e-mails de campanha ainda cabem hoje (janela de 24 h), no total e por provedor do rodízio. A reserva para os
 * e-mails de confirmação de inscrição sai do primeiro provedor. Envio antigo sem provedor registrado conta na Resend.
 */
export async function saldoDoDia(env: NodeJS.ProcessEnv = process.env, agora: Date = new Date()): Promise<{ limite: number; enviados24h: number; saldo: number; provedores: SaldoProvedor[] }> {
  const ps = provedoresDeEnvio(env);
  const linhas = await rawQuery<{ provedor: string; n: number }>(
    "select coalesce(provedor, 'resend') provedor, count(*)::int n from avanteza.email_envios where status in ('enviado','enviando','devolvido','reclamou') and enviado_em > $1 group by 1",
    [new Date(agora.getTime() - 86_400_000).toISOString()],
  );
  const usados = new Map(linhas.map((l) => [l.provedor, l.n]));
  const total24h = linhas.reduce((t, l) => t + l.n, 0);
  const provedores = ps.map((p, i) => {
    const limite = limiteDoProvedor(p, env);
    const enviados24h = usados.get(p.nome) ?? 0;
    return { nome: p.nome, rotulo: p.rotulo, limite, enviados24h, saldo: Math.max(0, limite - (i === 0 ? RESERVA_CONFIRMACOES : 0) - enviados24h) };
  });
  const limite = provedores.length ? provedores.reduce((t, p) => t + p.limite, 0) : limiteDoProvedor({ envLimite: "MKT_EMAIL_LIMITE_DIA", limitePadrao: 100 } as ProvedorEmail, env);
  const saldo = provedores.reduce((t, p) => t + p.saldo, 0);
  return { limite, enviados24h: total24h, saldo, provedores };
}

export function deveFrear(n: NumerosCampanha): string | null {
  if (n.enviados < FREIO.amostraMinima) return null;
  if (n.devolvidos / n.enviados > FREIO.devolucao) return `Muitas devoluções (${n.devolvidos} de ${n.enviados}). A lista precisa de limpeza antes de continuar.`;
  if (n.reclamacoes / n.enviados > FREIO.reclamacao) return `Reclamações de spam acima do aceitável (${n.reclamacoes} de ${n.enviados}).`;
  return null;
}

export interface ResultadoFila {
  campanhas: number;
  enviados: number;
  erros: number;
  pausadas: number;
  concluidas: number;
  saldo: number;
  pulado?: string;
}

/**
 * Cron `/api/cron/emails`: inicia as campanhas agendadas que venceram (cria a fila com os inscritos ATIVOS daquele
 * momento) e envia o que couber no limite do dia e no tempo da rodada. Pode ser chamada quantas vezes for: é idempotente.
 */
export async function processarFila(maxMs = 200_000, deps: DepsFila = {}): Promise<ResultadoFila> {
  const env = deps.env ?? process.env;
  const agora = deps.agora ?? (() => new Date());
  const out: ResultadoFila = { campanhas: 0, enviados: 0, erros: 0, pausadas: 0, concluidas: 0, saldo: 0 };
  if (!deps.enviar && !envioLigado(env)) return { ...out, pulado: `envio não configurado (${pendenciasDeEnvio(env).join(", ")})` };
  const fim = Date.now() + maxMs;

  // 0. Reserva presa de uma rodada interrompida: não dá para saber se o e-mail saiu, então não reenvia.
  await rawQuery("update avanteza.email_envios set status = 'erro', erro = 'Envio interrompido. Não reenviado para evitar e-mail em dobro.' where status = 'enviando' and enviado_em < now() - interval '10 minutes'");

  // 1. Agendadas vencidas → enviando, com a fila materializada uma única vez.
  const vencidas = await rawQuery<{ id: string }>(
    "update avanteza.email_campanhas set status = 'enviando', iniciada_em = coalesce(iniciada_em, now()) where status = 'agendada' and agendada_para <= $1 returning id",
    [agora().toISOString()],
  );
  for (const c of vencidas) {
    await rawQuery(
      "insert into avanteza.email_envios (campanha_id, inscrito_id) select $1, id from avanteza.email_inscritos where status = 'ativo' on conflict do nothing",
      [c.id],
    );
  }

  // 2. Envia, da campanha mais antiga para a mais nova, em rodízio: cada provedor até o próprio teto do dia; limite,
  //    chave recusada ou falha temporária tiram só aquele provedor desta rodada.
  const { provedores } = await saldoDoDia(env, agora());
  const disponiveis = provedores.map((s) => ({ ...s, enviar: deps.enviadores?.[s.nome] ?? deps.enviar ?? PROVEDORES_POR_NOME(env, s.nome) }));
  const atual = () => disponiveis.find((p) => p.saldo > 0) ?? null;
  const saldoTotal = () => disponiveis.reduce((t, p) => t + p.saldo, 0);
  let saldo = saldoTotal();
  const ativas = await rawQuery<{ id: string }>("select id from avanteza.email_campanhas where status = 'enviando' order by iniciada_em");
  out.campanhas = ativas.length;
  let parar = false;
  for (const { id } of ativas) {
    if (parar) break;
    const c = (await obterCampanha(id))!;
    const freio = deveFrear(c.numeros);
    if (freio) {
      await pausar(id, freio);
      out.pausadas++;
      continue;
    }
    const botao = await botaoDaCampanha(c);
    while (saldo > 0 && Date.now() < fim) {
      const lote = await rawQuery<{ inscrito_id: string; email: string; token: string; status: string }>(
        `select e.inscrito_id, i.email, i.token, i.status from avanteza.email_envios e join avanteza.email_inscritos i on i.id = e.inscrito_id
         where e.campanha_id = $1 and e.status = 'fila' order by i.criado_em limit $2`,
        [id, Math.min(saldo, 25)],
      );
      if (!lote.length) break;
      for (const d of lote) {
        if (saldo <= 0 || Date.now() >= fim) break;
        if (d.status !== "ativo") {
          // Saiu da lista entre o agendamento e o envio: não recebe.
          await rawQuery("delete from avanteza.email_envios where campanha_id = $1 and inscrito_id = $2 and status = 'fila'", [id, d.inscrito_id]);
          continue;
        }
        const reserva = await rawQuery("update avanteza.email_envios set status = 'enviando', enviado_em = now() where campanha_id = $1 and inscrito_id = $2 and status = 'fila' returning 1", [id, d.inscrito_id]);
        if (!reserva.length) continue; // outra rodada pegou este envio
        const { html, texto } = montarEmail({ assunto: c.assunto, previa: c.previa, corpoMd: c.corpoMd, botao, sairUrl: urlSair(d.token) });
        const pv = atual()!;
        const r = await pv.enviar({ para: d.email, assunto: c.assunto, html, texto, sairUrl: urlSairUmClique(d.token) });
        if (r.ok) {
          await rawQuery("update avanteza.email_envios set status = 'enviado', provedor_id = $3, provedor = $4, enviado_em = now(), tentativas = tentativas + 1, erro = null where campanha_id = $1 and inscrito_id = $2", [id, d.inscrito_id, r.id ?? null, pv.nome]);
          out.enviados++;
          pv.saldo--;
          saldo = saldoTotal();
        } else if (r.limite) {
          await rawQuery("update avanteza.email_envios set status = 'fila', enviado_em = null where campanha_id = $1 and inscrito_id = $2 and status = 'enviando'", [id, d.inscrito_id]);
          // Limite ou chave recusada: este provedor sai da rodada, sem marcar erro em ninguém; o próximo assume.
          pv.saldo = 0;
          saldo = saldoTotal();
          if (saldo <= 0) { parar = true; break; }
        } else {
          // Erro definitivo, ou 3 tentativas sem sucesso: sai da fila como erro.
          await rawQuery(
            "update avanteza.email_envios set tentativas = tentativas + 1, erro = $3, enviado_em = null, status = case when $4 or tentativas >= 2 then 'erro' else 'fila' end where campanha_id = $1 and inscrito_id = $2",
            [id, d.inscrito_id, (r.erro ?? "Falha no envio.").slice(0, 200), Boolean(r.definitivo)],
          );
          out.erros++;
          if (!r.definitivo) {
            // Falha temporária: não martela este provedor nesta rodada; o próximo do rodízio continua.
            pv.saldo = 0;
            saldo = saldoTotal();
            if (saldo <= 0) { parar = true; break; }
          }
        }
      }
      if (parar) break;
    }
    const [{ n }] = await rawQuery<{ n: number }>("select count(*)::int n from avanteza.email_envios where campanha_id = $1 and status in ('fila','enviando')", [id]);
    if (n === 0) {
      await rawQuery("update avanteza.email_campanhas set status = 'enviada', concluida_em = now() where id = $1 and status = 'enviando'", [id]);
      out.concluidas++;
    }
    if (saldo <= 0 || Date.now() >= fim) break;
  }
  out.saldo = saldo;
  return out;
}

/** Enviador de um provedor do rodízio (separado para os testes poderem trocar o fetch). */
function PROVEDORES_POR_NOME(env: NodeJS.ProcessEnv, nome: ProvedorEmail["nome"]): Enviador {
  return provedoresDeEnvio(env).find((p) => p.nome === nome)!.criar(env, fetch);
}

async function pausar(id: string, motivo: string): Promise<void> {
  const r = await rawQuery<{ assunto: string }>("update avanteza.email_campanhas set status = 'pausada', motivo_pausa = $2 where id = $1 and status = 'enviando' returning assunto", [id, motivo]);
  if (!r.length) return;
  await rawQuery(
    "insert into avanteza.notificacoes (tipo, titulo, corpo, link, para, dedup_key) values ('email_campanha_pausada', $1, $2, '/marketing/emails', 'admin', $3) on conflict (dedup_key) do nothing",
    ["Campanha de e-mail pausada", `${r[0].assunto}: ${motivo}`, `email-pausa:${id}`],
  ).catch(() => null);
}

/** Depois de um aviso de devolução/reclamação (webhook), confere o freio das campanhas em andamento. */
export async function conferirFreios(): Promise<number> {
  const ativas = await rawQuery<{ id: string }>("select id from avanteza.email_campanhas where status = 'enviando'");
  let pausadas = 0;
  for (const { id } of ativas) {
    const c = await obterCampanha(id);
    const freio = c ? deveFrear(c.numeros) : null;
    if (freio) { await pausar(id, freio); pausadas++; }
  }
  return pausadas;
}
