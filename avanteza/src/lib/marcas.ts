// Qual logo mostrar para uma ferramenta, conta ou marketplace: pelo nome, depois pelo endereço, depois pelo tipo.
// Desenhos em public/marcas (Simple Icons, licença CC0; as marcas são de seus donos). null = sem desenho: a tela usa as iniciais.
const REGRAS: [string, RegExp][] = [
  ["chatgpt", /chat ?gpt|\bgpt\b|openai/], ["claude", /claude|cowork/], ["gemini", /gemini/], ["perplexity", /perplexity/], ["elevenlabs", /eleven ?labs/],
  ["mercadopago", /mercado ?pago/], ["mercadolivre", /mercado ?liv?re|\bmeli\b/], ["shopee", /shopee/], ["tiktok", /tik ?tok/], ["amazon", /amazon/], ["magalu", /magalu|magazine luiza/],
  ["shopify", /shopify/], ["woocommerce", /woo ?commerce/], ["wordpress", /wordpress/],
  ["instagram", /instagram/], ["whatsapp", /whats ?app|\bwa\.me/], ["googleads", /google ads|ads\.google/], ["googleanalytics", /analytics/],
  ["googledrive", /drive/], ["googlecalendar", /google (agenda|calendar)|calendar\.google/], ["googlesheets", /sheets|planilhas? google/], ["googledocs", /google docs|docs\.google/], ["googlemeet", /\bmeet\b/],
  ["gmail", /gmail/], ["youtube", /youtube/], ["linkedin", /linked ?in/], ["pinterest", /pinterest/], ["facebook", /facebook/], ["meta", /\bmeta\b|business\.facebook/],
  ["canva", /canva/], ["capcut", /cap ?cut/], ["figma", /figma/], ["notion", /notion/], ["trello", /trello/], ["asana", /asana/], ["clickup", /click ?up/], ["slack", /slack/], ["zoom", /zoom/],
  ["hubspot", /hubspot/], ["dropbox", /dropbox/], ["microsoftexcel", /excel/], ["github", /github/], ["vercel", /vercel/], ["google", /google/],
];
const CATEGORIA: Record<string, string> = { mercadolivre: "mercadolivre", shopee: "shopee", tiktok: "tiktok", amazon: "amazon", magalu: "magalu", instagram: "instagram", meta: "meta", google: "google", drive: "googledrive" };

export function marcaDe(nome: string, url?: string | null, categoria?: string | null): string | null {
  const n = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let host = "";
  try { host = url ? new URL(url).hostname.toLowerCase() : ""; } catch { /* endereço livre */ }
  for (const alvo of [n, host]) if (alvo) for (const [id, re] of REGRAS) if (re.test(alvo)) return id;
  return (categoria && CATEGORIA[categoria]) || null;
}
export const urlMarca = (id: string) => `/marcas/${id}.svg`;
