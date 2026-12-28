"use client";
// Metodologia → Reuniões gravadas: assistir aqui mesmo (vídeo do Google Drive) e abrir as anotações. O administrador
// adiciona pela própria agenda (reuniões que o Meet gravou) ou colando os links.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { linkDasAnotacoes, linkDoVideo, videoNaTela, type Gravacao, type GravacaoDaAgenda } from "@/lib/metodo/gravacoes-base";

const data = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const API = "/api/metodo/gravacoes";
const VISIVEIS = 3;

export function Gravacoes({ itens, admin }: { itens: Gravacao[]; admin: boolean }) {
  const [vendo, setVendo] = useState<Gravacao | null>(null);
  const [editando, setEditando] = useState<Gravacao | "nova" | null>(null);
  const [todas, setTodas] = useState(false);
  const lista = todas ? itens : itens.slice(0, VISIVEIS);
  return (
    <section className="mt-grav" aria-labelledby="mg-tit">
      <div className="mt-grav-topo">
        <h2 id="mg-tit">Reuniões gravadas</h2>
        {admin && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditando("nova")}>+ Adicionar reunião</button>}
      </div>
      {itens.length === 0 && <p className="muted small">Nenhuma reunião por aqui ainda.</p>}
      {lista.length > 0 && (
        <ul>
          {lista.map((g) => (
            <li key={g.id}>
              <div className="mt-grav-nome"><b>{g.titulo}</b><span className="muted small">{data(g.dia)}{!g.video_id && " · vídeo ainda não adicionado"}</span></div>
              <div className="mt-grav-acoes">
                {g.video_id && <button type="button" className="btn btn-sm" onClick={() => setVendo(g)} aria-label={`Assistir: ${g.titulo}`}>▶ Assistir</button>}
                {g.anotacoes_id && <a className="btn btn-sm btn-ghost" href={linkDasAnotacoes(g.anotacoes_id)} target="_blank" rel="noreferrer noopener" aria-label={`Anotações: ${g.titulo}`}>Anotações ↗</a>}
                {admin && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditando(g)} aria-label={`Editar: ${g.titulo}`}>Editar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {itens.length > VISIVEIS && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTodas(!todas)}>{todas ? "Mostrar menos" : `Ver todas (${itens.length})`}</button>}
      {vendo?.video_id && (
        <div className="op-fundo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setVendo(null); }} onKeyDown={(e) => { if (e.key === "Escape") setVendo(null); }}>
          <div className="op-janela mt-video" role="dialog" aria-modal="true" aria-labelledby="mg-vendo">
            <div className="topo">
              <h2 id="mg-vendo">{vendo.titulo}</h2>
              <button className="op-x" type="button" aria-label="Fechar" autoFocus onClick={() => setVendo(null)}>✕</button>
            </div>
            <iframe src={videoNaTela(vendo.video_id)} title={`Gravação: ${vendo.titulo}`} allow="autoplay; fullscreen" allowFullScreen referrerPolicy="no-referrer" />
            <p className="small muted" style={{ margin: 0 }}>Não abriu? <a href={linkDoVideo(vendo.video_id)} target="_blank" rel="noreferrer noopener">Assistir no Google Drive ↗</a></p>
          </div>
        </div>
      )}
      {editando && <Janela g={editando === "nova" ? null : editando} fechar={() => setEditando(null)} />}
    </section>
  );
}

function Janela({ g, fechar }: { g: Gravacao | null; fechar: () => void }) {
  const router = useRouter();
  const [f, setF] = useState({ titulo: g?.titulo ?? "", dia: g?.dia ?? "", video: g?.video_id ? linkDoVideo(g.video_id) : "", anotacoes: g?.anotacoes_id ? linkDasAnotacoes(g.anotacoes_id) : "" });
  const [sugestoes, setSugestoes] = useState<GravacaoDaAgenda[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (g) return;
    let vivo = true;
    fetch(API).then((r) => (r.ok ? r.json() : null)).then((j) => { if (vivo && j?.reunioes) setSugestoes(j.reunioes); }).catch(() => {});
    return () => { vivo = false; };
  }, [g]);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  async function enviar(url: string, init: RequestInit) {
    setOcupado(true); setErro(null);
    const r = await fetch(url, init).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setOcupado(false);
    if (!r?.ok) { setErro(j?.error ?? "Não foi possível salvar. Tente de novo."); return; }
    fechar(); router.refresh();
  }
  const salvar = (e: React.FormEvent) => { e.preventDefault(); void enviar(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, id: g?.id }) }); };
  const tirar = () => { if (g && window.confirm(`Tirar "${g.titulo}" da Metodologia? O arquivo continua no Google Drive.`)) void enviar(`${API}/${g.id}`, { method: "DELETE" }); };
  return (
    <div className="op-fundo" role="presentation" onKeyDown={(e) => { if (e.key === "Escape" && !ocupado) fechar(); }}>
      <form className="op-janela" role="dialog" aria-modal="true" aria-labelledby="mg-jan" onSubmit={salvar}>
        <div className="topo">
          <h2 id="mg-jan">{g ? "Editar reunião gravada" : "Adicionar reunião gravada"}</h2>
          <button className="op-x" type="button" aria-label="Fechar" onClick={fechar} disabled={ocupado}>✕</button>
        </div>
        {sugestoes.length > 0 && (
          <div>
            <p className="mt-grav-rot">Gravadas na sua agenda</p>
            <div className="mt-grav-sug">
              {sugestoes.map((s) => <button key={s.video} type="button" className="chip" aria-pressed={f.video === s.video} onClick={() => setF({ ...s })}>{s.titulo} · {data(s.dia).slice(0, 5)}</button>)}
            </div>
          </div>
        )}
        <div className="field"><label htmlFor="mg-t">Nome da reunião</label><input id="mg-t" required maxLength={160} {...campo("titulo")} /></div>
        <div className="field"><label htmlFor="mg-d">Data</label><input id="mg-d" type="date" required {...campo("dia")} /></div>
        <div className="field"><label htmlFor="mg-v">Link da gravação no Google Drive</label><input id="mg-v" type="url" placeholder="https://drive.google.com/file/d/…" {...campo("video")} /></div>
        <div className="field"><label htmlFor="mg-a">Link das anotações (opcional)</label><input id="mg-a" type="url" placeholder="https://docs.google.com/document/d/…" {...campo("anotacoes")} /></div>
        <p className="small muted" style={{ margin: 0 }}>Compartilhe os arquivos no Google Drive com quem vai assistir.</p>
        {erro && <p className="op-erro" role="alert">{erro}</p>}
        <div className="op-rodape">
          <button className="btn btn-orange" type="submit" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar"}</button>
          <button className="btn btn-ghost" type="button" onClick={fechar} disabled={ocupado}>Cancelar</button>
          {g && <button className="btn btn-ghost" type="button" onClick={tirar} disabled={ocupado} style={{ marginLeft: "auto" }}>Tirar da lista</button>}
        </div>
      </form>
    </div>
  );
}
