// Mover um item da agenda para outro dia (ou horário): o que cada tipo oferece, o que avisar antes e as chamadas.
import type { ReuniaoAberta } from "@/lib/agenda/google-base";
import { somarDias } from "@/lib/agenda/google-base";
import { DIAS_SEMANA, type ItemAgenda } from "@/lib/agenda/integrada-base";
import type { PessoaAgenda } from "@/lib/agenda/equipe-base";
import { dataBr, diaIndice, type Mudanca } from "@/lib/agenda/periodo-base";
import type { Semanal } from "@/components/operacoes/Agenda";
import { api } from "./api";
import { GOOGLE_DEPOIS, semPrefixo } from "./JanelasAgenda";

export interface OpcaoDeMover { rotulo: string; fazer: () => Promise<string> }
export interface PlanoDeMover { /** Precisa perguntar antes (alguém é avisado ou muda mais de um dia). */ pergunta: string | null; opcoes: OpcaoDeMover[] }
type Contexto = { semanais: Semanal[]; equipe: PessoaAgenda[]; podeCriar: boolean };

const toda = (dia: number) => `${dia > 5 ? "todo" : "toda"} ${DIAS_SEMANA[dia - 1]}`;
export const quandoFica = (m: Mudanca) => `${DIAS_SEMANA[diaIndice(m.dia)]}, ${dataBr(m.dia)}${m.inicio ? ` às ${m.inicio}` : ""}`;

export function planoDeMover(e: ItemAgenda, m: Mudanca, c: Contexto): PlanoDeMover {
  if (e.fonte === "ligacao") return {
    pergunta: "O cliente não recebe mensagem agora: avise você no WhatsApp. O link do Meet continua o mesmo, e a confirmação e o lembrete automáticos seguem o horário novo.",
    opcoes: [{ rotulo: "Mover", fazer: async () => {
      const j = await api(`/api/agenda/consultorias/${encodeURIComponent(semPrefixo(e.id))}`, { method: "PATCH", body: JSON.stringify({ nome: e.nome, data: m.dia, hora: m.inicio, duracao: m.duracao }) });
      return `${e.titulo} mudou para ${quandoFica(m)}. Avise o cliente: ele não recebeu mensagem.${j.google ? "" : GOOGLE_DEPOIS}`;
    } }],
  };
  if (e.fonte === "cliente") {
    const s = c.semanais.find((x) => x.client_id === e.client_id);
    if (!s) return { pergunta: "Não encontrei a reunião semanal deste cliente. Atualize a página.", opcoes: [] };
    const novoDia = diaIndice(m.dia) + 1, opcoes: OpcaoDeMover[] = [];
    if (c.podeCriar) opcoes.push({ rotulo: "Só esta semana", fazer: async () => {
      const equipe = c.equipe.filter((p) => !p.eu && s.equipe?.includes(p.email)).map((p) => p.convite);
      const convidados = [...(s.convidar_cliente && s.contato_email ? [s.contato_email] : []), ...equipe].join(", ");
      // Cria primeiro: se o Google recusar, a reunião original continua no lugar.
      await api("/api/agenda/eventos", { method: "POST", body: JSON.stringify({ titulo: e.titulo, client_id: e.client_id, data: m.dia, hora: m.inicio, duracao: m.duracao, meet: true, convidados }) });
      try { await api("/api/agenda/reunioes-semanais", { method: "DELETE", body: JSON.stringify({ client_id: e.client_id, dia: e.dia }) }); }
      catch { return `${e.titulo} foi criada em ${quandoFica(m)}, mas a do dia ${dataBr(e.dia)} não saiu. Exclua essa pelo cartão dela.`; }
      return `${e.titulo}: só nesta semana, ${quandoFica(m)}, com link novo do Meet.`;
    } });
    if (novoDia !== s.dia_semana || m.inicio !== s.hora) opcoes.push({ rotulo: `${toda(novoDia).replace("t", "T")} às ${m.inicio}`, fazer: async () => {
      const j = await api("/api/agenda/reunioes-semanais", { method: "PUT", body: JSON.stringify({ client_id: s.client_id, dia_semana: novoDia, hora: m.inicio, duracao: s.duracao, ativo: true, convidar_cliente: s.convidar_cliente }) });
      return `${e.titulo} agora é ${toda(novoDia)} às ${m.inicio}.${j.sync === "erro" ? GOOGLE_DEPOIS : ""}`;
    } });
    return { pergunta: `Mudar só esta semana ou todas?${e.convidados ? " O Google avisa quem foi convidado." : ""}`, opcoes };
  }
  return {
    pergunta: e.convidados ? "O Google avisa os convidados da mudança." : null,
    opcoes: [{ rotulo: "Mover", fazer: async () => {
      const url = `/api/agenda/eventos/${encodeURIComponent(e.id)}`;
      const r = (await api(url)).reuniao as ReuniaoAberta;
      await api(url, { method: "PATCH", body: JSON.stringify({
        titulo: r.titulo || "(sem título)", client_id: r.client_id, data: somarDias(r.data, m.dias), descricao: r.descricao, meet: r.meet, convidados: r.convidados.join(", "),
        ...(r.dia_inteiro ? { dia_inteiro: true, dias: r.dias } : { hora: m.inicio, duracao: r.duracao }),
      }) });
      return `${e.titulo} mudou para ${quandoFica(m)}${e.serie ? " (só esta data; as outras continuam)" : ""}.`;
    } }],
  };
}
