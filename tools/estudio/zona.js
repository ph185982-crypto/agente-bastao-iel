#!/usr/bin/env node
// Estúdio sob app.avanteza.com.br/estudio: no build, copia static/ para dist/estudio/ trocando os caminhos absolutos do
// próprio app ("/api/...", "/sw.js", "/agendados", ícones...) por "/estudio/...". A Central reescreve /estudio/* para cá
// (avanteza/next.config.ts) e o servidor tira o prefixo antes das rotas (backend/server.js). O endereço antigo segue igual.
const fs = require('fs');
const path = require('path');

const PREFIXO = '/estudio';
// Caminho absoluto do app logo depois de aspas, crase ou parêntese.
const CAMINHO = /(['"`(])\/(?=api\/|\?|sw\.js|vercelBlobClient\.js|logo-app\.svg|app-icon-|icon-\d|manifest\.webmanifest|pedro-avatar\.svg|(?:termos|privacidade|agendados)\b)/g;
const TEXTO = /\.(js|html|css|webmanifest)$/i;
// Bibliotecas copiadas prontas (minificadas): não mexe.
const INTACTOS = new Set(['vercelBlobClient.js']);

function prefixar(texto, arquivo = '') {
  // Linha marcada com "zona:ignorar" fica como está (ex.: o ajuste de prefixo em tempo de execução do auth.js).
  let t = texto.split('\n').map((l) => (l.includes('zona:ignorar') ? l : l.replace(CAMINHO, `$1${PREFIXO}/`))).join('\n');
  // HTML: "./arquivo" vira absoluto. Na Central, /estudio/ pode virar /estudio (o Next tira a barra final), e aí um
  // caminho relativo sairia da zona.
  if (/\.html$/i.test(arquivo)) t = t.replace(/href="\/"/g, `href="${PREFIXO}/"`).replace(/(src|href)="\.\//g, `$1="${PREFIXO}/`);
  if (/\.webmanifest$/i.test(arquivo)) t = t.replace(/"(start_url|scope)"\s*:\s*"\/"/g, `"$1": "${PREFIXO}/"`);
  return t;
}

function gerar(origem, destino) {
  fs.mkdirSync(destino, { recursive: true });
  let n = 0;
  for (const nome of fs.readdirSync(origem)) {
    const de = path.join(origem, nome); const para = path.join(destino, nome);
    if (!fs.statSync(de).isFile()) continue;
    if (TEXTO.test(nome) && !INTACTOS.has(nome)) fs.writeFileSync(para, prefixar(fs.readFileSync(de, 'utf8'), nome));
    else fs.copyFileSync(de, para);
    n++;
  }
  return n;
}

if (require.main === module) {
  const [origem = 'static', destino = `dist${PREFIXO}`] = process.argv.slice(2);
  console.log(`zona ${PREFIXO}: ${gerar(origem, destino)} arquivo(s) em ${destino}`);
}
module.exports = { prefixar, gerar, PREFIXO, INTACTOS };
