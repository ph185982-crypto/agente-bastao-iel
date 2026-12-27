// Motor do blog: lê as manchetes das fontes (RSS), escolhe um assunto e escreve um post PRÓPRIO com a IA do blog (gratuita primeiro, DeepSeek de reserva),
// citando as fontes. O post entra como rascunho ("Para aprovar"); só é publicado sozinho se o dono ligar isso na
// configuração. Regras de segurança do texto, aplicadas por código depois da IA:
//   - só ficam links que apontam para as fontes usadas (a IA não inventa endereço);
//   - o post precisa citar pelo menos uma fonte real da lista enviada;
//   - título, resumo e tamanho passam pela mesma validação do post manual.
import { z } from "zod";
import { rawQuery } from "@/lib/db/client";
import { spDate } from "@/lib/dates";
import { baixarFeed, urlPublica, type ItemFeed } from "./rss";
import { extrairJson, iaGratuitaLigada, pedirIaGratis, IaIndisponivel, resumoTentativas, type DepsIa } from "./ia";
import { criarPost, publicarPost, type FontePost, type Post } from "./posts";

// ─── Configuração ────────────────────────────────────────────────────────────

export interface ConfigBlog {
  motorAtivo: boolean;
  postsPorDia: number;
  publicarSozinho: boolean;
  emailAoPublicar: boolean;
  linhaEditorial: string;
}

export const LINHA_EDITORIAL_PADRAO =
  "Blog da Avanteza para donos de pequenas e médias empresas no Brasil. Assuntos: gestão, vendas, marketing, finanças, impostos, " +
  "tecnologia e vender pela internet (marketplaces e loja própria). Cada post explica a notícia em linguagem simples e termina com " +
  "o que o dono de empresa pode fazer na prática.";

export async function lerConfigBlog(): Promise<ConfigBlog> {
  const [c] = await rawQuery<{ motor_ativo: boolean; posts_por_dia: number; publicar_sozinho: boolean; email_ao_publicar: boolean; linha_editorial: string }>(
    "select motor_ativo, posts_por_dia, publicar_sozinho, email_ao_publicar, linha_editorial from avanteza.blog_config where id",
  );
  return {
    motorAtivo: c?.motor_ativo ?? true,
    postsPorDia: c?.posts_por_dia ?? 1,
    publicarSozinho: c?.publicar_sozinho ?? false,
    emailAoPublicar: c?.email_ao_publicar ?? false,
    linhaEditorial: c?.linha_editorial?.trim() || LINHA_EDITORIAL_PADRAO,
  };
}

export async function salvarConfigBlog(c: ConfigBlog, por: string): Promise<void> {
  await rawQuery(
    `update avanteza.blog_config set motor_ativo = $1, posts_por_dia = $2, publicar_sozinho = $3, email_ao_publicar = $4, linha_editorial = $5,
       atualizado_por = $6, atualizado_em = now() where id`,
    [c.motorAtivo, Math.min(Math.max(Math.round(c.postsPorDia), 0), 5), c.publicarSozinho, c.emailAoPublicar, c.linhaEditorial.trim().slice(0, 2000), por],
  );
}

// ─── Fontes ──────────────────────────────────────────────────────────────────

export interface Fonte {
  id: string;
  nome: string;
  url: string;
  tema: string;
  ativo: boolean;
  ultimaColeta: string | null;
  erro: string | null;
}

/** Feeds conferidos em 11/12/2026 (respondem 200 com RSS). O dono pode tirar ou acrescentar em Marketing → Blog → Fontes. */
export const FONTES_SUGERIDAS: { nome: string; url: string; tema: string }[] = [
  { nome: "Agência Sebrae", url: "https://agenciasebrae.com.br/feed/", tema: "pequenas empresas" },
  { nome: "Agência Brasil · Economia", url: "https://agenciabrasil.ebc.com.br/rss/economia/feed.xml", tema: "economia" },
  { nome: "Contábeis", url: "https://www.contabeis.com.br/rss/noticias/", tema: "impostos e contabilidade" },
  { nome: "InfoMoney", url: "https://www.infomoney.com.br/feed/", tema: "negócios e finanças" },
  { nome: "Exame", url: "https://exame.com/feed/", tema: "negócios" },
  { nome: "G1 · Economia", url: "https://g1.globo.com/rss/g1/economia/", tema: "economia" },
];

export async function listarFontes(): Promise<Fonte[]> {
  const r = await rawQuery<{ id: string; nome: string; url: string; tema: string; ativo: boolean; ultima_coleta: Date | null; erro: string | null }>(
    "select id, nome, url, tema, ativo, ultima_coleta, erro from avanteza.blog_fontes order by ativo desc, nome",
  );
  return r.map((f) => ({ id: f.id, nome: f.nome, url: f.url, tema: f.tema, ativo: f.ativo, ultimaColeta: f.ultima_coleta ? new Date(f.ultima_coleta).toISOString() : null, erro: f.erro }));
}

export async function adicionarFonte(f: { nome: string; url: string; tema?: string }): Promise<{ ok: boolean; erro?: string }> {
  const url = urlPublica(f.url);
  const nome = f.nome.trim().slice(0, 80);
  if (!url) return { ok: false, erro: "Endereço inválido. Use o link https do feed (RSS)." };
  if (nome.length < 2) return { ok: false, erro: "Dê um nome para a fonte." };
  await rawQuery("insert into avanteza.blog_fontes (nome, url, tema) values ($1,$2,$3) on conflict (url) do update set nome = excluded.nome, tema = excluded.tema, ativo = true", [nome, url, (f.tema ?? "negocios").trim().slice(0, 60) || "negocios"]);
  return { ok: true };
}

export async function adicionarFontesSugeridas(): Promise<number> {
  let n = 0;
  for (const f of FONTES_SUGERIDAS) {
    const r = await rawQuery<{ id: string }>("insert into avanteza.blog_fontes (nome, url, tema) values ($1,$2,$3) on conflict (url) do nothing returning id", [f.nome, f.url, f.tema]);
    n += r.length;
  }
  return n;
}

export async function ligarFonte(id: string, ativo: boolean): Promise<void> {
  await rawQuery("update avanteza.blog_fontes set ativo = $2 where id = $1", [id, ativo]);
}

export async function removerFonte(id: string): Promise<void> {
  await rawQuery("delete from avanteza.blog_fontes where id = $1", [id]);
}

// ─── Coleta ──────────────────────────────────────────────────────────────────

export interface DepsMotor extends DepsIa {
  baixar?: (url: string) => Promise<ItemFeed[]>;
  agora?: () => Date;
}

export interface ResultadoColeta {
  fontes: number;
  novas: number;
  falhas: number;
}

export async function coletarNoticias(deps: DepsMotor = {}): Promise<ResultadoColeta> {
  const baixar = deps.baixar ?? ((u: string) => baixarFeed(u, deps.fetchImpl));
  const fontes = (await listarFontes()).filter((f) => f.ativo);
  const out: ResultadoColeta = { fontes: fontes.length, novas: 0, falhas: 0 };
  for (const f of fontes) {
    try {
      const itens = await baixar(f.url);
      for (const i of itens) {
        const r = await rawQuery<{ id: string }>(
          "insert into avanteza.blog_noticias (fonte_id, url, titulo, resumo, publicado_em) values ($1,$2,$3,$4,$5) on conflict (url) do nothing returning id",
          [f.id, i.url, i.titulo, i.resumo, i.publicadoEm],
        );
        out.novas += r.length;
      }
      await rawQuery("update avanteza.blog_fontes set ultima_coleta = now(), erro = null where id = $1", [f.id]);
    } catch (e) {
      out.falhas++;
      await rawQuery("update avanteza.blog_fontes set ultima_coleta = now(), erro = $2 where id = $1", [f.id, (e instanceof Error ? e.message : "Falha ao ler o feed.").slice(0, 200)]);
    }
  }
  // Limpeza: manchetes não usadas com mais de 30 dias saem (o blog não é arquivo de notícias).
  await rawQuery("delete from avanteza.blog_noticias where post_id is null and coletado_em < now() - interval '30 days'");
  return out;
}

// ─── Geração do post ─────────────────────────────────────────────────────────

interface Manchete {
  id: string;
  fonte: string;
  titulo: string;
  resumo: string;
  url: string;
}

export async function manchetesRecentes(limite = 24): Promise<Manchete[]> {
  // Até 6 por fonte, das últimas 72 h, para uma fonte que publica muito não tomar a lista inteira.
  return rawQuery<Manchete>(
    `select id, fonte, titulo, resumo, url from (
       select n.id, f.nome fonte, n.titulo, n.resumo, n.url, coalesce(n.publicado_em, n.coletado_em) quando,
              row_number() over (partition by n.fonte_id order by coalesce(n.publicado_em, n.coletado_em) desc) pos
       from avanteza.blog_noticias n join avanteza.blog_fontes f on f.id = n.fonte_id
       where n.post_id is null and f.ativo and coalesce(n.publicado_em, n.coletado_em) > now() - interval '72 hours'
     ) t where pos <= 6 order by quando desc limit $1`,
    [limite],
  );
}

const SaidaPost = z.object({
  noticias: z.array(z.number().int()).min(1).max(4),
  titulo: z.string().min(8).max(160),
  resumo: z.string().min(20).max(400),
  corpo: z.string().min(400).max(20_000),
});

export function promptDoPost(linha: string, manchetes: Manchete[], titulosRecentes: string[]): { sistema: string; usuario: string } {
  const sistema = [
    "Você é o redator do blog de uma empresa brasileira. Escreva em português do Brasil, direto e simples, para dono de pequena e média empresa.",
    `Linha editorial: ${linha}`,
    "Regras obrigatórias:",
    "1. Escolha UM assunto entre as manchetes numeradas (de 1 a 3 manchetes sobre o mesmo assunto) que mais interessa a esse público.",
    "2. Use só os fatos que estão nas manchetes e nos resumos. Não invente número, data, nome, lei, citação nem fonte. Se faltar detalhe, diga que a fonte não informa.",
    "3. Escreva com as suas palavras. Não copie frases das fontes.",
    "4. Estrutura do texto em Markdown: abertura de 2 a 3 frases com o que aconteceu; depois 2 a 4 seções com título '## ' explicando o contexto e o que muda para a empresa; termine com a seção '## O que fazer agora' em lista de 3 a 5 passos práticos.",
    "5. Tamanho: entre 350 e 650 palavras. Sem emoji, sem título principal no corpo (o título vai em campo separado), sem links.",
    "6. Título: até 80 letras, claro, sem sensacionalismo e sem prometer o que o texto não entrega.",
    "7. Não escreva sobre política partidária, eleição, crime, tragédia ou celebridades. Se nenhuma manchete servir, escolha a mais útil para a gestão de uma empresa.",
    'Responda SOMENTE com um objeto JSON: {"noticias":[números das manchetes usadas],"titulo":"...","resumo":"1 a 2 frases, até 300 letras","corpo":"texto em Markdown"}',
  ].join("\n");
  const lista = manchetes.map((m, i) => `${i + 1}. [${m.fonte}] ${m.titulo}${m.resumo ? `\n   Resumo: ${m.resumo}` : ""}`).join("\n");
  const evitar = titulosRecentes.length ? `\n\nJá publicamos recentemente (não repita o assunto):\n${titulosRecentes.map((t) => `- ${t}`).join("\n")}` : "";
  return { sistema, usuario: `Manchetes de hoje:\n${lista}${evitar}` };
}

/** Tira links do corpo (a IA não pode inventar endereço; as fontes entram em lista própria) e títulos de nível 1. */
export function limparCorpo(md: string): string {
  return md
    .replace(/\r\n?/g, "\n")
    .replace(/\[([^\]\n]+)\]\((?:[^)\s]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^#\s+.+\n+/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type ResultadoGerar =
  | { ok: true; post: Post; publicado: boolean }
  | { ok: false; motivo: "sem_ia" | "sem_noticias" | "ia_indisponivel" | "resposta_invalida"; mensagem: string };

export async function gerarPost(deps: DepsMotor = {}, opcoes: { por?: string } = {}): Promise<ResultadoGerar> {
  if (!iaGratuitaLigada(deps.env)) return { ok: false, motivo: "sem_ia", mensagem: "Falta uma IA: fora da Vercel, uma chave (DEEPSEEK_API_KEY, GROQ_API_KEY ou GEMINI_API_KEY) nas variáveis da Central." };
  const cfg = await lerConfigBlog();
  const manchetes = await manchetesRecentes();
  if (manchetes.length < 3) return { ok: false, motivo: "sem_noticias", mensagem: "Poucas notícias novas nas fontes. Confira as fontes ou tente mais tarde." };
  const recentes = await rawQuery<{ titulo: string }>("select titulo from avanteza.blog_posts where status <> 'descartado' order by criado_em desc limit 12");
  const prompt = promptDoPost(cfg.linhaEditorial, manchetes, recentes.map((r) => r.titulo));

  let resp;
  try {
    resp = await pedirIaGratis({ ...prompt, json: true, maxTokens: 2600, temperatura: 0.5 }, deps);
  } catch (e) {
    if (!(e instanceof IaIndisponivel)) return { ok: false, motivo: "ia_indisponivel", mensagem: "A IA não respondeu." };
    const resumo = resumoTentativas(e.tentativas);
    return { ok: false, motivo: "ia_indisponivel", mensagem: resumo ? `${e.message} Tentativas: ${resumo}.` : e.message };
  }
  let saida: z.infer<typeof SaidaPost>;
  try {
    saida = SaidaPost.parse(extrairJson(resp.texto));
  } catch {
    return { ok: false, motivo: "resposta_invalida", mensagem: "A IA respondeu fora do formato. Tente gerar de novo." };
  }
  const usadas = [...new Set(saida.noticias)].map((n) => manchetes[n - 1]).filter(Boolean);
  if (!usadas.length) return { ok: false, motivo: "resposta_invalida", mensagem: "A IA não indicou de qual notícia tirou o texto. Tente gerar de novo." };
  const fontes: FontePost[] = usadas.map((m) => ({ nome: m.fonte, titulo: m.titulo, url: m.url }));

  let post: Post;
  try {
    post = await criarPost({
      titulo: saida.titulo.replace(/\s+/g, " ").trim(),
      resumo: saida.resumo.replace(/\s+/g, " ").trim(),
      corpoMd: limparCorpo(saida.corpo),
      fontes,
      origem: "ia",
      modelo: `${resp.provedor}/${resp.modelo}`,
      criadoPor: opcoes.por ?? "motor",
    });
  } catch (e) {
    return { ok: false, motivo: "resposta_invalida", mensagem: e instanceof Error ? e.message : "Texto recusado pela validação." };
  }
  await rawQuery("update avanteza.blog_noticias set post_id = $1 where id = any($2::uuid[])", [post.id, usadas.map((m) => m.id)]);

  if (cfg.publicarSozinho) {
    const pub = await publicarPost(post.id, "motor");
    if (pub) return { ok: true, post: pub, publicado: true };
  }
  return { ok: true, post, publicado: false };
}

// ─── Rotina diária ───────────────────────────────────────────────────────────

export interface ResultadoRotina {
  coleta: ResultadoColeta | null;
  gerados: number;
  pulado?: string;
  erro?: string;
}

/** Cron `/api/cron/blog`: coleta as fontes e escreve até `posts_por_dia` posts no dia (horário de São Paulo). Idempotente. */
export async function rotinaBlog(deps: DepsMotor = {}): Promise<ResultadoRotina> {
  const cfg = await lerConfigBlog();
  if (!cfg.motorAtivo) return { coleta: null, gerados: 0, pulado: "motor desligado" };
  const fontes = await listarFontes();
  if (!fontes.length) await adicionarFontesSugeridas();
  const coleta = await coletarNoticias(deps);
  const hoje = spDate(deps.agora?.() ?? new Date());
  const [{ n }] = await rawQuery<{ n: number }>(
    "select count(*)::int n from avanteza.blog_posts where origem = 'ia' and (criado_em at time zone 'America/Sao_Paulo')::date = $1::date",
    [hoje],
  );
  let gerados = 0;
  let erro: string | undefined;
  for (let i = n; i < cfg.postsPorDia; i++) {
    const r = await gerarPost(deps);
    if (!r.ok) { erro = r.mensagem; break; }
    gerados++;
    if (!r.publicado) {
      await rawQuery(
        "insert into avanteza.notificacoes (tipo, titulo, corpo, link, para, dedup_key) values ('blog_para_aprovar', $1, $2, '/marketing/blog', 'admin', $3) on conflict (dedup_key) do nothing",
        ["Post do blog para aprovar", r.post.titulo, `blog:${r.post.id}`],
      ).catch(() => null);
    }
  }
  if (erro && gerados === 0) {
    // Avisa no sino (uma vez por dia) por que o motor não escreveu: sem isso a falha só aparece nos registros da rotina.
    await rawQuery(
      "insert into avanteza.notificacoes (tipo, titulo, corpo, link, para, dedup_key) values ('blog_motor_falhou', $1, $2, '/marketing/blog', 'admin', $3) on conflict (dedup_key) do nothing",
      ["O motor do blog não escreveu hoje", erro.slice(0, 300), `blog-falha:${hoje}`],
    ).catch(() => null);
  }
  return { coleta, gerados, ...(erro ? { erro } : {}) };
}

/** Estado para a tela: o que falta para o motor rodar (só nomes de variáveis, nunca valores). */
export function pendenciasDoMotor(env: NodeJS.ProcessEnv = process.env): string[] {
  return iaGratuitaLigada(env) ? [] : ["DEEPSEEK_API_KEY, GROQ_API_KEY ou GEMINI_API_KEY (IA do blog)"];
}
