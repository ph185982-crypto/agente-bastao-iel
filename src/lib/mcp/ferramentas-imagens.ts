// Fotos da equipe, logos (clientes e ferramentas) e a apresentação da Reunião comercial pelo conector do Claude: links de 30 min
// para enviar os bytes direto à Central, sem passar o arquivo pelo texto da conversa. Só administrador.
import { appUrl } from "@/lib/env";
import { rawQuery } from "@/lib/db/client";
import { LIMITE_IMAGEM, versoesImagens } from "@/lib/imagens";
import { assinarLinkImportacao, PROPOSITO_APRESENTACAO, PROPOSITO_IMAGEM, VALIDADE_LINK_S } from "@/lib/metodo/link";
import { def, ehAdmin, exigir, type Ator, type Ferramenta } from "./ferramentas";

export async function linkDeImagens(ator: Ator) {
  exigir(ehAdmin(ator));
  const { token, expiraEm } = assinarLinkImportacao(ator.email, undefined, undefined, PROPOSITO_IMAGEM);
  const url = `${appUrl()}/api/imagens/link`;
  const [pessoas, clientes, ferramentas, vu, vc, vf] = await Promise.all([
    rawQuery<{ id: string; nome: string }>("select id, coalesce(name, email) as nome from avanteza.admins where role <> 'client' and active order by 2"),
    rawQuery<{ id: string; nome: string }>("select id, name as nome from avanteza.clients where active order by name"),
    rawQuery<{ id: string; nome: string }>("select id, nome from avanteza.acessos where client_id is null order by nome"),
    versoesImagens("usuario"), versoesImagens("cliente"), versoesImagens("ferramenta"),
  ]);
  const com = (xs: { id: string; nome: string }[], v: Record<string, string>) => xs.map((x) => ({ ...x, tem_imagem: Boolean(v[x.id]) }));
  return {
    url, autorizacao: `Bearer ${token}`, expira_em: expiraEm.toISOString(), validade_min: VALIDADE_LINK_S / 60, limite_kb: LIMITE_IMAGEM / 1000,
    exemplo: `curl -sS -X POST "${url}?tipo=cliente&ref=<id>" -H "Authorization: Bearer ${token}" -H "content-type: application/octet-stream" --data-binary @logo.png`,
    usuario: com(pessoas, vu), cliente: com(clientes, vc), ferramenta: com(ferramentas, vf),
  };
}

export function linkDaApresentacao(ator: Ator) {
  exigir(ehAdmin(ator));
  const { token, expiraEm } = assinarLinkImportacao(ator.email, undefined, undefined, PROPOSITO_APRESENTACAO);
  return {
    url: `${appUrl()}/api/apresentacao/link`, autorizacao: `Bearer ${token}`, expira_em: expiraEm.toISOString(), validade_min: VALIDADE_LINK_S / 60,
    como: "Separe as fotos, vídeos e fontes embutidos em base64 (src/lib/apresentacao/dividir.ts, enviarApresentacao): cada arquivo com ?parte=arquivo&mime=<tipo> e, por último, a página com ?parte=pagina&nome=<nome>.",
    tela: `${appUrl()}/comercial?aba=reuniao`,
  };
}

export const FERRAMENTAS_IMAGENS: Ferramenta[] = [
  def({
    nome: "imagens_link_envio",
    titulo: "Fotos e logos: link para enviar",
    descricao:
      "Gera um link temporário (30 min) para enviar a foto de alguém da equipe ou a logo de um cliente ou ferramenta (PNG, JPG ou WebP até 600 KB, de preferência quadrada). " +
      "Devolve também os ids de quem pode receber imagem e se já tem uma. Envie com POST, corpo = os bytes do arquivo. Não mostre o link a outras pessoas.",
    entrada: {},
    escrita: true,
    executar: linkDeImagens,
  }),
  def({
    nome: "apresentacao_link_envio",
    titulo: "Reunião comercial: link para trocar a apresentação",
    descricao: "Gera um link temporário (30 min) para trocar a apresentação em HTML mostrada em Comercial → Reunião comercial. A nova só entra no lugar da atual quando todas as partes chegaram. Não mostre o link a outras pessoas.",
    entrada: {},
    escrita: true,
    executar: async (ator) => linkDaApresentacao(ator),
  }),
];
