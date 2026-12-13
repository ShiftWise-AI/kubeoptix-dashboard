# Especificação Complementar de Polimento Visual (Fase 7) — ShiftWise AI (PatternFly v6)

Após a implementação estrutural das Fases 1 a 6, foram identificados desvios estéticos causados pelos *defaults* do tema *Penta* do PatternFly v6 (botões em formato pílula `999px`, alertas `info` roxos sem fundo colorido, cards com cantos excessivamente arredondados e desalinhamentos pontuais).

Aplique **rigorosamente** todas as correções visuais e de tokens CSS abaixo para alinhar 100% da interface com o protótipo corporativo aprovado (estilo Console Enterprise OpenShift).

---

## 1. Diagnóstico Visual dos Prints Atuais (O que precisa mudar)

1. **Botões Redondos ("Pill Shape") vs. Formato Retangular Corporativo (`6px`):**
   - **Problema atual:** Todos os `<Button>` (`View files`, `Select filtered`, `Run collection`, `Delete all data`, `Choose image`, `Save changes`) estão renderizando com `border-radius` máximo (cápsula redonda), que é o token `--pf-t--global--border--radius--pill` padrão do PatternFly v6. Além disso, botões desabilitados (`Clear selection`, `Run collection`) estão como blocos cinza-claros opacos (`#9ca3af`) com texto escuro de baixo contraste no Dark Mode.
   - **Correção exigida:** Todos os botões, inputs, selects e modais devem usar **formato retangular com cantos levemente arredondados (`6px`)**, e botões desabilitados no Dark Mode devem ter superfície escura discreta com texto suavizado (sem parecer um bloco cinza claro aceso).

2. **Caixas de Mensagem (`<Alert variant="info">`) Roxas e Sem Preenchimento:**
   - **Problema atual:** Os alertas *"No active collection running"* (Harvester) e *"Select the namespaces to analyze"* (Analyzer) estão com **borda lilás/roxa**, **cantos muito redondos (`16px`)** e **fundo escuro transparente**, perdendo destaque semântico.
   - **Correção exigida:** Igualar ao protótipo aprovado:
     - Formato retangular técnico (`border-radius: 6px`), com **barra lateral esquerda azul de `3px` ou borda sutil azul**.
     - **Cor de preenchimento (background tint) azulada translúcida** no Dark Mode (`rgba(30, 64, 175, 0.18)` / `#13233a`) e azul-gelo suave no Light Mode (`#eff6ff`), com ícone `InfoCircleIcon` azul (`#3b82f6` no Dark / `#0066cc` no Light).

3. **Raios de Borda Excessivos nos Cards, Stepper e Modal (`24px` -> `8px`):**
   - **Problema atual:** Os cards principais, os selectable cards de *Analysis method*, o container externo da página e o modal *Edit system settings* estão com cantos super arredondados (`16px`–`24px`), parecendo app mobile em vez de console enterprise.
   - **Correção exigida:** Padronizar `border-radius: 8px` para Cards/Modais e `6px` para Inputs/Botões/Alerts/Tabelas. Remover a moldura externa arredondada desnecessária ao redor da `<PageSection>` para que os cards respirem diretamente sobre o canvas da página.

4. **Barra Lateral (`Nav`) com Item Ativo Neutro em vez de Destaque Azul:**
   - **Problema atual:** Na sidebar esquerda, a aba ativa (`Analyzer` / `Configurations`) aparece apenas como uma caixa cinza escura sem o destaque azul da marca ShiftWise AI.
   - **Correção exigida:** O `<NavItem isActive>` deve exibir **barra indicadora vertical azul à esquerda (`3px` `#3b82f6`)** e fundo azulado/destacado (ou preenchimento azul corporativo `#0066cc` / `rgba(59, 130, 246, 0.16)` com texto branco/azul claro brilhante, conforme o protótipo).

5. **Workflow Stepper no Topo (Muito Fino e Sem Destaque de Card por Etapa):**
   - **Problema atual:** O `<ProgressStepper>` padrão ficou com círculos pequenos no topo esquerdo de cada coluna e muito espaço vazio.
   - **Correção exigida:** Estilizar o Stepper horizontal para ter presença visual forte: círculos numerados (`1`, `2`, `3`) ou ícone de check verde (`28px`) alinhados horizontalmente ao lado do título e descrição da etapa, linha conectora azul/verde de `2px` entre as etapas, ou 3 cards horizontais conectados com borda azul luminosa + fundo azul sutil na etapa ativa (`isCurrent`) e borda/ícone verde nas etapas concluídas.

6. **Aba Analyzer — Scroll Duplo / Cabeçalho Cortado e Cards de `Analysis method`:**
   - **Problema atual:** No print do Analyzer, há uma barra de rolagem interna que cortou o `<CardHeader>` (`KubeOptix Analyzer` e metade do botão `View reports` sumiram no topo) além da barra de rolagem da janela. Nos cards `Machine Learning` e `LLM`, a borda é grossa/arredondada demais e o texto de aviso `"⚠ No LLM model configured. Open Configurations"` está com link sublinhado simples cinza.
   - **Correção exigida:**
     - Eliminar o scroll duplo na `<PageSection>`: apenas a página principal rola (e a tabela interna de namespaces tem `max-height: 320px` com scroll próprio), mantendo o cabeçalho do card sempre 100% visível.
     - Refinar os Selectable Cards (`Machine Learning` e `LLM`) com `border-radius: 8px`, fundo azulado sutil quando selecionado (`rgba(59, 130, 246, 0.10)` no Dark Mode e `#eff6ff` no Light Mode), borda de `1.5px` `#3b82f6`, e estilizar o link `Open Configurations` na cor azul de marca (`--pf-t--global--color--brand--default`).

7. **Modal `Edit system settings` — Muito Longo (1 Coluna) e Sem Cabeçalho/Rodapé Fixos:**
   - **Problema atual:** O modal empilha 8 campos largos em uma única coluna vertical gigante, sem divisória de cabeçalho/rodapé, com botão `Close (X)` quadrado cinza estranho e botões `Save changes` / `Cancel` redondos.
   - **Correção exigida:**
     - Usar `<Modal variant="medium">` com `<ModalHeader>`, `<ModalBody>` e `<ModalFooter>` nativos do PatternFly v6.
     - Organizar os campos relacionados em **Grid de 2 colunas (`<Grid hasGutter md={6}>`)** para reduzir a altura do modal em 45% e agrupar pares lógicos:
       - Linha 1: `Language *` (`md={6}`) | `Status *` (`md={6}`)
       - Linha 2: `Default extraction method *` (`md={12}`)
       - Linha 3 (Seção / Grupo Cursor): `Cursor model` (`md={6}`) | `Cursor API key` (`md={6}`, com botão mostrar/ocultar senha se aplicável)
       - Linha 4 (Seção / Grupo LLM): `LLM model` (`md={6}`) | `LLM API key` (`md={6}`)
       - Linha 5: `Logo` (`md={12}`) com área de upload limpa e botão retangular `6px`.
     - No `<ModalFooter>`, alinhar `Save changes` (`variant="primary"`, retangular azul) e `Cancel` (`variant="secondary"`, retangular com borda sutil).

---

## 2. Tokens CSS Globais Obrigatórios para PatternFly v6 (Copiar e Aplicar)

Crie ou atualize uma folha de estilo dedicada (ex.: `src/styles/shiftwise-pf6-overrides.css`), importada **após** o `base.css` do `@patternfly/react-core`, para substituir os tokens *Penta* redondos/roxos pela estética quadrada/corporativa aprovada nos modos **Light** e **Dark**:

```css
/* ==========================================================================
   ShiftWise AI — Enterprise Console Theme Overrides for PatternFly v6
   ========================================================================== */

:root {
  /* 1. Geometria Retangular Corporativa (Fim dos botões e badges redondos/pill) */
  --pf-t--global--border--radius--pill: 6px;
  --pf-t--global--border--radius--large: 8px;
  --pf-t--global--border--radius--medium: 8px;
  --pf-t--global--border--radius--small: 6px;
  --pf-t--global--border--radius--tiny: 4px;

  /* 2. Paleta Azul Corporativa ShiftWise AI (Light Mode) */
  --pf-t--global--color--brand--default: #0066cc;
  --pf-t--global--color--brand--hover: #004d99;
  --pf-t--global--color--brand--clicked: #003366;

  /* 3. Alert Info Azul com Preenchimento (Substitui o roxo/lilás padrão do PF6) */
  --pf-t--global--color--status--info--default: #0066cc;
  --shiftwise-alert-info-bg: #eff6ff;
  --shiftwise-alert-info-border: #93c5fd;
  --shiftwise-alert-info-accent: #0066cc;
  --shiftwise-selected-card-bg: #eff6ff;
  --shiftwise-nav-active-bg: #0066cc;
  --shiftwise-nav-active-text: #ffffff;
}

.pf-v6-theme-dark {
  /* Paleta Azul Corporativa ShiftWise AI (Dark Mode) */
  --pf-t--global--color--brand--default: #2563eb;
  --pf-t--global--color--brand--hover: #3b82f6;
  --pf-t--global--color--brand--clicked: #1d4ed8;

  /* Alert Info Azul Preenchido no Dark Mode (Igual ao protótipo aprovado) */
  --pf-t--global--color--status--info--default: #3b82f6;
  --shiftwise-alert-info-bg: rgba(30, 58, 138, 0.28);
  --shiftwise-alert-info-border: rgba(59, 130, 246, 0.45);
  --shiftwise-alert-info-accent: #3b82f6;
  --shiftwise-selected-card-bg: rgba(37, 99, 235, 0.14);
  --shiftwise-nav-active-bg: rgba(37, 99, 235, 0.22);
  --shiftwise-nav-active-text: #ffffff;
}

/* --------------------------------------------------------------------------
   Botões Retangulares (6px), Cores Sólidas e Estado Disabled Elegante
   -------------------------------------------------------------------------- */
.pf-v6-c-button {
  --pf-v6-c-button--BorderRadius: 6px !important;
  font-weight: 500;
}

/* Botão Primário: Azul vibrante com texto branco nítido */
.pf-v6-c-button.pf-m-primary {
  background-color: var(--pf-t--global--color--brand--default);
  color: #ffffff;
}
.pf-v6-c-button.pf-m-primary:hover:not(:disabled) {
  background-color: var(--pf-t--global--color--brand--hover);
}

/* Botão Secundário e Control: Borda retangular definida e superfície sutil */
.pf-v6-c-button.pf-m-secondary {
  border-radius: 6px !important;
}

/* Botão Danger Secundário ("Delete all data"): Borda vermelha sem formato pill */
.pf-v6-c-button.pf-m-danger.pf-m-secondary,
.pf-v6-c-button.pf-m-danger {
  border-radius: 6px !important;
}

/* Correção crítica de botões desabilitados no Dark Mode (evita bloco cinza-claro aceso) */
.pf-v6-theme-dark .pf-v6-c-button:disabled,
.pf-v6-theme-dark .pf-v6-c-button.pf-m-disabled {
  background-color: rgba(255, 255, 255, 0.06) !important;
  color: rgba(255, 255, 255, 0.35) !important;
  border: 1px solid rgba(255, 255, 255, 0.1) !important;
}

/* Labels / Badges ("Collected", "Selected: 0 / 2", "Default", "Draft") mais técnicos */
.pf-v6-c-label {
  --pf-v6-c-label--BorderRadius: 5px;
}

/* --------------------------------------------------------------------------
   Caixas de Mensagem (<Alert>) — Retangulares e com Preenchimento Colorido
   -------------------------------------------------------------------------- */
.pf-v6-c-alert.pf-m-info {
  --pf-v6-c-alert--BorderRadius: 6px;
  background-color: var(--shiftwise-alert-info-bg) !important;
  border: 1px solid var(--shiftwise-alert-info-border) !important;
  border-left: 4px solid var(--shiftwise-alert-info-accent) !important;
  border-radius: 6px !important;
}

.pf-v6-c-alert.pf-m-info .pf-v6-c-alert__icon {
  color: var(--shiftwise-alert-info-accent) !important;
}

.pf-v6-c-alert {
  border-radius: 6px !important;
}

/* --------------------------------------------------------------------------
   Cards, Inputs, Tabelas e Modais — Cantos Técnicos (6px - 8px)
   -------------------------------------------------------------------------- */
.pf-v6-c-card {
  --pf-v6-c-card--BorderRadius: 8px;
  border-radius: 8px !important;
}

/* Card Selecionável (Machine Learning vs LLM) com preenchimento azul ao selecionar */
.pf-v6-c-card.pf-m-selectable.pf-m-selected {
  background-color: var(--shiftwise-selected-card-bg) !important;
  border-color: var(--shiftwise-alert-info-accent) !important;
}

.pf-v6-c-form-control,
.pf-v6-c-text-input-group,
.pf-v6-c-menu-toggle,
.pf-v6-c-modal-box {
  border-radius: 6px !important;
}

.pf-v6-c-modal-box {
  border-radius: 8px !important;
}

/* --------------------------------------------------------------------------
   Sidebar (Nav) — Destaque Azul Corporativo no Item Ativo
   -------------------------------------------------------------------------- */
.pf-v6-c-nav__link.pf-m-current {
  background-color: var(--shiftwise-nav-active-bg) !important;
  color: var(--shiftwise-nav-active-text) !important;
  border-left: 3px solid #3b82f6 !important;
  border-radius: 0 6px 6px 0 !important;
  font-weight: 600;
}
```

---

## 3. Checklist de Ajustes nos Componentes React

1. **Remover Wrapper Externo com Borda/Scroll Duplo:**
   - Verifique o componente de layout principal (`AppLayout` / `MainContent`): remova qualquer container extra com `border`, `border-radius: 20px` ou `overflow-y: auto` que esteja envolvendo as `<PageSection>`s e causando corte do título `KubeOptix Analyzer` e barra de rolagem dupla. Deixe o `<Page>` do PatternFly gerenciar a área principal naturalmente.
2. **Redesenhar o Componente `WorkflowStepper` para Ficar Igual ao Protótipo:**
   - Em vez do `<ProgressStepper>` fino com bolinhas vazias distantes do texto, construa uma barra horizontal limpa com 3 etapas conectadas (ou 3 cards compactos `border-radius: 8px` lado a lado com conector entre eles):
     - **Etapa Concluída:** Ícone circular verde preenchido com check (`#16a34a`), borda sutil verde (`rgba(22, 163, 74, 0.45)`) e fundo esverdeado translúcido muito suave (`rgba(22, 163, 74, 0.08)` no Dark Mode / `#f0fdf4` no Light Mode).
     - **Etapa Atual (`isCurrent`):** Círculo azul preenchido com o número da etapa (`1`, `2` ou `3`), borda azul nítida (`#3b82f6` no Dark / `#0066cc` no Light) e fundo azulado suave (`var(--shiftwise-selected-card-bg)`).
     - **Etapa Pendente:** Círculo cinza discreto com número, borda neutra do tema.
3. **Ajustar Botões da Toolbar de Namespaces (Harvester e Analyzer):**
   - `Select filtered`: `<Button variant="secondary">` (agora ficará retangular `6px` com ícone `FilterIcon` opcional).
   - `Clear selection`: `<Button variant="control">` ou `<Button variant="secondary" isDisabled={selectedCount === 0}>` (com o novo CSS, quando desabilitado ficará escuro e elegante, sem bloco cinza claro).
   - `Refresh`: `<Button variant="secondary" icon={<SyncAltIcon />}>{t('common.refresh')}</Button>` — transforme o ícone solto de recarregar em um botão retangular com rótulo `"Refresh"` igual ao protótipo, alinhando a altura perfeitamente com `Select filtered` e `Clear selection`.
4. **Refatorar o Modal `Edit system settings`:**
   - Converter a lista vertical de 1 coluna para `<Form>` com `<Grid hasGutter>` em 2 colunas (`md={6}`) conforme especificado na Seção 1.7.
   - Usar `<ModalFooter>` com `<Button variant="primary">Save changes</Button>` e `<Button variant="secondary">Cancel</Button>` (ambos retangulares `6px`), adicionando borda divisória sutil acima do rodapé e abaixo do título do modal.