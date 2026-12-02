# Motor de curiosidade (Fase 1: amostra)

Decisão do Pedro em 02/12/2026: a base de 162 mil seguidores (maioria homens de 25 a 44 anos) foi construída com Reels de curiosidade, como carros e comerciais antigos, nostalgia, engenharia e marcas. O motor volta a produzir isso, primeiro numa **amostra de 15 peças** que ele avalia antes de qualquer coisa ir para a produção.

## Por que mudou (fila de 02/12)
A fila de 02/12 teve 45 peças: 42 reposts, 1 Conta do dono e 2 peças de motor em erro. Só a Conta do dono estava boa. Os defeitos:
- legenda duplicada ("Segue o @pedro_destrava pra Segue…");
- headline escrita sem ver o post;
- "O que acontece quando…?" em 21 das 42 peças;
- filtro de tema que só lia a legenda;
- Reels de 2 a 4 minutos copiados inteiros;
- páginas de motivação fora do nicho;
- 16 de 16 roteiros descartados pelos fiscais.

## As 5 etapas (código em `backend/lib/curiosidade/`)
| Etapa | Arquivo | O que faz |
|---|---|---|
| 1. Radar | `amostra.js` (`montarFila`, `lerCandidato`), `midia.js` | Usa as páginas da Reciclagem; as de motivação ficam inativas para este motor. Antes de classificar, lê a mídia: quadros do vídeo, transcrição (Groq Whisper, grátis) e IA com visão (provedores grátis). Filtra pelo que aparece na imagem, pelo que se ouve na fala e pela legenda (`regras.filtrarConteudo`). |
| 2. Pauta conferida | `fonte.js` | Exige que o fato central esteja na Wikipédia em português (e na busca web, se houver chave), com o trecho literal conferido por `research.conferirAfirmacao`. Sem fonte, a pauta não segue. |
| 3. Roteiro e headline | `roteiro.js`, `regras.js` | Molde de 30 a 45 s com 10 aberturas por peça (5 moldes) e notas do júri. O código escolhe respeitando três regras: no máximo 20% de cada molde por dia, no máximo 1 "O que acontece quando" e nenhuma headline repetida em 30 dias. A headline precisa citar algo da mídia. O fiscal devolve o motivo e a IA reescreve até 2 vezes antes de descartar. |
| 4. Montagem | `render.js`, `acervo.js` | **Linha A:** imagens de acervo livre (Commons: domínio público, CC0 ou CC BY; senão Pexels) com o texto na tela. **Linha B:** abertura nossa, depois o trecho de 15 a 60 s, contexto numa faixa acima do vídeo (nada do original é coberto) e fechamento nosso, com crédito na legenda. Marca d'água de outra conta ou rede descarta o vídeo. |
| 5. Aprovação e aprendizado | `static/amostra.js`, `placar.js` | A aba "Amostra" mostra vídeo, headline, as outras 9 aberturas, legenda, fonte, origem e licença, e o relatório. O placar passa a pesar por nicho, por molde de abertura e por página de origem. |

## Regras com teste (`curiosidade.test.js`)
- filtro por imagem e transcrição;
- rodízio e limite dos moldes;
- headline repetida;
- duração de 15 a 60 s;
- descarte por marca d'água;
- `edicao_material` completa;
- teto de 50% da Linha B em 30 dias;
- legenda sem frase duplicada;
- fiscal com reescrita;
- amostra ponta a ponta, sem criar conteúdo na fila, sem agendar e sem mexer no piloto.

## O que ficou parado
- Repost do post inteiro e frases: `mix.repost = 0` e `mix.frase = 0` (migração v3 do piloto). O código do repost continua no repositório.
- Meta de 40 por dia: só depois da aprovação da amostra (Fase 2).
