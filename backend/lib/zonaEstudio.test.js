// Estúdio sob app.avanteza.com.br/estudio: cópia das telas com caminhos prefixados, rotas da Vercel e servidor tirando o prefixo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { prefixar, gerar, INTACTOS } = require('../../tools/estudio/zona');
const RAIZ = path.join(__dirname, '..', '..');

test('prefixar: caminhos do app ganham /estudio; URLs externas, regex e caminhos relativos ficam', () => {
  assert.strictEqual(prefixar("fetch('/api/agendados')"), "fetch('/estudio/api/agendados')");
  assert.strictEqual(prefixar('api(`/api/x/${id}`)'), 'api(`/estudio/api/x/${id}`)');
  assert.strictEqual(prefixar("register('/sw.js')"), "register('/estudio/sw.js')");
  assert.strictEqual(prefixar("'/?tab=central'"), "'/estudio/?tab=central'");
  assert.strictEqual(prefixar('<a href="/termos">', 'x.html'), '<a href="/estudio/termos">');
  assert.strictEqual(prefixar('<a href="/">', 'x.html'), '<a href="/estudio/">');
  assert.strictEqual(prefixar('<link href="./a.css"><script src="./b.js">', 'x.html'), '<link href="/estudio/a.css"><script src="/estudio/b.js">');
  assert.strictEqual(prefixar('"scope": "/"', 'm.webmanifest'), '"scope": "/estudio/"');
  for (const igual of ["'https://x.com/api/a'", "/\\/api\\/auth\\//.test(u)", "'./app.js'", "x.split('/')", "'/tela/' + id", "`/mpu?x`", "'/api' // zona:ignorar"]) assert.strictEqual(prefixar(igual), igual, igual);
  assert.strictEqual(prefixar("u.startsWith('/api/') // zona:ignorar"), "u.startsWith('/api/') // zona:ignorar");
});

test('gerar: a cópia inteira não sobra "/api/" solto fora das linhas marcadas e preserva as bibliotecas', () => {
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), 'zona-'));
  gerar(path.join(RAIZ, 'static'), destino);
  for (const nome of fs.readdirSync(destino).filter((f) => /\.(js|html)$/.test(f) && !INTACTOS.has(f))) {
    const soltos = fs.readFileSync(path.join(destino, nome), 'utf8').split('\n').filter((l) => /['"`(]\/api\//.test(l) && !l.includes('zona:ignorar'));
    assert.deepStrictEqual(soltos, [], nome);
    if (nome.endsWith('.html')) assert.doesNotMatch(fs.readFileSync(path.join(destino, nome), 'utf8'), /(src|href)="\.\//, `${nome}: caminho relativo`);
  }
  for (const nome of INTACTOS) assert.ok(fs.readFileSync(path.join(destino, nome)).equals(fs.readFileSync(path.join(RAIZ, 'static', nome))), nome);
});

test('vercel.json: build gera dist/estudio e /estudio/api vai para a função; telas da zona caem no index da zona', () => {
  const v = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
  assert.match(v.buildCommand, /node tools\/estudio\/zona\.js static dist\/estudio/);
  const r = v.rewrites; const idx = (s) => r.findIndex((x) => x.source === s);
  assert.strictEqual(r[idx('/estudio/api/(.*)')].destination, '/api/index');
  assert.ok(idx('/estudio/(.*)') > idx('/estudio/api/(.*)'), 'a API vem antes do catch-all da zona');
  assert.ok(idx('/estudio/(.*)') < idx('/(.*)'), 'o catch-all da zona vem antes do geral');
  assert.strictEqual(r[idx('/estudio')].destination, '/estudio/index.html');
  assert.ok(!v.redirects?.some((x) => x.source.startsWith('/estudio')), 'redirecionamento da Vercel sai com o host antigo: nada de redirect na zona');
});

test('servidor: /estudio/api/* chega nas mesmas rotas e o cookie de leitura usa o caminho da zona', async () => {
  process.env.APP_ACCESS_CODE = 'codigo-de-teste-longo-123'; process.env.VERCEL = '1'; // VERCEL: o server.js não abre a porta 3001 sozinho
  const app = require('../server');
  const srv = app.listen ? await new Promise((ok) => { const s = app.listen(0, () => ok(s)); }) : null;
  if (!srv) return; // server.js sem export do app: nada a testar aqui
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const a = await fetch(`${base}/estudio/api/auth/status`); const b = await fetch(`${base}/api/auth/status`);
    assert.strictEqual(a.status, b.status);
    assert.deepStrictEqual(Object.keys(await a.json()).sort(), Object.keys(await b.json()).sort());
    assert.strictEqual((await fetch(`${base}/estudio/api/agendados`)).status, 401, 'zona continua protegida');
    const access = require('./access');
    const tok = access.sign({ sub: 't', exp: Math.floor(Date.now() / 1000) + 600 });
    const c = await fetch(`${base}/estudio/api/auth/cookie`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` } });
    assert.match(String(c.headers.get('set-cookie')), /Path=\/estudio\/api;/);
    const d = await fetch(`${base}/api/auth/cookie`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` } });
    assert.match(String(d.headers.get('set-cookie')), /Path=\/api;/);
  } finally { srv.closeAllConnections?.(); srv.close(); delete process.env.APP_ACCESS_CODE; delete process.env.VERCEL; }
});

// 27/12: o envio de vídeo em /estudio/agendados dava "Failed to retrieve the client token". A biblioteca do Blob chama
// o endereço completo (https://app.../estudio/api/agendados/blob) e o auth.js não reconhecia como API: ia sem token.
test('auth.js na zona: endereço completo com /estudio/api leva o token', () => {
  const vm = require('vm');
  const fs = require('fs');
  const path = require('path');
  const { prefixar } = require('../../tools/estudio/zona');
  const codigo = prefixar(fs.readFileSync(path.join(__dirname, '../../static/auth.js'), 'utf8'), 'auth.js');
  const chamadas = [];
  const origin = 'https://app.avanteza.com.br';
  const location = { origin, pathname: '/estudio/agendados', search: '', hash: '', hostname: 'app.avanteza.com.br', href: `${origin}/estudio/agendados`, replace() {} };
  const doc = { documentElement: { classList: { add() {} } }, addEventListener() {}, readyState: 'complete', querySelector: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }), body: { appendChild() {} } };
  const window = { fetch: async (input, init) => { chamadas.push({ input, init }); return { status: 200, ok: true, clone: () => ({ json: async () => ({}) }) }; } };
  window.self = window; window.top = window;
  const ctx = { window, location, document: doc, localStorage: { getItem: () => 'TOKEN', setItem() {}, removeItem() {} }, history: { replaceState() {} },
    Headers, URLSearchParams, MutationObserver: class { observe() {} }, setTimeout, console, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  ctx.globalThis = ctx;
  vm.runInNewContext(codigo, ctx);
  const auth = (c) => (c.init?.headers?.get ? c.init.headers.get('Authorization') : null);
  chamadas.length = 0;
  window.fetch(`${origin}/estudio/api/agendados/blob`, { method: 'POST' });
  window.fetch('/api/agendados', {});
  window.fetch('https://abc.public.blob.vercel-storage.com/x.mp4', {});
  assert.equal(auth(chamadas[0]), 'Bearer TOKEN');
  assert.equal(chamadas[1].input, '/estudio/api/agendados'); assert.equal(auth(chamadas[1]), 'Bearer TOKEN');
  assert.equal(auth(chamadas[2]), null, 'fora do app não leva token');
});
