// Estúdio sob /estudio: reescrita para a origem do Estúdio (padrão agente-bastao-iel.vercel.app ou ESTUDIO_URL).
import { test } from "node:test";
import assert from "node:assert/strict";
import { origemEstudio, reescritasEstudio } from "../src/lib/estudio/zona";

test("zona do Estúdio: origem padrão e por variável, sem barra no fim", () => {
  assert.equal(origemEstudio({}), "https://agente-bastao-iel.vercel.app");
  assert.equal(origemEstudio({ ESTUDIO_URL: " https://outro.vercel.app/ " }), "https://outro.vercel.app");
});

test("zona do Estúdio: reescreve /estudio e /estudio/* mantendo o prefixo (a cópia do Estúdio já vive em /estudio)", () => {
  assert.deepEqual(reescritasEstudio("https://e.app"), [
    { source: "/estudio", destination: "https://e.app/estudio" },
    { source: "/estudio/:path*", destination: "https://e.app/estudio/:path*" },
  ]);
});
