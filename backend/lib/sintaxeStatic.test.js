// Todo arquivo de static/ precisa ser JavaScript válido: um erro de sintaxe no mobileStudio.js (04/12) derrubou a tela
// de aprovação do celular e o app caiu na tela antiga, sem prévia dos vídeos. node --test backend/lib/sintaxeStatic.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

test('static/*.js: todos passam no node --check', () => {
  const dir = path.join(__dirname, '..', '..', 'static');
  const ruins = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    try { execFileSync(process.execPath, ['--check', path.join(dir, f)], { stdio: 'pipe' }); }
    catch (e) { ruins.push(`${f}: ${String(e.stderr || e.message).split('\n').find((l) => /Error/.test(l)) || 'erro'}`); }
  }
  assert.deepStrictEqual(ruins, []);
});
