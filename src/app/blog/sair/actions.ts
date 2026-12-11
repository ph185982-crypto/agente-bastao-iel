"use server";
// Sair da lista de e-mails. Só acontece no envio do formulário (POST), nunca ao abrir o link: leitores de e-mail e
// antivírus abrem os links sozinhos e não podem descadastrar ninguém sem querer. O token do link é a prova.
import { redirect } from "next/navigation";
import { sair } from "@/lib/emails/inscritos";

export async function sairDaLista(fd: FormData): Promise<void> {
  const ok = await sair(String(fd.get("t") ?? "")).catch(() => false);
  redirect(`/blog/sair?feito=${ok ? "1" : "0"}`);
}
