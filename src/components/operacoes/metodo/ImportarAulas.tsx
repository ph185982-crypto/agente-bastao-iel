"use client";
// Método → "Importar aulas" (só administrador). Escolhe vários .json → o servidor confere cada um (sem gravar) → a tela
// mostra título, plataforma e quantidade de slides → só grava depois do clique em "Importar". Um arquivo por requisição
// (limite de 4,5 MB da Vercel). Nada do conteúdo fica salvo no navegador.
import { useState } from "react";
import { useRouter } from "next/navigation";

const LIMITE = 4_400_000;
const API = "/api/metodo/importar";

interface Resumo {
  numero: number; slug: string; titulo: string; plataforma: string; slides: number; secoes: number; cartoes: number; imagens: number;
  existente: { versao_conteudo: number; publicada: boolean } | null; conflito: string | null;
}
type Linha = { arquivo: string; tamanho: number; dados?: unknown; resumo?: Resumo; erros?: string[]; feito?: string };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

async function enviar(aula: unknown, simular: boolean) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ aula, simular }) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
}

export function ImportarAulas() {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [lendo, setLendo] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [fim, setFim] = useState<string | null>(null);

  const fechar = () => { if (gravando) return; setAberto(false); setLinhas([]); setFim(null); if (fim) router.refresh(); };

  async function escolher(files: FileList | null) {
    if (!files?.length) return;
    setLendo(true); setFim(null);
    const out: Linha[] = [];
    for (const f of Array.from(files)) {
      const l: Linha = { arquivo: f.name, tamanho: f.size };
      if (!/\.json$/i.test(f.name)) l.erros = ["Não é um arquivo .json."];
      else if (f.size > LIMITE) l.erros = [`Arquivo grande demais (${kb(f.size)}; máximo 4,4 MB).`];
      else {
        try {
          const dados = JSON.parse(await f.text());
          const { ok, j } = await enviar(dados, true);
          if (ok && j.resumo) { l.dados = dados; l.resumo = j.resumo; if (j.resumo.conflito) l.erros = [j.resumo.conflito]; }
          else l.erros = j.erros ?? [j.error ?? "Não foi possível conferir o arquivo."];
        } catch { l.erros = ["O arquivo não é um JSON válido."]; }
      }
      out.push(l);
    }
    out.sort((a, b) => (a.resumo?.numero ?? 999) - (b.resumo?.numero ?? 999));
    setLinhas(out); setLendo(false);
  }

  const prontas = linhas.filter((l) => l.resumo && !l.erros && !l.feito);

  async function importar() {
    setGravando(true);
    let ok = 0; let falhas = 0;
    for (const l of prontas) {
      const { ok: certo, j } = await enviar(l.dados, false);
      setLinhas((ls) => ls.map((x) => (x === l
        ? (certo ? { ...x, dados: undefined, feito: j.aula.nova ? "Importada" : `Atualizada (versão ${j.aula.versao_conteudo})` } : { ...x, erros: [j.error ?? "Não foi possível gravar."] })
        : x)));
      if (certo) ok++; else falhas++;
    }
    setGravando(false);
    setFim(`${ok} ${ok === 1 ? "aula gravada" : "aulas gravadas"}${falhas ? `, ${falhas} com erro` : ""}. As aulas novas entram como não liberadas: revise e clique em “Liberar para a equipe”.`);
  }

  return (
    <>
      <button className="btn btn-orange" type="button" onClick={() => setAberto(true)}>Importar aulas</button>
      {aberto && (
        <div className="op-fundo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !linhas.length) fechar(); }}>
          <div className="op-janela larga" role="dialog" aria-modal="true" aria-labelledby="mi-tit">
            <div className="topo">
              <h2 id="mi-tit">Importar aulas</h2>
              <button className="op-x" type="button" aria-label="Fechar" onClick={fechar} disabled={gravando}>✕</button>
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              Escolha um ou mais arquivos <b>.json</b> das aulas. Primeiro conferimos cada arquivo, sem gravar nada. Importar de novo a mesma
              aula atualiza o conteúdo e mantém o progresso e as provas da equipe.
            </p>
            <div className="field mt-arq">
              <label htmlFor="mi-arq">Arquivos das aulas</label>
              <input id="mi-arq" type="file" accept=".json,application/json" multiple disabled={lendo || gravando} onChange={(e) => { void escolher(e.target.files); e.target.value = ""; }} />
            </div>
            {lendo && <p className="muted small" role="status">Conferindo os arquivos…</p>}
            {linhas.length > 0 && (
              <ul className="mt-previa" aria-label="Arquivos escolhidos">
                {linhas.map((l) => (
                  <li key={l.arquivo}>
                    <div className="mt-previa-tit">
                      <b>{l.resumo ? `Aula ${l.resumo.numero}. ${l.resumo.titulo}` : l.arquivo}</b>
                      <span className="muted small">
                        {l.resumo ? `${l.resumo.plataforma} · ${plural(l.resumo.slides, "slide", "slides")} · ${plural(l.resumo.cartoes, "cartão", "cartões")} · ${plural(l.resumo.imagens, "imagem", "imagens")} · ` : ""}{l.arquivo} · {kb(l.tamanho)}
                      </span>
                    </div>
                    {l.feito ? <span className="mt-selo ok">{l.feito}</span>
                      : l.erros ? <ul className="op-erro mt-erros">{l.erros.map((e) => <li key={e}>{e}</li>)}</ul>
                      : l.resumo?.existente ? <span className="mt-selo">Atualiza a versão {l.resumo.existente.versao_conteudo}{l.resumo.existente.publicada ? " · continua liberada" : ""}</span>
                      : <span className="mt-selo">Nova · entra não liberada</span>}
                  </li>
                ))}
              </ul>
            )}
            {fim && <div className="notice" role="status">{fim}</div>}
            <div className="op-rodape">
              {!fim && (
                <button className="btn btn-orange" type="button" onClick={importar} disabled={!prontas.length || gravando || lendo}>
                  {gravando ? "Gravando…" : prontas.length ? `Importar ${prontas.length} ${prontas.length === 1 ? "aula" : "aulas"}` : "Importar"}
                </button>
              )}
              <button className="btn btn-ghost" type="button" onClick={fechar} disabled={gravando}>{fim ? "Fechar" : "Cancelar"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
