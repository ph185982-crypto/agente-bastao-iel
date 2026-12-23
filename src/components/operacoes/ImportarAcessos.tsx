"use client";
// "Importar lista" (Operações → Acessos): colar o texto com vários logins e senhas → a tela separa em acessos → a pessoa
// confere empresa, tipo, nome, login, senha e observação de cada um → salva no cofre (senha cifrada no servidor).
// O texto colado fica só no navegador e é apagado assim que é separado; nada é salvo sem o clique em "Salvar".
import { useState } from "react";
import { CATEGORIAS } from "@/lib/operacoes/acessos-base";
import { lerListaDeAcessos, type EmpresaRef, type ItemImportado } from "@/lib/operacoes/importar-acessos";

type Linha = ItemImportado & { chave: number; erro?: string };

export function ImportarAcessos({ empresas, onFim }: { empresas: EmpresaRef[]; onFim: (mensagem: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [mostrar, setMostrar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const fechar = () => { setAberto(false); setTexto(""); setLinhas(null); setErro(null); setMostrar(false); };
  const mudar = (chave: number, campo: Partial<ItemImportado>) => setLinhas((ls) => ls!.map((l) => (l.chave === chave ? { ...l, ...campo, erro: undefined } : l)));

  function separar() {
    const itens = lerListaDeAcessos(texto, empresas);
    if (!itens.length) { setErro("Não encontrei nenhum acesso no texto. Confira se há linhas como “E-mail: …” e “Senha: …”."); return; }
    setErro(null); setTexto(""); setLinhas(itens.map((x, i) => ({ ...x, chave: i })));
  }

  async function salvar() {
    if (!linhas?.length) return;
    setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/operacoes/acessos/importar", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ itens: linhas.map(({ client_id, categoria, nome, login, senha, notas }) => ({ client_id, categoria, nome, login, senha: senha || undefined, notas })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Não foi possível salvar.");
      const falhas = new Map<number, string>((j.erros ?? []).map((e: { indice: number; erro: string }) => [e.indice, e.erro]));
      const partes = [`${j.criados} ${j.criados === 1 ? "acesso salvo" : "acessos salvos"}`];
      if (j.repetidos) partes.push(`${j.repetidos} já ${j.repetidos === 1 ? "existia" : "existiam"}`);
      if (falhas.size) {
        setLinhas(linhas.flatMap((l, i) => (falhas.has(i) ? [{ ...l, erro: falhas.get(i) }] : [])));
        setErro(`${partes.join(", ")}. Corrija ${falhas.size === 1 ? "o que ficou" : `os ${falhas.size} que ficaram`} e salve de novo.`);
        onFim(partes.join(", ") + ".");
      } else { fechar(); onFim(partes.join(", ") + "."); }
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  }

  return (
    <>
      <button className="btn btn-orange" type="button" onClick={() => setAberto(true)}>Importar lista</button>
      {aberto && (
        <div className="op-fundo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !linhas) fechar(); }}>
          <div className="op-janela larga" role="dialog" aria-modal="true" aria-labelledby="imp-tit">
            <div className="topo">
              <h2 id="imp-tit">{linhas ? `Conferir ${linhas.length} ${linhas.length === 1 ? "acesso" : "acessos"}` : "Importar lista de acessos"}</h2>
              <button className="op-x" type="button" aria-label="Fechar" onClick={fechar}>✕</button>
            </div>
            {!linhas ? (
              <>
                <p className="muted small" style={{ margin: 0 }}>
                  Cole a lista como está no WhatsApp ou no bloco de notas: um título entre asteriscos para cada conta (ex.: *Loja - Shopee*),
                  e embaixo o e-mail ou login e a senha. Linhas com tracinhos separam as empresas. Na próxima tela você confere tudo antes de salvar.
                </p>
                <div className="field">
                  <label htmlFor="imp-texto">Lista</label>
                  <textarea id="imp-texto" rows={12} value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" spellCheck={false} autoFocus />
                </div>
                {erro && <div className="op-erro" role="alert">{erro}</div>}
                <div className="op-rodape">
                  <button className="btn btn-orange" type="button" onClick={separar} disabled={!texto.trim()}>Separar os acessos</button>
                  <button className="btn btn-ghost" type="button" onClick={fechar}>Cancelar</button>
                </div>
              </>
            ) : (
              <>
                <p className="muted small" style={{ margin: 0 }}>
                  Confira a empresa de cada acesso. “Ferramenta da equipe” é para o que a equipe toda usa (ChatGPT, o app da Avanteza…).
                  O que não era login nem senha foi para Observações.
                </p>
                <label className="op-check small"><input type="checkbox" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} /> Mostrar as senhas</label>
                <ol className="imp-lista">
                  {linhas.map((l) => (
                    <li key={l.chave} className={`imp-item${l.erro ? " com-erro" : ""}`} aria-label={l.nome || "Acesso"}>
                      <div className="imp-grade">
                        <div className="field">
                          <label htmlFor={`imp-emp-${l.chave}`}>Empresa</label>
                          <select id={`imp-emp-${l.chave}`} value={l.client_id ?? ""} onChange={(e) => mudar(l.chave, { client_id: e.target.value || null })}>
                            <option value="">Ferramenta da equipe</option>
                            {empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor={`imp-cat-${l.chave}`}>Tipo</label>
                          <select id={`imp-cat-${l.chave}`} value={l.categoria} onChange={(e) => mudar(l.chave, { categoria: e.target.value })}>
                            {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
                          </select>
                        </div>
                        <div className="field larga">
                          <label htmlFor={`imp-nome-${l.chave}`}>Nome</label>
                          <input id={`imp-nome-${l.chave}`} value={l.nome} onChange={(e) => mudar(l.chave, { nome: e.target.value })} required />
                        </div>
                        <div className="field">
                          <label htmlFor={`imp-login-${l.chave}`}>Login</label>
                          <input id={`imp-login-${l.chave}`} value={l.login} onChange={(e) => mudar(l.chave, { login: e.target.value })} autoComplete="off" spellCheck={false} />
                        </div>
                        <div className="field">
                          <label htmlFor={`imp-senha-${l.chave}`}>Senha</label>
                          <input id={`imp-senha-${l.chave}`} type={mostrar ? "text" : "password"} value={l.senha} onChange={(e) => mudar(l.chave, { senha: e.target.value })} autoComplete="new-password" spellCheck={false} />
                        </div>
                        <div className="field larga">
                          <label htmlFor={`imp-notas-${l.chave}`}>Observações</label>
                          <textarea id={`imp-notas-${l.chave}`} rows={2} value={l.notas} onChange={(e) => mudar(l.chave, { notas: e.target.value })} />
                        </div>
                      </div>
                      <div className="imp-pe">
                        {l.erro ? <span className="op-erro" role="alert">{l.erro}</span> : <span />}
                        <button className="btn btn-sm btn-ghost" type="button" onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))}>Tirar da lista</button>
                      </div>
                    </li>
                  ))}
                </ol>
                {erro && <div className="op-erro" role="alert">{erro}</div>}
                <div className="op-rodape">
                  <button className="btn btn-orange" type="button" onClick={salvar} disabled={salvando || !linhas.length}>
                    {salvando ? "Salvando…" : `Salvar ${linhas.length} ${linhas.length === 1 ? "acesso" : "acessos"}`}
                  </button>
                  <button className="btn btn-ghost" type="button" onClick={() => { setLinhas(null); setErro(null); }}>Colar de novo</button>
                  <button className="btn btn-ghost dir" type="button" onClick={fechar}>Cancelar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
