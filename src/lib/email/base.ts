// E-mail (Operações → E-mail, 27/12/2026): tipos e regras puras da caixa, usados no servidor e na tela.
// Desenho inspirado no Zero (Mail-0/Zero, MIT): lista de conversas + leitura. Nenhum código foi copiado.

export const CAIXAS = [
  { id: "entrada", nome: "Entrada" },
  { id: "enviados", nome: "Enviados" },
  { id: "arquivados", nome: "Arquivados" },
  { id: "todos", nome: "Todos" },
  { id: "lixeira", nome: "Lixeira" },
] as const;
export type Caixa = (typeof CAIXAS)[number]["id"];
export const lerCaixa = (v: unknown): Caixa => CAIXAS.find((c) => c.id === v)?.id ?? "entrada";

/** A Vercel recusa pedidos acima de 4,5 MB: texto + anexos ficam abaixo disso. */
export const MAX_ANEXOS_BYTES = 4 * 1024 * 1024;
export const MAX_ANEXOS = 10;
export const MAX_TEXTO = 100_000;
export const MAX_ASSUNTO = 300;
export const MAX_DESTINATARIOS = 50;

export interface Pessoa { nome: string; email: string }
export interface ResumoConversa { id: string; assunto: string; quem: string; trecho: string; data: number; naoLida: boolean; mensagens: number }
export interface Anexo { parte: string; nome: string; tamanho: number }
export interface Mensagem {
  id: string; de: Pessoa; para: Pessoa[]; cc: Pessoa[]; responderPara: Pessoa[]; data: number; trecho: string;
  enviada: boolean; rascunho: boolean; html: string | null; texto: string; imagens: boolean; grande: boolean; anexos: Anexo[];
}
export interface Conversa { id: string; assunto: string; naoLida: boolean; naEntrada: boolean; naLixeira: boolean; mensagens: Mensagem[] }

export const ACOES = ["arquivar", "desarquivar", "lida", "nao_lida", "lixeira", "restaurar"] as const;
export type Acao = (typeof ACOES)[number];

const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
export const emailValido = (e: string) => e.length <= 254 && EMAIL.test(e);

/** Lê `"Silva, Ana" <ana@x.com>; bia@y.com`: respeita aspas e separa por vírgula, ponto e vírgula ou linha. */
export function lerPessoas(v: string | null | undefined): Pessoa[] {
  const partes: string[] = [];
  let atual = "", aspas = false, dentro = false;
  for (const c of v ?? "") {
    if (c === '"' && !atual.endsWith("\\")) aspas = !aspas;
    if (!aspas && c === "<") dentro = true;
    if (!aspas && c === ">") dentro = false;
    if (!aspas && !dentro && /[,;\n]/.test(c)) { partes.push(atual); atual = ""; } else atual += c;
  }
  partes.push(atual);
  return partes.map((p) => p.trim()).filter(Boolean).map((p) => {
    const m = p.match(/^([\s\S]*)<([^<>]*)>\s*$/);
    if (!m) return { nome: "", email: p.toLowerCase() };
    return { nome: m[1].trim().replace(/^"([\s\S]*)"$/, "$1").replace(/\\(.)/g, "$1").trim(), email: m[2].trim().toLowerCase() };
  });
}
export const mostrarPessoa = (p: Pessoa) => p.nome || p.email;
export const escreverPessoas = (l: Pessoa[]) => l.map((p) => p.email).join(", ");

const semRepetir = (l: Pessoa[], fora: Set<string>) => l.filter((p) => { if (!p.email || fora.has(p.email)) return false; fora.add(p.email); return true; });

/** Para quem vai a resposta. Mensagem que a própria pessoa enviou: continua com os destinatários dela. */
export function destinatariosDaResposta(m: Pick<Mensagem, "de" | "para" | "cc" | "responderPara">, eu: string, todos: boolean): { para: Pessoa[]; cc: Pessoa[] } {
  const meu = eu.toLowerCase();
  if (m.de.email === meu) {
    const fora = new Set<string>();
    return { para: semRepetir(m.para, fora), cc: todos ? semRepetir(m.cc, fora) : [] };
  }
  const fora = new Set<string>();
  const para = semRepetir(m.responderPara.length ? m.responderPara : [m.de], fora);
  fora.add(meu);
  return { para, cc: todos ? semRepetir([...m.para, ...m.cc], fora) : [] };
}

export const assuntoDaResposta = (a: string) => (/^\s*re\s*:/i.test(a) ? a.trim() : `Re: ${a.trim()}`);

export function dataCurta(ms: number, agora = Date.now()): string {
  const tz = "America/Sao_Paulo";
  const dia = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });
  const d = new Date(ms);
  if (dia(ms) === dia(agora)) return d.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  if (dia(ms).slice(0, 4) === dia(agora).slice(0, 4)) return d.toLocaleDateString("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit" });
  return d.toLocaleDateString("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "2-digit" });
}
export const dataLonga = (ms: number) => new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const tamanho = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

/** Permissões do quadro (iframe) que mostra o e-mail: nada de script nem de mesma origem; só abrir link em nova guia. */
export const QUADRO_SANDBOX = "allow-popups allow-popups-to-escape-sandbox";

/** Documento do quadro. O HTML já vem limpo do servidor (html.ts); a CSP é a segunda barreira e o sandbox a terceira. */
export function documentoDoEmail(html: string, imagens: boolean): string {
  const csp = `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:${imagens ? " https: http:" : ""}; form-action 'none'; base-uri 'none'`;
  const corpo = imagens ? html : html.replace(/(<img\b[^>]*?) src="https?:[^"]*"/gi, "$1");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">`
    + `<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<style>:root{color-scheme:light}body{margin:16px;font:14px/1.55 Arial,Helvetica,sans-serif;color:black;background:white;overflow-wrap:break-word}img{max-width:100%;height:auto}pre{white-space:pre-wrap}@media(max-width:600px){table{width:auto!important;max-width:100%!important}}</style>`
    + `</head><body>${corpo}</body></html>`;
}
