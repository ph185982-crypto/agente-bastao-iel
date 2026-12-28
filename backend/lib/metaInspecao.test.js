const test = require('node:test');
const assert = require('node:assert');
const { inspecionarToken } = require('./metaInspecao');
const IG = '17841474524337634'; const PAG = '716013528269008'; const TOKEN = 'EAA-token-secreto'; const SEGREDO = 'segredo-do-app';

function metaFalsa(troca = {}) {
  const chamadas = [];
  const resp = {
    debug_token: { data: { is_valid: true, type: 'PAGE', app_id: '111', application: 'Estúdio', user_id: '999', profile_id: PAG, issued_at: 1790000000, expires_at: 0, scopes: ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'], granular_scopes: [{ scope: 'instagram_content_publish', target_ids: [IG] }] } },
    me: { id: PAG, name: 'Pedro Martins Destrava' },
    [`${PAG}|id,name,instagram_business_account{id,username}`]: { id: PAG, name: 'Pedro Martins Destrava', instagram_business_account: { id: IG, username: 'pedro_destrava' } },
    [`${PAG}|business{id,name}`]: { business: { id: '5', name: 'Avanteza' } },
    [`${PAG}/roles`]: { data: [{ id: '999', name: 'Fulano', tasks: ['CREATE_CONTENT'] }] },
    999: { id: '999', name: 'Fulano' }, [IG]: { id: IG, username: 'pedro_destrava' }, ...troca,
  };
  return {
    chamadas, config: () => ({ token: TOKEN, appId: '111', appSecret: SEGREDO, igId: IG, pageId: PAG }),
    graph: async (metodo, caminho, params, op) => {
      chamadas.push({ metodo, caminho, params, op });
      const r = resp[`${caminho}|${params.fields}`] ?? resp[caminho] ?? {};
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

test('inspeção: tudo certo, só GET, nunca pede nem devolve o token', async () => {
  const meta = metaFalsa(); const r = await inspecionarToken({ meta });
  assert.equal(r.pagina.bate_com_o_esperado, true); assert.equal(r.pagina.portfolio.valor.name, 'Avanteza');
  assert.equal(r.token.app.e_o_app_do_estudio, true); assert.deepEqual(r.token.faltam, []);
  assert.deepEqual(r.usuario.papel_na_pagina, { tarefas: ['CREATE_CONTENT'] }); assert.equal(r.instagram.username, 'pedro_destrava');
  assert.ok(meta.chamadas.every((c) => c.metodo === 'GET')); assert.ok(meta.chamadas.every((c) => !/access_token/.test(c.params.fields || '')));
  assert.ok(!JSON.stringify(r).includes(TOKEN) && !JSON.stringify(r).includes(SEGREDO));
});

test('inspeção: sem META_APP_ID/SECRET, o próprio token responde app e usuário', async () => {
  const meta = metaFalsa({ app: { id: '111', name: 'Estúdio' }, [`${PAG}/assigned_users`]: { data: [{ id: '999', name: 'Fulano', tasks: ['MANAGE'] }] } });
  meta.config = () => ({ token: TOKEN, appId: '', appSecret: '', igId: IG, pageId: PAG });
  const r = await inspecionarToken({ meta });
  assert.equal(r.token.usuario_id, '999'); assert.deepEqual(r.app, { id: '111', nome: 'Estúdio' }); assert.equal(r.token.app.e_o_app_do_estudio, 'META_APP_ID não cadastrado');
  assert.deepEqual(r.pagina.usuarios_do_portfolio, [{ id: '999', nome: 'Fulano', tarefas: ['MANAGE'] }]);
  assert.ok(meta.chamadas.every((c) => c.metodo === 'GET')); assert.ok(!JSON.stringify(r).includes(TOKEN));
});

test('inspeção: Página sem Instagram, permissão faltando e erro da Meta aparecem; segredo no erro é apagado', async () => {
  const falha = Object.assign(new Error('x'), { meta: { code: 10, subcode: null, mensagem_original: `sem permissão ${TOKEN} ${SEGREDO}` } });
  const meta = metaFalsa({ [`${PAG}|id,name,instagram_business_account{id,username}`]: { id: PAG, name: 'P' }, [`${PAG}/roles`]: falha, debug_token: { data: { is_valid: true, app_id: '222', user_id: '999', scopes: ['instagram_basic'] } } });
  const r = await inspecionarToken({ meta });
  assert.equal(r.pagina.bate_com_o_esperado, false); assert.equal(r.pagina.instagram_business_account, null);
  assert.equal(r.token.app.e_o_app_do_estudio, false); assert.deepEqual(r.token.faltam, ['instagram_content_publish', 'pages_read_engagement']);
  assert.equal(r.usuario.papel_na_pagina.nao_deu_para_ler.code, 10);
  assert.ok(!JSON.stringify(r).includes(TOKEN) && !JSON.stringify(r).includes(SEGREDO));
});
