// Aula FICTÍCIA para os testes do Método (nenhum conteúdo real das aulas entra no git).
import type { AulaArquivo } from "../src/lib/metodo/formato";

export const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
export const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
export const GABARITO = "GABARITO-FICTICIO-resposta-certa-42";
export const RESTRITA = "NOTA-RESTRITA-FICTICIA";

export function aulaFicticia(o: Partial<AulaArquivo> = {}): AulaArquivo {
  return {
    versao: 1, numero: 90, slug: "aula-ficticia", titulo: "Aula fictícia de teste", plataforma: "Loja Teste", objetivo: "Testar a importação.",
    conferido_em: "2026-12-01",
    css: "section { font-family: 'Manrope', sans-serif; width: 1920px; height: 1080px; } .x { background: url({{img:foto}}); }",
    secoes: [{ titulo: "Começo", primeiro_slide: "capa" }, { titulo: "Meio", primeiro_slide: "s2" }],
    slides: [
      { id: "capa", titulo: "Capa", html: "<section><h1>Aula fictícia</h1><p>Veja em https://exemplo.test (só texto)</p></section>", notas: "Fale devagar.", notas_restritas: false },
      { id: "s2", titulo: "Imagem", html: '<section><img src="{{img:foto}}" alt="tela"><img src="{{img:icone}}" alt=""></section>', notas: RESTRITA, notas_restritas: true },
    ],
    imagens: { foto: { tipo: "image/jpeg", largura: 1, altura: 1, base64: JPEG }, icone: { tipo: "image/png", largura: 1, altura: 1, base64: PNG } },
    cartoes_introducao: "Use os cartões **toda semana**.",
    cartoes: [{ titulo: "Tarefa A", corpo_md: "1. Abrir a tela\n2. Conferir\n- [ ] Marcar o item" }],
    prova: { tempo_min: 30, instrucao: "Responda.", caso: "Caso fictício.", tarefas: ["T1", "T2", "T3", "T4", "T5"], pontos_por_tarefa: 2, minimo: 8, regra: "Sem consultar." },
    gabarito_md: GABARITO,
    ...o,
  };
}

