# Kit Avanteza — guia curto do visual (versão 3, plana)

Vale para toda a plataforma (Central, Comercial/Vendedor IA, Conteúdo…). Fonte única: `tokens.css` (nomes `--avz-*`
estáveis). Cada app guarda uma **cópia idêntica** (`src/styles/avanteza-tokens.css`) e um teste confere que é igual.

## Como usar num app

1. Copie `tokens.css` para `src/styles/avanteza-tokens.css` sem editar. Mudou o kit? Copie de novo nos dois apps.
2. Tema no `<html>`: `data-theme="light|dark"` (apps com Tailwind põem também a classe `dark`), aplicado antes da
   pintura por um script no `<head>` (chave `avanteza-tema`; sem escolha, segue o sistema). O botão de tema fica no
   app, **não** na tela de login.
3. Fonte: **Manrope** via `next/font` com `variable: "--font-manrope"`; use `var(--avz-font)`.
   Escala: 12 / 14 / 16 / 20 / 28 (`--avz-fs-*`). Corpo 14, etiqueta 12, **nunca abaixo de 12**.
4. Fundo **liso**: `html { background: var(--avz-bg) }` (creme no claro, marinho no escuro). Sem orbes, sem degradê.
5. Superfícies **sólidas**: cartões `background: var(--avz-glass)` (branco no claro, marinho 2 no escuro) com
   borda `var(--avz-glass-border)`. Sem `backdrop-filter`, sem sombra (os tokens de sombra são `none`).
6. Forma: campos `--avz-radius-md` (8), cartões e diálogos `--avz-radius` (14), botões, etiquetas e itens do menu
   `--avz-radius-pill`. Alvo mínimo `--avz-tap`: 44 px no celular, 40 px no computador.

## Regras de cor

- Texto `--avz-text`, secundário `--avz-muted`. **Títulos em uma cor só** (`--avz-heading` = cor do texto).
  Todos ≥ 4,5:1 sobre o fundo e sobre o cartão, nos dois temas (cada app tem um teste que calcula isso).
- Laranja `--avz-orange` só em **dois lugares**: a ação principal da tela e o item ativo do menu, sempre com texto
  marinho. Etiquetas, rótulos, abas, títulos e links **não** são laranja. `--avz-accent-text` só no contorno de foco.
- Vermelho, amarelo e verde (`--avz-danger`, `--avz-warn`, `--avz-ok`) só para **estado** (atrasada, atenção, ok).
- Exceção: séries de gráfico podem usar a paleta da marca.
