// Usuários e permissões por aplicativo (só administradores).
import { requireOwner } from "@/lib/auth";
import { adminDb } from "@/lib/db";
import { apps, APP_IDS } from "@/lib/apps";
import { saveUser } from "@/app/actions";
import { Submit } from "@/components/Submit";
import { Flash } from "@/components/Flash";
import { EquipeShell } from "@/components/shell/EquipeShell";
import { PageHeader } from "@/components/shell/GlassCard";
import { requireUser } from "@/lib/auth";
import { SenhaTemporaria } from "./SenhaTemporaria";
import { TrocarFoto } from "@/components/TrocarFoto";
import { versoesImagens } from "@/lib/imagens";

export const dynamic = "force-dynamic";
const ROLE: Record<string, string> = { admin: "Administrador (tudo)", member: "Membro (apps marcados)", reviewer: "Revisor (só leitura: Marketplaces, Dashboards e Financeiro da empresa)", operador: "Operador (só Operações)" };

function UserForm({ u, eu, foto }: { foto?: string | null; u?: { id: string; email: string; name: string | null; role: string; apps: string[]; active: boolean; trocar_senha?: boolean }; eu?: string }) {
  const names = Object.fromEntries(apps().map((a) => [a.id, a.name]));
  return (
    <div className="card stack" style={{ marginTop: 0 }}>
    <form action={saveUser} className="stack">
      {u ? <input type="hidden" name="email" value={u.email} /> : <div className="field"><label>E-mail</label><input name="email" type="email" required /></div>}
      {u && <div className="sb-eu" style={{ padding: 0, gap: 14 }}><TrocarFoto tipo="usuario" id={u.id} nome={u.name ?? u.email} v={foto ?? null} tamanho={64} rotulo={`Trocar a foto de ${u.name ?? u.email}`} /><strong>{u.email}</strong> {!u.active && <span className="pill pill-danger">desativado</span>}</div>}
      <div className="field"><label>Nome</label><input name="name" defaultValue={u?.name ?? ""} /></div>
      <div className="field"><label>Papel</label>
        <select name="role" defaultValue={u?.role ?? "member"}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div><label>Aplicativos liberados (para membros)</label>
        <div className="btn-row">{APP_IDS.map((id) => <label key={id} className="check small"><input type="checkbox" name={`app_${id}`} defaultChecked={u?.apps?.includes(id)} /> {names[id]}</label>)}</div>
      </div>
      {!u && <div className="field"><label>Senha inicial (mín. 10 caracteres)</label><input name="password" type="password" autoComplete="new-password" minLength={10} /></div>}
      <label className="check"><input type="checkbox" name="active" defaultChecked={u ? u.active : true} /> Ativo</label>
      <Submit className="btn btn-sm">{u ? "Salvar" : "Criar usuário"}</Submit>
    </form>
    {u && u.active && u.email !== eu && <SenhaTemporaria email={u.email} pendente={u.trocar_senha === true} />}
    </div>
  );
}

export default async function Usuarios({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireOwner();
  const sess = await requireUser();
  let { data: users, error } = await adminDb().from("admins").select("id, email, name, role, apps, active, trocar_senha").neq("role", "client").order("email");
  if (error) ({ data: users } = await adminDb().from("admins").select("id, email, name, role, apps, active").neq("role", "client").order("email")); // banco sem a coluna nova
  const fotos = await versoesImagens("usuario");
  const ativos = (users ?? []).filter((u: any) => u.active), fora = (users ?? []).filter((u: any) => !u.active);
  return (
    <EquipeShell sess={sess}>
      <Flash sp={sp} />
      <PageHeader title="Usuários e acessos">
        <p className="muted small" style={{ marginTop: 6 }}>Mudanças valem no próximo login do usuário.</p>
      </PageHeader>
      <h2>Equipe</h2>
      <div className="grid two">{ativos.map((u: any) => <UserForm key={u.email} u={u} eu={sess.email} foto={fotos[u.id]} />)}</div>
      <details style={{ marginTop: 20 }}><summary className="btn btn-sm">Novo usuário</summary><div style={{ marginTop: 12 }}><UserForm /></div></details>
      {fora.length > 0 && <details style={{ marginTop: 12 }}><summary className="btn btn-sm btn-ghost">Desativados ({fora.length})</summary><div className="grid two" style={{ marginTop: 12 }}>{fora.map((u: any) => <UserForm key={u.email} u={u} eu={sess.email} foto={fotos[u.id]} />)}</div></details>}
    </EquipeShell>
  );
}
