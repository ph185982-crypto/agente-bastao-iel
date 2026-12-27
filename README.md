# Avanteza — gestão autônoma de contas de marketplace

Painel da consultoria para monitorar, alertar, propor e executar ações nas contas de Mercado Livre
dos clientes (Shopee na Fase 3). Next.js (App Router) + TypeScript na Vercel, Postgres no Neon.

- Produção: https://app.avanteza.com.br (também https://avanteza.vercel.app)
- Projeto Vercel: `avanteza` (diretório `avanteza/` deste repositório)
- Banco: **Neon** (Postgres, plano gratuito, São Paulo) via integração da Vercel — schema `avanteza` (`db/schema.sql`).
- Agendador: Vercel Cron (`vercel.json`).
- Login: sessão própria (cookie HttpOnly assinado com `SESSION_SECRET`, senha bcrypt, limite de tentativas).

## Arquitetura

```
src/lib/marketplaces/types.ts            MarketplaceAdapter (interface comum)
src/lib/marketplaces/mercadolivre/       MercadoLivreAdapter (OAuth, leitura, escrita, webhooks)
src/lib/accounts.ts                      tokens criptografados, renovação antecipada com trava
src/lib/crypto.ts                        AES-256-GCM (ENCRYPTION_KEY)
src/lib/db/                              acesso ao Postgres (consultas parametrizadas)
src/lib/session.ts, login.ts             sessão do admin e login
src/lib/http.ts                          retry + backoff (429/5xx, Retry-After)
src/lib/collector.ts                     coleta por conta, snapshots diários
src/lib/webhooks.ts                      fila de notificações
src/lib/alerts/                          regras (puras), motor, canais (e-mail; WhatsApp plugável)
src/lib/executor/                        políticas, limites, dry-run, pausa geral, auditoria
src/app/api/auth/mercadolivre/callback   callback OAuth (state anti-CSRF, uso único)
src/app/api/webhooks/mercadolivre        notificações (grava na fila e responde 200)
src/app/api/cron/[job]                   tick | collect | alerts | webhooks | execute | refresh-tokens | daily | entregas | eventos | relatorios | lembretes
supabase/migrations/                     0001 schema + RLS, 0002 pg_cron
```

### Rotinas
As rotinas rodam na **Vercel Cron** (plano Pro, `vercel.json`), com `Authorization: Bearer <CRON_SECRET>`.

**Trava de consumo do banco.** O Neon grátis dá 100 CU-horas por mês (400 h ligado no tamanho mínimo) e suspende o banco
quando acaba (aconteceu em 23/12/2026). Ele dorme após 5 min sem consulta, então o que gasta é acordá-lo muitas vezes:
- toda rotina começa nos **6 primeiros minutos da hora**, das 6h às 22h (`tests/consumo-banco.test.ts` reprova o resto);
- aviso de marketplace só toca no banco se for **pergunta**; pedidos e anúncios vêm na coleta de hora em hora;
- tela aberta consulta só por `consulta-periodica.ts` (visível, em uso, a cada 10 min); blog público lê do cache;
- `src/lib/consumo-banco.ts` estima as horas do mês: avisa em 60% e entra em modo econômico em 75% (Ajustes mostra).

| Rotina | Frequência | O que faz |
|---|---|---|
| `tick` | de hora em hora | renova tokens, processa a fila, executa aprovadas, eventos entre sistemas |
| `collect` | de hora em hora | coleta as contas (a mais desatualizada primeiro); na 1ª do dia relê 7 dias de pedidos |
| `agenda`, `alerts`, `emails` | de hora em hora | agenda do Google, alertas, campanhas de e-mail |
| `marketing` | a cada 3 h | Meta e funil, além do botão "Atualizar agora" |
| `anuncios` | a cada 2 h | anúncios dos clientes e aviso de recarga |
| `ai-daily` | 7h às 9h (Brasília) | agente de IA + relatório diário, um cliente por vez |
| `blog` | 6h e 12h | notícias e post do dia (fica para aprovar) |
| `channels`, `entregas`, `lembretes`, `relatorios` | 1×/dia (relatórios: segunda) | canais, entregas, lembretes e relatório semanal |

### Mercado Livre
- Refresh token é de **uso único**: cada renovação salva o novo token; trava otimista evita corrida.
- Access token vale 6 h; renovamos quando falta menos de 1 h.
- Pontos marcados `VERIFICAR` no adapter (escrita de campanhas de Ads e promoções) precisam ser
  validados em modo simulação antes do uso real.

### Executor
proposta → aprovada → executada / simulada / falhou (ou rejeitada / bloqueada).
Modos por tipo de ação (global e por cliente): automático, pedir aprovação (padrão), bloqueado.
Limites diários de variação de preço/verba, simulação global e por ação, pausa geral e log de
auditoria com antes/depois.

### Fase 2 — agente de IA e relatório diário
`src/lib/ai/`: provedor configurável (`AI_PROVIDER`, hoje Anthropic via SDK oficial, saída
estruturada validada com zod e fallback em caso de recusa). Todo dia o agente lê snapshots,
anúncios, perguntas, campanhas, alertas e ações recentes de cada cliente e devolve resumo,
diagnóstico e ações. As ações passam por travas (IDs precisam existir nos dados, sem duplicatas,
nada bloqueado) e entram na fila do executor com justificativa (`source = ia`). O relatório diário
(números calculados pelo sistema + leitura da IA) fica em **Relatórios**, pronto para copiar ou
enviar no WhatsApp. Sem `ANTHROPIC_API_KEY`, o relatório sai só com números.

### Fase 3 — autonomia, Shopee e TikTok Shop
- Tipos de ação em modo **automático** executam sozinhos dentro dos limites diários, respeitando
  a pausa geral, a simulação e um teto de ações automáticas por cliente/dia (acima dele, volta a
  pedir aprovação). Regras podem propor ações (ex.: ROAS abaixo da meta → corte de verba).
  O painel mostra o que foi feito automaticamente nas últimas 24 h, e o relatório também.
- `ShopeeAdapter`: assinatura v2, autorização de loja, tokens (refresh sempre salvo), leitura de
  anúncios e pedidos e escrita de preço/estoque/listagem. Fica ativo quando `SHOPEE_PARTNER_ID` e
  `SHOPEE_PARTNER_KEY` existem. Pontos `VERIFICAR` devem ser validados na documentação oficial.
  Push da Shopee em `/api/webhooks/shopee` (assinatura conferida).
- `TikTokShopAdapter` (`src/lib/marketplaces/tiktok/`): autorização do vendedor (service_id), tokens,
  lojas autorizadas (shop_cipher), produtos, pedidos, preço, estoque, ativar/desativar e webhooks em
  `/api/webhooks/tiktok` (HMAC do app_key + corpo). Caminhos e assinatura conferidos no cliente gerado da
  especificação oficial; a assinatura tem teste com vetor da implementação de referência. Fica ativo com
  `TIKTOK_APP_KEY`, `TIKTOK_APP_SECRET` e `TIKTOK_SERVICE_ID`.

## Variáveis de ambiente
Veja `.env.example`. Segredos (`ML_CLIENT_SECRET`, `ENCRYPTION_KEY`, `RESEND_API_KEY`,
`ANTHROPIC_API_KEY`) são cadastrados só na Vercel. **Nunca troque a `ENCRYPTION_KEY` depois de
conectar contas** (os tokens salvos deixariam de abrir; seria preciso reautorizar).

## Desenvolvimento
```sh
cd avanteza
npm ci
npm test          # testes unitários (criptografia, retry, regras, limites, banco, sessão, variações)
DATABASE_URL=... npm run test:e2e   # ponta a ponta com Mercado Livre simulado (usa o banco real e limpa depois)
DATABASE_URL=... node db/apply.mjs   # cria/atualiza o schema no Postgres
npm run build
```

## Usuários, papéis e ADMIN_EMAILS

Cadastro em **Usuários e acessos** (`/usuarios`, só administrador). Mudanças valem no próximo login do usuário.

| Papel | O que vê |
|---|---|
| Administrador | Tudo. **Precisa também constar na variável `ADMIN_EMAILS` da Vercel** (sem isso o login é recusado). |
| Dono da conta | O administrador de `DONO_EMAIL` (se definida) ou o **primeiro** e-mail de `ADMIN_EMAILS`. Só ele vê **Finanças pessoais** — a regra vale na página, nas ações, na API e no conector do Claude (`podeVerPessoal`). Também recebe as tarefas automáticas de cliente sem responsável pela conta. |
| Membro | Os aplicativos marcados no cadastro + Operações. |
| Revisor | Só leitura: Marketplaces, Dashboards e Financeiro da empresa. |
| Operador | Só **Hoje**, **Clientes** e **Aprovações** (`src/lib/operador.ts`). O middleware nega qualquer outro endereço no servidor: página → "Sem acesso", API → 403. Tela inicial depois do login: Hoje. |
| Cliente | Só o Portal do cliente (`/mapa`). |

O papel `operador` exige a restrição `admins_role_check` atualizada (`db/schema.sql`; aplicar com `node db/apply.mjs` antes de cadastrar o primeiro operador).

## Mapa (área do cliente)
Descrição completa em `docs/ARQUITETURA_AVANTEZA.md` (seção “Mapa — área do cliente”).
```sh
# Postgres local descartável (nunca produção)
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/apply.mjs
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/seed-clientes.mjs   # lê db/seed-clientes.json; recusa banco remoto
TEST_DATABASE_URL=postgres://postgres@localhost:54329/mapa_test npm test              # testes de isolamento usam o banco de teste (nome com "test")
```
Sem `TEST_DATABASE_URL`, os testes que precisam de banco são ignorados (os demais rodam). URL `localhost` em `DATABASE_URL` usa o driver `pg`
(só desenvolvimento); produção segue na Neon. Acesso do cliente: Clientes → cliente → “Acesso do cliente” (a senha aparece uma vez).

## Motor de Entregas (Operações → Hoje, Carteira, Calendário, Playbooks)
Descrição completa em `docs/ARQUITETURA_AVANTEZA.md` (seção “Motor de Entregas”). Código em `src/lib/motor/` (gerador, saúde e fila são funções puras).
```sh
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/apply.mjs
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/seed-playbooks.mjs                      # só o catálogo e os playbooks padrão
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/seed-playbooks.mjs --aplicar-clientes   # + serviços pelo tipo e ações (idempotente)
#   --previa (só mostra), --inicio=AAAA-MM-DD (início de quem ainda não tem plano; padrão: hoje), --permitir-remoto (produção, de propósito)
```
- Rotina diária `entregas` (Vercel Cron, 09:12 UTC): recorrências dos próximos 30 dias, saúde da carteira, resumo matinal e alerta de risco por e-mail
  (`RESEND_API_KEY` + `ALERT_EMAIL_FROM`; destino do dono em Ajustes ou `ALERT_EMAIL_TO`).
- `POST /api/capturas` (Inbox de combinados; o Max usa na F2): `Authorization: Bearer $AVANTEZA_CAPTURE_KEY`, JSON
  `{ "clienteSlug"|"clienteId"|"clienteNome", "origem": "whatsapp_max"|"whatsapp_export"|"extensao"|"reuniao"|"manual", "autor", "texto", "midiaUrl", "transcricao", "data" }`.
- Em Playbooks → “Quem cobre cada papel”, marque quem é gestor da conta, analista de marketplace, tráfego, social media e design: as ações novas vão para essas pessoas.

## Barramento de eventos, onboarding automático, notificações e capturas (F2)
Contrato completo em `docs/eventos.md`. Código em `src/lib/eventos/`, `src/lib/capturas/`, `src/lib/notificacoes.ts`.
- `POST /api/eventos` (`AVANTEZA_EVENTS_KEY`): idempotente pelo `id`; consumidor no cron `eventos` (e no `tick`) com backoff.
  `contrato.assinado` → cliente (CNPJ/nome), serviços, plano, Kickoff D+2, playbooks, acesso ao Mapa (senha uma vez no sino),
  receita recorrente no Financeiro do Vendedor IA (`AVANTEZA_FINANCE_KEY`) e auditoria.
- Operações → **Onboarding**: andamento de cada contrato, pendências, reprocessar e **Simular contrato assinado** (admin;
  em produção, confirmação dupla).
- Operações → **Capturas**: importar conversa exportada do WhatsApp (.txt/.zip até 4 MB; Android e iOS; só mensagens novas;
  cliente lembrado por conversa/grupo) e a lista das capturas por cliente, com desfazer das ações da IA.
- APIs do Max (`AVANTEZA_CAPTURE_KEY`): `GET /api/capturas/pendencias`, `POST /api/capturas/concluir`, `POST /api/capturas/importar`.
- Sino de notificações no menu da equipe (`/api/notificacoes`).
- Variáveis novas: `AVANTEZA_EVENTS_KEY` (obrigatória para receber eventos), `OPENAI_API_KEY` (opcional: transcrever áudios do
  .zip; `TRANSCRIPTION_MODEL`, padrão `whisper-1`). Usa as já existentes `ENCRYPTION_KEY` (cifra da senha inicial),
  `AVANTEZA_CAPTURE_KEY`, `AVANTEZA_FINANCE_KEY`/`VENDEDORIA_URL` e `ANTHROPIC_API_KEY` (extração dos combinados).
- Schema: `node db/apply.mjs` (aditivo: `clients.cnpj`, `eventos`, `onboardings`, `notificacoes`, `captura_mensagens`, `captura_conversas`, `capturas.conversa`).

## Mapa F7: aprovações, relatório semanal e lembretes ao cliente
Detalhes em `docs/mapa-f7.md`. Código: `src/lib/aprovacoes/`, `src/lib/relatorios/`, `src/lib/mapa/{aprovacoes,relatorios}.ts` (lado do cliente, escopo da sessão).
- **Aprovações**: a equipe envia a peça (link ou arquivo do cliente, prazo, tarefa ligada) em Operações → **Aprovações**
  (`/operacoes/aprovacoes`) ou na ficha do cliente (aba **Aprovações e relatórios**). O cliente vê em **Para aprovar** (menu e Início),
  aprova (conclui a tarefa ligada) ou pede ajuste com comentário (cria ação no Motor, origem `aprovacao`, com o responsável da tarefa
  original ou o responsável pela conta, prazo D+2). Nova versão conclui a ação de ajuste. Histórico de versões e comentários; sino da equipe.
- **Relatório semanal**: cron `relatorios` (segunda 11:17 UTC) gera 1 por cliente e semana (idempotente), com marketplaces, Meta/Instagram,
  entregas, o que vem e o que depende do cliente; abertura pela IA (`ANTHROPIC_API_KEY`) ou modelo fixo. Revisão em Operações → **Relatórios**
  (`/operacoes/relatorios`); modo por cliente: `auto` (publica sozinho após N horas, padrão 12, pelo `tick`), `revisao` ou `desligado`.
  Publicado aparece no Mapa → **Relatórios** e em PDF (`/mapa/relatorios/<id>/pdf`, pdf-lib + Manrope embutida); e-mail ao contato do cliente.
- **Lembretes**: cron `lembretes` (diário 12:33 UTC): pendências do cliente atrasadas ou vencendo em 2 dias (ações e peças), no máximo
  1 por cliente por dia, no Início do Mapa e por e-mail; desligável por cliente; log na ficha.
- E-mail: `RESEND_API_KEY` + `ALERT_EMAIL_FROM` (sem eles, nada é enviado e o status fica `sem_configuracao`). Link: `APP_URL`.
- Schema: `node db/apply.mjs` (aditivo: `clients.relatorio_modo/relatorio_horas/lembretes_ativos`, `aprovacoes`, `aprovacao_versoes`,
  `aprovacao_eventos`, `relatorios_semanais`, `lembretes_cliente`, origem `aprovacao` em `plan_actions`).

## Dashboards e menu recolhível

Aba inicial `/dashboards` (admin/revisor): comercial e financeiro do Vendedor IA, marketing da Meta Marketing API (somente leitura),
cache de ~15 min. Variáveis: `META_ACCESS_TOKEN`, `AVANTEZA_METRICS_KEY`, `VENDEDORIA_URL` (opcional). Dados simulados só em
desenvolvimento com `DASHBOARDS_FIXTURE=1`. Detalhes em `docs/dashboards.md`.

## Variações (cor/tamanho)
- Mercado Livre: estoque por variação; preço vale para todas as variações (o ML exige enviar todas).
- Shopee: preço e estoque por modelo; sem modelo, o preço vale para todos.
- TikTok Shop: preço e estoque por SKU; sem SKU, o preço vale para todos.
Os IDs aparecem em Clientes → Anúncios → "N variações" e a IA também pode propor por variação.

## Tema e fotos dos anúncios

- **Tema claro/escuro:** botão sol/lua no topo (sidebar no desktop, barra superior no celular, canto da tela no login). A escolha fica em `localStorage` + cookie `avanteza-tema`; na primeira visita vale o `prefers-color-scheme`. Tokens em `src/app/globals.css` por `[data-theme]`; `tests/visual.test.ts` confere contraste AA nos dois temas.
- **Fotos:** `listings.thumbnail` (miniatura https) e `listings.image_urls` (jsonb, até 6) são preenchidas pelo coletor a partir das mesmas chamadas de antes (ML multiget, Shopee `get_item_base_info`, TikTok `get_product`). Anúncios já coletados sem foto são preenchidos no próximo ciclo do coletor (ou ao chegar um webhook `items`); até lá aparece a inicial do título. Em bancos existentes rode `node db/apply.mjs` (adiciona `image_urls`).

## Canais (painel de mídia e tráfego do cliente)
`/mapa/canais` (clientes `midia`/`ambos`): Anúncios, Instagram e Evolução, com período 7/30/90 dias ou mês atual. **Duas fontes independentes**, cada uma com
conexão, “Testar conexão”, “Atualizar agora” (90 dias), status e erro próprios, e selo “Fonte: …” na tela (nunca somadas):
**Tráfego (anúncios) · Meta Ads** (token do cliente, criptografado, `ads_read` + `read_insights`) e **Mídias (Instagram) · Windsor.ai**
(`WINDSOR_API_KEY` da plataforma ou chave própria do canal, criptografada; `account_name` opcional; Meta Graph continua como alternativa).
Os **anúncios** também podem vir do Windsor.ai (`ads_source = 'windsor'`, conector `facebook`, `src/lib/channels/windsor-ads.ts`): serve quando o token da Meta não enxerga a conta;
precisa do Facebook Ads conectado no Windsor (sem isso o teste explica e o cliente vê “Conectando anúncios”). O **Início do Mapa** (midia/ambos) traz o bloco “Mídia e tráfego”
(`src/components/canais/InicioMidia.tsx`) e as marcas Meta/Facebook/Instagram vivem em `src/components/brand/` (SVG inline).
Admin: Clientes → cliente → aba **Canais**. Somente leitura (só GET). Coleta diária em `/api/cron/channels` (03 10 UTC, com `CRON_SECRET`), gravando em
`channel_snapshots` (coluna `source`). Código em `src/lib/channels/` (`windsor.ts` = Instagram; `graph.ts` = Meta). Migração: `node db/apply.mjs` (idempotente; canais
existentes mantêm a fonte que já tinham; o Instagram do Showman passa a ser escolhido pelo admin ou pelo seed).
```sh
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/apply.mjs
DATABASE_URL=postgres://postgres@localhost:54329/mapa_dev node db/seed-canais-showman.mjs   # canal do Showman, sem token; recusa banco remoto
CHANNELS_FIXTURE=1 npm run dev   # dados simulados (6 anúncios do Showman e Instagram showmanbarbearia); depois "Atualizar agora" na aba Canais ou GET /api/cron/channels com o CRON_SECRET
```
Passo a passo para o Cowork gerar e colar o token: `docs/PROMPT_COWORK_META_CLIENTE.md`.

## Conector do Claude (MCP)
Servidor MCP em `https://app.avanteza.com.br/api/mcp` para o Claude (claude.ai → Configurações → Conectores → "Adicionar conector
personalizado"). Código: `src/lib/mcp/` (OAuth, acesso, ferramentas), `src/app/api/mcp`, `src/app/api/oauth/*`, tela `/oauth/autorizar`.
- Login: sessão do Avanteza ID. Só **administrador** ativo em `ADMIN_EMAILS` autoriza (membro, revisor e cliente são recusados); o
  cadastro é conferido de novo a cada chamada (desativar o usuário corta o Claude na hora).
- OAuth 2.1 sem estado (PKCE S256, registro dinâmico; só os callbacks do Claude e `http://localhost`). Código 5 min, acesso 30 dias,
  refresh 180 dias. Descoberta em `/.well-known/oauth-protected-resource` e `/.well-known/oauth-authorization-server` (reescritas no `next.config.ts`).
- Variável nova: `AVANTEZA_MCP_SECRET` (obrigatória; sem ela todas as rotas respondem 503; trocá-la invalida todas as conexões).
- Ferramentas: leitura (busca, clientes e saúde, ficha, fila de hoje, plano, reuniões, canais, financeiro, lançamentos, comercial,
  entregas, notificações) e ação (criar/atualizar tarefa, registrar combinado e reunião, lançar no financeiro, atualizar coleta do canal).
  Sem exclusão, sem acessos/senhas, sem e-mail a cliente. Toda escrita vai para `audit_log` com `details.via = "claude"`.
- Schema: `node db/apply.mjs` (aceita a origem `claude` em `capturas`).
