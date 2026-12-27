// /operacoes: a tela "Hoje" saiu em 27/12/2026 (pedido do dono). O endereço, usado em e-mails e avisos antigos, abre o Quadro.
import { redirect } from "next/navigation";

export default function Operacoes() {
  redirect("/operacoes/quadro");
}
