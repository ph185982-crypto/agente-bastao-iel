// O banco de produção ainda sem a atualização de 07/12 (coluna attachments, tabela acessos): a tela avisa em vez de quebrar.
export function faltaAtualizarBanco(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  const m = e instanceof Error ? e.message : String(e);
  return code === "42P01" || code === "42703" || /relation "avanteza\.acessos" does not exist|column a\.attachments does not exist|column "attachments"/.test(m);
}
export const AVISO_BANCO = "A atualização do banco desta tela ainda não foi aplicada (db/apply.mjs). Peça ao administrador para aplicar.";
