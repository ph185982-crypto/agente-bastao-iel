// Mapeador de erros: o que a pessoa vê é o que aconteceu, em português simples, e o que fazer. O detalhe técnico
// ("Resource deprecated…", "ClickSign: Conta bloqueada…", "sem ANTHROPIC_API_KEY") vai só para o log.
// Mesmo arquivo nos dois apps (Vendedor IA: vendedoria/src/lib/erros/amigavel.ts). Puro: roda no servidor e no navegador.

export interface ErroAmigavel {
  /** Uma frase: o que aconteceu. */
  titulo: string;
  /** O que fazer agora. */
  oQueFazer: string;
  /** Identificador estável para log e suporte. */
  codigo: string;
}

const REGRAS: ReadonlyArray<{ teste: RegExp; erro: ErroAmigavel }> = [
  { teste: /resource deprecated|no longer allowed to consume/i, erro: { codigo: "ml_recurso_descontinuado", titulo: "O Mercado Livre mudou a forma de consultar os anúncios", oQueFazer: "Não é preciso reconectar a conta: a coleta volta a funcionar com a atualização do sistema." } },
  { teste: /invalid_grant|invalid[_ ]token|token (expirado|inv[aá]lido|expired)|refresh.?token|reautoriz/i, erro: { codigo: "acesso_expirado", titulo: "A conexão com a conta expirou", oQueFazer: "Reconecte a conta em Marketplaces (ou em Configurações) e tente de novo." } },
  { teste: /ANTHROPIC_API_KEY|OPENAI_API_KEY|DEEPSEEK_API_KEY|IA desligada|sem chave (da|de) IA/i, erro: { codigo: "ia_desligada", titulo: "A inteligência artificial está desligada", oQueFazer: "O relatório saiu só com os números. Peça ao administrador para ligar a IA." } },
  { teste: /insufficient.?balance|saldo insuficiente|credit.?balance|sem cr[eé]dito|quota exceeded|exceeded your current quota/i, erro: { codigo: "ia_sem_saldo", titulo: "A inteligência artificial ficou sem saldo", oQueFazer: "Peça ao administrador para recarregar o serviço de IA. O resto do sistema continua funcionando." } },
  { teste: /clicksign.*bloquead|conta bloqueada/i, erro: { codigo: "clicksign_bloqueada", titulo: "A conta da ClickSign está bloqueada", oQueFazer: "Entre na ClickSign, regularize a conta e envie o contrato de novo." } },
  { teste: /clicksign/i, erro: { codigo: "clicksign_falhou", titulo: "A ClickSign não respondeu como esperado", oQueFazer: "Tente de novo em alguns minutos. Se continuar, confira a conta na ClickSign." } },
  { teste: /\b429\b|rate.?limit|too many requests|muitas tentativas/i, erro: { codigo: "muitas_tentativas", titulo: "Muitas tentativas seguidas", oQueFazer: "Espere um minuto e tente de novo." } },
  { teste: /failed to fetch|networkerror|network error|fetch failed|econnreset|etimedout|sem conex[aã]o/i, erro: { codigo: "sem_conexao", titulo: "Sem conexão com o servidor", oQueFazer: "Confira a internet e tente de novo." } },
  { teste: /\b401\b|unauthori[sz]ed|n[aã]o autenticad|sess[aã]o expirada/i, erro: { codigo: "sessao_expirada", titulo: "Sua sessão expirou", oQueFazer: "Entre de novo para continuar." } },
  { teste: /\b403\b|forbidden|sem permiss[aã]o|sem acesso/i, erro: { codigo: "sem_permissao", titulo: "Você não tem acesso a isto", oQueFazer: "Se precisar, peça acesso ao administrador." } },
  { teste: /\b404\b|not found|n[aã]o encontrad/i, erro: { codigo: "nao_encontrado", titulo: "Não encontramos o que você pediu", oQueFazer: "Atualize a página. Se continuar, o item pode ter sido removido." } },
  { teste: /\b50[0-4]\b|internal server error|bad gateway|service unavailable|erro interno/i, erro: { codigo: "erro_servidor", titulo: "O servidor teve um problema", oQueFazer: "Tente de novo em alguns minutos." } },
];

const PADRAO: ErroAmigavel = { codigo: "desconhecido", titulo: "Algo não deu certo", oQueFazer: "Tente de novo. Se continuar, avise o suporte." };

const texto = (e: unknown): string =>
  e instanceof Error ? e.message : typeof e === "string" ? e : e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";

/** Já é uma mensagem amigável (em português, sem termo técnico)? Então pode ir para a tela como está. */
function jaAmigavel(t: string): boolean {
  return /[áéíóúãõç]/i.test(t) && !/[A-Z_]{6,}|\b(error|exception|undefined|null|deprecated|stack|status code)\b|:\s*\{|\bat \w+ \(/.test(t) && t.length <= 220;
}

export function erroAmigavel(e: unknown): ErroAmigavel {
  const t = texto(e);
  for (const r of REGRAS) if (r.teste.test(t)) return r.erro;
  if (t && jaAmigavel(t)) return { codigo: "mensagem_do_sistema", titulo: t.replace(/\.$/, ""), oQueFazer: "" };
  return PADRAO;
}

/** Uma linha para a tela: "O que aconteceu. O que fazer." */
export function mensagemAmigavel(e: unknown): string {
  const a = erroAmigavel(e);
  return a.oQueFazer ? `${a.titulo}. ${a.oQueFazer}` : `${a.titulo}.`;
}

/** Registra o detalhe técnico no log (nunca na tela) e devolve a mensagem amigável. */
export function registrarErro(contexto: string, e: unknown): string {
  const a = erroAmigavel(e);
  console.error(`[${contexto}] ${a.codigo}:`, e instanceof Error ? e.stack || e.message : texto(e) || e);
  return mensagemAmigavel(e);
}
