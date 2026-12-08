// Cofre de acessos: categorias, tipos e validação (sem banco), usados pela tela (navegador) e pelo servidor.
import { isUuid } from "./quadro-base";

export const CATEGORIAS: { id: string; rotulo: string }[] = [
  { id: "mercadolivre", rotulo: "Mercado Livre" },
  { id: "shopee", rotulo: "Shopee" },
  { id: "tiktok", rotulo: "TikTok Shop" },
  { id: "amazon", rotulo: "Amazon" },
  { id: "magalu", rotulo: "Magalu" },
  { id: "instagram", rotulo: "Instagram" },
  { id: "meta", rotulo: "Meta / Facebook" },
  { id: "google", rotulo: "Google" },
  { id: "email", rotulo: "E-mail" },
  { id: "site", rotulo: "Site / loja" },
  { id: "ia", rotulo: "IA (ChatGPT, Claude…)" },
  { id: "drive", rotulo: "Google Drive" },
  { id: "outro", rotulo: "Outro" },
];
export const rotuloCategoria = (id: string) => CATEGORIAS.find((c) => c.id === id)?.rotulo ?? "Outro";

/** O acesso como a tela recebe: sem a senha, só se ela existe. */
export interface Acesso {
  id: string; client_id: string | null; categoria: string; nome: string; url: string | null; login: string | null; notas: string | null;
  tem_senha: boolean; atualizado_em: string;
}
export interface DadosAcesso { client_id?: string | null; categoria?: string; nome: string; url?: string | null; login?: string | null; senha?: string | null; notas?: string | null }

/** Pura: confere e limpa. `senha` undefined = não mexe; "" = apaga. */
export function validarAcesso(d: DadosAcesso): { ok: true; dados: DadosAcesso } | { ok: false; erro: string } {
  const nome = String(d.nome ?? "").trim();
  if (!nome) return { ok: false, erro: "Dê um nome (ex.: Mercado Livre da loja)." };
  if (d.client_id && !isUuid(d.client_id)) return { ok: false, erro: "Empresa inválida." };
  let url = String(d.url ?? "").trim() || null;
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (url && (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 1000)) return { ok: false, erro: "Link inválido." };
  const categoria = CATEGORIAS.some((c) => c.id === d.categoria) ? d.categoria! : "outro";
  return {
    ok: true,
    dados: {
      client_id: d.client_id || null, categoria, nome: nome.slice(0, 120), url, login: String(d.login ?? "").trim().slice(0, 200) || null,
      senha: d.senha === undefined || d.senha === null ? undefined : String(d.senha).slice(0, 500), notas: String(d.notas ?? "").trim().slice(0, 1000) || null,
    },
  };
}

