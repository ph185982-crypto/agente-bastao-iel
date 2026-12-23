// HTML dos e-mails de marketing (identidade Avanteza: marinho #0B1B33, creme #F5F0E6, areia #EAD9C2, laranja #FF6A1F
// só como preenchimento com texto marinho). Tabelas e estilos inline porque cliente de e-mail não lê CSS moderno.
// Todo texto que vem de fora é escapado; o corpo passa pelo Markdown seguro.
import { markdownParaHtml, markdownParaTexto, linkSeguro } from "@/lib/blog/markdown";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const FONTE = "'Plus Jakarta Sans','Segoe UI',Arial,sans-serif";

export const ENDERECO_RODAPE = "Avanteza · Goiânia, GO · avanteza.com.br";

export interface PartesEmail {
  assunto: string;
  previa?: string;
  corpoMd: string;
  /** Botão principal (ex.: "Ler no blog"). */
  botao?: { texto: string; url: string } | null;
  sairUrl: string;
  /** Linha que explica por que a pessoa recebe (LGPD: transparência). */
  motivo?: string;
}

export function montarEmail(p: PartesEmail): { html: string; texto: string } {
  const corpo = markdownParaHtml(p.corpoMd, {
    h2: `margin:26px 0 10px;font:800 20px/1.3 ${FONTE};color:#0B1B33`,
    h3: `margin:22px 0 8px;font:700 17px/1.35 ${FONTE};color:#0B1B33`,
    p: `margin:0 0 16px;font:400 16px/1.65 ${FONTE};color:#22314A`,
    ul: `margin:0 0 16px;padding-left:22px;font:400 16px/1.65 ${FONTE};color:#22314A`,
    li: "margin:0 0 6px",
    blockquote: `margin:0 0 16px;padding:10px 16px;border-left:3px solid #EAD9C2;font:400 16px/1.6 ${FONTE};color:#45536B`,
    link: "color:#0B1B33;font-weight:700;text-decoration:underline",
  });
  const botaoUrl = p.botao ? linkSeguro(p.botao.url) : null;
  const botao = p.botao && botaoUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px"><tr><td style="background:#FF6A1F;border-radius:999px"><a href="${esc(botaoUrl)}" style="display:inline-block;padding:13px 26px;font:800 15px/1 ${FONTE};color:#0B1B33;text-decoration:none">${esc(p.botao.texto)}</a></td></tr></table>`
    : "";
  const motivo = p.motivo ?? "Você recebe este e-mail porque se inscreveu no blog da Avanteza.";
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(p.assunto)}</title></head>
<body style="margin:0;padding:0;background:#F5F0E6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F5F0E6">${esc(p.previa ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F0E6"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 6px 18px;font:800 22px/1 ${FONTE};color:#0B1B33;letter-spacing:-0.02em">avanteza<span style="color:#FF6A1F">.</span></td></tr>
<tr><td style="background:#FFFFFF;border:1px solid #EAD9C2;border-radius:22px;padding:30px 28px">
<h1 style="margin:0 0 18px;font:800 26px/1.25 ${FONTE};color:#0B1B33;letter-spacing:-0.01em">${esc(p.assunto)}</h1>
${corpo}
${botao}
</td></tr>
<tr><td style="padding:18px 8px 0;font:400 12.5px/1.6 ${FONTE};color:#5B6679">
${esc(motivo)} <a href="${esc(p.sairUrl)}" style="color:#5B6679;text-decoration:underline">Sair da lista</a>.<br>${esc(ENDERECO_RODAPE)}
</td></tr>
</table></td></tr></table></body></html>`;
  const texto = [
    p.assunto,
    "",
    markdownParaTexto(p.corpoMd),
    ...(p.botao && botaoUrl ? ["", `${p.botao.texto}: ${botaoUrl}`] : []),
    "",
    "--",
    motivo,
    `Sair da lista: ${p.sairUrl}`,
    ENDERECO_RODAPE,
  ].join("\n");
  return { html, texto };
}
