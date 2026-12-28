// Agendas da equipe (28/12/2026): cada pessoa escolhe de quem ver a agenda e põe colegas na reunião. Parte pura.
// Ver a agenda de outra pessoa é só consulta (ninguém edita nem exclui por ela) e o evento marcado como particular no Google
// aparece como "Ocupado", sem título, local nem link.
import type { Evento } from "./google-base";
import type { ReuniaoSemanal } from "./integrada-base";

export interface PessoaAgenda {
  id: string;
  nome: string;
  email: string; // o do login na Central
  convite: string; // para onde vai o convite: a conta do Google conectada ou, sem ela, o e-mail do login
  conectado: boolean;
  eu: boolean;
  /** Versão da foto; null = sem foto (iniciais). */
  foto?: string | null;
}

export const COOKIE_AGENDAS = "avz_agendas";

/** Agendas escolhidas (cookie "eu.<id>.…"): só quem existe na equipe; sem escolha válida, a própria. */
export function agendasEscolhidas(cookie: string | undefined, equipe: PessoaAgenda[]): PessoaAgenda[] {
  const ids = new Set((cookie ?? "").split("."));
  const escolhidas = equipe.filter((p) => ids.has(p.eu ? "eu" : p.id));
  return escolhidas.length ? escolhidas : equipe.filter((p) => p.eu);
}

export type EventoDaEquipe = Evento & { donos?: string[] };

/** O que se vê do evento de outra pessoa. */
export function soConsulta(e: Evento, nome: string): EventoDaEquipe {
  const { serie: _serie, privado, ...r } = e;
  void _serie;
  const visto: EventoDaEquipe = { ...r, meu: false, link: null, donos: [nome] }; // o link do Google só abre para o dono
  return privado ? { ...visto, titulo: "Ocupado", local: null, meet: null, client_id: null, convidados: 0 } : visto;
}

/** Junta as agendas; a reunião que está em mais de uma aparece uma vez, com o nome de todos (a de quem vê ganha: dá para editar). */
export function juntarAgendas(listas: { pessoa: PessoaAgenda; eventos: Evento[] }[]): EventoDaEquipe[] {
  const m = new Map<string, EventoDaEquipe>();
  for (const { pessoa, eventos } of [...listas].sort((a, b) => Number(b.pessoa.eu) - Number(a.pessoa.eu))) {
    for (const e of eventos) {
      const k = `${e.id}|${e.dia}`, ja = m.get(k);
      if (ja) m.set(k, { ...ja, donos: [...(ja.donos ?? ["Você"]), pessoa.nome] });
      else m.set(k, pessoa.eu ? e : soConsulta(e, pessoa.nome));
    }
  }
  return [...m.values()];
}

/** Com a própria agenda na tela entram todas as reuniões semanais dos clientes; só com a de outras pessoas, as delas. */
export const semanaisDe = (semanais: ReuniaoSemanal[], escolhidas: PessoaAgenda[]) =>
  escolhidas.some((p) => p.eu) ? semanais : semanais.filter((s) => escolhidas.some((p) => s.responsavel_email === p.email || s.equipe?.includes(p.email)));

/** Convidados de uma reunião → quem é da equipe (marcado na janela) e o resto (no campo de e-mails). */
export function separarConvidados(convidados: string[], equipe: PessoaAgenda[]): { ids: string[]; resto: string[] } {
  const da = (p: PessoaAgenda) => (e: string) => e === p.email || e === p.convite;
  return { ids: equipe.filter((p) => convidados.some(da(p))).map((p) => p.id), resto: convidados.filter((e) => !equipe.some((p) => da(p)(e))) };
}

/** O caminho de volta. Quem já estava convidado continua com o mesmo e-mail (a resposta dela não se perde). */
export function juntarConvidados(resto: string, ids: string[], equipe: PessoaAgenda[], antes: string[] = []): string {
  const emails = equipe.filter((p) => ids.includes(p.id)).map((p) => antes.find((e) => e === p.email || e === p.convite) ?? p.convite);
  return [resto.trim(), ...emails].filter(Boolean).join(", ");
}
