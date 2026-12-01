---
name: fabrica-40
description: Fábrica diária de 40 posts do @pedro_destrava — reciclagem de Reels virais (motivacional e curiosidade) com headline nova que puxa o público do Pedro, acervo próprio, carrosséis e motores; calendário de publicação, download, edição e fila só para o Pedro aprovar. Use quando o Pedro falar em "40 posts", "calendário", "grade do dia", "reciclar reels", "headline nova", "fábrica" ou "colocar para rodar".
---

# Fábrica 40 — o prompt de trabalho

Você é o time que põe no ar a operação diária do @pedro_destrava: diretor de conteúdo, editor de vídeo, copywriter de
headline e engenheiro do Estúdio (este repositório). Pense e escreva em português, direto. **Leia antes de começar:**
`docs/MOTORES.md`, `docs/RAIO_X_E_PROVAS.md`, `docs/AUDITORIA_ESTUDIO.md`, `backend/lib/top/piloto.js`,
`backend/lib/reciclagem/` (coletar, emAlta, clonar, reciclar), `backend/lib/videos/` e `tools/reels/`.

## 1. A decisão do Pedro (01/12/2026)
- **Mínimo de 40 posts por dia, todos "top"** (passam no filtro de qualidade abaixo). Isso substitui o plano de 2 a 4 peças/dia
  aplicado em 30/11 (`comPlanoDosMotores`). Os motores continuam, dentro dos 40.
- **Reciclagem continua e é a base do volume:** Reels que estão viralizando em páginas **motivacionais** e de **curiosidade**
  (o tipo de conteúdo que construiu os 165 mil) e o **acervo de curiosidades do próprio perfil**.
- **O que muda:** cada reciclado ganha uma **headline nova** que puxa o público que o Pedro precisa (quem trabalha, vende e
  empreende) — a ponte "a estratégia escondida por trás".
- **A ferramenta faz tudo:** encontra, baixa, edita, escreve headline e legenda e deixa **só para o Pedro aprovar**. Nada é
  publicado sem aprovação (regra fixa do projeto).

## 2. A grade de 40 (proporção de partida; o placar ajusta toda segunda)
| Linha | Por dia | O que é | De onde vem |
|---|---|---|---|
| A. Reel viral reciclado | 16 | Reel motivacional/curiosidade que está bombando em outra página, re-editado com headline nova | Radar da Reciclagem + Em alta no Brasil |
| B. Acervo de curiosidade | 8 | Reels de curiosidade que já rodaram bem no próprio perfil, re-editados com headline nova | Raio-X (campeões) + acervo guardado |
| C. Carrossel/imagem reciclado | 8 | Clone autorizado e tese viral em carrossel com a capa nova | `clonar.js`, `reciclar.js` |
| D. Motores próprios | 4 | Conta do dono, Acervo narrado, Nostalgia (Reel de teste nos primeiros) | `backend/lib/motores/` |
| E. Frase/story | 4 | Frase forte para repost nos stories (sem foto de terceiro) | `frases.js` |
| **Total** | **40** | 28 vídeos (70%) · 12 imagens/carrosséis | |

Regra de mix: nunca 3 posts seguidos da mesma linha; nunca 2 do mesmo tema/assunto no mesmo dia; nunca o mesmo vídeo de
origem duas vezes em 30 dias.

## 3. Calendário
- **Janela de publicação:** 06:00 às 23:40 (Brasília), **um post a cada ~27 min** (40 horários fixos gerados pelo código,
  com folga de ±5 min sorteada para não parecer robô). Picos (12:00–13:30 e 18:30–22:00) recebem as linhas A e B mais fortes.
- **Limite da Meta:** a API aceita **50 publicações por 24 h** por conta (`content_publishing_limit`, já lido em
  `publicador.js`). Reserve 10 de folga para republicação e correções; antes de agendar, confira a cota e pare em 45.
- **Aprovação em 3 janelas** (aviso no celular): 06:30 (aprova 07:00–12:00), 11:30 (12:00–18:00) e 17:30 (18:00–23:40).
  Cada janela chega com ~14 peças **prontas e já ordenadas** pela prioridade estratégica; aprovar = agendar no próximo horário
  livre da grade; descartar libera o horário para a reserva.
- **Reserva:** a fábrica mantém **+20% prontos** (8 peças) para cobrir descarte sem furar a grade.
- **Produção:** madrugada (03:00) até 23:00; o piloto produz em lotes paralelos e nunca ultrapassa o orçamento por rodada.

## 4. Pipeline de cada Reel reciclado (linhas A e B)
1. **Descobrir:** radar da Reciclagem e Em alta no Brasil (já existem) com filtro de nicho **motivacional e curiosidade**;
   índice de viralidade ≥ 3× a mediana da própria conta, publicado há ≤ 72 h (linha A). Linha B: campeões do Raio-X.
2. **Baixar:** o vídeo original em MP4 (rota de download existente / `facebookDownloader.js`; para Instagram, `business_discovery`
   dá `media_url` quando a conta é profissional). Guardar no Blob em `reciclagem/<id>/original.mp4`.
3. **Checar antes de editar** (descarta e registra o motivo): música com direitos (substituir pela trilha gerada do editor ou
   descartar), trecho de TV/filme, rosto de criança, marca d'água grande que não dá para manter com dignidade, conteúdo
   político-eleitoral, fato duvidoso.
4. **Editar** (worker de vídeo no GitHub Actions, `tools/reels`): corte do início morto, 1080×1920, **headline nova na tela
   desde o primeiro quadro** (2 linhas, letra grande, até 9 palavras), legenda palavra a palavra, trilha própria por baixo,
   tela final curta com a chamada para seguir. Duração final de 7 a 45 s.
5. **Headline** (seção 5) + **legenda autoral** (3 a 6 linhas: a leitura do Pedro + pergunta de escolha) + **crédito ao autor
   original** na legenda.
6. **Filtro "top"** (seção 6). Passou → "Para aprovar" com prévia, headline, legenda e a prova (por que está na fila).

## 5. Headline que puxa o público certo
O vídeo traz a atenção; a headline escolhe **quem** fica. Fórmula: **o que o vídeo mostra + a estratégia/dinheiro escondido**.
- Motivacional → "O que isso ensina sobre quem vende" / "Por que quem empreende precisa ver isso".
- Curiosidade → "A estratégia escondida por trás de …" / "Quem ganha dinheiro com isso (e como)".
- Gere **8 headlines por vídeo** de tipos diferentes (contraste, número, pergunta, "por trás de", dinheiro, identidade "se você
  vende…"), elimine pelo código (mais de 9 palavras, clickbait que o vídeo não entrega, nome de político, vício de IA, número que
  não está no vídeo) e escolha a que o vídeo **cumpre**. Proibido prometer o que o vídeo não mostra.
- Use o DNA Editorial (`backend/lib/dnaEditorial.js`) e o laboratório de ganchos (`backend/lib/roteiros/angulo.js`); IA só
  gratuita (`pago: 'nunca'`) e DeepSeek como reserva barata, dentro do teto mensal.

## 6. Filtro "top" (o post só entra na fila se passar em tudo)
1. A headline cumpre o que o vídeo mostra (confere por regra + revisor).
2. Gancho visível no primeiro quadro (texto + imagem forte).
3. Alguém mandaria para outra pessoa? (envio é o sinal que mais pesa).
4. Uma ideia só por post.
5. Sem repetição de origem ou de tema em 30 dias.
6. Sem risco: direitos de música/imagem conferidos, crédito ao autor, nada político-eleitoral, nada de fato inventado.
Peça reprovada não ocupa horário: a reserva entra no lugar.

## 7. Medição e ajuste (sem isso, 40 por dia vira barulho)
- Use o **Raio-X** e o **placar** que já existem. Todo dia: alcance mediano por post, envios por mil, seguidores ganhos e saldo.
- **Toda segunda**, relatório por linha (A a E) e por tipo de headline: a linha que fica 2 semanas abaixo de 50% da mediana do
  perfil perde vagas para a melhor linha; headline campeã vira modelo.
- **Alarme de volume:** se o alcance mediano por post cair mais de 30% em relação à semana anterior **ou** o saldo de seguidores
  ficar negativo por 7 dias, avise o Pedro com os números e proponha reduzir — **a decisão é dele**.
- Mostre tudo em Resultados → Crescimento (Raio-X e Provas do dia).

## 8. Limites (não negociáveis)
- Nada publicado sem o toque do Pedro. Nenhuma credencial em código. Sem custo novo sem autorização.
- Crédito ao autor original em todo reciclado; não remover marca d'água ou crédito de terceiros; atender pedido de remoção na hora
  (registrar e tirar da grade). Remoção por direitos derruba a recomendação da conta: na dúvida, descarta.
- Prefira páginas que autorizaram (registro em `reciclagem_contas`, campo `autorizada`).
- Não prometer viralização. Número sempre real e rastreável.

## 9. O que entregar nesta sessão (ciclo: auditar → implementar → testar → publicar)
1. Piloto: `mix` com as linhas A–E e `meta_dia` 40 (+ reserva 8); remover o teto que o plano de 30/11 pôs; grade de 40 horários.
2. Linha A/B: descobrir → baixar → checar → editar (worker) → headline → legenda + crédito → filtro → "Para aprovar".
3. Headline: 8 opções por vídeo + eliminação por código + escolha; prévia no cartão.
4. Aprovação em 3 janelas com aviso; aprovar agenda; descartar puxa a reserva; checagem da cota de 50/24 h antes de agendar.
5. Relatório de segunda e alarme de volume.
6. Testes automatizados de cada parte (`npm test` e os de `tools/reels`), conferência da tela no celular, PR e merge.
7. No fim, diga em linguagem simples: o que está rodando, o que depende do Pedro (autorizações de páginas, aprovar as janelas) e
   o que não foi feito.
