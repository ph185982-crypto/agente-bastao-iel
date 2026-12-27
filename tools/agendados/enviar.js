#!/usr/bin/env node
// Envia vídeos da fila de posts agendados ao Blob e importa o calendário, fora do navegador (mesmo efeito da tela /agendados).
// Uso: AG_SESSAO=<sessão da fila> node tools/agendados/enviar.js <pasta com os .mp4> <calendario.csv|.json> [--so-conferir]
// A sessão vem do workflow "Posts agendados (sessão cifrada)" (vale 1 h, só /api/agendados/*). Nunca é impressa.
// Não publica nada: só grava a fila. Quem publica é o cron, no horário, e só com a chave da fila ligada.
const fs = require('fs');
const path = require('path');

const BASE = (process.env.AG_URL || 'https://agente-bastao-iel.vercel.app').replace(/\/$/, '');
const ARQUIVO = /^(\d{2})_(\d{4}-\d{2}-\d{2})_[\w-]+\.mp4$/;

function lerCsv(texto) {
  const linhas = []; let campo = ''; let linha = []; let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; linha.push(campo); campo = ''; if (linha.some((x) => x !== '')) linhas.push(linha); linha = []; } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return resto.map((l) => Object.fromEntries(cab.map((k, i) => [k.trim().replace(/^\uFEFF/, ''), l[i] ?? ''])));
}
function lerCalendario(f) {
  const t = fs.readFileSync(f, 'utf8');
  if (/\.json$/i.test(f)) { const j = JSON.parse(t); const l = Array.isArray(j) ? j : j.posts || j.calendario || j.linhas || j.itens; if (!Array.isArray(l)) throw new Error('O JSON não tem a lista de posts.'); return l; }
  return lerCsv(t);
}

async function api(rota, { method = 'GET', body } = {}) {
  const r = await fetch(`${BASE}${rota}`, { method, headers: { Authorization: `Bearer ${process.env.AG_SESSAO}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(240000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${rota}: ${r.status} ${d.error || ''}`), { dados: d });
  return d;
}

async function main() {
  const [pasta, cal, ...resto] = process.argv.slice(2);
  if (!process.env.AG_SESSAO || !pasta || !cal) { console.error('Uso: AG_SESSAO=... node tools/agendados/enviar.js <pasta> <calendario>'); process.exit(2); }
  const soConferir = resto.includes('--so-conferir');
  const calendario = lerCalendario(cal);
  const doCalendario = new Set(calendario.map((l) => String(l.arquivo || '').trim()));
  const painel = await api('/api/agendados');
  const jaNoArmazem = Object.fromEntries((painel.linhas || []).filter((l) => l.video_url && !l.teste).map((l) => [l.arquivo, { url: l.video_url, bytes: l.video_bytes }]));
  console.log(`Fila hoje: ${(painel.linhas || []).filter((l) => !l.teste).length} linha(s); vídeos já no armazém: ${Object.keys(jaNoArmazem).length}.`);
  if (soConferir) { for (const l of painel.linhas || []) console.log(`${l.quando} ${l.rede} ${l.arquivo} ${l.status}${l.video_url ? '' : ' (SEM VÍDEO)'}${l.erro ? ` erro: ${String(l.erro).slice(0, 120)}` : ''}`); return; }

  const { put } = require('@vercel/blob');
  const videos = { ...jaNoArmazem };
  const arquivos = fs.readdirSync(pasta).filter((f) => /\.mp4$/i.test(f)).sort();
  for (const f of arquivos) {
    // Nome do calendário: o arquivo local pode ter prefixo (ex.: "a1b2c3d4-01_2026-12-17_slug.mp4").
    const nome = [...doCalendario].find((n) => f === n || f.endsWith(`-${n}`) || f.endsWith(`_${n}`));
    if (!nome || !ARQUIVO.test(nome)) { console.log(`ignorado (não está no calendário): ${f}`); continue; }
    const bytes = fs.statSync(path.join(pasta, f)).size;
    if (jaNoArmazem[nome] && Number(jaNoArmazem[nome].bytes) === bytes) { console.log(`já enviado: ${nome}`); continue; }
    const { clientToken, pathname } = await api('/api/agendados/token-blob', { method: 'POST', body: { arquivo: nome } });
    const b = await put(pathname, fs.readFileSync(path.join(pasta, f)), { access: 'public', token: clientToken, contentType: 'video/mp4', multipart: bytes > 8 * 1048576 });
    videos[nome] = { url: b.url, bytes };
    console.log(`enviado: ${nome} (${(bytes / 1048576).toFixed(1)} MB)`);
  }
  const r = await api('/api/agendados/importar', { method: 'POST', body: { calendario, videos } });
  const s = r.simulacao || {};
  console.log(`Importado: ${r.gravadas} gravadas, ${r.mantidas} mantidas. Fila: ${s.total} posts, de ${s.primeira} a ${s.ultima}. Sem vídeo: ${(s.sem_video || []).join(', ') || 'nenhum'}.`);
}
main().catch((e) => { console.error(String(e.message || e).slice(0, 500)); if (e.dados?.problemas) console.error(e.dados.problemas.join('\n')); process.exit(1); });
