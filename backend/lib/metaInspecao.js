// Confere, SÓ LENDO, de quem é o token da Meta e a que ele tem acesso: app, usuário, permissões, a Página e o Instagram
// ligado a ela, e o portfólio (Business). Nasceu do erro -1/2207085 no media_publish (28/12/2026).
// Só faz GET. O token nunca entra na resposta nem no log, e o campo access_token da Página nunca é pedido.
const PAGINA_PEDRO = '716013528269008';
const PERMISSOES = ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'];
const dia = (s) => (s ? new Date(s * 1000).toISOString() : null);

async function inspecionarToken({ meta = require('./meta'), igEsperado = require('./account').ACCOUNT.meta_ig_id } = {}) {
  const c = meta.config();
  const limpa = (t) => [c.token, c.appSecret].filter(Boolean).reduce((x, s) => x.split(s).join('***'), String(t || '')).slice(0, 300);
  const ler = async (caminho, params, op) => {
    try { return { ok: true, d: await meta.graph('GET', caminho, params, op) }; }
    catch (e) { const m = e.meta || {}; return { ok: false, erro: { code: m.code ?? null, subcode: m.subcode ?? null, mensagem: limpa(m.mensagem_original || e.message) } }; }
  };
  const campo = async (caminho, fields) => { const r = await ler(caminho, { fields }); return r.ok ? { ok: true, valor: r.d?.[fields.split('{')[0]] ?? null } : r; };

  const out = { esperado: { instagram_id: igEsperado, pagina_id: c.pageId || PAGINA_PEDRO }, somente_leitura: true };

  // 1) token: app, usuário, permissões e alvos. Com a credencial do app no servidor, usa ela; sem, o próprio token se consulta.
  let t = null;
  {
    const cred = c.appId && c.appSecret ? `${c.appId}|${c.appSecret}` : c.token;
    const r = await ler('debug_token', { input_token: c.token, access_token: cred }, { semProof: true });
    t = r.ok ? r.d?.data || {} : null;
    out.token = r.ok ? {
      valido: !!t.is_valid, tipo: t.type || null, app: { id: t.app_id || null, nome: t.application || null, e_o_app_do_estudio: c.appId ? String(t.app_id) === String(c.appId) : 'META_APP_ID não cadastrado' },
      usuario_id: t.user_id || null, pagina_do_token: t.profile_id || null, emitido_em: dia(t.issued_at), expira_em: t.expires_at ? dia(t.expires_at) : 'sem expiração', acesso_a_dados_ate: dia(t.data_access_expires_at),
      permissoes: t.scopes || [], faltam: PERMISSOES.filter((p) => !(t.scopes || []).includes(p)),
      alvos: (t.granular_scopes || []).map((g) => ({ permissao: g.scope, ids: g.target_ids || 'todos' })), ...(t.error ? { erro: limpa(t.error.message) } : {}),
    } : { valido: null, erro: r.erro };
  }
  const app = await ler('app', { fields: 'id,name' });
  out.app = app.ok ? { id: app.d.id, nome: app.d.name } : app;

  // 2) a Página e o Instagram ligado a ela, com o token do Estúdio
  const eu = await ler('me', { fields: 'id,name' });
  out.token_responde_como = eu.ok ? { id: eu.d.id, nome: eu.d.name } : eu;
  const pagina = String(out.esperado.pagina_id);
  const p = await ler(pagina, { fields: 'id,name,instagram_business_account{id,username}' });
  const ig = p.ok ? p.d.instagram_business_account || null : null;
  out.pagina = p.ok ? { ok: true, id: p.d.id, nome: p.d.name, instagram_business_account: ig, bate_com_o_esperado: String(ig?.id || '') === String(igEsperado) } : p;
  const [publicada, portfolio, conectado, papeis] = await Promise.all([
    campo(pagina, 'is_published'), campo(pagina, 'business{id,name}'), campo(pagina, 'connected_instagram_account{id,username}'), ler(`${pagina}/roles`, { fields: 'id,name,tasks' }),
  ]);
  Object.assign(out.pagina, { publicada, portfolio, instagram_conectado: conectado });

  // quem tem acesso à Página pelo portfólio (pessoas e usuários do sistema)
  if (portfolio.ok && portfolio.valor?.id) {
    const q = await ler(`${pagina}/assigned_users`, { business: String(portfolio.valor.id), fields: 'id,name,tasks', limit: 50 });
    out.pagina.usuarios_do_portfolio = q.ok ? (q.d?.data || []).map((x) => ({ id: x.id, nome: x.name, tarefas: x.tasks || [] })) : q;
  }

  // 3) o usuário do token na Página
  const lista = papeis.ok ? papeis.d?.data || [] : null;
  const dono = lista && t?.user_id ? lista.find((x) => String(x.id) === String(t.user_id)) : null;
  const nome = t?.user_id ? await ler(String(t.user_id), { fields: 'id,name' }) : null;
  out.usuario = {
    id: t?.user_id || null, nome: nome?.ok ? nome.d.name : dono?.name || null, ...(nome && !nome.ok ? { nome_erro: nome.erro } : {}),
    papel_na_pagina: papeis.ok ? (dono ? { tarefas: dono.tasks || [] } : 'não aparece na lista de papéis da Página') : { nao_deu_para_ler: papeis.erro },
    pessoas_na_pagina: lista ? lista.length : null,
  };

  // 4) o Instagram direto
  const [conta, dono_ig] = await Promise.all([ler(igEsperado, { fields: 'id,username' }), campo(igEsperado, 'owner_business{id,name}')]);
  out.instagram = { ...(conta.ok ? { ok: true, id: conta.d.id, username: conta.d.username } : conta), portfolio: dono_ig, e_o_configurado: String(c.igId) === String(igEsperado) };
  return out;
}

module.exports = { inspecionarToken, PAGINA_PEDRO };
