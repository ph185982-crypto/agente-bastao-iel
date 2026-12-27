// Senha da equipe: o administrador gera uma senha TEMPORÁRIA (mostrada uma vez, só na tela dele; nunca em log,
// auditoria, URL ou e-mail) e a pessoa é obrigada a criar a própria no próximo acesso (/minha-senha).
// Usuários de cliente seguem pelo fluxo do Portal do cliente (fora daqui).
import bcrypt from "bcryptjs";
import { adminDb } from "./db";
import { generatePassword } from "./mapa/admin";

export const TAMANHO_TEMPORARIA = 14;
export const MINIMO_SENHA = 10;
/** Senha provisória escolhida pelo administrador: pode ser mais simples porque só abre a tela de criar a própria. */
export const MINIMO_PROVISORIA = 8;

/** Banco ainda sem a coluna (prévia da Vercel usa o banco de produção sem a migração): segue sem o recurso. */
const semColuna = (e: { message?: string } | null | undefined) => Boolean(e?.message && /trocar_senha/.test(e.message));

export async function precisaTrocarSenha(email: string): Promise<boolean> {
  const { data, error } = await adminDb().from("admins").select("trocar_senha").eq("email", email.toLowerCase()).maybeSingle();
  if (error) return false;
  return data?.trocar_senha === true;
}

/** Gera e grava a senha temporária de um usuário da equipe. Devolve a senha para mostrar UMA vez a quem pediu. */
export async function gerarSenhaTemporaria(actor: string, email: string, escolhida = ""): Promise<{ senha: string } | { erro: string }> {
  const alvo = email.trim().toLowerCase();
  if (alvo === actor.toLowerCase()) return { erro: "Para a sua própria senha, use “Trocar minha senha”." };
  if (escolhida && (escolhida.length < MINIMO_PROVISORIA || escolhida.length > 72)) return { erro: `A senha provisória precisa ter pelo menos ${MINIMO_PROVISORIA} caracteres.` };
  const db = adminDb();
  const { data: u } = await db.from("admins").select("email, role, active").eq("email", alvo).maybeSingle();
  if (!u) return { erro: "Usuário não encontrado." };
  if (u.role === "client") return { erro: "Usuário de cliente: gere a senha na ficha da empresa, em Portal do cliente." };
  if (u.active === false) return { erro: "Usuário desativado: ative antes de gerar a senha." };
  const senha = escolhida || generatePassword(TAMANHO_TEMPORARIA);
  const hash = await bcrypt.hash(senha, 12);
  const { error } = await db.from("admins").update({ password_hash: hash, trocar_senha: true }).eq("email", alvo);
  if (error) return { erro: semColuna(error) ? "O banco ainda não foi atualizado para este recurso." : error.message };
  await db.from("audit_log").insert({ event: "senha_temporaria_gerada", actor, details: { email: alvo, escolhida: Boolean(escolhida) } });
  return { senha };
}

/** A própria pessoa troca a senha. Com a senha temporária ativa, não pede a atual (acabou de entrar com ela). */
export async function trocarMinhaSenha(email: string, d: { atual?: string; nova: string; confirma: string }): Promise<{ ok: true } | { erro: string }> {
  const quem = email.toLowerCase();
  if (d.nova.length < MINIMO_SENHA) return { erro: `A senha precisa ter pelo menos ${MINIMO_SENHA} caracteres.` };
  if (d.nova !== d.confirma) return { erro: "A confirmação não confere com a nova senha." };
  const db = adminDb();
  const { data: u } = await db.from("admins").select("password_hash, active, role").eq("email", quem).maybeSingle();
  if (!u || u.active === false || u.role === "client") return { erro: "Usuário não encontrado." };
  const temporaria = await precisaTrocarSenha(quem);
  if (!temporaria) {
    if (!d.atual || !(await bcrypt.compare(d.atual, u.password_hash ?? ""))) return { erro: "Senha atual incorreta." };
  }
  if (u.password_hash && (await bcrypt.compare(d.nova, u.password_hash))) return { erro: "Escolha uma senha diferente da atual." };
  const hash = await bcrypt.hash(d.nova, 12);
  let { error } = await db.from("admins").update({ password_hash: hash, trocar_senha: false }).eq("email", quem);
  if (semColuna(error)) ({ error } = await db.from("admins").update({ password_hash: hash }).eq("email", quem));
  if (error) return { erro: error.message };
  await db.from("audit_log").insert({ event: "password_changed", actor: quem, details: { apos_temporaria: temporaria } });
  return { ok: true };
}
