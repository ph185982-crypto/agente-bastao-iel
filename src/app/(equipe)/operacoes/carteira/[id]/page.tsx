// Operações → Carteira → cliente: tudo que a operação precisa para trabalhar na conta — contas conectadas (marketplaces,
// canais), os acessos com login e senha para copiar, a pasta do Drive e as atividades abertas da empresa.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { rawQuery } from "@/lib/db/client";
import { PageHeader } from "@/components/shell/GlassCard";
import { Acessos } from "@/components/operacoes/Acessos";
import { podeTrabalharMotor, podeVerMotor } from "@/lib/motor/acesso";
import { CorEmpresa } from "@/components/operacoes/CorEmpresa";
import { isUuid, listarQuadro, type Atividade } from "@/lib/operacoes/quadro";
import { listarAcessos, podeUsarAcessos, type Acesso } from "@/lib/operacoes/acessos";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import "@/components/operacoes/operacoes.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cliente — Carteira — Avanteza" };

const MARKETPLACE: Record<string, string> = { mercadolivre: "Mercado Livre", shopee: "Shopee", tiktok: "TikTok Shop" };
const STATUS: Record<string, string> = { active: "conectada", reauth_required: "precisa reconectar", disabled: "desligada", ativo: "conectado", erro: "com erro", pendente: "pendente", desconectado: "desconectado" };
const COLUNA: Record<string, string> = { planejada: "A fazer", em_execucao: "Em andamento", bloqueada: "Bloqueado", concluida: "Concluído" };

export default async function ClienteCarteira({ params }: { params: Promise<{ id: string }> }) {
  const sess = await requireUser();
  if (!podeVerMotor(sess)) redirect("/central");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [cli] = await rawQuery<{ id: string; name: string; contact_name: string | null; contact_phone: string | null; contact_email: string | null; drive_folder_id: string | null; drive_folder_ids: string[] | null; gerente: string | null; cor: number | null }>(
    `select c.id, c.name, c.contact_name, c.contact_phone, c.contact_email, c.drive_folder_id, c.drive_folder_ids, c.cor, coalesce(u.name, u.email) as gerente
       from avanteza.clients c left join avanteza.admins u on u.id = c.manager_id where c.id = $1 and c.active`,
    [id],
  );
  if (!cli) notFound();
  const [contas, canais] = await Promise.all([
    rawQuery<{ marketplace: string; nickname: string | null; status: string }>("select marketplace, nickname, status from avanteza.marketplace_accounts where client_id = $1 order by marketplace", [id]),
    rawQuery<{ provider: string; status: string; info: { ig_username?: string; account_name?: string } | null }>("select provider, status, info from avanteza.client_channels where client_id = $1", [id]),
  ]);
  const usaAcessos = podeUsarAcessos(sess);
  let acessos: Acesso[] = []; let atividades: Atividade[] = []; let aviso: string | null = null;
  try {
    [acessos, atividades] = await Promise.all([usaAcessos ? listarAcessos(id) : Promise.resolve([]), listarQuadro({ cliente: id, diasConcluidas: 7 })]);
  } catch (e) {
    if (!faltaAtualizarBanco(e)) throw e;
    aviso = AVISO_BANCO;
  }
  const pastas = [cli.drive_folder_id, ...(cli.drive_folder_ids ?? [])].filter((x): x is string => Boolean(x));
  const abertas = atividades.filter((a) => a.status !== "concluida");
  return (
    <div className="op-tela">
      <PageHeader title={cli.name} eyebrow="Carteira" actions={<Link className="btn btn-ghost" href="/operacoes/carteira">← Carteira</Link>}>
        <p className="muted" style={{ marginTop: 6 }}>
          {[cli.contact_name && `Contato: ${cli.contact_name}`, cli.contact_phone, cli.contact_email, cli.gerente && `Responsável: ${cli.gerente}`].filter(Boolean).join(" · ") || "Sem contato cadastrado."}
        </p>
      </PageHeader>
      {!aviso && (
        <div className="op-cor-linha">
          <span className="small muted">Cor no quadro</span>
          <CorEmpresa clientId={cli.id} inicial={cli.cor} leitura={!podeTrabalharMotor(sess)} />
        </div>
      )}

      <section className="mt-sec">
        <h2>Contas conectadas</h2>
        <div className="op-contas">
          {contas.map((c, i) => <span key={i} className={`pill ${c.status === "active" ? "pill-ok" : "pill-warn"}`}>{MARKETPLACE[c.marketplace] ?? c.marketplace}{c.nickname ? ` · ${c.nickname}` : ""} · {STATUS[c.status] ?? c.status}</span>)}
          {canais.map((c, i) => <span key={`c${i}`} className={`pill ${c.status === "ativo" ? "pill-ok" : "pill-warn"}`}>Meta{c.info?.ig_username ? ` · @${c.info.ig_username}` : c.info?.account_name ? ` · ${c.info.account_name}` : ""} · {STATUS[c.status] ?? c.status}</span>)}
          {pastas.map((p, i) => <a key={`d${i}`} className="btn btn-sm" href={`https://drive.google.com/drive/folders/${encodeURIComponent(p)}`} target="_blank" rel="noreferrer noopener">Pasta no Drive{pastas.length > 1 ? ` ${i + 1}` : ""} ↗</a>)}
          {!contas.length && !canais.length && !pastas.length && <span className="small muted">Nenhuma conta conectada à Central. Cadastre os acessos abaixo.</span>}
        </div>
      </section>

      <section className="mt-sec">
        <h2>Acessos</h2>
        <p className="small muted" style={{ margin: 0 }}>Login e senha de cada marketplace ou conta do cliente. A senha fica guardada cifrada e cada vez que alguém a vê fica registrado.</p>
        {aviso ? <div className="notice" role="status" style={{ marginTop: 10 }}>{aviso}</div>
          : usaAcessos ? <Acessos inicial={acessos} clientId={id} podeEditar categoriaPadrao="mercadolivre" textoVazio="Nenhum acesso cadastrado para este cliente ainda." />
          : <div className="empty" style={{ marginTop: 10 }}>Seu perfil não vê os acessos.</div>}
      </section>

      <section className="mt-sec">
        <h2>Atividades abertas <Link className="btn btn-sm btn-ghost" href={`/operacoes/quadro?resp=todos&cli=${id}`}>Ver no quadro</Link></h2>
        {abertas.length === 0 ? <div className="empty">Nada aberto para este cliente.</div> : (
          <ul className="op-lista">
            {abertas.slice(0, 20).map((a) => (
              <li key={a.id}><span className="pill pill-outline">{COLUNA[a.status]}</span> <span style={{ flex: 1 }}>{a.title}</span> <span className="small muted">{a.assignee_name ?? "sem responsável"}{a.due_date ? ` · ${a.due_date.slice(8, 10)}/${a.due_date.slice(5, 7)}` : ""}</span></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
