# Por trás da marca (padrão do Pedro, 04/12/2026)

Carrossel de 7 telas que conta como uma marca famosa começou. O Pedro desenhou e escreveu o modelo (Samsung); a
ferramenta repete a estrutura, a pegada do texto e o CTA dele.

## As 7 telas

| Tela | Papel | Como começa | Foto |
|---|---|---|---|
| 1 | capa | "A **Marca já foi X** antes de Y." | embaixo |
| 2 | origem | "Pois é." + quando e onde começou | embaixo |
| 3 | fundador | "Quem começou tudo foi **Nome**." | em cima |
| 4 | virada | "Mas a Marca não ficou…" | sem foto |
| 5 | marco | "**Em ANO, …**" | em cima |
| 6 | hoje | "A empresa que começou… acabou…" | embaixo |
| 7 | lição | "A história da Marca deixa uma coisa pra gente pensar:" + lição + CTA fixo | sem foto |

CTA fixo da tela 7 e da legenda: "Siga o perfil para conhecer as histórias que existem por trás das grandes marcas."

## De onde vem cada coisa

- **Marca:** `backend/lib/marcas/banco.js` (uma por vez, sem repetir em 120 dias).
- **Fatos:** o artigo da marca na Wikipédia em português. A IA só pode usar o que está no artigo.
- **Conferência em código** (`roteiro.js`): todo número e ano do roteiro tem de estar no artigo, exato; a capa e cada
  tela de fato apontam uma frase que existe literalmente no artigo (ela vira a evidência da tela). Reprovou 3 vezes, a
  marca fica 14 dias fora.
- **Fotos** (`fotos.js`): imagens do artigo (português e inglês), do artigo do fundador, da categoria da marca e da
  busca no Wikimedia Commons. Só licença livre (domínio público, CC0, CC BY, CC BY-SA); logo, mapa e gráfico ficam
  fora. A IA de texto casa foto com tela pelo nome e pela descrição do arquivo. Tela sem foto que combine fica só com
  texto. Menos de 3 fotos (ou sem foto de capa): a marca não sai.
- **Crédito:** autor e licença de cada foto vão no fim da legenda, junto com "Fonte: Wikipédia."
- **Arte:** `backend/lib/arteHistoria.js` (fundo branco, Poppins, foto arredondada, @ no rodapé), medida pelo modelo.

## Piloto

`mix.historia` (campo "Por trás da marca" nos Ajustes): quantos por dia. Padrão: 2. Cada rodada tenta uma marca.
Tudo cai em **Aprovar**; nada é publicado sem o Pedro.
