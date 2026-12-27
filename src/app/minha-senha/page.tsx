// Minha senha: qualquer pessoa da equipe troca a própria senha. Depois de uma senha temporária (gerada pelo
// administrador em Usuários e acessos), o login traz a pessoa direto para cá.
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { precisaTrocarSenha } from "@/lib/senha-equipe";
import { EquipeShell } from "@/components/shell/EquipeShell";
import { PageHeader } from "@/components/shell/GlassCard";
import { FormSenha } from "./FormSenha";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minha senha · Avanteza" };

export default async function MinhaSenha() {
  const sess = await requireUser();
  if (sess.role === "client") redirect("/mapa");
  const temporaria = await precisaTrocarSenha(sess.email);
  return (
    <EquipeShell sess={sess}>
      <PageHeader title="Minha senha" />
      {temporaria && (
        <div className="notice" role="status" style={{ marginBottom: 12, maxWidth: 460 }}>
          Você entrou com uma senha temporária. Crie a sua senha para continuar usando a Central.
        </div>
      )}
      <FormSenha temporaria={temporaria} />
    </EquipeShell>
  );
}
