import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, canAccess, isMapaPath, verifySessionFull } from "@/lib/session";
import { ZONA_PUBLICA } from "@/lib/comercial/zona";
import { decisaoOperador, INICIO_OPERADOR } from "@/lib/operador";

const PUBLIC = [/^\/\.well-known\//, /^\/login/, /^\/conectado/, /^\/api\/auth\//, /^\/api\/webhooks\//, /^\/api\/cron\//, /^\/api\/health/, /^\/api\/mapa\/reunioes\/?$/, /^\/api\/capturas\/?$/, /^\/api\/capturas\/(pendencias|concluir|importar)\/?$/, /^\/api\/eventos\/?$/, /^\/api\/agenda\/ocupado\/?$/, /^\/api\/agenda\/ligacoes\/?$/, /^\/api\/marketing\/gasto\/?$/, /^\/api\/mcp\/?$/, /^\/api\/metodo\/importar-link\/?$/, /^\/api\/imagens\/link\/?$/, /^\/api\/apresentacao\/link\/?$/, /^\/api\/apresentacao\/arquivo\/[0-9a-f]{64}$/, /^\/api\/oauth\//, /^\/oauth\/autorizar\/?$/, /^\/blog(\/|$)/, /^\/api\/blog\//, /^\/robots\.txt$/]; // reuniões, capturas e eventos conferem a própria chave (CRON_SECRET/admin; AVANTEZA_CAPTURE_KEY, também o livre/ocupado da agenda e o gasto do marketing; AVANTEZA_EVENTS_KEY); MCP e OAuth do conector do Claude conferem o próprio token e a sessão (src/lib/mcp); o link de importação do Método confere a própria assinatura e o cadastro (src/lib/metodo/link.ts), igual ao de fotos e logos e ao da apresentação comercial (os arquivos dela saem pelo SHA-256 do conteúdo, src/lib/apresentacao); /blog é o blog público e /api/blog só inscreve e descadastra (token do link)

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (PUBLIC.some((r) => r.test(path))) return NextResponse.next();
  // Comercial (Vendedor IA reescrito): só arquivos estáticos e a proposta pública passam sem a sessão da Central.
  if (ZONA_PUBLICA.some((r) => r.test(path))) return NextResponse.next();
  const sess = await verifySessionFull(req.cookies.get(SESSION_COOKIE)?.value).catch(() => null);
  if (!canAccess(sess)) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
    const to = new URL("/login", req.url);
    if (path !== "/") to.searchParams.set("next", path + req.nextUrl.search);
    return NextResponse.redirect(to);
  }
  // Usuário de cliente: só o Mapa (nunca Central, painel, usuários, SSO nem APIs administrativas).
  if (sess!.role === "client" && !isMapaPath(path)) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "acesso negado" }, { status: 403 });
    return NextResponse.redirect(new URL("/mapa", req.url));
  }
  // Entrou com a senha provisória (que outra pessoa conhece): nada abre antes de criar a própria.
  if (sess!.trocarSenha && !/^\/minha-senha\/?$/.test(path)) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "crie a sua senha para continuar" }, { status: 403 });
    return NextResponse.redirect(new URL("/minha-senha", req.url));
  }
  // Operador: só Operações (Quadro, Hoje, Calendário, Carteira, Ferramentas) e Aprovações. O resto é negado aqui, no servidor (não basta sumir do menu).
  if (sess!.role === "operador") {
    const d = decisaoOperador(path);
    if (d === "inicio") return NextResponse.redirect(new URL(INICIO_OPERADOR, req.url));
    if (d === "negar") {
      if (path.startsWith("/api/")) return NextResponse.json({ error: "sem acesso" }, { status: 403 });
      return NextResponse.redirect(new URL("/sem-acesso", req.url));
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|logo|marcas/).*)"],
};
