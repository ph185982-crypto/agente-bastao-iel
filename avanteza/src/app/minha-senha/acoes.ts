"use server";
// Troca da própria senha (qualquer pessoa da equipe, inclusive operador). Depois de uma senha temporária é obrigatória.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { destinoPadrao } from "@/lib/dashboards/nav";
import { destinoOperador } from "@/lib/operador";
import { trocarMinhaSenha } from "@/lib/senha-equipe";
import { SESSION_COOKIE, SESSION_TTL_S, signSession } from "@/lib/session";

export type EstadoSenha = { erro?: string } | null;

export async function trocarMinhaSenhaAcao(_p: EstadoSenha, fd: FormData): Promise<EstadoSenha> {
  const sess = await requireUser();
  if (sess.role === "client") redirect("/mapa");
  const r = await trocarMinhaSenha(sess.email, {
    atual: String(fd.get("atual") ?? "") || undefined,
    nova: String(fd.get("nova") ?? ""),
    confirma: String(fd.get("confirma") ?? ""),
  });
  if ("erro" in r) return { erro: r.erro };
  // sessão nova, sem a marca de senha provisória: libera o resto da Central
  (await cookies()).set(SESSION_COOKIE, await signSession(sess.email, undefined, undefined, sess.role, { apps: sess.apps, name: sess.name }), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_TTL_S,
  });
  const destino = sess.role === "operador" ? destinoOperador("") : destinoPadrao(sess.role);
  redirect(`${destino}?ok=${encodeURIComponent("Senha alterada.")}`);
}
