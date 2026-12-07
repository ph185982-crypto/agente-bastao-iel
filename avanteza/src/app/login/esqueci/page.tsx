import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Esqueci minha senha · Avanteza" };

/** Recuperação de senha: a Central não envia e-mail de troca. Quem gera uma senha nova é um administrador,
 *  em Ajustes → Usuários e acessos (equipe) ou na ficha do cliente → Portal do cliente (clientes). */
export default function Esqueci() {
  return (
    <div className="login-wrap">
      <div className="login-box">
        <Logo sub size={36} />
        <div className="card stack" style={{ marginTop: 26 }}>
          <h1 style={{ fontSize: 20 }}>Esqueci minha senha</h1>
          <p>Peça uma senha nova a quem administra a Avanteza. O administrador define a senha nova e repassa a você.</p>
          <ul className="small muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Equipe: o administrador gera em Ajustes → Usuários e acessos.</li>
            <li>Clientes: a equipe Avanteza gera na ficha da empresa, em Portal do cliente.</li>
          </ul>
          <p className="small muted">Clientes podem trocar a senha depois de entrar, em Conta.</p>
          <Link href="/login" className="btn">Voltar para o login</Link>
        </div>
      </div>
    </div>
  );
}
