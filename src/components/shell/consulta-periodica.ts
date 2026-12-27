// Consulta repetida de uma tela aberta, sem manter o banco acordado: só repete se a aba está visível E alguém mexeu
// nela nos últimos 5 min. Quem volta para a aba depois do intervalo recebe os dados novos na hora.
const SEM_MEXER_MS = 5 * 60_000;

export function deveConsultar(o: { visivel: boolean; agora: number; ultimoUso: number; ultimaConsulta: number; intervalo: number }): boolean {
  return o.visivel && o.agora - o.ultimoUso < SEM_MEXER_MS && o.agora - o.ultimaConsulta >= o.intervalo;
}

export function consultaPeriodica(consultar: () => void, intervalo: number): () => void {
  let ultimoUso = Date.now(), ultimaConsulta = Date.now();
  const tentar = () => {
    const agora = Date.now();
    if (!deveConsultar({ visivel: document.visibilityState === "visible", agora, ultimoUso, ultimaConsulta, intervalo })) return;
    ultimaConsulta = agora;
    consultar();
  };
  const usou = () => { ultimoUso = Date.now(); tentar(); };
  const voltou = () => { if (document.visibilityState === "visible") usou(); };
  const t = setInterval(tentar, 60_000);
  document.addEventListener("visibilitychange", voltou);
  for (const e of ["pointerdown", "keydown"]) document.addEventListener(e, usou, { passive: true });
  return () => {
    clearInterval(t);
    document.removeEventListener("visibilitychange", voltou);
    for (const e of ["pointerdown", "keydown"]) document.removeEventListener(e, usou);
  };
}
