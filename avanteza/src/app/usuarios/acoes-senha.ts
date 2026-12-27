"use server";
// Senha temporária de um usuário da equipe (só administrador). A senha volta só para a tela de quem gerou.
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { gerarSenhaTemporaria } from "@/lib/senha-equipe";

export type EstadoTemporaria = { senha?: string; erro?: string } | null;

export async function gerarSenhaTemporariaAcao(_p: EstadoTemporaria, fd: FormData): Promise<EstadoTemporaria> {
  const actor = await requireOwner();
  const r = await gerarSenhaTemporaria(actor, String(fd.get("email") ?? ""), String(fd.get("escolhida") ?? "").trim());
  revalidatePath("/usuarios");
  return r;
}
