// E-mail: monta a mensagem que sai (RFC 5322 / 2045 / 2047 / 2231), sempre em UTF-8 e com cabeçalhos à prova de injeção.
import { randomBytes } from "node:crypto";
import { emailValido, type Pessoa } from "./base";
import { escapar } from "./html";

const CRLF = "\r\n";
/** Nenhuma quebra de linha nem caractere de controle passa para um cabeçalho. */
export const semControle = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/ {2,}/g, " ").trim();
const ascii = (s: string) => /^[\x20-\x7e]*$/.test(s);
const linhas76 = (b: Buffer) => (b.toString("base64").match(/.{1,76}/g) ?? []).join(CRLF);

/** RFC 2047: palavras codificadas de até 75 caracteres, sem partir um caractere no meio. */
export function codificar(valor: string): string {
  const v = semControle(valor);
  if (ascii(v) && v.length <= 70 && !v.includes("=?")) return v;
  const partes: string[] = [];
  let atual = "";
  for (const c of v) { if (Buffer.byteLength(atual + c) > 45) { partes.push(atual); atual = c; } else atual += c; }
  partes.push(atual);
  return partes.map((p) => `=?UTF-8?B?${Buffer.from(p, "utf8").toString("base64")}?=`).join(`${CRLF} `);
}

export function enderecos(l: Pessoa[]): string {
  return l.map((p) => {
    if (!emailValido(p.email)) throw new Error("Endereço de e-mail inválido.");
    const nome = semControle(p.nome);
    if (!nome) return p.email;
    return `${ascii(nome) && nome.length <= 60 && !nome.includes("=?") ? `"${nome.replace(/["\\]/g, "\\$&")}"` : codificar(nome)} <${p.email}>`;
  }).join(`,${CRLF} `);
}

/** Sem barra nem aspas; nome enorme perde o começo (a extensão fica), sem partir caractere, para a linha caber no limite do e-mail. */
function nomeAnexo(n: string): string {
  let l = Array.from(semControle(n).toWellFormed().replace(/[\\/:*?"<>|]/g, "_"));
  while (l.length > 150 || encodeURIComponent(l.join("")).length > 700) l = l.slice(1);
  return l.join("") || "anexo";
}
/** filename com reserva em ASCII e o nome real em UTF-8 (RFC 2231/5987). Também usado no download. */
export function nomeNoCabecalho(nome: string): string {
  const n = nomeAnexo(nome);
  const simples = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "_").replace(/["\\%;]/g, "_");
  return `filename="${simples}"; filename*=UTF-8''${encodeURIComponent(n).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

export interface AnexoSaida { nome: string; tipo: string; bytes: Buffer }
export interface Saida {
  de: Pessoa; para: Pessoa[]; cc: Pessoa[]; cco: Pessoa[]; assunto: string; texto: string;
  citacao?: { cabecalho: string; texto: string }; emResposta?: string; referencias?: string; anexos: AnexoSaida[];
}

const ids = (v = "") => v.match(/<[^<>\s\u0000-\u001f\u007f-\uffff]{3,250}>/g) ?? [];

export function montarMensagem(m: Saida): Buffer {
  const marca = () => `avz_${randomBytes(18).toString("hex")}`;
  const cab: string[] = [`From: ${enderecos([m.de])}`];
  if (m.para.length) cab.push(`To: ${enderecos(m.para)}`);
  if (m.cc.length) cab.push(`Cc: ${enderecos(m.cc)}`);
  if (m.cco.length) cab.push(`Bcc: ${enderecos(m.cco)}`);
  cab.push(`Subject: ${codificar(m.assunto)}`);
  const resp = ids(m.emResposta)[0];
  if (resp) {
    const refs = [...new Set([...ids(m.referencias).slice(-20), resp])];
    cab.push(`In-Reply-To: ${resp}`, `References: ${refs.join(`${CRLF} `)}`);
  }
  cab.push("MIME-Version: 1.0");

  const texto = m.texto.replace(/\r\n?/g, "\n");
  const cit = m.citacao;
  const plano = cit ? `${texto}\n\n${cit.cabecalho}\n${cit.texto.split("\n").map((l) => `> ${l}`).join("\n")}` : texto;
  const br = (s: string) => escapar(s).replace(/\n/g, "<br>");
  const html = `<div dir="ltr">${br(texto)}</div>${cit ? `<br><div class="gmail_quote"><div>${br(cit.cabecalho)}</div><blockquote class="gmail_quote" style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${br(cit.texto)}</blockquote></div>` : ""}`;
  const parte = (tipo: string, corpo: string) => [`Content-Type: ${tipo}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", linhas76(Buffer.from(corpo, "utf8"))].join(CRLF);
  const b = marca();
  const alternativo = [`Content-Type: multipart/alternative; boundary="${b}"`, "", `--${b}`, parte("text/plain", plano), `--${b}`, parte("text/html", html), `--${b}--`, ""].join(CRLF);
  if (!m.anexos.length) return Buffer.from(cab.join(CRLF) + CRLF + alternativo, "utf8");

  const x = marca();
  const blocos = m.anexos.map((a) => {
    const tipo = /^[a-z0-9][\w.+-]{0,80}\/[a-z0-9][\w.+-]{0,100}$/i.test(a.tipo) && !/^(multipart|message)\//i.test(a.tipo) ? a.tipo : "application/octet-stream";
    return [`--${x}`, `Content-Type: ${tipo}`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; ${nomeNoCabecalho(a.nome)}`, "", linhas76(a.bytes)].join(CRLF);
  });
  return Buffer.from([...cab, `Content-Type: multipart/mixed; boundary="${x}"`, "", `--${x}`, alternativo + blocos.join(CRLF), `--${x}--`, ""].join(CRLF), "utf8");
}
