// O app instalado no iPhone fica aberto por dias sem recarregar: em 30/12/2026 o dono ainda via o topo antigo dois dias
// depois da troca. Ao voltar para o app, se houver versão nova, a tela recarrega sozinha. Nunca no meio de um texto,
// de um áudio ou de uma janela aberta. O mesmo código existe no Vendedor IA (src/lib/app-vivo.ts).
export const FORA_MS = 30_000;

/** Dá para recarregar sem a pessoa perder nada? */
export function emUso(d: Document): boolean {
  const texto = [...d.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("textarea, input")].some((c) => c.value.trim() !== "" && (c.tagName === "TEXTAREA" || c === d.activeElement));
  return texto || !!d.querySelector('[role="dialog"], [data-gravando]') || [...d.querySelectorAll("audio, video")].some((m) => !(m as HTMLMediaElement).paused);
}

export const deveAtualizar = (o: { minha: string; publicada: unknown; jaTentei: string | null; emUso: boolean }): boolean =>
  !!o.minha && typeof o.publicada === "string" && !!o.publicada && o.publicada !== o.minha && o.publicada !== o.jaTentei && !o.emUso;
