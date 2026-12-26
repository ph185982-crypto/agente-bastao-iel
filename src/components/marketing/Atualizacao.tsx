"use client";
// "Atualizado há X min" (conta sozinho), botão "Atualizar agora" e recarga automática: a cada 10 min, com a tela em uso, pergunta à Central se há
// uma sincronização nova (cron de 3 em 3 h ou o botão de outra pessoa) e, se houver, recarrega os números sem perder a rolagem.
import { consultaPeriodica } from "@/components/shell/consulta-periodica";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { atualizarAgora } from "@/app/(equipe)/marketing/actions";

function ha(iso: string | null, agora: number): string {
  if (!iso) return "nunca";
  const min = Math.max(0, Math.round((agora - Date.parse(iso)) / 60_000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
  return `há ${Math.floor(h / 24)} dia(s)`;
}

export function Atualizacao({ ultimo, ultimoFunil, rodando: rodandoInicial }: { ultimo: string | null; ultimoFunil: string | null; rodando: boolean }) {
  const router = useRouter();
  const [agora, setAgora] = useState(() => Date.now());
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const visto = useRef(ultimo);

  useEffect(() => { visto.current = ultimo; }, [ultimo]);
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), 30_000);
    const parar = consultaPeriodica(async () => {
      try {
        const r = await fetch("/api/marketing/estado", { cache: "no-store" });
        if (!r.ok) return;
        const e = (await r.json()) as { ultimoLeve: string | null };
        if (e.ultimoLeve && e.ultimoLeve !== visto.current) { visto.current = e.ultimoLeve; router.refresh(); }
      } catch { /* sem rede: tenta na próxima vez */ }
    }, 10 * 60_000);
    return () => { clearInterval(relogio); parar(); };
  }, [router]);

  const clicar = () => iniciar(async () => {
    setMsg(null);
    const r = await atualizarAgora();
    setMsg({ ok: r.ok, t: r.mensagem });
    router.refresh();
  });

  return (
    <div className="mk-atualiza" role="group" aria-label="Atualização dos números">
      <span className="mk-ponto" data-vivo={ultimo && agora - Date.parse(ultimo) < 4 * 60 * 60_000 ? "1" : "0"} aria-hidden="true" />
      <span className="small">
        <b>Meta {ha(ultimo, agora)}</b>
        <span className="muted"> · funil {ha(ultimoFunil, agora)} · a Meta chega pelo Windsor com até ~15 min de atraso</span>
      </span>
      <button type="button" className="btn btn-sm" onClick={clicar} disabled={pendente || rodandoInicial} aria-busy={pendente}>
        {pendente || rodandoInicial ? "Atualizando…" : "Atualizar agora"}
      </button>
      {msg && <span className={`small ${msg.ok ? "muted" : "mk-erro"}`} role="status">{msg.t}</span>}
    </div>
  );
}

/** Links antigos /marketing#canais e #anuncios-clientes: as seções dos clientes foram para Operações → Canais dos clientes. */
export function RedirecionarAncoras() {
  useEffect(() => {
    const h = window.location.hash;
    if (h === "#canais" || h === "#anuncios-clientes") window.location.replace(`/operacoes/canais${h}`);
  }, []);
  return null;
}
