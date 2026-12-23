// Marketing PRÓPRIO da Avanteza (/marketing): filtro das campanhas nossas × de clientes, matemática (CTR, CPL, ROAS, hook
// rate), regras do diagnóstico, leitura das linhas do Windsor (formato real do conector facebook), junção com o funil do
// Vendedor IA, cliente HTTP do funil (auth) e a sincronização no banco (DB opcional: TEST_DATABASE_URL). Sem chamada real.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { HAS_DB, resetSchema, closeDb, mkClient } from "./_mapa-fixtures";
import { rawQuery } from "../src/lib/db/client";
import { criarFiltroProprio, limparLista, normalizarConta } from "../src/lib/marketing/proprio";
import { derivar, frequencia, mediana, somar } from "../src/lib/marketing/metricas";
import { LIMITES, contextoDaConta, diagnosticar, quedaCtr, selos, sequenciaSemResultado, type LinhaDiaria } from "../src/lib/marketing/diagnostico";
import { consolidarDias, criarFonteAnunciosProprios, lerCriativos, lerLinhaDia } from "../src/lib/marketing/windsor";
import { buscarFunil, filtrarFunilProprio, FunilErro } from "../src/lib/marketing/funil";
import { montarPainel, resolverPeriodoMarketing, type LinhaDiaDb, type LinhaFunilDb } from "../src/lib/marketing/painel";
import { sincronizarMarketing } from "../src/lib/marketing/sync";

const CONTA = "605261696580859";
const SHOWMAN = { cliente: "Showman", adAccountId: `act_${CONTA}`, campaignIds: [], campaignNameFilter: "SHOW MAN" };

// Linhas no formato real do Windsor (conector facebook, nível de anúncio, conta da Avanteza; ids e números de 12/2026).
const CAMP_GYN = { account_id: CONTA, campaign_id: "120251322621250661", campaign_name: "Destrava - SHOPEE | Frio | PME | Goiânia + 50km", adset_id: "120251322621240661", adset_name: "Goiânia + 50km" };
const CAMP_BR = { account_id: CONTA, campaign_id: "120252610815130661", campaign_name: "Destrava - SHOPEE | Frio | PME | Brasil inteiro", adset_id: "120252610815120661", adset_name: "Brasil" };
const CAMP_SH = { account_id: CONTA, campaign_id: "120240000000000661", campaign_name: "[SHOW MAN] Barbearia | Mensagens", adset_id: "1", adset_name: "Show" };
const LINHAS_DIA = [
  { date: "2026-12-01", ...CAMP_GYN, ad_id: "120251322621260661", ad_name: "EMISSÃO DE PEDIDO", spend: 342.38, impressions: 12590, reach: 7100, clicks: 235, link_clicks: 104, ctr: 0.0187, actions_onsite_conversion_messaging_conversation_started_7d: 44, actions_video_view: 3398, video_thruplay_watched_actions_video_view: 1192, video_p25_watched_actions_video_view: 2100, video_p100_watched_actions_video_view: 300 },
  { date: "2026-12-02", ...CAMP_GYN, ad_id: "120251322621260661", ad_name: "EMISSÃO DE PEDIDO", spend: "342.38", impressions: "12590", clicks: "235", link_clicks: "105", actions_onsite_conversion_messaging_conversation_started_7d: "43", actions_video_view: "3398", video_thruplay_watched_actions_video_view: "1193" },
  { date: "2026-12-02", ...CAMP_BR, ad_id: "120252610815140661", ad_name: "EMISSÃO DE PEDIDO", spend: 21.16, impressions: 574, clicks: 20, link_clicks: 12, actions_onsite_conversion_messaging_conversation_started_7d: 8, actions_video_view: 192 },
  { date: "2026-12-02", ...CAMP_SH, ad_id: "120240000000000671", ad_name: "Corte", spend: 50, impressions: 4000, clicks: 80, link_clicks: 60, actions_onsite_conversion_messaging_conversation_started_7d: 20 },
  { date: "2026-12-02", account_id: "999", campaign_id: "5", campaign_name: "Outra conta", ad_id: "77", spend: 10, impressions: 100 },
];
const LINHAS_CRIATIVO = [
  { ...CAMP_GYN, ad_id: "120251322621260661", ad_name: "EMISSÃO DE PEDIDO", title: "Loja física com estoque? Faça o marketplace render.", body: "Você tem loja física e estoque parado?", call_to_action_type: "WHATSAPP_MESSAGE", thumbnail_url: "https://scontent.xx.fbcdn.net/v/t15/thumb.jpg?oe=6800", image_url: null, effective_instagram_media__media_url: "https://scontent.cdninstagram.com/o1/v/t2/video.mp4?oe=6800", effective_status: "PAUSED", quality_ranking: "UNKNOWN", engagement_rate_ranking: "UNKNOWN" },
  { ...CAMP_GYN, ad_id: "120251322621260661", quality_ranking: "ABOVE_AVERAGE", engagement_rate_ranking: "AVERAGE", conversion_rate_ranking: "ABOVE_AVERAGE", instagram_permalink_url: "https://www.instagram.com/p/abc/" },
  { ...CAMP_SH, ad_id: "120240000000000671", title: "Barbearia", thumbnail_url: "https://scontent.xx.fbcdn.net/sh.jpg" },
  { ...CAMP_BR, ad_id: "999000", thumbnail_url: "javascript:alert(1)", effective_instagram_media__media_url: "http://inseguro/video.mp4" },
];

// ─── Filtro: nossas × de clientes ────────────────────────────────────────────

test("filtro próprio: conta da Avanteza menos o filtro de cada cliente na mesma conta; incluir/excluir manuais; outra conta fora", () => {
  const f = criarFiltroProprio({ contaId: CONTA, incluir: [], excluir: [] }, [SHOWMAN, { cliente: "Outro", adAccountId: "act_123", campaignIds: [], campaignNameFilter: null }]);
  assert.deepEqual(f.classificar({ accountId: CONTA, campaignId: CAMP_GYN.campaign_id, campaignName: CAMP_GYN.campaign_name }), { proprio: true, motivo: "conta da Avanteza" });
  assert.deepEqual(f.classificar({ accountId: `act_${CONTA}`, campaignId: CAMP_SH.campaign_id, campaignName: "[show man] barbearia" }), { proprio: false, motivo: "campanha do cliente Showman" });
  assert.equal(f.classificar({ accountId: "999", campaignId: "5", campaignName: "Destrava" }).proprio, false);
  assert.deepEqual(f.avisos, [], "canal sem filtro em OUTRA conta não gera aviso");

  const g = criarFiltroProprio({ contaId: `act_${CONTA}`, incluir: [CAMP_SH.campaign_id], excluir: ["brasil inteiro"] }, [SHOWMAN]);
  assert.equal(g.classificar({ accountId: CONTA, campaignId: CAMP_SH.campaign_id, campaignName: CAMP_SH.campaign_name }).motivo, "incluída manualmente");
  assert.equal(g.classificar({ accountId: CONTA, campaignId: CAMP_BR.campaign_id, campaignName: CAMP_BR.campaign_name }).motivo, "excluída manualmente");

  const semFiltro = criarFiltroProprio({ contaId: CONTA, incluir: [], excluir: [] }, [{ cliente: "Sem Filtro", adAccountId: CONTA, campaignIds: [], campaignNameFilter: "  " }]);
  assert.equal(semFiltro.avisos.length, 1, "cliente na mesma conta sem filtro vira aviso, não decide nada");
  assert.equal(semFiltro.classificar({ accountId: CONTA, campaignId: "1", campaignName: "Qualquer" }).proprio, true);

  assert.equal(normalizarConta(" ACT_605261696580859 "), CONTA);
  assert.deepEqual(limparLista("a\n b ,A;;c\n"), ["a", "b", "c"]);
});

// ─── Matemática ──────────────────────────────────────────────────────────────

test("métricas: CTR/CPC/CPM recalculados das somas, CPL, ROAS, hook e hold rate; divisão por zero vira null", () => {
  const t = somar([
    { gasto: 342.38, impressoes: 12590, cliques: 235, cliquesLink: 104, conversas: 44, video3s: 3398, thruplay: 1192 },
    { gasto: 342.38, impressoes: 12590, cliques: 235, cliquesLink: 105, conversas: 43, video3s: 3398, thruplay: 1193, leads: 10, qualificados: 4, reunioes: 2, ganhos: 1, receita: 2500 },
  ]);
  assert.equal(t.gasto, 684.76);
  const d = derivar(t);
  assert.equal(d.ctr!.toFixed(2), "1.87", "CTR = 470 ÷ 25.180");
  assert.equal(d.ctrLink!.toFixed(3), "0.830");
  assert.equal(d.cpc, 3.28, "CPC por clique no link = 684,76 ÷ 209");
  assert.equal(d.cpm, 27.19);
  assert.equal(d.cpl, 7.87, "CPL = 684,76 ÷ 87");
  assert.equal(d.custoQualificado, 171.19);
  assert.equal(d.roas, 3.65, "ROAS = 2.500 ÷ 684,76");
  assert.equal(d.hookRate!.toFixed(1), "27.0", "hook = 6.796 ÷ 25.180");
  assert.equal(d.holdRate!.toFixed(1), "35.1", "hold = 2.385 ÷ 6.796");
  const vazio = derivar(somar([]));
  for (const k of ["ctr", "cpc", "cpm", "cpl", "roas", "hookRate", "custoQualificado"] as const) assert.equal(vazio[k], null, k);
  assert.equal(derivar(somar([{ gasto: 10, impressoes: 100, cliques: 2 }])).hookRate, null, "sem vídeo não há hook rate");
  assert.equal(frequencia(25180, 13762), 1.83);
  assert.equal(frequencia(10, 0), null);
  assert.equal(mediana([3, 1, null, 2]), 2);
  assert.equal(mediana([1, 2, 3, 4]), 2.5);
});

// ─── Diagnóstico ─────────────────────────────────────────────────────────────

const serie = (n: number, f: (i: number) => Partial<LinhaDiaria>): LinhaDiaria[] =>
  Array.from({ length: n }, (_, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, "0")}`, ...f(i) }));

test("diagnóstico: CTR vs mediana, gancho, fadiga (frequência > 3 com CTR caindo), CPL vs média, gasto sem resultado e qualificação", () => {
  const conta = { ctrMediano: 1.0, cplMedio: 10 };
  // CTR bom, gancho bom, CPL bom, qualificação boa
  const bomDias = serie(10, () => ({ gasto: 20, impressoes: 1000, cliquesLink: 15, conversas: 4, video3s: 350 }));
  const bom = diagnosticar({ totais: somar([...bomDias, { leads: 10, qualificados: 6 }]), dias: bomDias, frequencia: 1.5, conta });
  const cods = (xs: { codigo: string; nivel: string }[]) => xs.map((x) => `${x.codigo}:${x.nivel}`).sort();
  assert.deepEqual(cods(bom), ["cpl:bom", "ctr:bom", "hook:bom", "qualificacao:bom"]);

  // CTR ruim, gancho fraco, lead caro, qualificação baixa
  const ruimDias = serie(10, () => ({ gasto: 30, impressoes: 1000, cliquesLink: 5, conversas: 1, video3s: 100 }));
  const ruim = diagnosticar({ totais: somar([...ruimDias, { leads: 10, qualificados: 1 }]), dias: ruimDias, frequencia: 1.2, conta });
  assert.deepEqual(cods(ruim), ["cpl:ruim", "ctr:ruim", "hook:ruim", "qualificacao:ruim"]);
  assert.equal(ruim[0].nivel, "ruim", "o pior aparece primeiro");

  // Fadiga: CTR despenca nos últimos 3 dias e frequência 3,4
  const fad = serie(10, (i) => ({ gasto: 20, impressoes: 1000, cliquesLink: i < 7 ? 20 : 8, conversas: 2 }));
  assert.ok(quedaCtr(fad)! >= LIMITES.quedaCtrFadiga);
  assert.ok(diagnosticar({ totais: somar(fad), dias: fad, frequencia: 3.4, conta }).some((x) => x.codigo === "fadiga" && x.nivel === "ruim"));
  assert.ok(diagnosticar({ totais: somar(fad), dias: fad, frequencia: 2.1, conta }).some((x) => x.codigo === "fadiga" && x.nivel === "atencao"), "CTR caindo com frequência baixa é só atenção");

  // Gastando sem resultado: 4 dias seguidos com gasto e zero conversa (dias pausados no fim não contam)
  const sem = [...serie(6, (i) => ({ gasto: 15, impressoes: 500, conversas: i < 2 ? 2 : 0 })), { dia: "2026-12-07", gasto: 0, impressoes: 0 }];
  assert.deepEqual(sequenciaSemResultado(sem), { dias: 4, gasto: 60 });
  assert.ok(diagnosticar({ totais: somar(sem), dias: sem, frequencia: null, conta }).some((x) => x.codigo === "sem_resultado"));
  const pouco = serie(4, () => ({ gasto: 5, impressoes: 100 }));
  assert.ok(!diagnosticar({ totais: somar(pouco), dias: pouco, frequencia: null, conta }).some((x) => x.codigo === "sem_resultado"), "abaixo do gasto mínimo não acusa");
  assert.ok(diagnosticar({ totais: somar(pouco), dias: pouco, frequencia: null, conta }).some((x) => x.codigo === "pouco_dado"));

  // Contexto da conta e selos
  const ctx = contextoDaConta([somar(bomDias), somar(ruimDias)]);
  assert.equal(ctx.ctrMediano, 1);
  assert.equal(ctx.cplMedio, 10);
  const s = selos([
    { id: "a", totais: somar([...bomDias, { qualificados: 6 }]), achados: bom },
    { id: "b", totais: somar([...ruimDias, { qualificados: 1 }]), achados: [{ codigo: "sem_resultado", nivel: "ruim", titulo: "", detalhe: "" }, { codigo: "fadiga", nivel: "ruim", titulo: "", detalhe: "" }] },
  ]);
  assert.deepEqual(s.get("a"), ["melhor_custo_qualificado", "melhor_ctr"]);
  assert.deepEqual(s.get("b"), ["em_fadiga", "sem_resultado"]);
});

// ─── Windsor: leitura das linhas reais ───────────────────────────────────────

test("Windsor: só campanhas próprias, números de texto viram número, linhas repetidas somam, criativo sem UNKNOWN e só https", async () => {
  const l = lerLinhaDia(LINHAS_DIA[1] as Record<string, unknown>)!;
  assert.equal(l.gasto, 342.38);
  assert.equal(l.conversas, 43);
  assert.equal(l.alcance, null);
  assert.equal(lerLinhaDia({ ad_id: "1" }), null, "sem data não entra");
  const dup = consolidarDias([lerLinhaDia(LINHAS_DIA[0] as Record<string, unknown>)!, { ...lerLinhaDia(LINHAS_DIA[0] as Record<string, unknown>)!, gasto: 0.62, conversas: 1 }]);
  assert.equal(dup.length, 1);
  assert.equal(dup[0].gasto, 343);
  assert.equal(dup[0].conversas, 45);

  const cr = lerCriativos(LINHAS_CRIATIVO);
  const gyn = cr.find((c) => c.ad_id === "120251322621260661")!;
  assert.equal(gyn.ranking_qualidade, "ABOVE_AVERAGE", "prefere o ranking conhecido ao UNKNOWN repetido");
  assert.equal(gyn.cta, "WHATSAPP_MESSAGE");
  assert.match(gyn.video_url!, /^https:\/\/.*video\.mp4/);
  assert.equal(gyn.permalink, "https://www.instagram.com/p/abc/");
  const inseguro = cr.find((c) => c.ad_id === "999000")!;
  assert.equal(inseguro.thumb_url, null);
  assert.equal(inseguro.video_url, null);

  // Fonte com o fetch falso: filtra conta e cliente, e nunca põe a chave em mensagem de erro
  const pedidos: string[] = [];
  const fetchFalso = (async (url: string) => {
    pedidos.push(url);
    const campos = new URL(url).searchParams.get("fields")!;
    const corpo = campos.includes("title") ? LINHAS_CRIATIVO : LINHAS_DIA;
    return new Response(JSON.stringify({ data: corpo }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const filtro = criarFiltroProprio({ contaId: CONTA, incluir: [], excluir: [] }, [SHOWMAN]);
  const fonte = criarFonteAnunciosProprios({ chave: "chave-falsa-123456", fetchImpl: fetchFalso, retries: 0 }, filtro);
  const d = await fonte.diario({ de: "2026-12-01", ate: "2026-12-02" });
  assert.deepEqual([...new Set(d.linhas.map((x) => x.ad_id))].sort(), ["120251322621260661", "120252610815140661"]);
  assert.deepEqual(d.campanhas.map((c) => [c.nome, c.proprio]).sort(), [[CAMP_SH.campaign_name, false], [CAMP_BR.campaign_name, true], [CAMP_GYN.campaign_name, true]].sort());
  const c = await fonte.criativos({ de: "2026-12-01", ate: "2026-12-02" });
  assert.ok(!c.anuncios.some((a) => a.ad_id === "120240000000000671"), "criativo do Showman não entra");
  assert.ok(pedidos.every((u) => u.startsWith("https://connectors.windsor.ai/facebook?")));

  const recusa = criarFonteAnunciosProprios({ chave: "chave-falsa-123456", retries: 0, fetchImpl: (async () => new Response(JSON.stringify({ error: "invalid api_key chave-falsa-123456" }), { status: 401 })) as unknown as typeof fetch }, filtro);
  await assert.rejects(recusa.diario({ de: "2026-12-01", ate: "2026-12-02" }), (e: Error) => /WINDSOR_ADS_API_KEY/.test(e.message) && !e.message.includes("chave-falsa-123456"));
});

// ─── Funil do Vendedor IA ────────────────────────────────────────────────────

test("funil: sem AVANTEZA_METRICS_KEY não chama nada; 401/503/404 viram mensagens claras; resposta válida passa; só anúncios nossos", async () => {
  let chamou = false;
  const nunca = (async () => { chamou = true; return new Response("{}"); }) as unknown as typeof fetch;
  await assert.rejects(buscarFunil("2026-12-01", "2026-12-02", { env: {} as NodeJS.ProcessEnv, fetchImpl: nunca }), (e: FunilErro) => e.codigo === "nao-configurado");
  assert.equal(chamou, false);
  const env = { AVANTEZA_METRICS_KEY: "k-teste", VENDEDORIA_URL: "https://via.exemplo" } as unknown as NodeJS.ProcessEnv;
  const com = (status: number, corpo: unknown = {}) => (async (url: string, init: RequestInit) => {
    assert.equal(url, "https://via.exemplo/api/integracoes/avanteza/marketing-funil?from=2026-12-01&to=2026-12-02");
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer k-teste");
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as typeof fetch;
  await assert.rejects(buscarFunil("2026-12-01", "2026-12-02", { env, fetchImpl: com(401) }), (e: FunilErro) => e.codigo === "nao-autorizado");
  await assert.rejects(buscarFunil("2026-12-01", "2026-12-02", { env, fetchImpl: com(503) }), (e: FunilErro) => e.codigo === "sem-chave-la");
  await assert.rejects(buscarFunil("2026-12-01", "2026-12-02", { env, fetchImpl: com(200, { linhas: "x" }) }), (e: FunilErro) => e.codigo === "formato");
  const ok = { versao: 1, geradoEm: "2026-12-09T10:00:00Z", periodo: { from: "2026-12-01", to: "2026-12-02" }, linhas: [
    { adId: "120251322621260661", dia: "2026-12-02", leads: 10, responderam: 7, qualificados: 4, reunioes: 2, ganhos: 1, receita: 2500, perdidos: 3, perdidosPorMotivo: { "Sem orçamento": 2, "Sem motivo": 1 } },
    { adId: "120240000000000671", dia: "2026-12-02", leads: 5, responderam: 1, qualificados: 0, reunioes: 0, ganhos: 0, receita: 0, perdidos: 0, perdidosPorMotivo: {} },
  ] };
  const f = await buscarFunil("2026-12-01", "2026-12-02", { env, fetchImpl: com(200, ok) });
  assert.deepEqual(filtrarFunilProprio(f.linhas, new Set(["120251322621260661"])).map((l) => l.adId), ["120251322621260661"]);
});

// ─── Painel (junção Meta + funil) ────────────────────────────────────────────

test("painel: junta Meta e funil por anúncio e dia, compara com o período anterior, ranking de campanhas e período personalizado", () => {
  const p = resolverPeriodoMarketing({ de: "2026-12-01", ate: "2026-12-02" }, "2026-12-09");
  assert.equal(p.id, "custom");
  assert.deepEqual(p.anterior, { de: "2026-11-29", ate: "2026-11-30", dias: 2 });
  assert.equal(resolverPeriodoMarketing({ de: "2026-12-05", ate: "2027-01-10" }, "2026-12-09").atual.ate, "2026-12-09", "não termina no futuro");
  assert.equal(resolverPeriodoMarketing({ periodo: "7" }, "2026-12-09").atual.de, "2026-12-03");
  assert.equal(resolverPeriodoMarketing({ de: "2026-02-31", ate: "2026-03-01" }, "2026-12-09").id, "30", "data inválida cai no padrão");

  const dia = (ad: string, d: string, campanha: typeof CAMP_GYN, x: Partial<LinhaDiaDb>): LinhaDiaDb => ({
    ad_id: ad, dia: d, campaign_id: campanha.campaign_id, campaign_name: campanha.campaign_name, adset_name: null, ad_name: "EMISSÃO DE PEDIDO",
    gasto: 0, impressoes: 0, cliques: 0, cliques_link: 0, conversas: 0, leads_form: 0, lp_views: 0, video_3s: 0, thruplay: 0, video_p25: 0, video_p50: 0, video_p75: 0, video_p100: 0, ...x,
  });
  const fun = (ad: string, d: string, x: Partial<LinhaFunilDb>): LinhaFunilDb => ({ ad_id: ad, dia: d, leads: 0, responderam: 0, qualificados: 0, reunioes: 0, ganhos: 0, receita: 0, perdidos: 0, perdidos_motivos: {}, ...x });
  const A = "120251322621260661", B = "120252610815140661";
  const painel = montarPainel({
    periodo: p,
    dias: [
      dia(A, "2026-12-01", CAMP_GYN, { gasto: 342.38, impressoes: 12590, cliques: 235, cliques_link: 104, conversas: 44 }),
      dia(A, "2026-12-02", CAMP_GYN, { gasto: 342.38, impressoes: 12590, cliques: 235, cliques_link: 105, conversas: 43 }),
      dia(B, "2026-12-02", CAMP_BR, { gasto: 21.16, impressoes: 574, cliques: 20, cliques_link: 12, conversas: 8 }),
      dia(A, "2026-11-30", CAMP_GYN, { gasto: 300, impressoes: 10000, cliques: 100, cliques_link: 50, conversas: 30 }), // anterior
    ],
    funil: [
      fun(A, "2026-12-01", { leads: 40, responderam: 30, qualificados: 12, reunioes: 5, ganhos: 1, receita: 2500, perdidos: 2, perdidos_motivos: { "Sem orçamento": 2 } }),
      fun(B, "2026-12-02", { leads: 8, responderam: 6, qualificados: 1 }),
    ],
    anuncios: [{ ad_id: A, ad_name: "EMISSÃO DE PEDIDO", campaign_id: CAMP_GYN.campaign_id, campaign_name: CAMP_GYN.campaign_name, adset_name: null, status: "PAUSED", titulo: "Loja física com estoque?", texto: null, cta: "WHATSAPP_MESSAGE", cta_url: null, thumb_url: "https://x/t.jpg", imagem_url: null, video_url: "https://x/v.mp4", permalink: null, preview_url: null, ranking_qualidade: "ABOVE_AVERAGE", ranking_engajamento: null, ranking_conversao: null, criado_meta: null }],
    alcance: [],
    temFunil: true,
  });
  assert.equal(painel.atual.gasto, 705.92);
  assert.equal(painel.atual.conversas, 95);
  assert.equal(painel.atual.qualificados, 13);
  assert.equal(painel.atual.receita, 2500);
  assert.equal(painel.atual.roas, 3.54);
  assert.equal(painel.atual.custoQualificado, 54.3);
  assert.equal(painel.anterior.gasto, 300);
  assert.equal(painel.variacao.gasto, 135.3);
  assert.deepEqual(painel.funil.map((e) => [e.chave, e.valor]), [["impressoes", 25754], ["cliques", 221], ["conversas", 95], ["leads", 48], ["responderam", 36], ["qualificados", 13], ["reunioes", 5], ["ganhos", 1]]);
  assert.deepEqual(painel.perdidos, [{ motivo: "Sem orçamento", quantidade: 2 }]);
  assert.deepEqual(painel.campanhas.map((c) => c.nome), [CAMP_GYN.campaign_name, CAMP_BR.campaign_name]);
  const a = painel.anuncios.find((x) => x.id === A)!;
  assert.equal(a.criativo.video, "https://x/v.mp4");
  assert.equal(a.m.qualificados, 12);
  assert.equal(a.serie.length, 2);
  assert.ok(painel.anuncios.find((x) => x.id === B)!.selos.includes("melhor_custo_qualificado"), "B: 21,16 ÷ 1 qualificado < A: 684,76 ÷ 12");
  assert.ok(!a.selos.includes("melhor_custo_qualificado"));
  assert.equal(painel.anuncios.find((x) => x.id === B)!.nome, "EMISSÃO DE PEDIDO", "sem cadastro, usa o nome da linha diária");
  assert.equal(painel.atual.frequencia, null, "personalizado não tem alcance da janela");
});

// ─── Sincronização (banco local) ─────────────────────────────────────────────

const skip = !HAS_DB && "defina TEST_DATABASE_URL (Postgres local de teste)";
before(async () => { if (!skip) await resetSchema(); });
after(async () => { if (!skip) await closeDb(); });

test("sync: grava só os anúncios nossos, renova criativo e alcance, junta o funil, trava rodada dupla e registra erro sem a chave", { skip }, async () => {
  const sh = await mkClient("Showman", { slug: "showman", kind: "midia" });
  await rawQuery("insert into avanteza.client_channels (client_id, ad_account_id, campaign_name_filter, ads_source) values ($1, $2, 'SHOW MAN', 'windsor')", [sh, `act_${CONTA}`]);
  const filtroUsado: string[] = [];
  const fonte = (filtro: ReturnType<typeof criarFiltroProprio>) => {
    filtroUsado.push("ok");
    const fetchFalso = (async (url: string) => {
      const campos = new URL(url).searchParams.get("fields")!;
      const corpo = campos.includes("title") ? LINHAS_CRIATIVO : campos.includes("date") ? LINHAS_DIA : LINHAS_DIA.map(({ date: _d, ...r }) => ({ ...r, reach: 9000 }));
      return new Response(JSON.stringify({ data: corpo }), { status: 200 });
    }) as unknown as typeof fetch;
    return criarFonteAnunciosProprios({ chave: "k", fetchImpl: fetchFalso, retries: 0 }, filtro);
  };
  const funil = async () => ({ versao: 1, geradoEm: "", periodo: { from: "", to: "" }, linhas: [
    { adId: "120251322621260661", dia: "2026-12-02", leads: 10, responderam: 7, qualificados: 4, reunioes: 2, ganhos: 1, receita: 2500, perdidos: 1, perdidosPorMotivo: { "Sem orçamento": 1 } },
    { adId: "120240000000000671", dia: "2026-12-02", leads: 9, responderam: 0, qualificados: 0, reunioes: 0, ganhos: 0, receita: 0, perdidos: 0, perdidosPorMotivo: {} as Record<string, number> },
  ] });
  const agora = () => new Date("2026-12-02T15:00:00Z");

  // Sem chave: não lê nada, registra o erro com o nome da variável
  const semChave = await sincronizarMarketing("completo", { env: {} as NodeJS.ProcessEnv, agora, funil });
  assert.equal(semChave.ok, false);
  assert.match(semChave.erro!, /WINDSOR_ADS_API_KEY/);
  assert.match((await rawQuery<{ erro: string }>("select erro from avanteza.mkt_sync"))[0].erro, /WINDSOR_ADS_API_KEY/);

  const env = { WINDSOR_ADS_API_KEY: "k" } as unknown as NodeJS.ProcessEnv;
  const r = await sincronizarMarketing("auto", { env, agora, fonte, funil });
  assert.equal(r.ok, true);
  assert.equal(r.modo, "completo", "primeira rodada é completa");
  const ads = await rawQuery<{ ad_id: string }>("select distinct ad_id from avanteza.mkt_anuncio_dia order by 1");
  assert.deepEqual(ads.map((x) => x.ad_id), ["120251322621260661", "120252610815140661"], "Showman e outra conta não entram");
  const cr = await rawQuery<{ ad_id: string; titulo: string | null; ranking_qualidade: string | null }>("select ad_id, titulo, ranking_qualidade from avanteza.mkt_anuncio order by ad_id");
  assert.equal(cr.find((x) => x.ad_id === "120251322621260661")!.ranking_qualidade, "ABOVE_AVERAGE");
  const fun = await rawQuery<{ ad_id: string; receita: number }>("select ad_id, receita from avanteza.mkt_funil_dia");
  assert.deepEqual(fun.map((x) => [x.ad_id, x.receita]), [["120251322621260661", 2500]], "funil de anúncio de cliente fica de fora");
  const alc = await rawQuery<{ janela: string }>("select distinct janela from avanteza.mkt_alcance order by 1");
  assert.deepEqual(alc.map((x) => x.janela), ["30", "7", "90", "mes"]);

  // Segunda rodada logo depois: leve (só ontem e hoje)
  const r2 = await sincronizarMarketing("auto", { env, agora: () => new Date("2026-12-02T15:10:00Z"), fonte, funil });
  assert.equal(r2.modo, "leve");
  assert.equal((await rawQuery("select 1 from avanteza.mkt_anuncio_dia")).length, 3, "leve não apaga os dias fora da janela dela");

  // Trava: outra rodada em andamento
  await rawQuery("update avanteza.mkt_sync set rodando_ate = $1", [new Date("2026-12-02T15:20:00Z").toISOString()]);
  const r3 = await sincronizarMarketing("completo", { env, agora: () => new Date("2026-12-02T15:18:00Z"), fonte, funil });
  assert.match(r3.pulado ?? "", /em andamento/);
  await rawQuery("update avanteza.mkt_sync set rodando_ate = null");

  // Excluir a campanha de Brasil na configuração → some na próxima completa
  await rawQuery("update avanteza.mkt_config set excluir = $1", [["Brasil inteiro"]]);
  await sincronizarMarketing("completo", { env, agora: () => new Date("2026-12-02T15:30:00Z"), fonte, funil });
  assert.deepEqual((await rawQuery<{ ad_id: string }>("select distinct ad_id from avanteza.mkt_anuncio_dia")).map((x) => x.ad_id), ["120251322621260661"]);
  assert.ok(filtroUsado.length >= 3);
});
