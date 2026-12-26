// Mapeador de erros (etapa 1.5): nenhuma mensagem técnica crua na tela.
import test from "node:test";
import assert from "node:assert/strict";
import { erroAmigavel, mensagemAmigavel, registrarErro } from "../src/lib/erros/amigavel";

test("os exemplos do Pedro viram português simples com o que fazer", () => {
  assert.equal(erroAmigavel("Coleta: Resource deprecated - client no longer allowed to consume this resource").codigo, "ml_recurso_descontinuado");
  assert.equal(erroAmigavel(new Error("IA desligada ou sem ANTHROPIC_API_KEY: relatório só com números.")).codigo, "ia_desligada");
  assert.equal(erroAmigavel("ClickSign: Conta bloqueada por falta de pagamento").codigo, "clicksign_bloqueada");
  for (const t of ["Resource deprecated - client no longer allowed", "sem ANTHROPIC_API_KEY", "ClickSign: Conta bloqueada"]) {
    const m = mensagemAmigavel(t);
    assert.doesNotMatch(m, /deprecated|ANTHROPIC|ClickSign:/, m);
    assert.match(m, /\. /, "diz o que fazer");
  }
});

test("rede, sessão, permissão, 404 e 500", () => {
  assert.equal(erroAmigavel(new TypeError("Failed to fetch")).codigo, "sem_conexao");
  assert.equal(erroAmigavel("Erro 401").codigo, "sessao_expirada");
  assert.equal(erroAmigavel("Erro 403").codigo, "sem_permissao");
  assert.equal(erroAmigavel("Erro 404").codigo, "nao_encontrado");
  assert.equal(erroAmigavel("Internal Server Error").codigo, "erro_servidor");
  assert.equal(erroAmigavel("Erro 429").codigo, "muitas_tentativas");
});

test("mensagem já em português e sem termo técnico passa; o resto vira a padrão", () => {
  assert.equal(mensagemAmigavel("O arquivo enviado não é um PDF"), "O arquivo enviado não é um PDF.");
  assert.equal(erroAmigavel("TypeError: Cannot read properties of undefined (reading 'id')").codigo, "desconhecido");
  assert.equal(erroAmigavel(undefined).codigo, "desconhecido");
});

test("registrarErro manda o detalhe ao log e devolve a mensagem amigável", () => {
  const orig = console.error; const linhas: unknown[][] = []; console.error = (...a: unknown[]) => { linhas.push(a); };
  try { assert.match(registrarErro("teste", new Error("ClickSign: Conta bloqueada")), /^A conta da ClickSign está bloqueada\./); }
  finally { console.error = orig; }
  assert.match(String(linhas[0][0]), /\[teste\] clicksign_bloqueada/);
});
