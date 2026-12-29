"use client";
// Como pôr a Central na tela inicial do celular. Some no computador e dentro do app já instalado.
import { useEffect, useState } from "react";

export function InstalarApp() {
  const [sistema, setSistema] = useState<"iphone" | "android" | null>(null);
  useEffect(() => {
    if (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return;
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) setSistema("iphone");
    else if (/android/i.test(navigator.userAgent)) setSistema("android");
  }, []);
  if (!sistema) return null;
  return (
    <details className="instalar small">
      <summary>Instalar no celular</summary>
      <p className="muted">{sistema === "iphone"
        ? "Abra app.avanteza.com.br no Safari, toque em Compartilhar e em Adicionar à Tela de Início."
        : "No Chrome, toque nos três pontinhos e em Adicionar à tela inicial."}</p>
    </details>
  );
}
