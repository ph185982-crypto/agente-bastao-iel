// Importar lista de acessos (08/12, pedido do dono): a pessoa cola um texto do WhatsApp/bloco de notas com vários logins e
// senhas e a tela separa em blocos para revisar antes de salvar no cofre. Pura (sem banco, roda no navegador): o texto colado
// NUNCA vai para o servidor; só os itens revisados, um a um, pela rota de importação (que cifra a senha).
//
// Formato aceito (o que a equipe já usa):
//   Rodrigo - Shopee            ← cabeçalho de seção (opcional, dá a pista da empresa)
//   *Loja X - Shopee*           ← título do bloco entre asteriscos
//   E-mail: alguem@loja.com     ← login (também "Login:", "Usuário:", ou um e-mail/telefone solto)
//   Senha: segredo              ← senha (também "Senha segredo" ou uma palavra solta logo depois do login)
//   CNPJ 00.000.000/0001-00     ← o resto vira observação
//   ------------------          ← separa seções
import { CATEGORIAS } from "./acessos-base";

export interface ItemImportado {
  nome: string;
  categoria: string;
  login: string;
  senha: string;
  notas: string;
  /** Empresa sugerida (id) ou null = ferramenta da equipe. */
  client_id: string | null;
}

export interface EmpresaRef { id: string; nome: string }

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const compacto = (s: string) => sem(s).replace(/[^a-z0-9]/g, "");
// Tira o negrito do WhatsApp (*texto*) só quando a linha começa com asterisco: senha que termina em "*" ou "_" fica intacta.
const tirarAsteriscos = (s: string) => (s.startsWith("*") ? s.replace(/^\*+|\*+$/g, "").trim() : s);

const SEPARADOR = /^[-–—=_]{3,}$/;
const TITULO = /^\*[^*].*\*$/;
const LOGIN = /^(e-?mail|login|usu[aá]rio|user(name)?)\s*:\s*(.+)$/i;
const SENHA_DOIS_PONTOS = /^senha\s*:\s*(.*)$/i;
const SENHA_SOLTA = /^senha\s+(\S+)$/i;
const PARECE_LOGIN = (s: string) => /^\S+@\S+\.\S+$/.test(s) || /^\+?[\d .()/-]{6,}$/.test(s);
const UMA_PALAVRA = (s: string) => /^\S{3,}$/.test(s);

const CATEGORIA_POR_PALAVRA: [RegExp, string][] = [
  [/mercado\s*livre|\bml\b/, "mercadolivre"],
  [/shopee/, "shopee"],
  [/tik\s*tok/, "tiktok"],
  [/amazon/, "amazon"],
  [/magalu|magazine/, "magalu"],
  [/instagram|\binsta\b/, "instagram"],
  [/facebook|\bmeta\b/, "meta"],
  [/chat\s*gpt|\bgpt\b|openai|claude|gemini/, "ia"],
  [/drive/, "drive"],
  [/gmail|e-?mail|outlook/, "email"],
  [/google/, "google"],
  [/site|loja virtual|nuvemshop|shopify/, "site"],
];

export function adivinharCategoria(texto: string): string {
  const t = sem(texto);
  for (const [re, id] of CATEGORIA_POR_PALAVRA) if (re.test(t) && CATEGORIAS.some((c) => c.id === id)) return id;
  return "outro";
}

// Palavras comuns que não identificam empresa (senão "Jeans" juntaria duas lojas).
const GENERICAS = new Set(["shopee", "mercado", "livre", "tiktok", "instagram", "linkedin", "facebook", "empresa", "acesso", "acessos",
  "senha", "login", "jeans", "store", "lojas", "professional", "conta", "contas", "google", "email", "amazon", "magalu"]);

function prefixoComum(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Empresa cujo nome aparece no texto (nome inteiro, sem espaços, ou as 5 primeiras letras de uma palavra própria). */
export function adivinharEmpresa(texto: string, empresas: EmpresaRef[]): string | null {
  const c = compacto(texto);
  if (!c) return null;
  const inteiro = empresas.filter((e) => compacto(e.nome).length >= 3 && c.includes(compacto(e.nome)));
  if (inteiro.length) return inteiro.sort((a, b) => compacto(b.nome).length - compacto(a.nome).length)[0].id;
  const palavras = sem(texto).split(/[^a-z0-9]+/).filter((p) => p.length >= 5 && !GENERICAS.has(p));
  for (const e of empresas) {
    const doNome = sem(e.nome).split(/[^a-z0-9]+/).filter((p) => p.length >= 5 && !GENERICAS.has(p));
    if (doNome.some((n) => palavras.some((p) => prefixoComum(n, p) >= 5))) return e.id;
  }
  return null;
}

interface Bloco { titulo: string; secao: string; login: string; senha: string; notas: string[] }

/** Separa o texto colado em acessos. Linhas que não são login nem senha viram observação; nada é descartado em silêncio. */
export function lerListaDeAcessos(texto: string, empresas: EmpresaRef[] = []): ItemImportado[] {
  const blocos: Bloco[] = [];
  let secao: string[] = [];
  let atual: Bloco | null = null;
  const novo = (titulo: string): Bloco => {
    const b: Bloco = { titulo, secao: secao.join(" "), login: "", senha: "", notas: [] };
    blocos.push(b);
    return b;
  };

  for (const bruta of String(texto ?? "").replace(/\r/g, "").split("\n")) {
    const linha = bruta.trim();
    if (!linha) continue;
    if (SEPARADOR.test(linha)) { secao = []; atual = null; continue; }
    const limpa = tirarAsteriscos(linha);
    if (TITULO.test(linha) && !limpa.includes("@")) { atual = novo(limpa); continue; }
    if (!limpa) continue;

    let m: RegExpMatchArray | null;
    if ((m = limpa.match(LOGIN))) {
      atual ??= novo(secao.join(" ") || "Acesso");
      if (!atual.login) atual.login = m[3].trim(); else atual.notas.push(limpa);
      continue;
    }
    if ((m = limpa.match(SENHA_DOIS_PONTOS)) || (m = limpa.match(SENHA_SOLTA))) {
      atual ??= novo(secao.join(" ") || "Acesso");
      if (!atual.senha && m[1].trim()) atual.senha = m[1].trim(); else atual.notas.push(limpa);
      continue;
    }
    if (!atual) {
      // Antes do primeiro título da seção: cabeçalho ("Rodrigo - Shopee", "Nicolli:"). Login solto aqui abre um bloco.
      if (PARECE_LOGIN(limpa)) { atual = novo(secao.join(" ") || "Acesso"); atual.login = limpa; continue; }
      secao.push(limpa.replace(/:$/, ""));
      continue;
    }
    if (!atual.login && PARECE_LOGIN(limpa)) { atual.login = limpa; continue; }
    if (atual.login && !atual.senha && UMA_PALAVRA(limpa) && !PARECE_LOGIN(limpa)) { atual.senha = limpa; continue; }
    atual.notas.push(limpa);
  }

  return blocos
    .filter((b) => b.login || b.senha || b.notas.length)
    .map((b) => {
      const nome = (b.titulo || b.secao || "Acesso").replace(/\s+/g, " ").slice(0, 120);
      const pista = `${b.titulo} ${b.secao}`;
      return {
        nome,
        categoria: adivinharCategoria(`${b.titulo} ${b.notas.join(" ")} ${b.secao}`),
        login: b.login.slice(0, 200),
        senha: b.senha.slice(0, 500),
        notas: b.notas.join("\n").slice(0, 1000),
        client_id: adivinharEmpresa(b.titulo, empresas) ?? adivinharEmpresa(pista, empresas),
      };
    });
}
