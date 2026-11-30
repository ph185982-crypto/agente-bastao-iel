// Motor 3 — "Conta do dono" (plano dos 3 motores, 27/11/2026): carrossel de 6 a 8 telas com uma conta que dói para quem tem
// negócio. Tudo é calculado AQUI, em código, a partir de valores de EXEMPLO (marcados como exemplo no post); a IA não entra.
//  - pautas: cada uma tem 3 variantes de valores (as variantes servem para as "3 variações" de um campeão);
//  - abertura: gera várias capas e escolhe a melhor por regra (número no começo, curta, algo que a pessoa reconhece);
//  - todos os números das telas e da legenda ficam ligados a uma afirmação de cálculo (os portões de fatos conferem).
const M = require('../../../static/contentModel');
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');

const conta = () => ACCOUNT.ig_id;
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const brl = (n) => `R$ ${Number(r2(n)).toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(r2(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;
const pct = (n) => `${Number(Math.round(n * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })}%`;
const vezes = (n) => `${Number(Math.round(n * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })}x`;
const mil = (n) => (n >= 1000 && n % 1000 === 0 ? `R$ ${n / 1000} mil` : brl(n));

const AVISO = 'Valores de exemplo, só para mostrar a conta. Comissão, frete, imposto e prazo mudam por loja e por marketplace: confira os seus na central do vendedor e com a sua contabilidade.';

// Cada pauta devolve: capas (candidatas), passos (rótulo, valor, explicação), licao, cta, corpo (parágrafos da legenda).
const PAUTAS = {
  sobra_marketplace: {
    tema: 'Quanto sobra de cada R$ 100 vendidos no marketplace', envio: 'quem vende em marketplace e só olha o faturamento',
    variantes: [
      { preco: 100, comissao: 0.14, imposto: 0.06, frete: 6, embalagem: 2, anuncio: 0.08, custo: 50 },
      { preco: 100, comissao: 0.16, imposto: 0.06, frete: 8, embalagem: 2, anuncio: 0.1, custo: 48 },
      { preco: 80, comissao: 0.14, imposto: 0.06, frete: 6, embalagem: 2, anuncio: 0.08, custo: 40 },
    ],
    montar(p) {
      const com = p.preco * p.comissao; const imp = p.preco * p.imposto; const ads = p.preco * p.anuncio;
      const sobra = p.preco - com - imp - p.frete - p.embalagem - ads - p.custo; const mg = (sobra / p.preco) * 100;
      return {
        valor_capa: brl(sobra),
        capas: [`Sobram **${brl(sobra)}** de cada ${brl(p.preco)} que você vende no marketplace.`, `Vendeu ${brl(p.preco)}? Sobraram **${brl(sobra)}**.`, `Você vende ${brl(p.preco)} e leva **${brl(sobra)}** para casa.`, `A conta que mostra por que faturar não é lucrar: **${brl(sobra)}** de ${brl(p.preco)}.`],
        passos: [
          ['Comissão e imposto', brl(com + imp), `${pct(p.comissao * 100)} de comissão (${brl(com)}) e ${pct(p.imposto * 100)} de imposto (${brl(imp)}) saem antes de tudo.`],
          ['Frete e embalagem', brl(p.frete + p.embalagem), `${brl(p.frete)} do frete que você banca e ${brl(p.embalagem)} de caixa, fita e etiqueta.`],
          ['Anúncio', brl(ads), `${pct(p.anuncio * 100)} do preço vai para aparecer na busca.`],
          ['Custo do produto', brl(p.custo), 'O que você pagou ao fornecedor por esta peça.'],
          ['O que sobra', brl(sobra), `${pct(mg)} do que entrou. É disso que sai o aluguel, o salário e o seu lucro.`],
        ],
        licao: 'Quem olha só o faturamento acha que está indo bem. A conta certa é **por pedido**.',
        cta: 'Manda pra quem vende em marketplace e ainda não fez essa conta.',
        corpo: [`De cada ${brl(p.preco)} vendidos neste exemplo, sobram ${brl(sobra)} (${pct(mg)}).`, `A conta: ${brl(p.preco)} − ${brl(com)} de comissão − ${brl(imp)} de imposto − ${brl(p.frete)} de frete − ${brl(p.embalagem)} de embalagem − ${brl(ads)} de anúncio − ${brl(p.custo)} do produto = ${brl(sobra)}.`, 'Faça a sua com os números da sua loja: o que parece pouco em cada linha vira a maior parte do preço no fim.'],
      };
    },
  },
  desconto_25: {
    tema: 'O desconto que faz perder dinheiro', envio: 'quem vive dando desconto para vender mais',
    variantes: [{ preco: 100, custo: 60, desconto: 0.25, vendas: 10 }, { preco: 100, custo: 65, desconto: 0.2, vendas: 10 }, { preco: 200, custo: 110, desconto: 0.3, vendas: 10 }],
    montar(p) {
      const lucro = p.preco - p.custo; const novoPreco = p.preco * (1 - p.desconto); const novoLucro = novoPreco - p.custo;
      const fator = lucro / novoLucro; const meta = lucro * p.vendas; const precisa = Math.ceil(meta / novoLucro);
      return {
        valor_capa: vezes(fator),
        capas: [`${pct(p.desconto * 100)} de desconto: você precisa vender **${vezes(fator)}** mais para lucrar o mesmo.`, `Deu ${pct(p.desconto * 100)} de desconto? Agora precisa vender **${precisa}** peças no lugar de ${p.vendas}.`, `O desconto de ${pct(p.desconto * 100)} que come **${pct((1 - novoLucro / lucro) * 100)}** do seu lucro.`],
        passos: [
          ['Preço e custo', brl(p.preco), `A peça custa ${brl(p.custo)} e sai por ${brl(p.preco)}: lucro bruto de ${brl(lucro)}.`],
          [`Com ${pct(p.desconto * 100)} de desconto`, brl(novoPreco), `O custo continua ${brl(p.custo)}. O lucro bruto cai para ${brl(novoLucro)}.`],
          ['Para lucrar o mesmo', `${precisa} vendas`, `Antes, ${p.vendas} vendas davam ${brl(meta)}. Com desconto, você precisa de ${precisa} vendas para chegar nos mesmos ${brl(meta)}.`],
          ['Ou seja', vezes(fator), 'Vender mais por menos só compensa se a quantidade subir nessa proporção.'],
        ],
        licao: 'Desconto não sai da margem do concorrente. Sai **do seu lucro**.',
        cta: 'Manda pra quem dá desconto toda semana para girar estoque.',
        corpo: [`Neste exemplo, a peça de ${brl(p.preco)} custa ${brl(p.custo)}: lucro bruto de ${brl(lucro)}.`, `Com ${pct(p.desconto * 100)} de desconto ela sai por ${brl(novoPreco)} e o lucro cai para ${brl(novoLucro)}. Para lucrar os mesmos ${brl(meta)} de ${p.vendas} vendas, você precisa de ${precisa} vendas: ${vezes(fator)} mais.`, 'Antes de baixar o preço, faça essa conta. Às vezes um brinde ou frete melhor custa menos que o desconto.'],
      };
    },
  },
  prazo_recebimento: {
    tema: 'O boleto vence antes do cliente pagar', envio: 'quem vende bem mas vive sem dinheiro em caixa',
    variantes: [{ vendas: 30000, custoPct: 0.6, fornecedor: 30, recebe: 45 }, { vendas: 50000, custoPct: 0.55, fornecedor: 28, recebe: 40 }, { vendas: 20000, custoPct: 0.6, fornecedor: 30, recebe: 60 }],
    montar(p) {
      const custo = p.vendas * p.custoPct; const buraco = p.recebe - p.fornecedor; const caixa = (custo * buraco) / 30; const dobro = caixa * 2;
      return {
        valor_capa: `${buraco} dias`,
        capas: [`O boleto vence **${buraco} dias** antes do dinheiro da venda chegar.`, `Você vende ${mil(p.vendas)} por mês e precisa de **${brl(caixa)}** parados só para pagar o fornecedor.`, `Vender mais pode **quebrar** a sua loja. A conta do prazo:`],
        passos: [
          ['Vendas no mês', mil(p.vendas), `Desse total, ${pct(p.custoPct * 100)} é custo de mercadoria: ${brl(custo)}.`],
          ['O fornecedor cobra em', `${p.fornecedor} dias`, 'O boleto chega antes de a maior parte das vendas cair na conta.'],
          ['O marketplace paga em', `${p.recebe} dias`, 'Prazo de exemplo: cada plataforma e cada forma de pagamento tem o seu.'],
          ['O buraco no caixa', brl(caixa), `São ${buraco} dias de custo para bancar do próprio bolso: ${brl(custo)} × ${buraco} ÷ 30.`],
          ['Se as vendas dobrarem', brl(dobro), 'O buraco dobra junto. Por isso loja que cresce rápido fica sem caixa.'],
        ],
        licao: 'Lucro no papel não paga boleto. **Prazo** paga.',
        cta: 'Manda pra quem diz que vende bem mas nunca tem dinheiro em caixa.',
        corpo: [`Neste exemplo, a loja vende ${mil(p.vendas)} por mês e ${brl(custo)} são custo de mercadoria.`, `O fornecedor cobra em ${p.fornecedor} dias e o dinheiro das vendas chega em ${p.recebe}: são ${buraco} dias de diferença, ou ${brl(caixa)} que precisam estar no caixa. Se as vendas dobrarem, o buraco vai para ${brl(dobro)}.`, 'Negocie prazo com o fornecedor antes de acelerar as vendas, ou cresça sabendo de onde vem esse dinheiro.'],
      };
    },
  },
  anuncio_por_pedido: {
    tema: 'Quanto custa o anúncio por pedido fechado', envio: 'quem acha que anúncio sempre dá lucro',
    variantes: [{ cpc: 0.8, conversao: 0.02, ticket: 120, margem: 0.3 }, { cpc: 1.2, conversao: 0.025, ticket: 150, margem: 0.35 }, { cpc: 0.6, conversao: 0.015, ticket: 90, margem: 0.3 }],
    montar(p) {
      const cliques = 1 / p.conversao; const custoPedido = p.cpc / p.conversao; const lucro = p.ticket * p.margem; const res = lucro - custoPedido;
      const melhor = p.conversao * 1.5; const custo2 = p.cpc / melhor; const res2 = lucro - custo2;
      return {
        valor_capa: brl(custoPedido),
        capas: [`Cada pedido que veio do anúncio custou **${brl(custoPedido)}**. Ele deixa ${brl(lucro)}.`, `Você paga ${brl(p.cpc)} por clique e acha barato. O pedido sai por **${brl(custoPedido)}**.`, `O anúncio que vende e **dá prejuízo**: a conta por pedido.`],
        passos: [
          ['Cliques para 1 venda', `${Math.round(cliques)} cliques`, `O clique custa ${brl(p.cpc)} e parece pouco. Com ${pct(p.conversao * 100)} de conversão, ${Math.round(cliques)} pessoas clicam para 1 comprar.`],
          ['Custo por pedido', brl(custoPedido), `${Math.round(cliques)} cliques × ${brl(p.cpc)}.`],
          ['O que o pedido deixa', brl(lucro), `Ticket de ${brl(p.ticket)} com ${pct(p.margem * 100)} de margem.`],
          ['Resultado por venda', brl(res), res < 0 ? 'Cada venda do anúncio tira dinheiro do caixa.' : 'Sobra pouco: qualquer variação no clique vira prejuízo.'],
          ['Com conversão de ' + pct(melhor * 100), brl(res2), `O pedido passa a custar ${brl(custo2)}. Foto, preço e descrição mexem nisso, não o orçamento.`],
        ],
        licao: 'Não olhe o custo do clique. Olhe o custo **por pedido**.',
        cta: 'Manda pra quem aumenta o orçamento do anúncio sem olhar o pedido.',
        corpo: [`Neste exemplo, o clique custa ${brl(p.cpc)} e ${pct(p.conversao * 100)} de quem clica compra: são ${Math.round(cliques)} cliques por pedido, ou ${brl(custoPedido)}.`, `O pedido de ${brl(p.ticket)} com ${pct(p.margem * 100)} de margem deixa ${brl(lucro)}. Resultado por venda: ${brl(res)}.`, `Se a conversão sobe para ${pct(melhor * 100)}, o pedido passa a custar ${brl(custo2)} e o resultado vira ${brl(res2)}. Antes de pôr mais dinheiro, melhore o anúncio.`],
      };
    },
  },
  frete_gratis: {
    tema: 'O frete grátis que come a margem', envio: 'quem dá frete grátis em tudo',
    variantes: [{ ticket: 79, frete: 22, margem: 0.35 }, { ticket: 99, frete: 25, margem: 0.4 }, { ticket: 60, frete: 20, margem: 0.4 }],
    montar(p) {
      const mg = p.ticket * p.margem; const sobra = mg - p.frete; const come = (p.frete / mg) * 100;
      return {
        valor_capa: pct(come),
        capas: [`Frete grátis num pedido de ${brl(p.ticket)} come **${pct(come)}** da sua margem.`, `Você dá frete grátis e fica com **${brl(sobra)}** de um pedido de ${brl(p.ticket)}.`, `"Frete grátis" é o frete que **você** paga. A conta:`],
        passos: [
          ['Pedido', brl(p.ticket), `Com ${pct(p.margem * 100)} de margem, ele deixa ${brl(mg)}.`],
          ['Frete que você banca', brl(p.frete), 'Valor de exemplo: depende do peso, da distância e do contrato.'],
          ['Sobra do pedido', brl(sobra), `O frete levou ${pct(come)} do que o pedido deixava.`],
        ],
        licao: 'Frete grátis funciona com **pedido mínimo**. Sem ele, você paga para vender.',
        cta: 'Manda pra quem dá frete grátis em qualquer valor de pedido.',
        corpo: [`Neste exemplo, o pedido de ${brl(p.ticket)} tem ${pct(p.margem * 100)} de margem: ${brl(mg)}.`, `O frete de ${brl(p.frete)} sai dessa margem e sobram ${brl(sobra)}. Ou seja, o frete comeu ${pct(come)} do que o pedido deixava.`, 'Ponha um valor mínimo para o frete grátis ou embuta parte do frete no preço.'],
      };
    },
  },
  devolucao: {
    tema: 'Quanto custa a devolução', envio: 'quem vende moda ou calçado online',
    variantes: [{ pedidos: 100, taxa: 0.08, ida: 18, volta: 18, custo: 60, perda: 0.3 }, { pedidos: 100, taxa: 0.12, ida: 20, volta: 20, custo: 70, perda: 0.2 }, { pedidos: 100, taxa: 0.05, ida: 15, volta: 15, custo: 50, perda: 0.3 }],
    montar(p) {
      const n = Math.round(p.pedidos * p.taxa); const porDev = p.ida + p.volta + p.custo * p.perda; const total = n * porDev; const porPedido = total / p.pedidos;
      return {
        valor_capa: brl(total),
        capas: [`${n} devoluções em ${p.pedidos} pedidos custam **${brl(total)}**.`, `Cada devolução te custa **${brl(porDev)}**, mesmo quando o produto volta inteiro.`, `A devolução que não aparece no preço: **${brl(porPedido)}** em cada pedido.`],
        passos: [
          ['Devoluções', `${n} de ${p.pedidos}`, `Taxa de exemplo de ${pct(p.taxa * 100)} dos pedidos.`],
          ['Frete de ida e de volta', brl(p.ida + p.volta), `${brl(p.ida)} para ir e ${brl(p.volta)} para voltar.`],
          ['Produto que não revende igual', brl(p.custo * p.perda), `${pct(p.perda * 100)} do custo de ${brl(p.custo)} perdido entre etiqueta, avaria e liquidação.`],
          ['Por devolução', brl(porDev), `Somando tudo, cada devolução custa ${brl(porDev)}.`],
          ['Dividido em todos os pedidos', brl(porPedido), `${brl(total)} ÷ ${p.pedidos} pedidos. Esse valor precisa estar no preço.`],
        ],
        licao: 'Tabela de medidas e foto fiel cortam devolução. Devolução cortada é **lucro**.',
        cta: 'Manda pra quem vende moda online e não põe a devolução no preço.',
        corpo: [`Neste exemplo, ${n} de ${p.pedidos} pedidos voltam. Cada devolução custa ${brl(porDev)}: ${brl(p.ida + p.volta)} de frete de ida e volta e ${brl(p.custo * p.perda)} de produto que não revende pelo mesmo preço.`, `No total são ${brl(total)}, ou ${brl(porPedido)} em cada pedido vendido.`, 'Ponha esse custo no preço e trabalhe para reduzir a taxa: medida certa, foto fiel e descrição completa.'],
      };
    },
  },
  parcelamento: {
    tema: 'O "sem juros" que você paga', envio: 'quem parcela tudo em 10x sem juros',
    variantes: [{ preco: 200, taxa: 0.12, margem: 0.3 }, { preco: 300, taxa: 0.1, margem: 0.35 }, { preco: 150, taxa: 0.14, margem: 0.3 }],
    montar(p) {
      const custo = p.preco * p.taxa; const mg = p.preco * p.margem; const come = (custo / mg) * 100;
      return {
        valor_capa: brl(custo),
        capas: [`Parcelar em 10x "sem juros" te custa **${brl(custo)}** numa venda de ${brl(p.preco)}.`, `O cliente não paga juros. **Você** paga ${brl(custo)}.`, `O "sem juros" que come **${pct(come)}** do seu lucro.`],
        passos: [
          ['Venda parcelada', brl(p.preco), `Margem de ${pct(p.margem * 100)}: ${brl(mg)} de lucro bruto.`],
          ['Para receber à vista', brl(custo), `Taxa de exemplo de ${pct(p.taxa * 100)} para antecipar as parcelas.`],
          ['O que sobra', brl(mg - custo), `O parcelamento levou ${pct(come)} da margem.`],
        ],
        licao: 'Ofereça desconto **no Pix** e deixe o parcelado pelo preço cheio.',
        cta: 'Manda pra quem parcela tudo em 10x e não sabe quanto isso custa.',
        corpo: [`Neste exemplo, a venda de ${brl(p.preco)} tem ${pct(p.margem * 100)} de margem: ${brl(mg)}.`, `Para receber à vista as 10 parcelas, a taxa de exemplo de ${pct(p.taxa * 100)} leva ${brl(custo)}. Sobram ${brl(mg - custo)}: o "sem juros" comeu ${pct(come)} do lucro.`, 'Confira a taxa real da sua maquininha ou do seu marketplace e ponha no preço.'],
      };
    },
  },
  estoque_parado: {
    tema: 'O estoque parado que custa caro', envio: 'quem compra muito para ganhar desconto do fornecedor',
    variantes: [{ estoque: 50000, meses: 4, juros: 0.02 }, { estoque: 80000, meses: 6, juros: 0.015 }, { estoque: 30000, meses: 3, juros: 0.02 }],
    montar(p) {
      const custo = p.estoque * p.juros * p.meses;
      return {
        valor_capa: brl(custo),
        capas: [`${mil(p.estoque)} parados no estoque por ${p.meses} meses custam **${brl(custo)}**.`, `O desconto do fornecedor que **custa ${brl(custo)}** no fim.`, `Estoque parado não é patrimônio. É **${brl(custo)}** de custo.`],
        passos: [
          ['Estoque parado', mil(p.estoque), 'Mercadoria comprada a mais para pegar desconto.'],
          ['Custo do dinheiro', `${pct(p.juros * 100)} ao mês`, 'É o que esse dinheiro renderia ou o juro que você paga para repor o caixa (exemplo).'],
          [`Em ${p.meses} meses`, brl(custo), `${mil(p.estoque)} × ${pct(p.juros * 100)} × ${p.meses} meses.`],
        ],
        licao: 'Só vale comprar a mais se o desconto for **maior** que esse custo.',
        cta: 'Manda pra quem enche o estoque toda vez que o fornecedor dá desconto.',
        corpo: [`Neste exemplo, ${mil(p.estoque)} ficam parados por ${p.meses} meses.`, `Com o dinheiro custando ${pct(p.juros * 100)} ao mês, isso dá ${brl(custo)}. Se o desconto do fornecedor foi menor que isso, a compra grande saiu mais cara.`, 'Compare sempre o desconto com o tempo que a mercadoria vai ficar parada.'],
      };
    },
  },
};

// Escolha da abertura: gera as capas e dá nota por regra (o plano pede a melhor entre várias versões, com número ou algo
// que a pessoa reconhece). Mais nota: número logo no começo, poucas palavras, fala com "você", não foi usada nos 30 dias.
function notaCapa(t, usadas = new Set()) {
  const limpo = t.replace(/\*\*/g, ''); const pal = limpo.split(/\s+/).filter(Boolean);
  let n = 0;
  if (/\d/.test(limpo)) n += 3;
  if (pal.slice(0, 4).some((w) => /\d/.test(w))) n += 2;
  if (pal.length <= 12) n += 2; else if (pal.length > 18) n -= 2;
  if (/\bvoc[eê]\b|\bsua\b|\bseu\b/i.test(limpo)) n += 1;
  if (/\*\*/.test(t)) n += 1;
  if (usadas.has(limpo.toLowerCase())) n -= 10;
  return n;
}
function escolherCapa(capas, usadas) {
  const notas = capas.map((t) => ({ t, nota: notaCapa(t, usadas) })).sort((a, b) => b.nota - a.nota);
  return { escolhida: notas[0].t, versoes: notas.length, notas };
}

// Monta a peça (textos e números), sem banco. `variante` = índice dos valores de exemplo.
function montar(pautaId, { variante = 0, capasUsadas = new Set() } = {}) {
  const pa = PAUTAS[pautaId]; if (!pa) throw new Error(`Pauta de conta desconhecida: ${pautaId}`);
  const p = pa.variantes[variante % pa.variantes.length];
  const x = pa.montar(p);
  const capa = escolherCapa(x.capas, capasUsadas);
  const total = 1 + x.passos.length + 2;
  const slides = [{ id: 's1', funcao: 'capa', layout: 'conta_capa', tema_visual: 'conta', titulo: null, texto: capa.escolhida, dados: { valor: x.valor_capa }, claim_ids: ['k_conta'] }];
  x.passos.forEach(([rotulo, valor, texto], i) => slides.push({ id: `s${i + 2}`, funcao: 'explicacao', layout: 'conta_passo', tema_visual: 'conta', titulo: rotulo, texto, dados: { valor, rotulo, passo: `passo ${i + 1}` }, claim_ids: ['k_conta'] }));
  slides.push({ id: `s${total - 1}`, funcao: 'conclusao', layout: 'conta_texto', tema_visual: 'conta', titulo: 'A lição', texto: x.licao, dados: {}, claim_ids: ['k_conta'] });
  slides.push({ id: `s${total}`, funcao: 'encerramento', layout: 'conta_texto', tema_visual: 'conta', titulo: 'Manda pra alguém', texto: x.cta, dados: {}, claim_ids: [] });
  const capaLimpa = capa.escolhida.replace(/\*\*/g, '');
  let legenda = [capaLimpa, '', ...x.corpo, '', AVISO, '', 'Salva este post e refaz a conta com os números da sua loja.', x.cta, '', 'Siga @pedro_destrava para mais contas do dono.'].join('\n');
  if (legenda.length > 1200) legenda = [capaLimpa, '', ...x.corpo.slice(0, 2), '', AVISO, '', x.cta].join('\n').slice(0, 1200);
  return { pauta: pautaId, variante: variante % pa.variantes.length, tema: pa.tema, envio: pa.envio, capa, slides, legenda, titulo: `Conta do dono: ${pa.tema}`.slice(0, 140) };
}

// Números que aparecem em qualquer texto da peça (telas, valores e legenda): todos são resultado do cálculo acima.
function numerosDa(peca) {
  const textos = [...peca.slides.flatMap((s) => [s.titulo, s.texto, s.dados?.valor, s.dados?.rotulo, s.dados?.passo]), peca.legenda].filter(Boolean).join('\n');
  const vals = new Map();
  for (const n of M.extrairNumeros(textos)) vals.set(String(n.valor), { valor: n.valor, unidade: n.tipo === 'percentual' ? '%' : 'exemplo' });
  return [...vals.values()];
}

// Cria o conteúdo pronto para aprovar (status em_revisao), com afirmação de cálculo e auditoria "gerada em código".
async function criar(pautaId, { variante = 0, deps = {}, origem = 'piloto_conta', variacaoDe = null, agora = new Date() } = {}) {
  const a = deps.armazem || armazem();
  if (!a?.duravel) throw Object.assign(new Error('Criar a Conta do dono precisa do banco de dados no servidor.'), { status: 503 });
  const usadas = new Set(deps.capasUsadas || []);
  const peca = montar(pautaId, { variante, capasUsadas: usadas });
  const c = M.novoConteudo({ titulo: peca.titulo, formato: 'carrossel', origem: { tipo: 'formato', formato: 'conta' } });
  c.formato_visual = 'conta';
  const em = agora.toISOString();
  const fonteTexto = `Exemplo calculado pela ferramenta (${peca.tema}). ${AVISO}`;
  c.fonte_principal = { tipo: 'calculo_exemplo', url: null, titulo: 'Conta de exemplo calculada em código', veiculo: 'Pedro Destrava', dominio: null, origem: 'Cálculo da ferramenta com valores de exemplo', texto: fonteTexto, publicada_em: em };
  c.evidencias = [{ id: 'e_calc', tipo: 'primaria', autoridade: 'primaria', correspondencia: 'integral', relacao: 'sustenta', grupo: 'g_calculo', via: 'calculo', trecho: fonteTexto, trecho_encontrado: true, origem: 'Cálculo da ferramenta', titulo: 'Conta de exemplo', consultada_em: em, limitacoes: 'Valores de exemplo, não dados de uma loja real.' }];
  const valores = numerosDa(peca);
  c.claims = [{ id: 'k_conta', texto: `Conta de exemplo: ${peca.tema}.`, tipo: 'calculo', natureza: 'dado', central: true, valores, evidencias: ['e_calc'], revisao: {}, calculo: { formula: 'ver telas', entradas: [], resultado: null } }];
  c.claims.forEach((k) => { const r = M.avaliarAfirmacao(k, c.evidencias); k.estado = r.estado; k.motivo_estado = r.motivo; k.exige_atribuicao = r.exige_atribuicao; });
  M.criarVersao(c, { estrutura: 'lista', capas: [], capa_escolhida: null, slides: peca.slides, legenda: peca.legenda, legenda_claim_ids: ['k_conta'], cta: '', hashtags: [], formato: 'carrossel' }, { quem: 'sistema', rotulo: 'Conta do dono (calculada em código)' });
  c.pipeline = Object.fromEntries(Object.keys(c.pipeline || {}).map((k) => [k, { estado: 'concluida' }]));
  const v = M.versaoAtiva(c);
  c.auditoria_textos = Object.fromEntries(v.slides.map((sl) => [sl.id, { slide_id: sl.id, hash_texto: M.hash(M.textoParaAuditoria(sl)), premissas: [], origem: 'gerada_em_codigo', gerado_em: em }]));
  c.auditoria_textos.legenda = { slide_id: 'legenda', hash_texto: M.hash(v.legenda), premissas: [], origem: 'gerada_em_codigo', gerado_em: em };
  // Ficha do motor (o filtro antes de publicar e o placar leem daqui).
  c.motor = { id: 'conta', pauta: pautaId, variante: peca.variante, variacao_de: variacaoDe, criado_em: em };
  c.ficha = { original: true, abertura: peca.capa.escolhida.replace(/\*\*/g, ''), abertura_versoes: peca.capa.versoes, envio_para: peca.envio, ideia: peca.tema, fontes: [{ tipo: 'calculo', texto: 'Valores de exemplo calculados em código; avisado na legenda.' }] };
  M.registrar(c, 'sistema', 'motor_conta', `Conta do dono: ${peca.tema} (variante ${peca.variante + 1}).`);
  // Arte de cada tela
  const arte = deps.arte || require('../arte'); const sharp = deps.sharp || require('sharp');
  c.arte = { ...(c.arte || {}), renders: [] }; const avisos = [];
  for (const [i, s] of v.slides.entries()) {
    const r = await arte.renderizarSlide(s, { indice: i + 1, total: v.slides.length });
    const key = `render:${c.id}:${v.id}:${s.id}:${M.hashRender(s)}`;
    const previa = await sharp(r.png).flatten({ background: '#18191D' }).jpeg({ quality: 88 }).toBuffer().catch(() => null);
    await a.arquivos.salvar(conta(), key, previa || r.png, previa ? 'image/jpeg' : 'image/png');
    c.arte.renders.push({ slide_id: s.id, versao: v.id, texto_hash: M.hashRender(s), blob_key: key, indice: i + 1, total: v.slides.length, metrics: r.metrics, elementos: r.metrics.elementos || [], gerada_em: em });
    if (r.metrics.cabe === false) avisos.push(`Tela ${i + 1}: o texto não coube.`);
  }
  c.status = 'em_revisao';
  c.studio = { estado: 'pronto', concluido_em: em, origem };
  await a.conteudos.salvar(conta(), c.id, c, 0);
  return { id: c.id, titulo: c.titulo, pauta: pautaId, variante: peca.variante, telas: v.slides.length, abertura: c.ficha.abertura, avisos };
}

module.exports = { PAUTAS, AVISO, montar, criar, escolherCapa, notaCapa, numerosDa, brl, pct };
