// Fotos da equipe e logos (clientes e ferramentas) pelo conector do Claude: um link de 30 min para enviar os bytes direto à
// Central, sem passar a imagem pelo texto da conversa. Só administrador.
import { appUrl } from "@/lib/env";
import { rawQuery } from "@/lib/db/client";
import { LIMITE_IMAGEM, versoesImagens } from "@/lib/imagens";
import { assinarLinkImportacao, PROPOSITO_IMAGEM, VALIDADE_LINK_S } from "@/lib/metodo/link";
import { def, ehAdmin, exigir, type Ferramenta } from "./ferramentas";

export const FERRAMENTAS_IMAGENS: Ferramenta[] = [
  def({
    nome: "imagens_link_envio",
    titulo: "Fotos e logos: link para enviar",
    descricao:
      "Gera um link temporário (30 min) para enviar a foto de alguém da equipe ou a logo de um cliente ou ferramenta (PNG, JPG ou WebP até 600 KB, de preferência quadrada). " +
      "Devolve também os ids de quem pode receber imagem e se já tem uma. Envie com POST, corpo = os bytes do arquivo. Não mostre o link a outras pessoas.",
    entrada: {},
    escrita: true,
    async executar(ator) {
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
    },
  }),
];
