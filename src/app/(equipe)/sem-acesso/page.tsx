// Destino de quem abre, pelo endereço direto, uma tela fora do seu perfil (ex.: Operador em /financeiro).
// O bloqueio acontece no middleware; esta página só explica e oferece o caminho de volta.
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { destinoPadrao } from "@/lib/dashboards/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sem acesso" };

export default async function SemAcesso() {
  const sess = await requireUser();
  return (
    <div className="card stack" style={{ maxWidth: 520 }}>
      <h1>Sem acesso</h1>
      <p>Seu perfil não tem acesso a esta área. Se precisar dela, peça a um administrador.</p>
      <div><Link className="btn" href={destinoPadrao(sess.role)}>Voltar ao início</Link></div>
    </div>
  );
}
