// Cofre de acessos de Operações (07/12): logins das contas dos clientes (marketplaces, Instagram, Meta, e-mail…) e das
// ferramentas da equipe (Google Drive, ChatGPT…). A senha fica cifrada no banco (AES-256-GCM, ENCRYPTION_KEY) e NUNCA vai
// para a tela junto com a lista: a pessoa clica em "Copiar senha" ou "Mostrar" e só aí ela é decifrada, com registro
// na auditoria (quem, qual acesso, quando; nunca o valor). Quem vê e mexe: administrador, membro e operador.
import { rawQuery } from "../db/client";
import { decrypt, encrypt } from "../crypto";
import { canAccess, type Session } from "../session";
import { isUuid } from "./quadro-base";

export * from "./acessos-base";
import { validarAcesso, type Acesso, type DadosAcesso } from "./acessos-base";

export function podeUsarAcessos(sess: Session | null): boolean {
  return canAccess(sess) && (sess!.role === "admin" || sess!.role === "member" || sess!.role === "operador");
}

async function audit(actor: string, event: string, clientId: string | null, details: Record<string, unknown> = {}) {
  await rawQuery("insert into avanteza.audit_log (event, actor, client_id, details) values ($1,$2,$3,$4)", [event, actor, clientId, JSON.stringify(details)]);
}

const COLS = "id, client_id, categoria, nome, url, login, notas, (senha_enc is not null) as tem_senha, atualizado_em";

/** Acessos de uma empresa, ou as ferramentas da equipe (clientId null). Nunca devolve a senha. */
export async function listarAcessos(clientId: string | null): Promise<Acesso[]> {
  if (clientId !== null && !isUuid(clientId)) return [];
  return clientId
    ? rawQuery<Acesso>(`select ${COLS} from avanteza.acessos where client_id = $1 order by posicao, categoria, nome`, [clientId])
    : rawQuery<Acesso>(`select ${COLS} from avanteza.acessos where client_id is null order by posicao, categoria, nome`);
}

/** Quantos acessos cada empresa tem (para o cartão da Carteira). */
export async function contarAcessos(): Promise<Map<string, number>> {
  const r = await rawQuery<{ client_id: string; n: number }>("select client_id, count(*)::int as n from avanteza.acessos where client_id is not null group by client_id");
  return new Map(r.map((x) => [x.client_id, x.n]));
}

export async function salvarAcesso(actor: string, id: string | null, d: DadosAcesso): Promise<string> {
  const v = validarAcesso(d);
  if (!v.ok) throw new Error(v.erro);
  const x = v.dados;
  if (x.client_id && !(await rawQuery("select 1 from avanteza.clients where id = $1", [x.client_id])).length) throw new Error("Empresa não encontrada.");
  const senhaEnc = x.senha == null ? undefined : x.senha === "" ? null : encrypt(x.senha);
  if (id) {
    if (!isUuid(id)) throw new Error("Acesso não encontrado.");
    const r = await rawQuery<{ id: string }>(
      `update avanteza.acessos set categoria = $2, nome = $3, url = $4, login = $5, notas = $6, senha_enc = case when $7::boolean then $8 else senha_enc end, atualizado_em = now()
        where id = $1 and client_id is not distinct from $9 returning id`,
      [id, x.categoria, x.nome, x.url, x.login, x.notas, senhaEnc !== undefined, senhaEnc ?? null, x.client_id],
    );
    if (!r.length) throw new Error("Acesso não encontrado.");
    await audit(actor, "acesso_editado", x.client_id ?? null, { id, nome: x.nome, senha_trocada: senhaEnc !== undefined });
    return id;
  }
  const r = await rawQuery<{ id: string }>(
    `insert into avanteza.acessos (client_id, categoria, nome, url, login, senha_enc, notas, criado_por) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [x.client_id, x.categoria, x.nome, x.url, x.login, senhaEnc ?? null, x.notas, actor],
  );
  await audit(actor, "acesso_criado", x.client_id ?? null, { id: r[0].id, nome: x.nome });
  return r[0].id;
}

export async function removerAcesso(actor: string, id: string): Promise<void> {
  if (!isUuid(id)) throw new Error("Acesso não encontrado.");
  const r = await rawQuery<{ client_id: string | null; nome: string }>("delete from avanteza.acessos where id = $1 returning client_id, nome", [id]);
  if (!r.length) throw new Error("Acesso não encontrado.");
  await audit(actor, "acesso_removido", r[0].client_id, { id, nome: r[0].nome });
}

/** Decifra a senha de UM acesso para copiar ou mostrar. Registra na auditoria quem pediu (sem o valor). */
export async function revelarSenha(actor: string, id: string): Promise<string | null> {
  if (!isUuid(id)) throw new Error("Acesso não encontrado.");
  const r = await rawQuery<{ client_id: string | null; nome: string; senha_enc: string | null }>("select client_id, nome, senha_enc from avanteza.acessos where id = $1", [id]);
  if (!r.length) throw new Error("Acesso não encontrado.");
  await audit(actor, "acesso_senha_vista", r[0].client_id, { id, nome: r[0].nome });
  return r[0].senha_enc ? decrypt(r[0].senha_enc) : null;
}

/** Todos os acessos (aba Operações → Acessos): ferramentas da equipe e de cada empresa. Nunca devolve a senha. */
export async function listarTodosAcessos(): Promise<Acesso[]> {
  return rawQuery<Acesso>(`select ${COLS} from avanteza.acessos order by client_id nulls first, posicao, categoria, nome`);
}

/** Empresas ativas para agrupar e escolher no "Importar lista". */
export async function empresasDoCofre(): Promise<{ id: string; nome: string }[]> {
  return rawQuery<{ id: string; nome: string }>("select id, name as nome from avanteza.clients where active order by name");
}

export const LIMITE_IMPORTACAO = 100;

/** Importa vários acessos de uma vez (lista colada e revisada na tela). Cada um passa pelo `salvarAcesso` (validação,
 *  senha cifrada, auditoria). Pula o que já existe (mesma empresa, mesmo nome e mesmo login) para colar de novo sem duplicar. */
export async function importarAcessos(actor: string, itens: DadosAcesso[]): Promise<{ criados: number; repetidos: number; erros: { indice: number; erro: string }[] }> {
  if (!Array.isArray(itens) || !itens.length) throw new Error("Nada para importar.");
  if (itens.length > LIMITE_IMPORTACAO) throw new Error(`No máximo ${LIMITE_IMPORTACAO} acessos por vez.`);
  let criados = 0; let repetidos = 0;
  const erros: { indice: number; erro: string }[] = [];
  for (let i = 0; i < itens.length; i++) {
    const v = validarAcesso(itens[i] ?? ({} as DadosAcesso));
    if (!v.ok) { erros.push({ indice: i, erro: v.erro }); continue; }
    const x = v.dados;
    const ja = await rawQuery("select 1 from avanteza.acessos where client_id is not distinct from $1 and lower(nome) = lower($2) and coalesce(lower(login), '') = coalesce(lower($3), '')", [x.client_id ?? null, x.nome, x.login ?? null]);
    if (ja.length) { repetidos++; continue; }
    try { await salvarAcesso(actor, null, x); criados++; } catch (e) { erros.push({ indice: i, erro: e instanceof Error ? e.message : "Não foi possível." }); }
  }
  return { criados, repetidos, erros };
}
