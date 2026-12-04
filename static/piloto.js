// Perfil → Piloto automático: o app produz os carrosséis sozinho e o Pedro só aprova.
// Mostra o dia (prontos, aprovados, agenda), liga/desliga e ajusta meta e horários. A produção e a publicação no horário
// rodam no servidor (agendador a cada 10 min); nada é publicado sem aprovação.
(function () {
  const st = { dados: null, carregando: false, jaCarregou: false, salvando: false, rodando: false, erro: null };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hora = (iso) => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

  async function carregar(ctx, forcar) {
    if (st.carregando || (st.jaCarregou && !forcar)) return;
    st.carregando = true;
    try { st.dados = await ctx.api('/api/top/piloto'); st.erro = null; } catch (e) { st.erro = e.message || 'Não consegui ler o piloto.'; }
    st.carregando = false; st.jaCarregou = true; ctx.render();
  }
  async function salvar(ctx, patch) {
    st.salvando = true; st.erro = null; ctx.render();
    try { st.dados = await ctx.api('/api/top/piloto', { method: 'PUT', body: patch }); ctx.toast('Piloto salvo.'); } catch (e) { st.erro = e.message || 'Não consegui salvar.'; }
    st.salvando = false; ctx.render();
  }

  function secao() {
    const d = st.dados; if (!d) return st.erro ? `<div class="es-card"><div class="es-label">Piloto automático</div><div class="es-warn">${esc(st.erro)}</div></div>` : '';
    const c = d.config; const h = d.hoje;
    const g = d.ia_paga; const brl = (x) => `US$ ${Number(x || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const gasto = g ? `<div class="es-text" style="margin-top:8px"><b>IA paga (OpenAI) este mês:</b> ${brl(g.usd)} de ${brl(g.teto_usd)}. Hoje: ${brl(g.hoje_usd)} (limite do dia ${brl(g.teto_dia_usd)}).${g.cache_pct != null ? ` ${g.cache_pct}% do texto enviado saiu do cache (10% do preço).` : ''}${g.pode_gastar ? '' : ' <b>Limite atingido: até virar o dia ou o mês, a produção segue com as IAs gratuitas.</b>'}</div>` : '';
    return `<div class="es-card" id="pl-secao"><div class="es-label">Piloto automático</div>
      <div class="es-text">O app escolhe as pautas, escreve, confere os números e desenha. Você recebe um aviso às ${esc(c.janelas_aprovacao.join(' e '))}, aprova, e cada aprovado entra no próximo horário da grade. <b>Nada vai ao Instagram sem a sua aprovação.</b></div>${gasto}
      <div class="es-days" style="grid-template-columns:1fr 1fr;margin-top:8px">
        <button data-action="pl-ativo" data-v="true" aria-pressed="${c.ativo}" ${st.salvando ? 'disabled' : ''}>Ligado</button>
        <button data-action="pl-ativo" data-v="false" aria-pressed="${!c.ativo}" ${st.salvando ? 'disabled' : ''}>Desligado</button></div>
      <div class="pl-hoje"><div><b>${h.prontos}</b><span>para aprovar</span></div><div><b>${h.em_producao}</b><span>em produção</span></div><div><b>${h.aprovados}</b><span>aprovados hoje</span></div><div><b>${d.agenda.length}</b><span>agendados</span></div></div>
      <div class="es-text rc-mudo">Hoje: ${h.criados} pauta(s) testada(s), ${h.descartados_regua} barrada(s) pela régua. ${d.proximo_horario ? `Próximo horário livre: ${esc(hora(d.proximo_horario))}.` : ''}</div>
      <div class="es-label">Peças por dia (total ${esc(c.meta_dia)})</div>
      <div class="es-days" style="grid-template-columns:1fr 1fr;gap:8px">
        <label class="es-text" for="pl-mix-repost">Reposts com headline<input id="pl-mix-repost" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).repost ?? 0)}"></label>
        <label class="es-text" for="pl-mix-frase">Frases<input id="pl-mix-frase" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).frase ?? 0)}"></label>
        <label class="es-text" for="pl-mix-noticia">Notícias<input id="pl-mix-noticia" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).noticia ?? 0)}"></label>
        <label class="es-text" for="pl-mix-historia">Por trás da marca<input id="pl-mix-historia" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).historia ?? 0)}"></label>
        <label class="es-text" for="pl-mix-marca">Marcas (notícia)<input id="pl-mix-marca" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).marca ?? 0)}"></label>
        <label class="es-text" for="pl-mix-revelacao">Quem é ele?<input id="pl-mix-revelacao" class="es-input" type="number" min="0" max="40" value="${esc((c.mix || {}).revelacao ?? 0)}"></label></div>
      <label class="es-label" for="pl-horarios">Horários de publicação</label><input id="pl-horarios" class="es-input" value="${esc(c.horarios.join(', '))}">
      <label class="es-label" for="pl-janelas">Avisos para aprovar</label><input id="pl-janelas" class="es-input" value="${esc(c.janelas_aprovacao.join(', '))}">
      <button class="es-btn ghost" style="margin-top:10px" data-action="pl-salvar" ${st.salvando ? 'disabled' : ''}>Salvar piloto</button>
      <button class="es-btn" style="margin-top:8px" data-action="pl-rodar" ${st.rodando ? 'disabled' : ''}>${st.rodando ? 'Trabalhando…' : 'Produzir agora'}</button>
      ${d.ultima_rodada ? `<div class="es-text rc-mudo">Última rodada: ${esc(hora(d.ultima_rodada.em))}${resumoRodada(d.ultima_rodada) ? ` · ${esc(resumoRodada(d.ultima_rodada))}` : ''}${(d.ultima_rodada.avisos || []).length ? ` · ${esc(d.ultima_rodada.avisos[0])}` : ''}</div>` : ''}
      ${st.erro ? `<div class="es-warn" role="status">${esc(st.erro)}</div>` : ''}</div>`;
  }

  const lista = (v) => String(v || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  // O que a rodada fez com os reposts (01/12): varredura das páginas e posts montados para aprovar.
  function resumoRodada(r) {
    const p = [];
    if (r?.varredura) p.push(`varreu ${r.varredura.contas ?? 0} páginas (${r.varredura.novos ?? 0} virais novos)`);
    if (r?.marcas?.criada) p.push(`Por trás da marca: ${r.marcas.criada} pronta`); else if (r?.marcas?.falhou) p.push(`Por trás da marca: ${r.marcas.falhou} não rendeu (${String(r.marcas.motivo || '').slice(0, 80)})`);
    if (r?.reposts) p.push(r.reposts.criados ? `${r.reposts.criados} repost(s) montado(s)` : `nenhum repost (${r.reposts.candidatos || 0} candidato(s))`);
    if (r?.limpeza_fila) p.push(`fila antiga: ${r.limpeza_fila.total} posts arquivados${r.limpeza_fila.concluido ? '' : ' (continua na próxima rodada)'}`);
    // Motor de curiosidade (02/12): lote do dia, quantas prontas e a etapa em que está.
    if (r?.curiosidade) p.push(r.curiosidade.prontas != null ? `Reels de curiosidade: ${r.curiosidade.prontas}/${r.curiosidade.de} prontos${r.curiosidade.falharam ? `, ${r.curiosidade.falharam} sem candidato` : ''}${r.curiosidade.etapa ? ` (agora: ${r.curiosidade.etapa})` : ''}` : `lote do dia montado: ${r.curiosidade.vagas} Reels, ${r.curiosidade.candidatos} virais para escolher`);
    return p.join(', ');
  }
  async function acao(a, el, ctx) {
    if (a === 'pl-ativo') { await salvar(ctx, { ativo: el.dataset.v === 'true' }); return true; }
    if (a === 'pl-salvar') {
      const n = (id) => Number(document.getElementById(id)?.value) || 0;
      await salvar(ctx, { mix: { ...((st.dados?.config || {}).mix || {}), repost: n('pl-mix-repost'), frase: n('pl-mix-frase'), noticia: n('pl-mix-noticia'), marca: n('pl-mix-marca'), historia: n('pl-mix-historia'), revelacao: n('pl-mix-revelacao') }, horarios: lista(document.getElementById('pl-horarios')?.value), janelas_aprovacao: lista(document.getElementById('pl-janelas')?.value) });
      return true;
    }
    if (a === 'pl-rodar') {
      st.rodando = true; ctx.render();
      try { const r = await ctx.api('/api/top/piloto/rodada', { method: 'POST', body: {} }); const rp = resumoRodada(r); ctx.toast(r.criado ? `Novo carrossel em produção: ${r.criado.titulo}` : rp ? `Rodada feita: ${rp}.` : r.avancados?.length ? 'Produção avançou.' : (r.avisos?.[0] || r.motivo || 'Nada a fazer agora.')); } catch (e) { st.erro = e.message; }
      st.rodando = false; await carregar(ctx, true); return true;
    }
    return false;
  }
  window.Piloto = { secao, acao, carregar, _st: st };
})();
