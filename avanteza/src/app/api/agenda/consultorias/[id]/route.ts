// Agenda: consultoria (ou ligação) que a IA marcou. PATCH { nome, data, hora, duracao } · DELETE. Só quem usa o Comercial.
import { ErroVendedor, mudarConsultoria } from "@/lib/agenda/integrada";
import { OFFSET, validarReuniao } from "@/lib/agenda/google-base";
import { json, msg, sessaoDeTrabalho } from "@/lib/operacoes/api";
import { canUseApp } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // a conversa pode estar ocupada com uma resposta da IA

type Ctx = { params: Promise<{ id: string }> };

async function fazer(req: Request, { params }: Ctx, mudanca: () => Promise<Parameters<typeof mudarConsultoria>[2] | { erro: string }>) {
  const s = await sessaoDeTrabalho(req, { escrita: true });
  if ("erro" in s) return s.erro;
  if (!canUseApp(s.sess, "vendas")) return json({ error: "sem acesso ao Comercial" }, 403);
  const { id } = await params;
  if (!/^[\w-]{1,60}$/.test(id)) return json({ error: "Consultoria inválida." }, 400);
  const m = await mudanca();
  if (typeof m === "object" && "erro" in m) return json({ error: m.erro }, 400);
  try { return json({ ok: true, ...(await mudarConsultoria(s.sess.email, id, m)) }); }
  catch (e) { return json({ error: msg(e) }, e instanceof ErroVendedor ? e.status : 500); }
}

export const PATCH = (req: Request, ctx: Ctx) => fazer(req, ctx, async () => {
  const d = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const v = validarReuniao({ titulo: d.nome, data: d.data, hora: d.hora, duracao: d.duracao });
  if (!v.ok) return { erro: /nome/.test(v.erro) ? "Escreva o nome do cliente." : v.erro };
  return { nome: v.dados.titulo.slice(0, 120), inicio: new Date(`${v.dados.data}T${v.dados.hora}:00${OFFSET}`).toISOString(), duracao: v.dados.duracao };
});

export const DELETE = (req: Request, ctx: Ctx) => fazer(req, ctx, async () => "excluir");
