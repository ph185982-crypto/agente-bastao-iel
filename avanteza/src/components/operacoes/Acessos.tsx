"use client";
// Cartões de acesso (contas do cliente ou ferramentas da equipe): abrir o link, copiar login, copiar/mostrar senha.
// A senha só vem do servidor quando a pessoa pede (cada pedido fica na auditoria). Adicionar, editar e remover no próprio cartão.
import { useState } from "react";
import { Foto } from "@/components/Foto";
import { TrocarFoto } from "@/components/TrocarFoto";
import { marcaDe, urlMarca } from "@/lib/marcas";
import { CATEGORIAS, rotuloCategoria, type Acesso } from "@/lib/operacoes/acessos-base";

async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Não foi possível.");
  return j;
}

async function copiar(texto: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
}

interface Form { id: string | null; categoria: string; nome: string; url: string; login: string; senha: string; notas: string; trocarSenha: boolean }
const vazio = (categoria: string): Form => ({ id: null, categoria, nome: "", url: "", login: "", senha: "", notas: "", trocarSenha: true });

/** Confere se o acesso bate com a busca (nome, tipo, login ou observação), sem acento e sem caixa. */
export function bateBusca(a: Acesso, busca: string): boolean {
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = n(busca.trim());
  return !q || n([a.nome, rotuloCategoria(a.categoria), a.login ?? "", a.notas ?? ""].join(" ")).includes(q);
}

export function Acessos({ inicial, clientId, podeEditar, categoriaPadrao, textoVazio, busca = "", discreto = false, logos = {}, trocarLogo = false, novo = "+ Novo acesso" }: {
  inicial: Acesso[]; clientId: string | null; podeEditar: boolean; categoriaPadrao: string; textoVazio: string; busca?: string;
  /** Na aba Acessos (vários grupos) o "+ Novo acesso" de cada grupo não é a ação principal: botão contornado. */
  discreto?: boolean;
  /** Logos enviadas pela equipe (id do acesso → versão); sem envio, a marca conhecida pelo nome ou pelo link. */
  logos?: Record<string, string>;
  trocarLogo?: boolean;
  novo?: string;
}) {
  const [itens, setItens] = useState(inicial);
  const [form, setForm] = useState<Form | null>(null);
  const [visiveis, setVisiveis] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = async () => setItens((await api(`/api/operacoes/acessos${clientId ? `?cli=${clientId}` : ""}`)).itens);
  const avisar = (m: string) => { setAviso(m); setTimeout(() => setAviso((x) => (x === m ? null : x)), 2500); };

  async function senha(id: string): Promise<string | null> {
    if (visiveis[id] !== undefined) return visiveis[id];
    const j = await api(`/api/operacoes/acessos/${id}/senha`, { method: "POST" });
    return j.senha ?? null;
  }
  async function copiarSenha(a: Acesso) {
    try { const s = await senha(a.id); if (s == null) return avisar("Sem senha cadastrada."); avisar((await copiar(s)) ? "Senha copiada." : "Não deu para copiar: use Mostrar."); }
    catch (e) { avisar(e instanceof Error ? e.message : "Não foi possível."); }
  }
  async function mostrar(a: Acesso) {
    if (visiveis[a.id] !== undefined) { setVisiveis(({ [a.id]: _, ...resto }) => resto); return; }
    try { const s = await senha(a.id); setVisiveis((v) => ({ ...v, [a.id]: s ?? "" })); } catch (e) { avisar(e instanceof Error ? e.message : "Não foi possível."); }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setErro(null);
    const corpo: Record<string, unknown> = { client_id: clientId, categoria: form.categoria, nome: form.nome, url: form.url, login: form.login, notas: form.notas };
    if (form.trocarSenha) corpo.senha = form.senha;
    try {
      if (form.id) await api(`/api/operacoes/acessos/${form.id}`, { method: "PATCH", body: JSON.stringify(corpo) });
      else await api("/api/operacoes/acessos", { method: "POST", body: JSON.stringify(corpo) });
      setForm(null); setVisiveis({}); await recarregar(); avisar("Salvo.");
    } catch (e2) { setErro(e2 instanceof Error ? e2.message : "Não foi possível salvar."); }
  }
  async function remover(a: Acesso) {
    if (!window.confirm(`Remover o acesso "${a.nome}"?`)) return;
    try { await api(`/api/operacoes/acessos/${a.id}`, { method: "DELETE" }); await recarregar(); avisar("Removido."); } catch (e) { avisar(e instanceof Error ? e.message : "Não foi possível."); }
  }

  return (
    <>
      <div className="op-barra" style={{ marginTop: 8 }}>
        {podeEditar && <button className={discreto ? "btn btn-sm" : "btn btn-orange"} onClick={() => { setErro(null); setForm(vazio(categoriaPadrao)); }}>{novo}</button>}
        {aviso && <span className="small" role="status">{aviso}</span>}
      </div>
      {itens.length === 0 && !form && <div className="empty" style={{ marginTop: 12 }}>{textoVazio}</div>}
      <div className="op-acessos">
        {form && (
          <form className="op-acesso" onSubmit={salvar} aria-label={form.id ? "Editar acesso" : "Novo acesso"}>
            <div className="field"><label htmlFor="ac-nome">Nome</label><input id="ac-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required placeholder="Ex.: Mercado Livre da loja" autoFocus /></div>
            <div className="field">
              <label htmlFor="ac-cat">Tipo</label>
              <select id="ac-cat" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>
                {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="ac-url">Link de acesso</label><input id="ac-url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></div>
            <div className="field"><label htmlFor="ac-login">Login</label><input id="ac-login" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} autoComplete="off" /></div>
            {form.id && !form.trocarSenha ? (
              <button type="button" className="btn btn-sm" onClick={() => setForm({ ...form, trocarSenha: true })}>Trocar a senha</button>
            ) : (
              <div className="field"><label htmlFor="ac-senha">Senha</label><input id="ac-senha" type="text" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} autoComplete="off" spellCheck={false} placeholder={form.id ? "Nova senha (vazio apaga)" : ""} /></div>
            )}
            <div className="field"><label htmlFor="ac-notas">Observações</label><textarea id="ac-notas" rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} placeholder="Ex.: código de verificação vai para o WhatsApp do cliente" /></div>
            {erro && <div className="op-erro" role="alert">{erro}</div>}
            <div className="btn-row"><button className="btn btn-orange" type="submit">Salvar</button><button className="btn btn-ghost" type="button" onClick={() => setForm(null)}>Cancelar</button></div>
          </form>
        )}
        {itens.filter((a) => bateBusca(a, busca)).map((a) => {
          const marca = marcaDe(a.nome, a.url, a.categoria);
          const foto = { tipo: "ferramenta" as const, id: a.id, nome: a.nome, v: logos[a.id] ?? null, reserva: marca ? urlMarca(marca) : null, tamanho: 48 };
          return (
          <article key={a.id} className="op-acesso" aria-label={a.nome}>
            <div className="cab">
              {trocarLogo ? <TrocarFoto {...foto} rotulo={`Trocar a logo de ${a.nome}`} /> : <Foto {...foto} />}
              <div className="nome"><h3>{a.nome}</h3>{rotuloCategoria(a.categoria) !== a.nome && a.categoria !== "outro" && <span className="small muted">{rotuloCategoria(a.categoria)}</span>}</div>
              {a.url && <a className="btn btn-sm" href={a.url} target="_blank" rel="noreferrer noopener">Abrir ↗</a>}
            </div>
            {a.login && (
              <div className="op-campo"><span className="rot">Login</span><code>{a.login}</code>
                <button className="btn btn-sm btn-ghost" onClick={async () => avisar((await copiar(a.login!)) ? "Login copiado." : "Não deu para copiar.")}>Copiar</button></div>
            )}
            {a.tem_senha && (
              <div className="op-campo"><span className="rot">Senha</span><code>{visiveis[a.id] !== undefined ? visiveis[a.id] : "••••••••"}</code>
                <button className="btn btn-sm btn-ghost" onClick={() => mostrar(a)}>{visiveis[a.id] !== undefined ? "Esconder" : "Mostrar"}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => copiarSenha(a)}>Copiar</button></div>
            )}
            {a.notas && <div className="notas">{a.notas}</div>}
            {podeEditar && (
              <div className="btn-row" style={{ marginTop: "auto" }}>
                <button className="btn btn-sm btn-ghost" onClick={() => { setErro(null); setForm({ id: a.id, categoria: a.categoria, nome: a.nome, url: a.url ?? "", login: a.login ?? "", senha: "", notas: a.notas ?? "", trocarSenha: false }); }}>Editar</button>
                <button className="btn btn-sm btn-ghost" onClick={() => remover(a)}>Remover</button>
              </div>
            )}
          </article>
          );
        })}
      </div>
    </>
  );
}
