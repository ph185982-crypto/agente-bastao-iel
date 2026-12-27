// E-mail: respostas de erro das rotas /api/email/*. A pessoa vê a mensagem simples; o resto não sai nem no log.
import { json } from "@/lib/operacoes/api";
import { AVISO_BANCO, faltaAtualizarBanco } from "@/lib/operacoes/banco";
import { ErroEmail, type TipoErro } from "./conexao";

const STATUS: Record<TipoErro, number> = { desconectado: 409, sem_permissao: 409, api_desligada: 503, bloqueado: 403, limite: 429, nao_achou: 404, invalido: 400, google: 502, envio_incerto: 502 };

export function respostaDeErro(e: unknown): Response {
  if (e instanceof ErroEmail) return json({ error: e.message, tipo: e.tipo }, STATUS[e.tipo]);
  if (faltaAtualizarBanco(e)) return json({ error: AVISO_BANCO }, 503);
  console.error("[email] falha:", e instanceof Error ? e.name : "erro");
  return json({ error: "Não foi possível. Tente de novo." }, 500);
}
