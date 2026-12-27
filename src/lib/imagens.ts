// Fotos da equipe, logos dos clientes e das ferramentas: ficam no banco (o repositório é público). Só PNG, JPG ou WebP,
// conferidos pelos bytes (nunca pelo nome do arquivo), até 600 KB. SVG não entra (pode carregar script).
import { rawQuery } from "./db/client";
import { isUuid } from "./operacoes/quadro-base";
import { podeTrabalharMotor } from "./motor/acesso";
import type { Session } from "./session";

export const TIPOS_IMAGEM = ["usuario", "cliente", "ferramenta"] as const;
export type TipoImagem = (typeof TIPOS_IMAGEM)[number];
export const isTipoImagem = (v: unknown): v is TipoImagem => TIPOS_IMAGEM.includes(v as TipoImagem);
export const LIMITE_IMAGEM = 600_000;

/** Tipo real da imagem pelos primeiros bytes, ou null. Pura. */
export function tipoDaImagem(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b.length < 16) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const t = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  return t(0, "RIFF") && t(8, "WEBP") ? "image/webp" : null;
}

const TABELA: Record<TipoImagem, string> = {
  usuario: "select id from avanteza.admins where id = $1 and role <> 'client'",
  cliente: "select id from avanteza.clients where id = $1",
  ferramenta: "select id from avanteza.acessos where id = $1",
};

/** Quem troca a imagem: a própria foto ou o administrador; logos, quem trabalha nas entregas. */
export function podeTrocarImagem(sess: Session, tipo: TipoImagem, ref: string, euId: string | null): boolean {
  if (tipo === "usuario") return sess.role === "admin" || (Boolean(euId) && ref === euId);
  return podeTrabalharMotor(sess);
}

export async function salvarImagem(actor: string, tipo: TipoImagem, ref: string, bytes: Uint8Array): Promise<string> {
  if (!isUuid(ref)) throw new Error("Imagem de quem? Referência inválida.");
  if (bytes.length > LIMITE_IMAGEM) throw new Error("Imagem grande demais (máximo 600 KB).");
  const mime = tipoDaImagem(bytes);
  if (!mime) throw new Error("Use uma imagem PNG, JPG ou WebP.");
  if (!(await rawQuery(TABELA[tipo], [ref])).length) throw new Error("Não encontrado.");
  const r = await rawQuery<{ v: string }>(
    `insert into avanteza.imagens (tipo, ref, mime, dados, atualizado_por) values ($1,$2,$3,$4,$5)
     on conflict (tipo, ref) do update set mime = excluded.mime, dados = excluded.dados, atualizado_por = excluded.atualizado_por, atualizado_em = now()
     returning (extract(epoch from atualizado_em) * 1000)::bigint::text as v`,
    [tipo, ref, mime, Buffer.from(bytes).toString("base64"), actor],
  );
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ('imagem_salva',$1,$2,$3)", [actor, tipo === "cliente" ? ref : null, JSON.stringify({ tipo, ref, kb: Math.round(bytes.length / 1024) })]);
  return r[0].v;
}

export async function apagarImagem(actor: string, tipo: TipoImagem, ref: string): Promise<void> {
  if (!isUuid(ref)) throw new Error("Referência inválida.");
  await rawQuery("delete from avanteza.imagens where tipo = $1 and ref = $2", [tipo, ref]);
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ('imagem_removida',$1,$2,$3)", [actor, tipo === "cliente" ? ref : null, JSON.stringify({ tipo, ref })]);
}

export async function lerImagem(tipo: TipoImagem, ref: string): Promise<{ mime: string; bytes: Buffer; versao: string } | null> {
  if (!isUuid(ref)) return null;
  const r = await rawQuery<{ mime: string; dados: string; v: string }>(
    "select mime, dados, (extract(epoch from atualizado_em) * 1000)::bigint::text as v from avanteza.imagens where tipo = $1 and ref = $2", [tipo, ref]);
  return r[0] ? { mime: r[0].mime, bytes: Buffer.from(r[0].dados, "base64"), versao: r[0].v } : null;
}

/** ref → versão das imagens que existem (a tela só pede as que existem). Banco sem a tabela: nenhuma. */
export async function versoesImagens(tipo: TipoImagem): Promise<Record<string, string>> {
  const r = await rawQuery<{ ref: string; v: string }>("select ref::text, (extract(epoch from atualizado_em) * 1000)::bigint::text as v from avanteza.imagens where tipo = $1", [tipo]).catch(() => []);
  return Object.fromEntries(r.map((x) => [x.ref, x.v]));
}

export const urlImagem = (tipo: TipoImagem, ref: string, v?: string | null) => `/api/imagens/${tipo}/${ref}${v ? `?v=${v}` : ""}`;
