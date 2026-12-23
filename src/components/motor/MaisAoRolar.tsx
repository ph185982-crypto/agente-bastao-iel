"use client";
// "Carregar mais" que também dispara sozinho quando chega à tela (rolagem). Sem JavaScript, continua sendo um link.
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export function MaisAoRolar({ href, restantes }: { href: string; restantes: number }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const router = useRouter();
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let feito = false;
    const io = new IntersectionObserver((es) => {
      if (!feito && es.some((e) => e.isIntersecting)) { feito = true; router.replace(href, { scroll: false }); }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [href, router]);
  return <a ref={ref} className="btn btn-sm btn-ghost mt-carregar" href={href}>Carregar mais ({restantes})</a>;
}
