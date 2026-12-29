"use client";
// Casca única do app: sidebar de vidro (desktop) / barra superior + gaveta (celular).
// Admin e cliente (Mapa) usam a mesma. Itens e grupos vêm do servidor como dados simples.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Logo } from "../Logo";
import { Icon } from "./Icons";
import { ThemeToggle } from "../ThemeToggle";
import { SIDEBAR_KEY, type SidebarState } from "@/lib/theme";
import { casa } from "@/lib/shell/casa";
import { EVENTO_MENU } from "@/lib/shell/evento-menu";

function lembrarMenu(v: SidebarState) {
  try { localStorage.setItem(SIDEBAR_KEY, v); } catch { /* navegação privada: vale só nesta aba */ }
  try { document.cookie = `${SIDEBAR_KEY}=${v}; path=/; max-age=31536000; samesite=lax`; } catch { /* sem cookie */ }
}

/** `ext`: abre outro aplicativo (login único); usa <a> comum, sem pré-carregar a rota de redirecionamento. */
/** `match`: telas da área. O item fica aceso em qualquer uma delas e, com duas ou mais, elas aparecem embaixo dele no menu. */
/** `grupo`: telas do mesmo grupo aparecem como um item só (com o nome do grupo), que mostra as dele quando está em uso. */
export type NavAba = { href: string; label: string; exact?: boolean; grupo?: string; icon?: string; ext?: boolean; nova?: boolean; manter?: string; tambem?: string[] };
export type NavItem = { href: string; label: string; icon: string; badge?: number; exact?: boolean; ext?: boolean; match?: NavAba[] };

/**
 * iPhone: com o teclado aberto, a janela não encolhe — a página inteira sobe. Aqui a altura realmente visível vai para
 * --alto-visivel e data-teclado marca o teclado aberto (o CSS some com a barra de baixo e encolhe a tela cheia do Comercial).
 */
function useAlturaVisivel() {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const d = document.documentElement;
    const medir = () => {
      const teclado = v.scale < 1.05 && window.innerHeight - v.height > 140;
      d.toggleAttribute("data-teclado", teclado);
      if (teclado) d.style.setProperty("--alto-visivel", `${Math.round(v.height)}px`);
      else d.style.removeProperty("--alto-visivel");
      if (teclado && document.querySelector(".com-cheio")) window.scrollTo(0, 0);
    };
    v.addEventListener("resize", medir);
    return () => { v.removeEventListener("resize", medir); d.removeAttribute("data-teclado"); d.style.removeProperty("--alto-visivel"); };
  }, []);
}

/** Avisa a tela aberta sobre o clique no menu; `true` = ela mesma tratou (ex.: o Comercial troca o quadro sem recarregar). */
function telaTratou(href: string): boolean {
  return !window.dispatchEvent(new CustomEvent(EVENTO_MENU, { detail: href, cancelable: true }));
}

/** Telas da área, embaixo dela. Lê os parâmetros do endereço (ex.: /comercial?aba=funil), por isso fica dentro de um Suspense. */
function Submenu({ item, path, recolhido, aoEscolher }: { item: NavItem; path: string; recolhido: boolean; aoEscolher: () => void }) {
  const params = useSearchParams();
  return <ListaSubmenu item={item} path={path} params={params?.toString() ?? ""} recolhido={recolhido} aoEscolher={aoEscolher} />;
}

function ListaSubmenu({ item, path, params, recolhido, aoEscolher }: { item: NavItem; path: string; params: string; recolhido: boolean; aoEscolher: () => void }) {
  const telas = item.match ?? [];
  const atual = telas.map((a) => ({ a, n: a.ext ? 0 : casa(path, a, params) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.a;
  // Um item por grupo (abre a primeira tela dele; se só há uma, é ela mesma) e as telas soltas.
  const topo: NavAba[] = [];
  for (const a of telas) if (!a.grupo) topo.push(a); else if (!topo.some((t) => t.grupo === a.grupo)) topo.push({ ...a, label: a.grupo });
  if (topo.length < 2) return null;
  const link = (a: NavAba, aceso: boolean, classe: string) => {
    const v = a.manter ? new URLSearchParams(params).get(a.manter) : null;
    const href = v ? `${a.href}?${new URLSearchParams({ [a.manter!]: v })}` : a.href;
    const p = { className: `sb-sub ${classe}`, title: recolhido ? a.label : undefined, "aria-current": aceso ? ("page" as const) : undefined };
    const dentro = <><Icon name={a.icon ?? "doc"} /><span className="sb-text">{a.label}</span></>;
    if (a.ext) return <a href={href} {...p} {...(a.nova ? { target: "_blank", rel: "noreferrer" } : {})} onClick={aoEscolher}>{dentro}</a>;
    return <Link href={href} {...p} onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && telaTratou(a.href)) e.preventDefault(); aoEscolher(); }}>{dentro}</Link>;
  };
  return (
    <ul className="sb-subs" aria-label={item.label}>
      {topo.map((a) => {
        const doGrupo = a.grupo ? telas.filter((x) => x.grupo === a.grupo) : [];
        const aberto = Boolean(a.grupo && atual?.grupo === a.grupo);
        return (
          <li key={a.href}>
            {link(a, a.grupo ? aberto && doGrupo.length < 2 : a.href === atual?.href, aberto ? "aberto" : "")}
            {aberto && doGrupo.length > 1 && (
              <ul className="sb-subs2" aria-label={a.grupo}>{doGrupo.map((x) => <li key={x.href}>{link(x, x.href === atual?.href, "n2")}</li>)}</ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
/** `href`: o rótulo do grupo vira link para a página de entrada do departamento. */
export type NavGroup = { label?: string; href?: string; items: NavItem[] };

export function AppShell({
  groups,
  tag,
  homeHref = "/",
  top,
  bottom,
  banner,
  acoesSidebar,
  acoesBarra,
  barra = [],
  children,
}: {
  groups: NavGroup[];
  /** Atalhos da barra de baixo do celular (src/lib/shell/barra.ts). Vazio: só a barra de cima, com o botão do menu. */
  barra?: NavItem[];
  /** Etiqueta ao lado da marca (ex.: "Mapa"). */
  tag?: string;
  homeHref?: string;
  /** Topo da sidebar, abaixo da marca (ex.: seletor de empresa). */
  top?: React.ReactNode;
  /** Rodapé da sidebar (ex.: usuário e sair). */
  bottom?: React.ReactNode;
  /** Faixas acima do conteúdo (ex.: "Visualizando como …"). */
  banner?: React.ReactNode;
  /** Botões ao lado do seletor de tema (ex.: sino de notificações da equipe), na sidebar e na barra do celular. */
  acoesSidebar?: React.ReactNode;
  acoesBarra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  // O visual do menu recolhido vem do atributo data-sidebar no <html>, posto por um script antes da pintura (sem flash).
  // Aqui só espelhamos o estado para o botão, o aria-pressed e os rótulos de dica.
  const [recolhido, setRecolhido] = useState(false);
  useEffect(() => setRecolhido(document.documentElement.getAttribute("data-sidebar") === "collapsed"), []);
  const alternarMenu = () => {
    const prox: SidebarState = recolhido ? "expanded" : "collapsed";
    if (prox === "collapsed") document.documentElement.setAttribute("data-sidebar", "collapsed");
    else document.documentElement.removeAttribute("data-sidebar");
    lembrarMenu(prox);
    setRecolhido(prox === "collapsed");
  };
  // Em vários itens com prefixo comum, vale o mais específico (contando as abas de cada área).
  const nota = (i: NavItem) => (i.ext ? 0 : Math.max(casa(path, i), ...(i.match ?? []).map((a) => casa(path, a))));
  const all = groups.flatMap((g) => g.items);
  const ativo = all.map((i) => ({ i, n: nota(i) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.i;
  const best = ativo?.href;
  const temTelas = (i: NavItem) => new Set((i.match ?? []).map((a) => a.grupo ?? a.href)).size > 1;
  // Na gaveta do celular, tocar numa área mostra as telas dela sem sair da página; no computador, abre a área.
  const [aberta, setAberta] = useState<string | null | undefined>(undefined);
  const areaAberta = open && aberta !== undefined ? aberta : best;
  // Celular: as telas da área atual numa folha que sobe de baixo (toque no nome da área ou, de novo, no atalho dela).
  const [folha, setFolha] = useState(false);
  const fecharFolha = () => setFolha(false);
  const naBarra = barra.map((i) => ({ i, n: nota(i) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.i.href;
  const temFolha = Boolean(ativo && temTelas(ativo));
  useAlturaVisivel();

  useEffect(() => { setOpen(false); setFolha(false); }, [path]);
  useEffect(() => { if (!open) setAberta(undefined); }, [open]);
  // O menu por departamentos é comprido: deixa o item da página atual à vista dentro da lista rolável.
  useEffect(() => {
    document.querySelector<HTMLElement>('.sb-nav [aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [path]);
  useEffect(() => {
    if (!open && !folha) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setFolha(false); } };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, folha]);

  return (
    <div className={`shell${open ? " open" : ""}${barra.length ? " com-barra" : ""}`}>
      <button type="button" className="scrim" aria-label="Fechar menu" tabIndex={-1} onClick={() => setOpen(false)} />
      <aside className="sidebar" id="menu-lateral" aria-label="Menu lateral">
        <div className="sb-brand">
          <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
            <Link href={homeHref} style={{ textDecoration: "none" }} aria-label="Início">
              <Logo />
            </Link>
            {tag && <span className="pill pill-orange">{tag}</span>}
          </div>
          <Link href={homeHref} className="sb-mark" aria-label="Início"><span aria-hidden="true">a<i /></span></Link>
          {acoesSidebar}
          <ThemeToggle className="sb-theme" />
          <button type="button" className="icon-btn sb-close" aria-label="Fechar menu" onClick={() => setOpen(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {top && <div className="sb-top">{top}</div>}
        <nav className="sb-nav" aria-label="Principal">
          {groups.map((g, gi) => (
            <div key={gi} role="group" aria-label={g.label}>
              {g.label && (
                <div className="sb-label">
                  {g.href ? <Link href={g.href} aria-current={path === g.href ? "page" : undefined}>{g.label}</Link> : g.label}
                </div>
              )}
              {g.items.map((i) => {
                const conteudo = (
                  <>
                    <Icon name={i.icon} />
                    <span className="sb-text">{i.label}</span>
                    {i.badge ? <span className="sb-badge" aria-label={`${i.badge} pendentes`}>{i.badge}</span> : null}
                  </>
                );
                if (i.ext) return <a key={i.href} href={i.href} className="sb-link" title={recolhido ? i.label : undefined}>{conteudo}</a>;
                const comTelas = temTelas(i), expandida = comTelas && areaAberta === i.href;
                return (
                  <div key={i.href}>
                    <Link
                      href={i.href}
                      className="sb-link"
                      title={recolhido ? i.label : undefined}
                      aria-current={i.href === best ? (comTelas ? "true" : "page") : undefined}
                      aria-expanded={comTelas ? expandida : undefined}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        if (open && comTelas) { e.preventDefault(); setAberta(expandida ? null : i.href); return; }
                        if (telaTratou(i.href)) e.preventDefault();
                      }}
                    >{conteudo}</Link>
                    {expandida && (
                      <Suspense fallback={<ListaSubmenu item={i} path={path} params="" recolhido={recolhido} aoEscolher={() => setOpen(false)} />}>
                        <Submenu item={i} path={path} recolhido={recolhido} aoEscolher={() => setOpen(false)} />
                      </Suspense>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
        <button
          type="button"
          className="sb-collapse"
          onClick={alternarMenu}
          aria-pressed={recolhido}
          aria-controls="menu-lateral"
          title={recolhido ? "Expandir menu" : "Recolher menu"}
        >
          <Icon name={recolhido ? "chevrons-right" : "chevrons-left"} />
          <span className="sb-text">{recolhido ? "Expandir menu" : "Recolher menu"}</span>
        </button>
        {bottom && <div className="sb-foot">{bottom}</div>}
      </aside>
      <div className="shell-body">
        <header className="mobilebar">
          <div className="mb-left">
            {barra.length === 0 && (
              <button type="button" className="icon-btn" aria-label="Abrir menu" aria-expanded={open} aria-controls="menu-lateral" onClick={() => setOpen(true)}>
                <Icon name="menu" />
              </button>
            )}
            {temFolha
              ? <button type="button" className="mb-area" aria-expanded={folha} aria-haspopup="dialog" onClick={() => setFolha(true)}><span>{ativo!.label}</span><Icon name="chevron-down" /></button>
              : <Link href={homeHref} style={{ textDecoration: "none" }} aria-label="Início"><Logo size={20} /></Link>}
          </div>
          <div className="mb-left">
            {tag && <span className="pill pill-orange">{tag}</span>}
            {acoesBarra}
            {barra.length === 0 && <ThemeToggle />}
          </div>
        </header>
        {banner}
        <main className="main">
          {children}
        </main>
      </div>
      {barra.length > 0 && (
        <nav className="barra-cel" aria-label="Atalhos">
          {barra.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={i.href === naBarra ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                if (i.href === naBarra && i.href === best && temFolha) { e.preventDefault(); setFolha((v) => !v); return; }
                fecharFolha();
                if (telaTratou(i.href)) e.preventDefault();
              }}
            ><Icon name={i.icon} /><span>{i.label}</span></Link>
          ))}
          <button type="button" aria-expanded={open} aria-controls="menu-lateral" aria-current={naBarra ? undefined : "true"} onClick={() => { fecharFolha(); setOpen(true); }}><Icon name="menu" /><span>Menu</span></button>
        </nav>
      )}
      {folha && ativo && (
        <div className="folha">
          <button type="button" className="folha-fundo" aria-label="Fechar" tabIndex={-1} onClick={fecharFolha} />
          <div className="folha-painel" role="dialog" aria-modal="true" aria-label={`Telas de ${ativo.label}`}>
            <div className="folha-topo"><strong>{ativo.label}</strong><button type="button" className="icon-btn" aria-label="Fechar" onClick={fecharFolha}><Icon name="close" /></button></div>
            <Suspense fallback={<ListaSubmenu item={ativo} path={path} params="" recolhido={false} aoEscolher={fecharFolha} />}>
              <Submenu item={ativo} path={path} recolhido={false} aoEscolher={fecharFolha} />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}
