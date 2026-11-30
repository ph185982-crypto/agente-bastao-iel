# Os 3 motores do @pedro_destrava (30/11/2026)

Implementação do plano "3 motores automáticos de alta performance" (27/11), com os ajustes da análise feita na plataforma.
Código em `backend/lib/motores/`; testes em `backend/lib/motores/motores.test.js`.

## Volume
O plano é aplicado **uma vez** sobre a configuração guardada do piloto (`comPlanoDosMotores` em `backend/lib/top/piloto.js`):
- "Por trás da marca", "Quem é ele?" e notícias: **0** (fotos de terceiros e quase nenhum envio).
- Frase: no máximo **1 por dia** (para os stories).
- Motores: Conta do dono 1/dia útil, Acervo 1/dia, Nostalgia 1/dia **a partir de 7 dias depois** (os 5 primeiros como Reel de teste).
- Total: 2 a 4 peças por dia. O Pedro pode mudar em Ajustes → Piloto; o plano não volta a ser aplicado.

Nada é publicado sem a aprovação do Pedro.

## Motor 1 · Acervo (Reel narrado)
Os posts do próprio perfil com 20 mil+ de alcance, ordenados por envios por alcance (Raio-X guardado). Sem Raio-X, usa
4 sementes (`bancos.js`). O Reel é feito pelo Studio: narração, recortes do Pedro e arte por código; os fatos passam pela
pesquisa do Studio (conferência independente). Nada do vídeo ou da foto originais.

## Motor 2 · Nostalgia de negócio (Reel narrado)
15 pautas de marcas/produtos/campanhas que o público de 25 a 44 anos reconhece (`bancos.js`), com a lição para quem vende.
Os 5 primeiros saem como **Reel de teste** (`trial_params` da Meta: só para quem não segue; libera aos seguidores se render).

## Motor 3 · Conta do dono (carrossel)
8 pautas × 3 variantes (`conta.js`): a conta é feita em código com valores de **exemplo** (avisado na legenda). Arte por código
(`backend/lib/arteConta.js`): fundo escuro, número em vermelho, 6 a 8 telas, legenda de 600 a 1.200 caracteres. A abertura é a
melhor entre várias capas (número no começo, curta, fala com "você"). Cada número fica ligado a uma afirmação de cálculo, então
os portões de fatos da ferramenta passam.

## Filtro antes de publicar (`filtro.js`)
Seis itens: original, abertura, envio, uma ideia, fato conferido (portões de fatos), sem repetição em 30 dias (variação de campeão
pode). Peça de motor que não passa **não é aprovada** (`studio.decidir` → 409) e o cartão de aprovação mostra o porquê.

## Ciclo de medição (`ciclo.js`, na coleta diária do placar)
- 48 h depois: envios/alcance < 0,3% → tema descartado; 0,3% a 1,5% → banco; > 1,5% → 3 variações em 10 dias (uma a cada 3).
- Com menos de 1.000 de alcance a taxa é ruído: espera até 7 dias e, sem alcance, não decide.
- Piso (últimos 8 posts): Acervo e Nostalgia 10 mil de alcance mediano e 1% de envios; Conta do dono 1% de envios. Motor abaixo do
  piso produz em dias alternados enquanto outro motor estiver acima.
- Toda segunda: relatório por motor (alcance mediano, envios/alcance, curtidas/alcance, seguidores ganhos) + aviso no celular.

Painel: Resultados → Crescimento → Provas do dia ("Os 3 motores") e `GET /api/top/motores`.

## O que continua com o Pedro
- Ver em Configurações → Status da conta (app do Instagram) se há restrição de recomendação.
- Se houver: decidir se arquiva (não apaga) os posts com foto/vídeo de terceiros dos últimos 30 dias.
- Posts de "Por trás da marca"/"Quem é ele?" já aprovados e agendados continuam na agenda até ele desagendar.
