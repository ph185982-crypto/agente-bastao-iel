// Conectar TikTok/LinkedIn: o login deles não abre em quadro (o Estúdio roda num quadro dentro da Central), então sai em aba nova.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const express = require('express');

const telas = path.join(__dirname, '../../static');
test('telas: todo botão de conectar abre em aba nova, com e sem o prefixo da Central', () => {
  const { prefixar } = require('../../tools/estudio/zona'); let n = 0;
  for (const f of ['central.js', 'agendados.js']) {
    const s = fs.readFileSync(path.join(telas, f), 'utf8');
    for (const t of [s, prefixar(s, f)]) for (const m of t.matchAll(/<a [^>]*api\/(?:tiktok|linkedin)\/conectar"[^>]*>/g)) { n++; assert.match(m[0], /target="_blank" rel="noopener"/); }
  }
  assert.strictEqual(n, 16);
});

for (const rede of ['tiktok', 'linkedin']) {
  test(`${rede}: pedido vindo de quadro recebe o botão de aba nova; aba normal vai para o login`, async () => {
    const antes = { ...process.env };
    Object.assign(process.env, { TIKTOK_CLIENT_KEY: 'k', TIKTOK_CLIENT_SECRET: 's', LINKEDIN_CLIENT_ID: 'k', LINKEDIN_CLIENT_SECRET: 's' });
    const app = express(); app.use((req, res, next) => { if (req.url.startsWith('/estudio')) { req.zona = '/estudio'; req.url = req.url.slice(8); } next(); });
    app.use(`/api/${rede}`, require(`../routes/${rede}`));
    const srv = app.listen(0); await new Promise((ok) => srv.once('listening', ok)); const { port } = srv.address();
    const pedir = (dest) => new Promise((ok, ruim) => { require('http').get({ port, path: `/estudio/api/${rede}/conectar`, headers: { 'sec-fetch-dest': dest } }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => ok({ status: r.statusCode, local: r.headers.location, t })); }).on('error', ruim); });
    try {
      const q = await pedir('iframe'); assert.strictEqual(q.status, 200); assert.ok(q.t.includes(`href="/estudio/api/${rede}/conectar" target="_blank"`));
      const d = await pedir('document'); assert.strictEqual(d.status, 302); assert.match(d.local, new RegExp(`^https://www\\.${rede}\\.com/`));
    } finally { srv.close(); process.env = antes; }
  });
}
