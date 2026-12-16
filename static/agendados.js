// Tela /agendados: envio dos vídeos e do calendário, testes, interruptor e a fila (data, rede, título, status, link).
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const REDE = { instagram: 'Instagram', linkedin: 'LinkedIn' };
  const STATUS = { pendente: 'Agendado', publicando: 'Publicando', publicado: 'Publicado', erro: 'Erro' };
  let painel = null;

  async function api(url, opt = {}) {
    const r = await fetch(url, { method: opt.method || 'GET', headers: opt.body ? { 'Content-Type': 'application/json' } : {}, body: opt.body ? JSON.stringify(opt.body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || `Erro ${r.status}`), { status: r.status, problemas: d.problemas });
    return d;
  }
  function aviso(texto, erro = false) { const m = $('#msg'); m.textContent = texto || ''; m.className = `msg${erro ? ' erro' : ''}`; if (texto) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  const falha = (e) => aviso(`${e.message}${e.problemas ? `\n• ${e.problemas.join('\n• ')}` : ''}`, true);

  function desenharEstado(p) {
    const k = p.chave; const L = p.linkedin; const ig = p.instagram;
    const liTxt = !L ? '<span class="aviso">sem leitura</span>'
      : !L.configurado ? '<span class="ruim">app do LinkedIn não configurado</span>'
        : !L.conectado ? `<span class="ruim">${L.venceu ? 'acesso venceu' : 'não conectado'}</span> · <a href="/api/linkedin/conectar">Conectar</a>`
          : `<span class="ok">${esc(L.nome || 'conectado')}</span> · vence em ${esc(L.dias_para_vencer)} dia(s)${L.expira_em ? ` (${new Date(L.expira_em).toLocaleDateString('pt-BR')})` : ''} · <a href="/api/linkedin/conectar">Renovar</a>`;
    $('#estado').innerHTML = `
      <div class="item"><span class="rotulo">Publicação automática</span><span class="valor ${k.ativo ? 'ok' : 'aviso'}">${k.ativo ? 'Ligada' : 'Pausada'}</span><span class="detalhe">${k.origem === 'variavel' ? 'definida por POSTAGEM_ATIVA na Vercel' : 'definida nesta tela'}</span></div>
      <div class="item"><span class="rotulo">Instagram @pedro_destrava</span><span class="valor ${ig.configurado ? 'ok' : 'ruim'}">${ig.configurado ? 'Pronto' : `Falta ${esc(ig.faltando.join(', '))}`}</span></div>
      <div class="item"><span class="rotulo">LinkedIn pessoal</span><span class="valor">${liTxt}</span></div>
      <div class="item"><span class="rotulo">Aviso de erro</span><span class="valor">${p.email_alerta ? 'Celular e e-mail' : 'Celular (sem e-mail: falta RESEND_API_KEY)'}</span></div>`;
    const b = $('#b-ativar'); b.textContent = k.ativo ? 'Pausar publicação' : 'Ligar publicação'; b.className = k.ativo ? 'perigo' : 'principal';
    b.disabled = k.origem === 'variavel'; b.title = k.origem === 'variavel' ? 'POSTAGEM_ATIVA na Vercel manda; mude lá.' : '';
  }

  function desenharFila(linhas) {
    if (!linhas.length) { $('#fila').innerHTML = '<tr><td colspan="5" class="detalhe">Fila vazia: envie os vídeos e o calendário.</td></tr>'; return; }
    $('#fila').innerHTML = linhas.map((l) => `<tr>
      <td>${esc(l.quando)}${l.teste ? ' <span class="pill">teste</span>' : ''}</td>
      <td>${REDE[l.rede] || esc(l.rede)}</td>
      <td>${esc(String(l.ordem).padStart(2, '0'))} · ${esc(l.titulo || l.arquivo)}${l.video_url ? '' : ' <span class="detalhe">(sem vídeo)</span>'}</td>
      <td><span class="pill ${esc(l.status)}">${STATUS[l.status] || esc(l.status)}</span>${l.tentativas > 1 && l.status !== 'publicado' ? ` <span class="detalhe">${esc(l.tentativas)}ª tentativa</span>` : ''}${l.erro ? `<div class="detalhe">${esc(l.erro)}</div>` : ''}${l.status === 'erro' && !l.teste ? ` <button type="button" data-repetir="${esc(l.id)}" style="min-height:32px;padding:0 12px;margin-top:4px">Repetir</button>` : ''}</td>
      <td>${l.permalink ? `<a href="${esc(l.permalink)}" target="_blank" rel="noopener">Abrir</a>` : '—'}</td></tr>`).join('');
  }

  async function carregar() {
    try { painel = await api('/api/agendados'); desenharEstado(painel); desenharFila(painel.linhas); }
    catch (e) { falha(e); }
  }

  // ── Calendário ──────────────────────────────────────────────────────────────
  function lerCsv(texto) {
    const linhas = []; let campo = ''; let linha = []; let aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
      else if (c === '"') aspas = true;
      else if (c === ',') { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; linha.push(campo); campo = ''; if (linha.some((x) => x !== '')) linhas.push(linha); linha = []; }
      else campo += c;
    }
    if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
    const [cab, ...resto] = linhas;
    return resto.map((l) => Object.fromEntries(cab.map((k, i) => [k.trim().replace(/^﻿/, ''), l[i] ?? ''])));
  }
  async function lerCalendario(arquivos) {
    const json = arquivos.find((f) => /\.json$/i.test(f.name)); const csv = arquivos.find((f) => /\.csv$/i.test(f.name));
    if (json) { const j = JSON.parse(await json.text()); const l = Array.isArray(j) ? j : j.posts || j.calendario || j.linhas || j.itens; if (!Array.isArray(l)) throw new Error('O JSON não tem a lista de posts.'); return { linhas: l, fonte: json.name }; }
    if (csv) return { linhas: lerCsv(await csv.text()), fonte: csv.name };
    return null;
  }

  async function enviar() {
    const arquivos = [...($('#arquivos').files || [])];
    if (!arquivos.length) return aviso('Escolha os arquivos primeiro.', true);
    const btn = $('#b-enviar'); btn.disabled = true; aviso('');
    const caixa = $('#envio'); caixa.innerHTML = '';
    try {
      const cal = await lerCalendario(arquivos);
      if (!cal) throw new Error('Inclua o calendario-postagens.json (ou o .csv) junto com os vídeos.');
      const jaNoArmazem = Object.fromEntries((painel?.linhas || []).filter((l) => l.video_url && !l.teste).map((l) => [l.arquivo, { url: l.video_url, bytes: l.video_bytes }]));
      const mp4 = Object.fromEntries(arquivos.filter((f) => /\.mp4$/i.test(f.name)).map((f) => [f.name, f]));
      const videos = {}; const faltam = [];
      const { upload } = await import('/vercelBlobClient.js');
      for (const l of cal.linhas) {
        const nome = String(l.arquivo || '').trim(); const f = mp4[nome];
        if (!f) { if (jaNoArmazem[nome]) videos[nome] = jaNoArmazem[nome]; else faltam.push(nome); continue; }
        if (jaNoArmazem[nome] && Number(jaNoArmazem[nome].bytes) === f.size) { videos[nome] = jaNoArmazem[nome]; continue; }
        const linha = document.createElement('div'); linha.innerHTML = `<span class="detalhe">${esc(nome)}</span><progress max="100" value="0"></progress>`; caixa.appendChild(linha);
        const barra = linha.querySelector('progress');
        const r = await upload(`agendados/${nome}`, f, { access: 'public', handleUploadUrl: '/api/agendados/blob', multipart: f.size > 8 * 1048576, contentType: 'video/mp4', onUploadProgress: (p) => { barra.value = Math.round(p.percentage || 0); } });
        barra.value = 100; videos[nome] = { url: r.url, bytes: f.size };
      }
      const res = await api('/api/agendados/importar', { method: 'POST', body: { calendario: cal.linhas, videos } });
      const s = res.simulacao;
      aviso(`Fila montada a partir de ${cal.fonte}: ${s.total} posts (${s.por_rede.instagram} Instagram, ${s.por_rede.linkedin} LinkedIn), de ${s.primeira} a ${s.ultima}.${faltam.length ? `\nSem vídeo ainda: ${faltam.join(', ')}` : ''}`);
      await carregar();
    } catch (e) { falha(e); }
    finally { btn.disabled = false; }
  }

  async function acao(fn, rotulo) { aviso(`${rotulo}…`); try { const r = await fn(); await carregar(); return r; } catch (e) { falha(e); return null; } }

  $('#b-enviar').addEventListener('click', enviar);
  $('#b-ativar').addEventListener('click', async () => {
    const ligar = !painel?.chave?.ativo;
    if (ligar && !confirm('Ligar a publicação automática? A partir de agora os posts saem sozinhos nos horários da fila.')) return;
    const r = await acao(() => api('/api/agendados/ativar', { method: 'POST', body: { ativo: ligar } }), ligar ? 'Ligando' : 'Pausando');
    if (r) aviso(r.ativo ? 'Publicação ligada.' : 'Publicação pausada.');
  });
  $('#b-empurrar').addEventListener('click', async () => {
    const d = prompt('Empurrar todos os posts que ainda não saíram em quantos dias? (a ordem continua a mesma)', '1');
    if (!d) return;
    const r = await acao(() => api('/api/agendados/empurrar', { method: 'POST', body: { dias: Number(d) } }), 'Reprogramando');
    if (r) aviso(`Reprogramado: agora vai de ${r.primeira} a ${r.ultima}.`);
  });
  $('#b-sim').addEventListener('click', async () => {
    const r = await acao(() => api('/api/agendados/simulacao'), 'Montando a simulação');
    if (!r) return;
    const linhas = r.linhas.map((l) => `${l.quando} · ${REDE[l.rede]} · ${l.arquivo}${l.video ? '' : ' (SEM VÍDEO)'} · ${l.legenda}`);
    aviso(`Simulação (nada foi publicado): ${r.total} posts, de ${r.primeira} a ${r.ultima}. Datas repetidas: ${r.duplicadas.length ? r.duplicadas.join(', ') : 'nenhuma'}.\n\n${linhas.join('\n')}`);
  });
  const teste = (rede) => async () => {
    if (!confirm(rede === 'instagram' ? 'Publicar o post 01 como Trial Reel (só não seguidores veem)?' : 'Publicar o post 01 no LinkedIn só para as suas conexões?')) return;
    const r = await acao(() => api(`/api/agendados/teste/${rede}`, { method: 'POST' }), 'Publicando o teste (pode levar até 3 min)');
    if (r) aviso(r.resultado === 'publicado' ? `Teste publicado${r.permalink ? `: ${r.permalink}` : ''}.` : r.resultado === 'aguardando' ? `Ainda processando (${r.motivo}). Toque de novo em alguns minutos para concluir.` : `O teste falhou: ${r.motivo}`, r.resultado === 'erro');
  };
  $('#b-teste-ig').addEventListener('click', teste('instagram'));
  $('#b-teste-li').addEventListener('click', teste('linkedin'));
  $('#b-apagar-li').addEventListener('click', async () => {
    if (!confirm('Apagar o post de teste do LinkedIn?')) return;
    const r = await acao(() => api('/api/agendados/teste/linkedin/apagar', { method: 'POST' }), 'Apagando');
    if (r) aviso('Teste apagado do LinkedIn.');
  });
  $('#fila').addEventListener('click', async (ev) => {
    const id = ev.target?.getAttribute?.('data-repetir'); if (!id) return;
    if (!confirm('Confirmou que este post NÃO saiu na rede? Ele volta para a fila e sai na próxima rodada.')) return;
    await acao(() => api(`/api/agendados/repetir/${encodeURIComponent(id)}`, { method: 'POST' }), 'Voltando para a fila');
  });

  carregar();
  setInterval(() => { if (!document.hidden) carregar(); }, 60000);
})();
