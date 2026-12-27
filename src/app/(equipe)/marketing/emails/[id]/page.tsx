// Marketing → E-mails → campanha (ou "nova"): texto, pré-visualização do e-mail real, teste, agendamento, envio e
// cancelamento. Os campos travam quando a campanha está saindo, já saiu ou foi cancelada. As horas são do relógio de
// São Paulo. As permissões são conferidas de novo nas ações.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { departamento } from "@/lib/shell/departamentos";
import { podeEscreverMarketing, podeGerirMarketing } from "@/lib/marketing/acesso";
import { ROTULO_CAMPANHA } from "@/lib/marketing/rotulos-email";
import { dateParaHoraSp } from "@/lib/marketing/horario";
import { faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { obterCampanha, previaDaCampanha, saldoDoDia, type Campanha } from "@/lib/emails/campanhas";
import { contarInscritos } from "@/lib/emails/inscritos";
import { pendenciasDeEnvio } from "@/lib/emails/provedor";
import { dataHoraSp } from "@/lib/blog/publico";
import { PageHeader } from "@/components/shell/GlassCard";
import { Flash } from "@/components/Flash";
import { Submit } from "@/components/Submit";
import { EditorCampanha } from "@/components/marketing/EditorCampanha";
import { agendarForm, cancelarForm, enviarAgoraForm, enviarTesteForm } from "../actions";
import "@/components/marketing/blog-emails.css";

export const metadata: Metadata = { title: "Campanha de e-mail — Marketing — Avanteza" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TRAVA: Partial<Record<Campanha["status"], string>> = {
  enviando: "A campanha está sendo enviada: o texto não muda mais.",
  enviada: "A campanha já foi enviada: o texto não muda mais.",
  cancelada: "A campanha foi cancelada: o texto não muda mais.",
};

export default async function CampanhaDeEmail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sess = await requireUser();
  if (!departamento("marketing", sess)) redirect("/central?erro=" + encodeURIComponent("Você não tem acesso a este departamento."));
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const gestor = podeGerirMarketing(sess);
  const escreve = podeEscreverMarketing(sess);

  if (id === "nova") {
    if (!escreve) redirect("/marketing/emails?erro=" + encodeURIComponent("Seu acesso aos E-mails é só de leitura."));
    return (
      <>
        <Flash sp={sp} />
        <PageHeader eyebrow="E-mails" title="Nova campanha" actions={<Link className="btn btn-sm btn-ghost" href="/marketing/emails">Voltar para a lista</Link>}>
          <p className="muted" style={{ marginTop: 6 }}>Escreva o texto e salve. Depois você vê como o e-mail fica, envia um teste e agenda.</p>
        </PageHeader>
        <div style={{ marginTop: 14 }}><EditorCampanha campanha={null} podeSalvar /></div>
      </>
    );
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  let c: Campanha | null = null;
  let previa: Awaited<ReturnType<typeof previaDaCampanha>> = null;
  let ativos = 0;
  let saldo = { limite: 0, enviados24h: 0, saldo: 0 };
  try {
    c = await obterCampanha(id);
    if (c) {
      const [p, contagem, s] = await Promise.all([previaDaCampanha(id), contarInscritos(), saldoDoDia()]);
      previa = p; ativos = contagem.ativo; saldo = s;
    }
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    redirect("/marketing/emails");
  }
  if (!c) notFound();

  const r = ROTULO_CAMPANHA[c.status];
  const n = c.numeros;
  const pendencias = pendenciasDeEnvio();
  const travada = c.status in TRAVA;
  const podeSalvar = escreve && !travada && (c.status === "rascunho" || gestor);
  const podeAgendar = gestor && (c.status === "rascunho" || c.status === "agendada" || c.status === "pausada");
  const podeCancelar = gestor && c.status !== "enviada" && c.status !== "cancelada";
  const retomando = c.status === "pausada";
  const agora = new Date();
  const sugestao = dateParaHoraSp(new Date(c.agendadaPara && c.status === "agendada" ? c.agendadaPara : agora.getTime() + 60 * 60_000));
  const avisoEnvio = `${retomando ? "Retomar" : "Enviar"} agora para ${retomando ? `quem falta (${n.fila} na fila)` : `${ativos} inscrito(s) ativo(s)`}? O envio respeita o limite de ${saldo.limite} por dia: hoje ainda cabem ${saldo.saldo} e o resto sai nos dias seguintes.`;

  return (
    <>
      <Flash sp={sp} />
      <PageHeader eyebrow="E-mails" title="Campanha" actions={<Link className="btn btn-sm btn-ghost" href="/marketing/emails">Voltar para a lista</Link>}>
        <p className="small muted mkb-meta" style={{ marginTop: 8 }}>
          <span className={`pill ${r.pill}`}>{r.texto}</span>{" "}
          Criada em {dataHoraSp(c.criadaEm)}{c.criadaPor ? ` por ${c.criadaPor}` : ""}
          {c.status === "agendada" && c.agendadaPara ? ` · sai em ${dataHoraSp(c.agendadaPara)} (horário de São Paulo)` : ""}
          {c.iniciadaEm ? ` · envio começou em ${dataHoraSp(c.iniciadaEm)}` : ""}
          {c.concluidaEm ? ` · ${c.status === "cancelada" ? "cancelada" : "concluída"} em ${dataHoraSp(c.concluidaEm)}` : ""}
        </p>
      </PageHeader>

      {c.status === "pausada" && (
        <div className="notice danger" role="status" style={{ marginTop: 12 }}>
          <b>Envio pausado.</b> {c.motivoPausa ?? "A fila parou sozinha por segurança."} Confira a lista antes de retomar.
        </div>
      )}
      {pendencias.length > 0 && !travada && (
        <div className="notice danger" role="status" style={{ marginTop: 12 }}><b>Envio desligado:</b> falta a variável {pendencias.join(" e ")} na Vercel. Dá para escrever e salvar; teste e agendamento ficam para depois.</div>
      )}

      {(c.iniciadaEm || n.enviados + n.fila + n.erros > 0) && (
        <dl className="mkb-numeros card" style={{ marginTop: 14 }}>
          <div><dt>Enviados</dt><dd>{n.enviados}</dd></div>
          <div><dt>Na fila</dt><dd>{n.fila}</dd></div>
          <div><dt>Devolvidos</dt><dd>{n.devolvidos}</dd></div>
          <div><dt>Reclamações</dt><dd>{n.reclamacoes}</dd></div>
          <div><dt>Com erro</dt><dd>{n.erros}</dd></div>
        </dl>
      )}

      <div className="mkb-editor mkb-campanha">
        <div className="mkb-coluna">
          <EditorCampanha
            campanha={{ id: c.id, assunto: c.assunto, previa: c.previa, corpoMd: c.corpoMd }}
            podeSalvar={podeSalvar}
            motivoTrava={TRAVA[c.status] ?? (escreve ? "Esta campanha já está agendada: só administradores alteram." : "Somente leitura: você não pode alterar esta campanha.")}
          />

          {gestor && !travada && (
            <section className="card mkb-form" aria-labelledby="envio-t">
              <h3 id="envio-t">Envio</h3>
              <p className="small muted" style={{ margin: "4px 0 0" }}>
                Vai para {ativos} inscrito(s) ativo(s). Limite de {saldo.limite} e-mails por dia; hoje ainda cabem {saldo.saldo}. Salve o texto antes de testar ou agendar.
              </p>
              <form action={enviarTesteForm} className="mkb-linha">
                <input type="hidden" name="id" value={c.id} />
                <Submit className="btn btn-sm">Enviar teste para mim</Submit>
                <span className="small muted">Chega em {sess.email}, com “[Teste]” no assunto. Não conta na campanha.</span>
              </form>
              {podeAgendar && (
                <>
                  <form action={agendarForm} className="mkb-linha mkb-agendar">
                    <input type="hidden" name="id" value={c.id} />
                    <div className="field">
                      <label htmlFor="camp-quando">Dia e hora (horário de São Paulo)</label>
                      <input id="camp-quando" name="quando" type="datetime-local" required defaultValue={sugestao} min={dateParaHoraSp(agora)} />
                    </div>
                    <Submit className="btn btn-sm">{c.status === "agendada" ? "Mudar o horário" : "Agendar"}</Submit>
                  </form>
                  <form action={enviarAgoraForm} className="mkb-linha">
                    <input type="hidden" name="id" value={c.id} />
                    <Submit className="btn btn-orange" confirm={avisoEnvio}>{retomando ? "Retomar envio agora" : "Enviar agora"}</Submit>
                    <span className="small muted">Pede confirmação antes. Os e-mails começam a sair na próxima hora cheia (das 6h às 22h).</span>
                  </form>
                </>
              )}
            </section>
          )}

          {podeCancelar && (
            <form action={cancelarForm} className="mkb-linha">
              <input type="hidden" name="id" value={c.id} />
              <Submit className="btn btn-sm btn-danger" confirm="Cancelar esta campanha? Quem ainda está na fila não recebe. Não dá para desfazer.">Cancelar campanha</Submit>
            </form>
          )}
        </div>

        <section className="card mkb-email" aria-labelledby="previa-t">
          <h3 id="previa-t">Como o e-mail chega</h3>
          <p className="small muted" style={{ margin: "4px 0 10px" }}>Mostra o texto salvo. O link “Sair da lista” daqui é só de exemplo.</p>
          {previa
            ? <iframe className="mkb-quadro" title={`Pré-visualização do e-mail: ${previa.assunto}`} sandbox="" srcDoc={previa.html} />
            : <div className="empty">Sem pré-visualização.</div>}
        </section>
      </div>
    </>
  );
}
