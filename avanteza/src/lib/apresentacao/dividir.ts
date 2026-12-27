// Apresentação comercial: separa o HTML único (com fotos, vídeos e fontes embutidos em base64) na página + os arquivos, para
// cada parte caber numa requisição e o navegador guardar os vídeos. Puro: roda no navegador (Trocar apresentação) e no Node.
export const MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/webm", "font/woff2", "font/woff"] as const;
export const LIMITE_ARQUIVO = 3_000_000; // bytes de cada foto ou vídeo
export const LIMITE_HTML = 4_000_000;
export const CAMINHO_ARQUIVO = "/api/apresentacao/arquivo/";
export const HASH = /^[0-9a-f]{64}$/;

export interface ArquivoSeparado { hash: string; mime: string; bytes: Uint8Array<ArrayBuffer> }

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Os hashes que a página usa, sem repetir. */
export const hashesDaPagina = (html: string) => [...new Set([...html.matchAll(/\/api\/apresentacao\/arquivo\/([0-9a-f]{64})/g)].map((m) => m[1]))];

export async function dividir(html: string): Promise<{ html: string; arquivos: ArquivoSeparado[] }> {
  const partes = html.split(/data:((?:image|video|font)\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)/);
  const arquivos = new Map<string, ArquivoSeparado>();
  let saida = partes[0];
  for (let i = 1; i < partes.length; i += 3) {
    const [mime, b64, depois] = [partes[i], partes[i + 1], partes[i + 2]];
    if (!(MIMES as readonly string[]).includes(mime)) { saida += `data:${mime};base64,${b64}${depois}`; continue; } // ex.: SVG segue embutido
    const bruto = atob(b64);
    const bytes = new Uint8Array(bruto.length);
    for (let k = 0; k < bruto.length; k++) bytes[k] = bruto.charCodeAt(k);
    const hash = await sha256(bytes);
    arquivos.set(hash, { hash, mime, bytes });
    saida += CAMINHO_ARQUIVO + hash + depois;
  }
  return { html: saida, arquivos: [...arquivos.values()] };
}

export type Envio = (q: string, corpo: BodyInit) => Promise<Response>;

/** Manda a apresentação: o servidor diz quais arquivos faltam, eles sobem (4 por vez) e só então a página nova entra no lugar. */
export async function enviarApresentacao(htmlUnico: string, nome: string, enviar: Envio, progresso?: (feitos: number, total: number) => void): Promise<void> {
  const { html, arquivos } = await dividir(htmlUnico);
  const grande = arquivos.find((a) => a.bytes.length > LIMITE_ARQUIVO);
  if (grande) throw new Error(`Há um arquivo de ${(grande.bytes.length / 1e6).toFixed(1).replace(".", ",")} MB na apresentação (máximo ${LIMITE_ARQUIVO / 1e6} MB cada).`);
  const q = `?parte=pagina&nome=${encodeURIComponent(nome)}`;
  const erro = async (r: Response) => new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Não foi possível enviar.");
  let r = await enviar(q, html);
  if (r.status === 409) {
    const { faltam } = (await r.json()) as { faltam: string[] };
    const fila = arquivos.filter((a) => faltam.includes(a.hash));
    let feitos = 0;
    progresso?.(0, fila.length);
    const total = fila.length;
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let a = fila.shift(); a; a = fila.shift()) {
        const x = await enviar(`?parte=arquivo&mime=${encodeURIComponent(a.mime)}`, a.bytes);
        if (!x.ok) throw await erro(x);
        progresso?.(++feitos, total);
      }
    }));
    r = await enviar(q, html);
  }
  if (!r.ok) throw await erro(r);
}
