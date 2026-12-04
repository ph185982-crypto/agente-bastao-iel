// Banco de marcas da série "Por trás da marca" (04/12/2026). Só marca que o público brasileiro conhece e cujo artigo na
// Wikipédia em português tem a história contada (títulos conferidos em 04/12: artigo existe e tem mais de ~4 mil
// caracteres). `wiki` é o título exato do artigo. A ordem alterna marca de fora e marca brasileira.
const MARCAS = [
  ['Nintendo', 'Nintendo'], ['Havaianas', 'Havaianas'], ['Nokia', 'Nokia'], ['Bombril', 'Bombril'],
  ['Lamborghini', 'Lamborghini'], ['Casas Bahia', 'Casas Bahia'], ['Toyota', 'Toyota'], ['Guaraná Antarctica', 'Guaraná Antarctica'],
  ['Coca-Cola', 'Coca-Cola'], ['Magazine Luiza', 'Magazine Luiza'], ['Sony', 'Sony'], ['Tramontina', 'Tramontina'],
  ['Netflix', 'Netflix'], ['Embraer', 'Embraer'], ['Peugeot', 'Peugeot'], ['Lacta', 'Lacta'],
  ['Nike', 'Nike, Inc.'], ['Gurgel', 'Gurgel'], ['Adidas', 'Adidas'], ['Caloi', 'Caloi'],
  ['McDonald\'s', 'McDonald\'s'], ['Sadia', 'Sadia'], ['Ferrari', 'Ferrari'], ['Cacau Show', 'Cacau Show'],
  ['Amazon', 'Amazon'], ['O Boticário', 'O Boticário'], ['Honda', 'Honda'], ['Estrela', 'Estrela (empresa)'],
  ['Apple', 'Apple'], ['Gerdau', 'Gerdau'], ['Suzuki', 'Suzuki'], ['Varig', 'Varig'],
  ['YouTube', 'YouTube'], ['Nubank', 'Nubank'], ['Mitsubishi', 'Mitsubishi'], ['Brahma', 'Brahma (cerveja)'],
  ['Starbucks', 'Starbucks'], ['WEG', 'WEG S.A.'], ['Kodak', 'Kodak'], ['Monark', 'Monark'],
  ['Pepsi', 'Pepsi'], ['Mercado Livre', 'Mercado Livre'], ['Harley-Davidson', 'Harley-Davidson'], ['Lojas Renner', 'Lojas Renner'],
  ['Disney', 'The Walt Disney Company'], ['Votorantim', 'Votorantim S/A'], ['Volkswagen', 'Volkswagen'], ['Dolly', 'Dolly (refrigerante)'],
  ['Google', 'Google'], ['iFood', 'IFood'], ['Porsche', 'Porsche'], ['Antarctica', 'Companhia Antarctica Paulista'],
  ['Microsoft', 'Microsoft'], ['Azul', 'Azul Linhas Aéreas Brasileiras'], ['Rolex', 'Rolex'], ['Perdigão', 'Perdigão (marca)'],
  ['IKEA', 'IKEA'], ['Gol', 'Gol Linhas Aéreas Inteligentes'], ['Nestlé', 'Nestlé'], ['JBS', 'JBS'],
  ['Louis Vuitton', 'Louis Vuitton'], ['Bradesco', 'Bradesco'], ['Philips', 'Philips'], ['Yamaha', 'Yamaha Corporation'],
  ['Red Bull', 'Red Bull'], ['Itaú', 'Itaú Unibanco'], ['Michelin', 'Michelin'], ['Nutella', 'Nutella'],
  ['Hasbro', 'Hasbro'], ['Burger King', 'Burger King'], ['BMW', 'BMW'], ['Fanta', 'Fanta'],
  ['Pixar', 'Pixar'], ['Subway', 'Subway'], ['Fiat', 'FIAT'], ['Zippo', 'Zippo'],
  ['Casio', 'Casio'], ['Uber', 'Uber'], ['Mercedes-Benz', 'Mercedes-Benz'], ['Bic', 'Bic'],
  ['Spotify', 'Spotify'], ['Tesla', 'Tesla, Inc.'], ['Ford', 'Ford Motor Company'], ['Shell', 'Shell plc'],
  ['Panasonic', 'Panasonic'], ['H&M', 'H&M'], ['Puma', 'Puma SE'], ['IBM', 'IBM'],
  ['Hermès', 'Hermès'], ['Danone', 'Danone'], ['Bayer', 'Bayer'], ['3M', '3M'],
  ['Tetra Pak', 'Tetra Pak'], ['Unilever', 'Unilever'], ['Procter & Gamble', 'Procter & Gamble'], ['Motorola', 'Motorola'],
  ['Jeep', 'Jeep'], ['Land Rover', 'Land Rover'], ['Bridgestone', 'Bridgestone'], ['Ajinomoto', 'Ajinomoto'],
  ['Marvel', 'Marvel Comics'], ['Petrobras', 'Petrobras'], ['Siemens', 'Siemens AG'], ['Toshiba', 'Toshiba'],
  ['Samsung', 'Samsung'],
].map(([marca, wiki]) => ({ marca, wiki }));

const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// A próxima marca que não saiu nos últimos `dias` (padrão: 120). `historico`: [{ marca, em, falhou? }].
// Marca que falhou por artigo fraco ou falta de foto só volta depois de 14 dias; por roteiro reprovado, em 2.
function proxima(historico = [], { agora = Date.now(), dias = 120 } = {}) {
  const bloqueadas = new Set();
  for (const h of historico) {
    const idade = agora - Date.parse(h.em);
    // Roteiro reprovado é falha da escrita, não da marca: volta em 2 dias. Artigo fraco ou sem foto: 14 dias.
    const fora = h.falhou ? (/roteiro/i.test(h.motivo || '') ? 2 : 14) : dias;
    if (idade <= fora * 86400000) bloqueadas.add(chave(h.marca));
  }
  return MARCAS.find((m) => !bloqueadas.has(chave(m.marca))) || null;
}

module.exports = { MARCAS, proxima, chave };
