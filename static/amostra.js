// Aba "Amostra" (motor de curiosidade, Fase 1, 02/12/2026): gera 15 peças para o Pedro avaliar ANTES de o motor entrar
// na produção. Nada aqui agenda ou publica. O servidor faz uma etapa por chamada; esta tela chama em sequência e mostra o
// progresso, as peças (vídeo, headline, as outras 9 aberturas, legenda, fonte do fato, origem da mídia, licença/crédito)
// e o relatório (pautas no radar, quedas por filtro, fiscais antes e depois da reescrita, custo de IA por peça).
// Ações com prefixo am-.
(function () {
  'use strict';
  const ST = { lote: null, carregou: false, rodando: false, erro: null, aberta: null };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const link = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : '#');
  const LINHA = { A: 'Linha A · recriado', B: 'Linha B · reciclado com edição', conta: 'Conta do dono' };

  async function carregar(ctx, forcar = false) {
    if (ST.carregou && !forcar) return;
    try { ST.lote = (await ctx.api('/api/curiosidade/amostra')).lote; ST.erro = null; } catch (e) { ST.erro = e.message; }
    ST.carregou = true; ctx.render();
  }
  // Roda as etapas em sequência enquanto a aba estiver aberta (cada chamada leva de segundos a ~4 min no servidor).
  async function rodar(ctx) {
    if (ST.rodando) return; ST.rodando = true; ctx.render();
    try {
      for (let i = 0; i < 400 && ST.lote?.estado === 'gerando'; i++) {
        if (ST.lote.pausa_ate && Date.parse(ST.lote.pausa_ate) > Date.now()) { await new Promise((r) => setTimeout(r, 30000)); }
        const r = await ctx.api('/api/curiosidade/amostra/passo', { method: 'POST', body: { id: ST.lote.id } });
        ST.lote = r.lote; ctx.render();
        if (r.lote?.ocupado) await new Promise((x) => setTimeout(x, 8000));
      }
    } catch (e) { ST.erro = e.message; }
    ST.rodando = false; ctx.render();
  }

  function cartaoPeca(p) {
    const aberta = ST.aberta === p.n;
    const midia = p.video_url ? `<video controls playsinline preload="none" poster="${esc(link(p.poster_url))}" src="${esc(link(p.video_url))}" style="width:100%;max-width:300px;border-radius:12px;background:#000"></video>`
      : (p.telas || []).length ? `<div style="display:flex;gap:6px;overflow-x:auto">${p.telas.map((u) => `<img src="${esc(link(u))}" alt="" loading="lazy" style="width:150px;border-radius:8px">`).join('')}</div>` : '';
    const om = p.origem_midia || {};
    const origem = om.tipo === 'reel_de_terceiro' ? `Reel de ${esc(om.pagina || '?')} · <a href="${esc(link(om.permalink))}" target="_blank" rel="noopener noreferrer">post original ↗</a>${om.marca_dagua?.tem ? ` · marca d'água da própria página (mantida)` : ''} · crédito na legenda`
      : om.tipo === 'acervo_livre' ? (om.imagens || []).map((i) => `${esc(i.banco)}: <a href="${esc(link(i.origem))}" target="_blank" rel="noopener noreferrer">${esc(i.titulo || 'imagem')}</a> · ${esc(i.autor || 'autor não informado')} · ${esc(i.licenca || '')}`).join('<br>') : 'Arte própria (calculada em código)';
    const em = p.edicao_material;
    return `<article class="es-card" style="margin-top:10px">
      <div class="es-label">${esc(p.n)}. ${esc(LINHA[p.linha] || p.linha)}${p.nicho_rotulo ? ` · ${esc(p.nicho_rotulo)}` : ''}${p.duracao_s ? ` · ${esc(p.duracao_s)} s` : ''}</div>
      <h3 style="margin:6px 0 8px">${esc(p.headline)}</h3>
      ${midia}
      <div class="es-text" style="margin-top:8px"><b>Fonte do fato:</b> ${p.fonte?.url ? `<a href="${esc(link(p.fonte.url))}" target="_blank" rel="noopener noreferrer">${esc(p.fonte.veiculo)}: ${esc(p.fonte.titulo)} ↗</a>` : esc(p.fonte?.titulo || '—')}${p.fonte?.trecho ? `<br><small>“${esc(p.fonte.trecho)}”</small>` : ''}</div>
      <div class="es-text"><b>Origem da mídia:</b> ${origem}</div>
      <button class="es-btn ghost" style="margin-top:8px" data-action="am-abrir" data-n="${esc(p.n)}" aria-expanded="${aberta}">${aberta ? 'Fechar ficha' : 'Ver ficha completa'}</button>
      ${aberta ? `<div class="es-text" style="margin-top:8px"><b>Molde da abertura:</b> ${esc(p.molde || '')}${p.nota_juri != null ? ` · nota do júri ${esc(p.nota_juri)}` : ''}</div>
        <div class="es-text"><b>As outras aberturas:</b><ol style="margin:4px 0 0 18px">${(p.outras_aberturas || []).map((o) => `<li>${esc(o.texto)} <small>(${esc(o.molde || '')}${o.nota != null ? ` · ${esc(o.nota)}` : ''}${o.barrada ? ` · barrada: ${esc(o.barrada)}` : ''})</small></li>`).join('')}</ol></div>
        ${p.roteiro ? `<div class="es-text"><b>Roteiro:</b> ${esc(p.roteiro.fatos.join(' '))} <i>${esc(p.roteiro.virada)}</i> ${esc(p.roteiro.pergunta)}</div>` : ''}
        ${em ? `<div class="es-text"><b>Edição material:</b> abertura ${esc(em.abertura.s)} s · corte ${esc(em.corte_s.ini)}–${esc(em.corte_s.fim)} s · contexto “${esc(em.contexto)}” · fechamento “${esc(em.fechamento.texto)}” (${esc(em.fechamento.s)} s)</div>` : ''}
        <div class="es-text"><b>Legenda</b> (${esc((p.legenda || '').length)} caracteres${p.legenda_check && !p.legenda_check.ok ? ` · ${esc(p.legenda_check.problemas.join('; '))}` : ''}):<pre style="white-space:pre-wrap;font:inherit;margin:4px 0">${esc(p.legenda)}</pre></div>
        ${p.fiscal ? `<div class="es-text"><b>Fiscal:</b> aprovado na ${esc(p.fiscal.aprovado_na)}ª versão${(p.fiscal.motivos || []).length ? ` · reprovações: ${esc(p.fiscal.motivos.map((m) => m.join('; ')).join(' | '))}` : ''}</div>` : ''}
        ${p.descricao_midia ? `<div class="es-text"><b>O que a IA viu na mídia:</b> ${esc(p.descricao_midia)}</div>` : ''}` : ''}
    </article>`;
  }

  function relatorio(l) {
    const r = l.relatorio || {}; const s = r.resumo;
    const filtros = Object.entries(r.filtros || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<li>${esc(k)}: ${esc(n)}</li>`).join('');
    const f = r.fiscais || {};
    return `<div class="es-card" style="margin-top:10px"><div class="es-label">Relatório da rodada</div>
      <div class="es-text">Pautas no radar: <b>${esc(r.radar?.itens ?? 0)}</b> · mídias lidas: <b>${esc(r.radar?.lidos ?? 0)}</b> · páginas ativas: ${esc(r.radar?.paginas_ativas ?? 0)} (motivação inativas: ${esc(r.radar?.paginas_inativas_motivacao ?? 0)})</div>
      <div class="es-text">Lidas por nicho: ${esc(Object.entries(r.radar?.por_nicho || {}).map(([k, n]) => `${k} ${n}`).join(' · ') || '—')}</div>
      <div class="es-text">Caíram em cada filtro:<ul style="margin:4px 0 0 18px">${filtros || '<li>nenhuma ainda</li>'}</ul></div>
      <div class="es-text">Fonte: ${esc(r.fonte?.ok ?? 0)} pautas conferidas, ${esc(r.fonte?.sem_fonte ?? 0)} sem fonte.</div>
      <div class="es-text">Fiscais: ${esc(f.aprovados_1a ?? 0)} aprovados de primeira, ${esc(f.aprovados_reescrita ?? 0)} depois de reescrever, ${esc(f.reprovados ?? 0)} reprovados (3 versões)${s?.fiscais ? ` · taxa antes ${esc(s.fiscais.taxa_1a_tentativa)} → depois ${esc(s.fiscais.taxa_apos_reescrita)}` : ''}.</div>
      <div class="es-text">Custo de IA (rodada inteira): ${esc(r.custo?.chamadas_texto ?? 0)} chamadas de texto, ${esc(r.custo?.chamadas_visao ?? 0)} de visão, ${esc(Math.round((r.custo?.transcricao_s || 0) / 60))} min de transcrição, 0 de voz, 0 imagens por IA. Gasto pago: US$ 0 (só provedores gratuitos).${s?.custo_por_peca ? ` Por peça: ${esc(s.custo_por_peca.chamadas_texto)} texto, ${esc(s.custo_por_peca.chamadas_visao)} visão, ${esc(s.custo_por_peca.transcricao_min)} min de transcrição.` : ''}</div>
      <div class="es-text">Provedores: ${esc(Object.entries(r.custo?.provedores || {}).map(([k, n]) => `${k} ${n}`).join(' · ') || '—')}</div>
      ${s?.moldes ? `<div class="es-text">Moldes de abertura: ${esc(Object.entries(s.moldes).map(([k, n]) => `${k} ${n}`).join(' · '))} · "O que acontece quando": ${esc(s.o_que_acontece_quando)}</div>` : ''}
      ${(s?.falhas || []).length ? `<div class="es-text">Vagas que não fecharam:<ul style="margin:4px 0 0 18px">${s.falhas.map((x) => `<li>${esc(x.n)} (${esc(x.linha)} ${esc(x.nicho || '')}): ${esc(x.motivo)}</li>`).join('')}</ul></div>` : ''}
    </div>`;
  }

  function render(ctx) {
    if (!ST.carregou) { setTimeout(() => carregar(ctx), 0); return '<div class="es-card"><div class="es-label">Amostra</div><div class="es-text">Abrindo…</div></div>'; }
    const l = ST.lote;
    const prontas = (l?.vagas || []).filter((v) => v.estado === 'pronta' && v.peca);
    const topo = `<div class="es-card"><div class="es-label">Amostra do motor de curiosidade</div>
      <div class="es-text">15 peças para você avaliar antes de o motor entrar na produção: 9 recriadas (carros, nostalgia, engenharia e marcas), 5 recicladas com edição e 1 Conta do dono. <b>Nada aqui é agendado nem publicado.</b> Deixe esta aba aberta enquanto gera (de 30 min a 2 h).</div>
      ${ST.erro ? `<div class="es-warn" role="status">${esc(ST.erro)}</div>` : ''}
      ${l ? `<div class="es-text">Lote ${esc(l.id)} · ${esc(prontas.length)}/15 prontas · ${esc(l.estado === 'concluido' ? 'concluído' : ST.rodando ? `trabalhando: ${l.etapa_atual || '…'}` : 'parado')}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        ${!l || l.estado === 'concluido' ? `<button class="es-btn" data-action="am-nova" ${ST.rodando ? 'disabled' : ''}>${l ? 'Gerar outra amostra' : 'Gerar amostra (15 peças)'}</button>` : `<button class="es-btn" data-action="am-continuar" ${ST.rodando ? 'disabled' : ''}>${ST.rodando ? 'Gerando…' : 'Continuar gerando'}</button>`}
        <button class="es-btn ghost" data-action="am-atualizar">Atualizar</button></div>
      ${l ? `<details style="margin-top:8px"><summary class="es-text">Registro</summary><ul class="es-text" style="margin:4px 0 0 18px">${(l.log || []).slice(-15).reverse().map((x) => `<li>${esc(x.msg)}</li>`).join('')}</ul></details>` : ''}</div>`;
    return topo + (l ? relatorio(l) : '') + prontas.map((v) => cartaoPeca(v.peca)).join('');
  }

  async function acao(a, el, ctx) {
    if (!/^am-/.test(a)) return false;
    if (a === 'am-atualizar') { await carregar(ctx, true); return true; }
    if (a === 'am-abrir') { const n = Number(el.dataset.n); ST.aberta = ST.aberta === n ? null : n; ctx.render(); return true; }
    if (a === 'am-nova') {
      try { ST.lote = (await ctx.api('/api/curiosidade/amostra', { method: 'POST', body: { forcar: true } })).lote; ST.erro = null; } catch (e) { ST.erro = e.message; ctx.render(); return true; }
      rodar(ctx); return true;
    }
    if (a === 'am-continuar') { rodar(ctx); return true; }
    return false;
  }

  window.Amostra = { render, acao, carregar, _st: ST };
})();
