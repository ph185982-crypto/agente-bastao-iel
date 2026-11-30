// Bancos de pauta dos motores de Reels (plano dos 3 motores, 27/11/2026).
//  - Motor 1 (Acervo): os posts do PRÓPRIO perfil com mais envios por alcance (Raio-X guardado; só os de 20 mil+ de alcance),
//    refeitos do zero: narração nova, texto que acrescenta contexto e a lição para quem vende. Sem o vídeo ou a foto originais.
//    Sem Raio-X guardado, usa as sementes abaixo (temas campeões citados no diagnóstico de 27/11).
//  - Motor 2 (Nostalgia de negócio): marca, produto ou campanha que o brasileiro de 25 a 44 anos reconhece + a virada para quem
//    tem loja. Os fatos de cada pauta passam pela pesquisa do Studio (conferência independente) antes de chegar à aprovação.
const { armazem } = require('../armazem');
const { ACCOUNT } = require('../account');

const ESTRUTURA = `ESTRUTURA DO REEL (30 a 45 segundos, narrado):
1) Reconhecimento: a primeira frase faz a pessoa se ver no assunto ("se você lembra disso, você é de antes de 2000").
2) O fato em até 3 frases curtas, só com o que a fonte confirma.
3) A lição: o que isso ensina a quem tem loja ou vende em marketplace.
4) Fechamento com envio: "manda pra quem vende" (uma ação só).
REGRAS DE ORIGINALIDADE: não use vídeo, foto ou trecho de comercial de terceiros; o texto na tela acrescenta contexto; nada de marca d'água.`;

// Sementes do Acervo (diagnóstico de 27/11). Só fatos amplamente documentados; o Studio confere cada um.
const ACERVO_SEMENTES = [
  { id: 'ac:hilux', titulo: 'A Hilux virou lenda antes de virar propaganda', fatos: 'Em 2003, o programa britânico Top Gear tentou destruir uma Toyota Hilux de 1988: afundou no mar, bateu com uma bola de demolição e a deixou no alto de um prédio que foi implodido. Depois de reparos com ferramentas básicas, o motor voltou a funcionar.', licao: 'A melhor propaganda é o produto aguentar o que o cliente faz com ele. Reputação de loja se constrói igual: pedido que chega certo, todo dia.' },
  { id: 'ac:honda', titulo: 'Honda: de uma oficina a uma das maiores fabricantes do mundo', fatos: 'Soichiro Honda fundou a Honda Motor Company em 1948, no Japão, começando com motores auxiliares para bicicletas.', licao: 'Ninguém começa grande. Começa resolvendo um problema pequeno muito bem e repetindo.' },
  { id: 'ac:toyota', titulo: 'Toyota: confiança é método', fatos: 'O Sistema Toyota de Produção, desenvolvido por Taiichi Ohno, ficou famoso pelo kanban e pela ideia de parar a linha quando aparece um defeito.', licao: 'Loja que cresce sem processo cresce o erro junto. Anote o passo a passo de cada pedido antes de acelerar.' },
  { id: 'ac:nasceu_80_90', titulo: 'Se você nasceu entre os anos 80 e 90, você viu o varejo mudar três vezes', fatos: 'Quem nasceu entre 1980 e 1999 cresceu com locadora de vídeo e loja de departamento, viu a internet discada chegar e hoje compra pelo celular.', licao: 'O cliente mudou de canal três vezes em uma geração. A loja que não foi junto ficou para trás.' },
];

// Motor 2: nostalgia de negócio. Cada fato é conferido pelo Studio antes de a peça chegar à aprovação.
const NOSTALGIA = [
  { id: 'no:bombril', titulo: 'Bombril, 1001 utilidades', fatos: 'O ator Carlos Moreno foi o garoto-propaganda da Bombril por décadas, a partir de 1978, e a campanha entrou para o Guinness como a mais longa com o mesmo garoto-propaganda.', licao: 'Consistência vende: a mesma cara, a mesma promessa, por anos. Loja que muda a identidade todo mês não fica na cabeça de ninguém.' },
  { id: 'no:parmalat', titulo: 'Os mamíferos da Parmalat', fatos: 'Em 1996 a Parmalat lançou a campanha dos "Mamíferos", com crianças fantasiadas de bichos, e trocava embalagens por bichos de pelúcia.', licao: 'Fazer o cliente juntar e voltar é mais barato que achar cliente novo. Pense no seu programa de recompra.' },
  { id: 'no:mappin', titulo: 'O Mappin fechou', fatos: 'O Mappin, loja de departamentos fundada em São Paulo em 1913, fechou as portas em 1999.', licao: 'Ser tradicional não protege. Quem não acompanha onde o cliente compra perde o cliente, mesmo depois de 80 anos.' },
  { id: 'no:varig', titulo: 'Varig, a maior do Brasil', fatos: 'A Varig foi por décadas a maior companhia aérea brasileira e entrou em recuperação judicial em 2005.', licao: 'Tamanho não é caixa. Faturar muito com custo alto quebra empresa grande e loja pequena do mesmo jeito.' },
  { id: 'no:orkut', titulo: 'Lembra do Orkut?', fatos: 'O Orkut foi lançado pelo Google em 2004, virou febre no Brasil e foi encerrado em 2014.', licao: 'A plataforma não é sua. Venda no marketplace, mas guarde o contato do cliente e tenha mais de um canal.' },
  { id: 'no:nokia3310', titulo: 'O Nokia 3310', fatos: 'O Nokia 3310 foi lançado em 2000 e virou um dos celulares mais vendidos da história.', licao: 'Liderança de hoje não garante a de amanhã. Quando o jeito de comprar muda, o produto campeão também muda.' },
  { id: 'no:blockbuster', titulo: 'A Blockbuster e a Netflix', fatos: 'Em 2000, a Blockbuster teve a chance de comprar a Netflix por cerca de 50 milhões de dólares e recusou.', licao: 'Desprezar o canal novo custa caro. Quem achava que marketplace era "coisa de quem vende barato" está correndo atrás hoje.' },
  { id: 'no:kodak', titulo: 'A Kodak inventou a câmera digital', fatos: 'Um engenheiro da Kodak, Steve Sasson, criou a primeira câmera digital em 1975. A Kodak pediu recuperação judicial em 2012.', licao: 'Ter a novidade na mão não basta. É preciso ter coragem de mudar o que já dá dinheiro.' },
  { id: 'no:havaianas', titulo: 'Havaianas: de chinelo barato a moda', fatos: 'As Havaianas foram lançadas em 1962. Nos anos 90 a marca reposicionou o chinelo com cores e campanhas e ele virou moda.', licao: 'O mesmo produto pode valer muito mais com outra história. Antes de baixar preço, mude como você apresenta.' },
  { id: 'no:caloi', titulo: '"Não esqueça a minha Caloi"', fatos: 'A frase "Não esqueça a minha Caloi" virou bordão de propaganda de Natal da Caloi no Brasil.', licao: 'Quando o cliente pede o produto pelo nome da sua marca, você parou de competir só por preço.' },
  { id: 'no:fusca', titulo: 'O Fusca voltou', fatos: 'O Fusca foi fabricado no Brasil de 1959 a 1986 e voltou a ser produzido entre 1993 e 1996.', licao: 'Produto simples, barato de manter e fácil de entender vende por décadas. Complicar o anúncio afasta.' },
  { id: 'no:gol', titulo: 'O carro mais vendido do Brasil por 27 anos', fatos: 'O Volkswagen Gol foi o carro mais vendido do Brasil por 27 anos seguidos, de 1987 a 2013.', licao: 'Ninguém fica 27 anos no topo com promoção. Fica com constância: preço certo, peça fácil, entrega garantida.' },
  { id: 'no:bamerindus', titulo: 'A poupança Bamerindus "continua numa boa"', fatos: 'O jingle da poupança Bamerindus marcou os anos 80 e 90. Em 1997 o banco sofreu intervenção e foi vendido ao HSBC.', licao: 'Jingle bom não salva caixa ruim. Marca forte precisa de conta que fecha.' },
  { id: 'no:poneis', titulo: 'Os pôneis malditos', fatos: 'Em 2011 a Nissan lançou a campanha dos "pôneis malditos" para a picape Frontier, e a música grudou no Brasil inteiro.', licao: 'O que gruda é o que a pessoa repete para outra. Seu anúncio dá vontade de mandar para alguém?' },
  { id: 'no:kichute', titulo: 'O Kichute', fatos: 'O Kichute, da Alpargatas, era o tênis com travas que as crianças usavam para a escola e para o futebol nos anos 70 e 80.', licao: 'Produto que resolve dois usos com um preço vira campeão. Procure o "dois em um" no seu catálogo.' },
];

// Campeões reais do perfil (Raio-X guardado): 20 mil+ de alcance, ordenados por envios por alcance.
async function acervoDoRaioX({ deps = {} } = {}) {
  let posts = deps.postsRaioX;
  if (!posts) {
    const a = armazem(); if (!a?.duravel) return [];
    try { posts = (await a.radar.obter(ACCOUNT.ig_id, 'raio_x', 'ultimo'))?.doc?.posts || []; } catch { posts = []; }
  }
  return posts.filter((p) => (p.alcance || 0) >= 20000 && Number.isFinite(p.envios) && String(p.legenda || '').trim().length >= 25)
    .map((p) => ({ p, taxa: p.envios / p.alcance }))
    .sort((x, y) => y.taxa - x.taxa).slice(0, 30)
    .map(({ p, taxa }) => ({
      id: `ac:${p.id}`, titulo: String(p.legenda).replace(/\s+/g, ' ').split(/[.!?\n]/)[0].slice(0, 90),
      fatos: `Post campeão do próprio perfil (${p.tipo || 'post'} de ${String(p.em || '').slice(0, 10)}): alcance ${Number(p.alcance).toLocaleString('pt-BR')}, ${(taxa * 100).toFixed(1).replace('.', ',')}% de envios por alcance. Assunto, pela legenda original: ${String(p.legenda).replace(/\s+/g, ' ').slice(0, 400)}`,
      licao: 'Feche com a lição desse assunto para quem tem loja ou vende em marketplace.',
      campeao: { id: p.id, alcance: p.alcance, envios: p.envios, taxa: Math.round(taxa * 10000) / 100 },
    }));
}

// Texto que vai para o Studio (precisa de 200+ caracteres). `variacao`: pede outro ângulo do mesmo tema.
function briefing(motor, pauta, { variacao = null } = {}) {
  const cab = motor === 'acervo'
    ? 'REEL DO MOTOR "ACERVO": versão NOVA de um tema que já foi campeão no @pedro_destrava. Não repita o texto antigo; refaça do zero, na voz do Pedro.'
    : 'REEL DO MOTOR "NOSTALGIA DE NEGÓCIO": algo que o brasileiro de 25 a 44 anos reconhece na hora, com a virada para quem tem loja.';
  return [
    cab,
    `TEMA: ${pauta.titulo}`,
    `FATOS (use só o que as fontes confirmarem): ${pauta.fatos}`,
    `LIÇÃO PARA QUEM VENDE: ${pauta.licao}`,
    variacao ? `VARIAÇÃO: este tema rendeu acima de 1,5% de envios. Faça OUTRO ângulo (outro exemplo ou a consequência seguinte), sem repetir a abertura anterior: "${String(variacao.abertura || '').slice(0, 120)}".` : '',
    ESTRUTURA,
  ].filter(Boolean).join('\n\n');
}

module.exports = { ACERVO_SEMENTES, NOSTALGIA, acervoDoRaioX, briefing, ESTRUTURA };
