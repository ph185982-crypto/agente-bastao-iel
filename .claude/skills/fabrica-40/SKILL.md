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

> **Atualização 02/12/2026:** a revisão da fila de 02/12 reprovou o repost do post inteiro com headline. Repost e frases foram a 0 (migração v3 do piloto) e entrou o **motor de curiosidade**, em amostra de 15 peças para o Pedro avaliar. Ver `docs/MOTOR_CURIOSIDADE.md` e `backend/lib/curiosidade/`. A grade abaixo vale só como histórico até a Fase 2.

## 2. A grade de 40 (aplicada em 01/12 pela migração `VERSAO_MOTORES = 2` do piloto; o Pedro muda em Ajustes)
| Linha | Por dia | O que é | Código |
|---|---|---|---|
| Repost com headline | 34 (+4 de reserva) | Post viral de outra página **inteiro**, com um topo novo: fundo preto ou branco, foto redonda, "Pedro Destrava", @pedro_destrava e a headline | `backend/lib/repost.js` |
| Motores próprios | 3 | Conta do dono, Acervo, Nostalgia | `backend/lib/motores/` |
| Frase | 2 | Frase forte para repost nos stories | `backend/lib/frases.js` |
| **Total** | **39 + reserva** | Reels primeiro (vão como vídeo; sem o vídeo, como repost da capa) | |

**Decisão do Pedro (01/12):** o repost não leva outra edição além da headline. O semáforo de autorização ficou fora.
**Fundo do topo:** branco fixo, para o feed ter um visual só. Preto só quando o original é quase todo branco (brilho médio
≥ 235, `fundoAuto` em `backend/lib/repost.js`). Os botões Branco | Preto da Reciclagem continuam para escolha manual.

## 3. Calendário
- **40 horários fixos** de 06:00 a 23:40, um a cada ~27 min (`HORARIOS_40` em `backend/lib/top/piloto.js`).
- **Teto de 45 por dia** (`teto_dia`): a Meta aceita 50 publicações em 24 h. Um dia com 45 agendados manda o próximo para o
  dia seguinte (`proximoHorario`).
- **Aprovação em 3 janelas** com aviso no celular: 06:30, 11:30 e 17:30. Aprovar = agendar no próximo horário livre.
- **Varredura** da Reciclagem a cada 2 h (`.github/workflows/reciclagem.yml`), em rodízio e com freio pela cota da Meta.

## 4. Critérios da varredura (`backend/lib/repost.js`, combinados com o Pedro)
1. **Fonte:** as páginas vigiadas pela Reciclagem. As da lista "repost" (`backend/lib/reciclagem/paginasRepost.js`, páginas
   brasileiras de motivação e curiosidade) vêm primeiro. O Pedro edita a lista em Reciclagem → Contas.
2. **Viral:** índice ≥ 3× o normal da própria página. Se faltar item, ≥ 2×. Se ainda faltar, o acervo próprio completa.
3. **Frescor:** publicado há 3 a 10 dias.
4. **Formato:** um Reel com o vídeo baixável vai como vídeo (estilo `cabecalho` no worker: topo + vídeo inteiro, 1080×1920).
   Sem o vídeo, vai como repost da capa. Carrossel e imagem vão inteiros.
5. **Idioma:** português. Estrangeiro entra só se a IA marcar que o post não depende da fala (`depende_da_fala`).
6. **Tema fora:** política e eleição, trecho de TV, filme ou jogo, criança, tragédia ou morte, conteúdo sexual, aposta,
   golpe e dinheiro fácil.
7. **Sem repetição:** o mesmo post nunca volta. Assunto parecido não volta em 30 dias. No máximo 3 por página por dia.
8. **Ordem:** viral × frescor × encaixe no tema, com Reels primeiro.

## 5. Headline (`backend/lib/headlineRepost.js`) — o que o MrBeast ensina, com linguagem do dia a dia
- **Lacuna de curiosidade:** a pessoa só fecha a pergunta vendo o post.
- **Algo em jogo:** dinheiro, risco, resultado, antes e depois.
- **Concreto e visual.**
- **Tamanho:** até 10 palavras.
- **Vocabulário:** palavras de quem não conhece o assunto.
- **Promessa:** só o que o post mostra.
- **Ponte:** com dinheiro ou "o truque por trás", quando couber.
- **Como escolhe:** a IA gera 8 opções e o código elimina:
  - mais de 10 palavras;
  - clichê ou expressão do DNA proibida;
  - político;
  - palavra difícil;
  - número que precisa de fonte (dinheiro, %, ano, 13 ou mais), citação entre aspas e "segundo Fulano": os mesmos
    portões que liberam o botão Aprovar (`textoAprovavel`). Assim nada chega em "Para aprovar" com o Aprovar travado.
- **Legenda:** 2 frases + "Segue o @pedro_destrava pra …".
- **Custo:** IA só gratuita (`pago: 'nunca'`). Sem IA, a headline sai da 1ª frase da legenda original.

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
- Repost de terceiro sem autorização pode gerar denúncia e derrubar a recomendação da conta: atender pedido de remoção na hora.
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
