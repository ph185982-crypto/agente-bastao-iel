"use client";
// Texto da campanha de e-mail: assunto, texto de prévia (o que aparece ao lado do assunto na caixa de entrada) e corpo
// em Markdown. Travado quando a campanha já está saindo, saiu ou foi cancelada. O erro de validação volta da ação para
// esta tela sem perder o que foi digitado.
import { useActionState, useState } from "react";
import { salvarCampanhaAcao, type EstadoCampanha } from "@/app/(equipe)/marketing/emails/actions";

export function EditorCampanha({ campanha, podeSalvar, motivoTrava }: {
  campanha: { id: string; assunto: string; previa: string; corpoMd: string } | null;
  podeSalvar: boolean;
  /** Por que os campos estão travados (campanha enviando, enviada, cancelada ou acesso só de leitura). */
  motivoTrava?: string;
}) {
  const [estado, acao, pendente] = useActionState<EstadoCampanha, FormData>(salvarCampanhaAcao, null);
  const [assunto, setAssunto] = useState(campanha?.assunto ?? "");
  const [previa, setPrevia] = useState(campanha?.previa ?? "");
  const [corpo, setCorpo] = useState(campanha?.corpoMd ?? "");

  return (
    <form action={acao} className="card mkb-form">
      <h3>Texto do e-mail</h3>
      <input type="hidden" name="id" value={campanha?.id ?? ""} />
      <fieldset className="mkb-campos" disabled={!podeSalvar}>
        <div className="field">
          <label htmlFor="camp-assunto">Assunto <span className="mkb-conta">{assunto.length}/120</span></label>
          <input id="camp-assunto" name="assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={120} required placeholder="O que a pessoa lê na caixa de entrada" />
        </div>
        <div className="field">
          <label htmlFor="camp-previa">Texto de prévia <span className="mkb-conta">{previa.length}/200</span></label>
          <input id="camp-previa" name="previa" value={previa} onChange={(e) => setPrevia(e.target.value)} maxLength={200} placeholder="Frase curta que aparece ao lado do assunto" />
        </div>
        <div className="field">
          <label htmlFor="camp-corpo">Texto <span className="mkb-conta">{corpo.trim().length} letras</span></label>
          <textarea id="camp-corpo" name="corpo_md" className="mkb-corpo" value={corpo} onChange={(e) => setCorpo(e.target.value)} rows={14} required spellCheck />
          <p className="small muted mkb-dica">
            Formatação: <code>## Título</code>, <code>**negrito**</code>, listas com <code>-</code> e link assim: <code>[texto](https://endereço)</code>. O rodapé com “Sair da lista” entra sozinho.
          </p>
        </div>
      </fieldset>
      {estado?.erro && <div className="notice danger" role="alert">{estado.erro}</div>}
      {estado?.ok && !pendente && <div className="notice ok" role="status">{estado.ok}</div>}
      {podeSalvar
        ? <div className="btn-row mkb-acoes"><button className="btn" disabled={pendente}>{pendente ? "Aguarde…" : campanha ? "Salvar" : "Criar campanha"}</button></div>
        : <p className="small muted">{motivoTrava ?? "Somente leitura."}</p>}
    </form>
  );
}
