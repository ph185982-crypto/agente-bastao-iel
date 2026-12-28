// Vídeo recusado no media_publish (-1/2207085): a mensagem diz o que conferir, em vez de "Fatal".
const test = require('node:test');
const assert = require('node:assert');
const { interpretarErro } = require('./meta');

test('2207085 manda conferir a Página ligada ao Instagram; erro sem tradução continua "outro"', () => {
  const e = (error_subcode) => interpretarErro({ response: { status: 400, data: { error: { code: -1, error_subcode, message: 'Fatal' } } } });
  assert.strictEqual(e(2207085).tipo, 'pagina');
  assert.match(e(2207085).amigavel, /Página do Facebook está publicada e ligada/);
  assert.strictEqual(e(999).tipo, 'outro');
});
