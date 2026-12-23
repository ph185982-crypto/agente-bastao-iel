// Método: aulas no banco. Importar (uma transação por aula, com registro na auditoria), liberar para a equipe e listar.
// O gabarito fica em metodo_gabaritos e nenhuma consulta daqui o traz. Aula não publicada só aparece para administrador.
import { rawQuery, rawTransaction } from "@/lib/db/client";
import type { Session } from "@/lib/session";
import { podeAdministrarMetodo } from "./acesso";
import { resumoAula, validarAula, type ResumoAula } from "./formato";

export interface AulaLista {
  id: string; numero: number; slug: string; titulo: string; plataforma: string; objetivo: string;
  slides: number; cartoes: number; versao_conteudo: number; publicada: boolean; importada_em: string; publicada_em: string | null;
}

const COLS_LISTA = `id, numero, slug, titulo, plataforma, objetivo, jsonb_array_length(slides)::int as slides, jsonb_array_length(cartoes)::int as cartoes,
  versao_conteudo, publicada, importada_em, publicada_em`;

export async function listarAulas(sess: Session): Promise<AulaLista[]> {
  const admin = podeAdministrarMetodo(sess);
  return rawQuery<AulaLista>(`select ${COLS_LISTA} from avanteza.metodo_aulas ${admin ? "" : "where publicada"} order by numero`);
}

export interface Simulacao extends ResumoAula {
  existente: { versao_conteudo: number; publicada: boolean; slug: string } | null;
  conflito: string | null;
}

/** Prévia da importação: valida e diz se a aula é nova ou atualiza uma existente. Não grava nada. */
export async function simularImportacao(entrada: unknown): Promise<{ ok: true; resumo: Simulacao } | { ok: false; erros: string[] }> {
  const v = validarAula(entrada);
  if (!v.ok) return v;
  const a = v.aula;
  const [ex] = await rawQuery<{ versao_conteudo: number; publicada: boolean; slug: string }>(
    "select versao_conteudo, publicada, slug from avanteza.metodo_aulas where numero = $1", [a.numero]);
  const [outra] = await rawQuery<{ numero: number }>("select numero from avanteza.metodo_aulas where slug = $1 and numero <> $2", [a.slug, a.numero]);
  return { ok: true, resumo: { ...resumoAula(a), existente: ex ?? null, conflito: outra ? `O endereço "${a.slug}" já é da aula ${outra.numero}.` : null } };
}

export interface ResultadoImportacao { numero: number; titulo: string; versao_conteudo: number; nova: boolean; publicada: boolean }

/** Grava a aula (tudo ou nada). Reimportar o mesmo número atualiza o conteúdo, sobe a versão e mantém a publicação,
 *  o progresso e as provas. As imagens da aula são trocadas pelas do arquivo. */
export async function importarAula(actor: string, entrada: unknown): Promise<ResultadoImportacao> {
  const v = validarAula(entrada);
  if (!v.ok) throw new Error(v.erros.join("; "));
  const a = v.aula;
  const [outra] = await rawQuery<{ numero: number }>("select numero from avanteza.metodo_aulas where slug = $1 and numero <> $2", [a.slug, a.numero]);
  if (outra) throw new Error(`O endereço "${a.slug}" já é da aula ${outra.numero}.`);
  const aulaId = "(select id from avanteza.metodo_aulas where numero = $1)";
  const imagens = Object.entries(a.imagens).map(([nome, i]) => ({ nome, tipo: i.tipo, largura: i.largura ?? null, altura: i.altura ?? null, base64: i.base64 }));
  const res = await rawTransaction([
    {
      text: `insert into avanteza.metodo_aulas (numero, slug, titulo, plataforma, objetivo, conferido_em, css, secoes, slides, cartoes_introducao, cartoes, prova, versao_formato, importada_por, importada_em)
             values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11::jsonb,$12::jsonb,$13,$14, now())
             on conflict (numero) do update set slug = excluded.slug, titulo = excluded.titulo, plataforma = excluded.plataforma, objetivo = excluded.objetivo,
               conferido_em = excluded.conferido_em, css = excluded.css, secoes = excluded.secoes, slides = excluded.slides,
               cartoes_introducao = excluded.cartoes_introducao, cartoes = excluded.cartoes, prova = excluded.prova, versao_formato = excluded.versao_formato,
               versao_conteudo = avanteza.metodo_aulas.versao_conteudo + 1, importada_por = excluded.importada_por, importada_em = now()
             returning id, numero, titulo, versao_conteudo, publicada, (xmax = 0) as nova`,
      params: [a.numero, a.slug, a.titulo, a.plataforma, a.objetivo, a.conferido_em ?? null, a.css, JSON.stringify(a.secoes), JSON.stringify(a.slides),
        a.cartoes_introducao, JSON.stringify(a.cartoes), JSON.stringify(a.prova), a.versao, actor],
    },
    {
      text: `insert into avanteza.metodo_gabaritos (aula_id, gabarito_md) select ${aulaId}, $2
             on conflict (aula_id) do update set gabarito_md = excluded.gabarito_md, atualizado_em = now()`,
      params: [a.numero, a.gabarito_md],
    },
    { text: `delete from avanteza.metodo_imagens where aula_id = ${aulaId}`, params: [a.numero] },
    {
      text: `insert into avanteza.metodo_imagens (aula_id, nome, tipo, largura, altura, base64)
             select ${aulaId}, x.nome, x.tipo, x.largura, x.altura, x.base64 from jsonb_to_recordset($2::jsonb) as x(nome text, tipo text, largura int, altura int, base64 text)`,
      params: [a.numero, JSON.stringify(imagens)],
    },
    {
      // Na auditoria vai só o resumo (nunca slide, prova ou gabarito).
      text: `insert into avanteza.audit_log (event, actor, details)
             select 'metodo_aula_importada', $2, jsonb_build_object('aula', $1::int, 'slug', $3::text, 'titulo', $4::text, 'slides', $5::int, 'versao_conteudo', versao_conteudo)
               from avanteza.metodo_aulas where numero = $1`,
      params: [a.numero, actor, a.slug, a.titulo, a.slides.length],
    },
  ]);
  const r = res[0][0] as { numero: number; titulo: string; versao_conteudo: number; publicada: boolean; nova: boolean };
  return { numero: r.numero, titulo: r.titulo, versao_conteudo: r.versao_conteudo, nova: r.nova, publicada: r.publicada };
}

/** "Liberar para a equipe" (publicada = true) ou recolher (false). Registra na auditoria. */
export async function publicarAula(actor: string, id: string, publicada: boolean): Promise<AulaLista | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const res = await rawTransaction([
    {
      text: `update avanteza.metodo_aulas set publicada = $2, publicada_por = case when $2 then $3 else publicada_por end,
               publicada_em = case when $2 then now() else publicada_em end where id = $1 returning ${COLS_LISTA}`,
      params: [id, publicada, actor],
    },
    {
      text: `insert into avanteza.audit_log (event, actor, details)
             select $2, $3, jsonb_build_object('aula', numero, 'slug', slug, 'versao_conteudo', versao_conteudo) from avanteza.metodo_aulas where id = $1`,
      params: [id, publicada ? "metodo_aula_liberada" : "metodo_aula_recolhida", actor],
    },
  ]);
  return (res[0][0] as AulaLista | undefined) ?? null;
}
