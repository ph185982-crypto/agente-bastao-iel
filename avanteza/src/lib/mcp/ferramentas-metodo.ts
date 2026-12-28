// Ferramentas da METODOLOGIA (Método) (trilha de treinamento) no conector do Claude. Só administrador (o conector inteiro já é).
// Importar usa a MESMA validação e a mesma transação da tela (src/lib/metodo/aulas.ts): a aula aparece na hora para toda a equipe;
// reimportar o mesmo número atualiza o conteúdo, sobe a versão e mantém progresso, check-ins e provas.
// Arquivos grandes (imagens em base64) não cabem no texto de uma chamada: metodo_link_importacao gera um link de 30 min
// para enviar o arquivo direto à Central. Gabarito, respostas e notas restritas nunca saem por aqui.
import { z } from "zod";
import { appUrl } from "@/lib/env";
import { listarAulas, importarAula, simularImportacao } from "@/lib/metodo/aulas";
import { assinarLinkImportacao, VALIDADE_LINK_S } from "@/lib/metodo/link";
import { LIMITE_BYTES } from "@/lib/metodo/rotas";
import { linkDaApresentacao, linkDeImagens } from "./ferramentas-imagens";
import { ErroFerramenta, def, ehAdmin, exigir, type Ferramenta } from "./ferramentas";

function lerJson(conteudo: string): unknown {
  try { return JSON.parse(conteudo); } catch { throw new ErroFerramenta("O conteúdo não é um JSON válido (mande o arquivo da aula inteiro, sem cortes)."); }
}

export const FERRAMENTAS_METODO: Ferramenta[] = [
  def({
    nome: "metodo_aulas",
    titulo: "Metodologia: aulas importadas",
    descricao: "Lista as aulas da Metodologia (trilha de integração em Operações): número, título, plataforma, slides, cartões e versão. Sem gabarito nem conteúdo.",
    entrada: {},
    escrita: false,
    async executar(ator) {
      exigir(ehAdmin(ator));
      const aulas = await listarAulas(ator.sessao);
      // `publicada` não esconde mais nada: fora da resposta, para ninguém concluir que a equipe não vê a aula.
      return { total: aulas.length, aulas: aulas.map(({ publicada: _p, publicada_em: _e, ...x }) => x), tela: `${appUrl()}/operacoes/metodo` };
    },
  }),
  def({
    nome: "metodo_link_importacao",
    titulo: "Metodologia: link para importar aulas",
    descricao:
      "Gera um link temporário (30 min) para importar os arquivos JSON das aulas da Metodologia direto na Central, sem passar o conteúdo pela conversa (use para arquivos com imagens, que são grandes). " +
      "Envie cada arquivo com POST, corpo = o JSON do arquivo, e o cabeçalho de autorização devolvido; acrescente ?simular=1 para só validar. " +
      "A aula aparece na hora para toda a equipe. Mesmo número = atualiza a aula existente. Devolve também como guardar uma reunião gravada e os links para enviar fotos e logos e para trocar a apresentação comercial. Não mostre os links a outras pessoas.",
    entrada: {},
    escrita: true,
    async executar(ator) {
      exigir(ehAdmin(ator));
      const { token, expiraEm } = assinarLinkImportacao(ator.email);
      const url = `${appUrl()}/api/metodo/importar-link`;
      return {
        url,
        autorizacao: `Bearer ${token}`,
        expira_em: expiraEm.toISOString(),
        validade_min: VALIDADE_LINK_S / 60,
        limite_mb_por_arquivo: Math.floor(LIMITE_BYTES / 100_000) / 10,
        exemplo: `curl -sS -X POST "${url}" -H "Authorization: Bearer ${token}" -H "content-type: application/json" --data-binary @aula-1.json`,
        resposta: "{ ok: true, aula: { numero, titulo, versao_conteudo, nova, publicada } } ou { error } / { ok: false, erros: [...] } (422 na simulação).",
        depois: `${appUrl()}/operacoes/metodo — conferir as aulas na trilha.`,
        // Conversa aberta antes de uma ferramenta nova não a enxerga: os outros links de envio (cada um com a própria chave) vêm junto.
        outros_envios: {
          reuniao_gravada: `POST ${url}?gravacao=1 com a mesma autorização e { titulo, dia: "AAAA-MM-DD", video: "link do Google Drive", anotacoes: "link do Google Docs" } (basta um dos links; com id, altera). Aparece em Metodologia → Reuniões gravadas.`,
          imagens: await linkDeImagens(ator).catch(() => null), apresentacao: linkDaApresentacao(ator) },
      };
    },
  }),
  def({
    nome: "metodo_importar_aula",
    titulo: "Metodologia: importar uma aula (texto)",
    descricao:
      "Importa UMA aula da Metodologia mandando o conteúdo do arquivo JSON aqui mesmo. Só para arquivos pequenos; arquivos com imagens (centenas de KB ou mais) vão pelo metodo_link_importacao. " +
      "simular=true só valida e mostra o resumo (nova ou atualiza). A aula aparece na hora para toda a equipe.",
    entrada: {
      conteudo: z.string().min(2).max(LIMITE_BYTES).describe("O conteúdo inteiro do arquivo da aula (JSON)."),
      simular: z.boolean().optional().describe("true = só valida, não grava."),
    },
    escrita: true,
    async executar(ator, a) {
      exigir(ehAdmin(ator));
      const aula = lerJson(a.conteudo);
      if (a.simular) {
        const r = await simularImportacao(aula);
        if (!r.ok) return { ok: false, erros: r.erros };
        return { ok: true, simulacao: true, resumo: r.resumo };
      }
      const v = await simularImportacao(aula);
      if (!v.ok) return { ok: false, erros: v.erros };
      if (v.resumo.conflito) throw new ErroFerramenta(v.resumo.conflito);
      return { ok: true, aula: await importarAula(ator.email, aula), tela: `${appUrl()}/operacoes/metodo` };
    },
  }),
];
