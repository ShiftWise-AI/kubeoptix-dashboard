# Especificação de Redesign UI/UX — ShiftWise AI Frontend (PatternFly v6 + React 19 + Tailwind v4)

Você é um **Principal Frontend Engineer & Design Systems Specialist** responsável por executar um *facelift* completo na interface da aplicação **ShiftWise AI** ("Intelligence to Optimize OpenShift Environments").

Toda a refatoração deve respeitar estritamente a arquitetura nativa do **PatternFly React v6.6.1** (*Penta Design System*), garantindo alternância impecável entre **Light Mode** e **Dark Mode**, alinhamento cromático com o **azul predominante do logo da ShiftWise AI** e suporte fluido a **4 idiomas (`pt-BR`, `en-US`, `it-IT`, `es-ES`)**.

---

## 1. Stack Tecnológica e Regras Globais de Arquitetura

* **Stack Base:**
  * `@patternfly/react-core`, `@patternfly/react-icons`, `@patternfly/react-table`: `6.6.1`
  * `react` / `react-dom`: `19.2.8`
  * `typescript`: `6.0.3`
  * `tailwindcss`: `4.3.3`
  * `vite`: `8.2.1` | `vitest`: `4.1.11`

### 1.1. Convivência Segura entre PatternFly v6 e Tailwind CSS v4
1. **Proibido quebrar o reset/tipografia do PatternFly:** Garanta que a ordem de `@layer` no CSS global mantenha os estilos base e tokens do `@patternfly/react-core/dist/styles/base.css` soberanos sobre o Preflight do Tailwind v4, ou utilize Tailwind estritamente para utilitários pontuais de layout sem sobrescrever `padding`, `border`, `background` ou `color` internos de componentes PatternFly.
2. **Sincronização de Dark Mode:**
   * O PatternFly v6 ativa o tema escuro exclusivamente pela classe `.pf-v6-theme-dark` no elemento raiz `<html>` (`document.documentElement`).
   * Configure a variante `dark:` do Tailwind CSS v4 no arquivo CSS principal para responder exatamente à mesma classe:
     ```css
     @custom-variant dark (&:where(.pf-v6-theme-dark, .pf-v6-theme-dark *));
     ```
   * Suporte os 3 modos já existentes na aplicação (`system`, `light`, `dark`), ouvindo `window.matchMedia('(prefers-color-scheme: dark)')` quando em modo `system` e persistindo no `localStorage`.
3. **Zero Cores Hardcoded (Fim dos "Blocos Brancos" no Dark Mode):**
   * **Bug crítico atual a eliminar:** Nas telas atuais, os `EmptyState`s de *Authors*, *Customers* e *Select a report* possuem fundo branco chapado (`#ffffff`) dentro do tema escuro, criando contraste agressivo e quebrando a hierarquia visual.
   * **Regra inegociável:** Remova qualquer `background: white`, `bg-white`, `border: 1px solid #...` ou hexadecimais fixos em containers. Utilize **exclusivamente** os tokens semânticos do PatternFly v6 (`--pf-t--global--background--color--primary--default`, `--pf-t--global--background--color--secondary--default`, `--pf-t--global--border--color--default`, `--pf-t--global--text--color--regular`, `--pf-t--global--text--color--subtle`).

### 1.2. Identidade Visual — Harmonia com o Azul do Logo ShiftWise AI
Sobrescreva apenas os tokens semânticos de marca (*Brand Tokens*) no escopo `:root` e `.pf-v6-theme-dark` para harmonizar botões primários, links ativos, indicadores de seleção e o `ProgressStepper` com o azul corporativo do logo:

```css
:root {
  --pf-t--global--color--brand--default: #0066cc;
  --pf-t--global--color--brand--hover: #004d99;
  --pf-t--global--color--brand--clicked: #003366;
}

.pf-v6-theme-dark {
  --pf-t--global--color--brand--default: #3b82f6; /* Azul luminoso com contraste AA+ sobre superfícies escuras */
  --pf-t--global--color--brand--hover: #60a5fa;
  --pf-t--global--color--brand--clicked: #2563eb;
}
```

### 1.3. Internacionalização Elástica (`pt-BR`, `en-US`, `it-IT`, `es-ES`)
1. **Zero Strings Hardcoded:** Todo texto visível, `placeholder`, `aria-label`, `Tooltip`, cabeçalho de coluna, mensagem de validação e estado vazio deve vir do sistema de i18n.
2. **Correção de Typos Existentes nas Chaves/Labels:** Corrija imediatamente erros de grafia detectados na UI atual (ex.: `"Costumer"` $\rightarrow$ `"Customer"`, `"Costumers list"` $\rightarrow$ `"Customers list"`).
3. **Elasticidade de Layout (+30% de expansão em `pt-BR`, `it-IT` e `es-ES`):**
   * Nunca defina `width` fixo em `Button`, `Label`, `Badge`, `ToggleGroupItem` ou itens de `Toolbar`.
   * Use `Flex` e `Toolbar` com `flexWrap` habilitado para que barras de ações não estourem em resoluções de `1280px` quando traduzidas para Italiano ou Português.
   * Traduza obrigatoriamente as props internas dos componentes PatternFly (`Pagination` -> `titles`, `EmptyState`, `SearchInput`, `Table` -> `aria-label`).
4. **Formatação Localizada (`Intl`):**
   * Nunca exiba timestamps ISO crus na interface (como `2026-12-09T17:35:51.526693` atualmente em *Configurations*). Formate todas as datas com `Intl.DateTimeFormat(currentLocale, { dateStyle: 'medium', timeStyle: 'short' })` exibindo o valor ISO completo/UTC dentro de um `<Tooltip>` ao passar o mouse.

---

## 2. App Shell Global (`Page`, `Masthead`, `PageSidebar` e `ProgressStepper`)

Substitua containers customizados com bordas arredondadas excessivas em volta da página inteira pelo layout corporativo padrão do PatternFly v6 (`<Page>`).

### 2.1. `Masthead` (Cabeçalho Superior)
Estrutura utilizando `<Masthead>`, `<MastheadMain>`, `<MastheadToggle>`, `<MastheadBrand>` e `<MastheadContent>`:
* **Esquerda:**
  * `<PageToggleButton>` com ícone `BarsIcon` para recolher/expandir a barra lateral responsivamente.
  * Logo **ShiftWise AI** + Nome em destaque (`font-weight: 600`) + Divisor vertical sutil (`<Divider orientation={{ default: 'vertical' }} />`) + Tagline traduzível `"Intelligence to Optimize OpenShift Environments."` (oculta automaticamente em telas `< 992px` para não colidir com utilitários).
* **Direita (`<Toolbar>` de Utilitários no `MastheadContent`):**
  1. **Seletor Rápido de Idioma (`<Select>` ou `<Dropdown>` compacto):** Ícone `GlobeIcon` + código curto do locale ativo (`PT`, `EN`, `ES`, `IT`) permitindo trocar o idioma em 1 clique de qualquer tela (sincronizado com a opção de idioma de *Configurations*).
  2. **Alternador Rápido de Tema (`<ToggleGroup aria-label="...">` compacto ou botão cíclico com `Tooltip`):** Ícones `SunIcon` (Light), `MoonIcon` (Dark) e `DesktopIcon` (System).
  3. **Menu do Usuário (`<Dropdown>` com `<MenuToggle>`):** Avatar/Ícone `UserIcon` + nome do usuário (`development`) e perfil secundário, contendo informações da sessão e ação `Log out` com ícone `SignOutAltIcon`.

### 2.2. `PageSidebar` (Navegação Lateral)
* Utilize `<PageSidebar>` + `<PageSidebarBody>` + `<Nav>` + `<NavList>`.
* Adicione **ícones semânticos do `@patternfly/react-icons`** em todos os `<NavItem>` para escaneabilidade rápida, mantendo a barra indicadora azul nativa de item ativo do PatternFly v6:
  1. **Harvester** — ícone `ClusterIcon` ou `DownloadIcon` / `CubesIcon`
  2. **Analyzer** — ícone `ChartLineIcon`
  3. **Reports** — ícone `FileAltIcon`
  4. **Configurations** — ícone `CogIcon`

### 2.3. Banner de Fluxo de Trabalho (`Workflow Stepper`)
* **Onde exibir:** Apenas nas 3 páginas que compõem o pipeline operacional (**Harvester**, **Analyzer** e **Reports**).
* **Onde REMOVER:** **Oculte/remova o Stepper da aba `Configurations`** (atualmente ele aparece em *Configurations* sem nenhum passo ativo, ocupando espaço vertical desnecessário em uma tela administrativa global).
* **Componente PatternFly:** Substitua as 3 caixas manuais desconectadas por um `<Card isCompact>` no topo da `<PageSection>` contendo o componente nativo `<ProgressStepper isCenterAligned={false}>` (ou cards interativos clicáveis alinhados em `<Grid hasGutter md={4}>` com conectores visuais claros e estados semânticos):
  * **Step 1 (`Collect data`):** `variant="success"` (ícone verde de check) quando já houver coleta disponível; `variant="info"` + `isCurrent` quando estiver na aba Harvester.
  * **Step 2 (`Analyze`):** `variant="success"` quando análise concluída; `variant="info"` + `isCurrent` quando na aba Analyzer; `variant="pending"` se nenhuma coleta existir.
  * **Step 3 (`Review reports`):** `isCurrent` na aba Reports, exibindo contagem dinâmica na descrição (ex.: *"{count} generated reports"*).
  * Tornar cada etapa clicável para navegar diretamente entre `/harvester`, `/analyzer` e `/reports`.

---

## 3. Especificação Detalhada Aba por Aba

---

### ABA 1: Harvester (`Collect data`)

#### Problemas Atuais a Corrigir
* Dois títulos empilhados competindo (*"KubeOptix Harvester"* e *"▶ Start collection"*).
* Barra de filtros improvisada com botões arredondados soltos e texto `"Selected: 0"` pequeno abaixo de uma caixa de checkboxes simples.
* Alerta roxo `"No namespaces found"` exibido **ao mesmo tempo** em que a lista logo acima mostra 2 namespaces (`generic-applications` e `shiftwise-ai`) — contradição lógica que confunde o usuário.
* Botão destrutivo em caixa alta gritante (`DELETE ALL` laranja sólido) colado ao lado do botão primário `Run`, criando altíssimo risco de clique acidental.

#### Novo Design PatternFly v6
1. **Cabeçalho da Seção (Dentro de `<Card>` principal):**
   * `<CardHeader>` com `actions={{ hasNoOffset: false, actions: <Button variant="secondary" icon={<FolderOpenIcon />}>View files</Button> }}`.
   * `<CardTitle>` limpo: **KubeOptix Harvester** + subtítulo descritivo sutil logo abaixo (*"Select target OpenShift namespaces and collect cluster manifests for optimization analysis."*). Remova o subtítulo redundante `"▶ Start collection"`.
2. **Toolbar de Seleção de Namespaces (`<Toolbar>`):**
   * `<ToolbarContent>`:
     * `<ToolbarItem variant="search-filter">`: `<SearchInput>` nativo com ícone de lupa, botão interno de limpar (`onClear`) e placeholder traduzido (*"Filter namespaces..."*).
     * `<ToolbarGroup variant="button-group">`:
       * `<Button variant="secondary">Select filtered</Button>`
       * `<Button variant="link" isDisabled={selectedCount === 0}>Clear selection</Button>`
       * `<Button variant="plain" icon={<SyncAltIcon />} aria-label={t('common.refresh')} />` (ou `variant="control"` com label `"Refresh"`).
     * `<ToolbarItem align={{ default: 'alignEnd' }}>`: `<Label color={selectedCount > 0 ? 'blue' : 'grey'}>{t('common.selectedCount', { selected: selectedCount, total: totalCount })}</Label>` (ex.: `Selected: 0 / 2`).
3. **Tabela Rica de Namespaces (`@patternfly/react-table` — `<Table variant="compact" borders>`):**
   * Substitua o container simples de checkboxes por uma `<Table>` selecionável com checkbox mestre no `<Thead>` (*Select all*):
     * Coluna 1: Checkbox de seleção da linha.
     * Coluna 2: **Namespace** (em fonte monoespaçada sutil ou peso 500, ex.: `generic-applications`, `shiftwise-ai`).
     * Coluna 3: **Collection Status** (`<Label isCompact color="green" icon={<CheckCircleIcon />}>Collected</Label>` ou `<Label isCompact color="grey">Not collected</Label>`, se o dado existir na API; caso a API retorne apenas nomes, exibir badge do tipo/origem ou data da última coleta se disponível).
   * Envolva a tabela em um container com `max-height: 360px` e `overflow-y: auto` com cabeçalho fixo (`isStickyHeader`) para escalar bem em clusters com centenas de namespaces.
4. **Correção Semântica de Alertas e Empty States:**
   * **Se a API retornar 0 namespaces no cluster/filtro:** Renderize um `<EmptyState variant="sm">` dentro da área da tabela (nunca exiba tabela + alerta contraditório ao mesmo tempo).
   * **Se existirem namespaces listados, mas nenhuma coleta tiver sido executada/selecionada:** Exiba um `<Alert variant="info" isInline isPlain={false}>` com texto coerente: *"No active collection running. Select one or more namespaces above and click Run Collection."* (nunca diga *"No namespaces found"* quando houver linhas na tabela!).
5. **Rodapé de Ações Seguras (`<CardFooter>`):**
   * Use `<ActionList>` ou `<Flex justifyContent={{ default: 'justifyContentSpaceBetween' }}>`:
     * **Esquerda:** `<Button variant="primary" icon={<PlayIcon />} isDisabled={selectedCount === 0}>Run collection</Button>`
     * **Direita (separado espacialmente para evitar erro humano):** `<Button variant="danger" isDanger icon={<TrashIcon />} ...>Delete all data</Button>` (em *Sentence case*, nunca `CAPS LOCK`, preferencialmente `variant="secondary" isDanger` que aplica borda/texto vermelho elegante no PatternFly v6 e exige `<Modal>` de confirmação antes de apagar).

---

### ABA 2: Analyzer (`Analyze`)

#### Problemas Atuais a Corrigir
* Lista longa de namespaces em caixa estreita com barra de rolagem nativa rústica.
* Mesmo bug contraditório de exibir `"No namespaces found"` enquanto dezenas de namespaces (`ag-bkg-bil-prd`, etc.) aparecem na caixa acima.
* Seleção de `Mode` (*Machine Learning* vs *LLM*) feita com dois radio buttons pequenos soltos no fim da tela, sem explicar a diferença técnica e sem botão claro de ação visível sem rolagem.

#### Novo Design PatternFly v6
1. **Cabeçalho do `<Card>`:**
   * `<CardHeader>` com ação secundária à direita: `<Button variant="secondary" icon={<FolderOpenIcon />}>View reports</Button>`.
   * `<CardTitle>`: **KubeOptix Analyzer** + subtítulo sutil (*"Analyze collected namespace telemetry and generate optimization reports."*). Remova o cabeçalho duplicado `"Run analyzer"`.
2. **Toolbar + Tabela Compacta com Sticky Header:**
   * Reutilize exatamente o mesmo componente padronizado `NamespaceSelectorTable` criado para o Harvester (`<Toolbar>` com `<SearchInput>`, `Select filtered`, `Clear selection`, `Refresh` e badge `Selected: X / Y` à direita + `<Table variant="compact" isStickyHeader>`).
   * Corrija a mensagem do `<Alert variant="info" isInline>` contextual quando nenhum namespace coletado estiver selecionado/disponível.
3. **Seleção de Motor de Análise com `<Tile>` / Selectable Cards (Substitui Radios Simples):**
   * Abaixo da tabela, crie uma seção clara com título `Analysis Method` (`<Title headingLevel="h4" size="md">`):
   * Use `<Grid hasGutter md={6}>` com dois `<Card isSelectable isCompact isSelected={mode === ...}>` (padrão oficial de *Selectable Card* do PatternFly v6 com `<CardHeader selectableActions={{ selectableActionId, name: 'analysis-mode', variant: 'single', onChange }}>`):
     * **Card 1 — Machine Learning:** Ícone `CpuIcon` / `MicrochipIcon`, título **Machine Learning**, badge `<Label isCompact color="blue">Default</Label>` (se for o padrão do sistema) e descrição traduzida (*"Deterministic statistical analysis and resource right-sizing heuristics."*).
     * **Card 2 — LLM (Large Language Model):** Ícone `SparklesIcon` / `MagicIcon`, título **LLM**, e descrição traduzida (*"Generative AI contextual evaluation and executive architectural recommendations."*). Se nenhum modelo LLM estiver configurado em *Configurations*, exiba aviso sutil ou link rápido para configurar.
4. **Rodapé de Ação (`<CardFooter>`):**
   * `<ActionList>`:
     * `<Button variant="primary" icon={<PlayIcon />} isDisabled={selectedCount === 0}>Run analyzer</Button>`

---

### ABA 3: Reports (`Review reports`)

#### Problemas Atuais a Corrigir
* **Desconexão de contexto:** Na tela inicial de *Reports* (quando nenhum relatório está selecionado), os cards de **Authors** e **Customers** aparecem gigantes no topo da página; porém, ao clicar em um relatório, eles somem do topo e reaparecem duplicados dentro do formulário na parte inferior.
* **Blocos brancos cegantes no Dark Mode:** Todos os estados vazios (*No authors available*, *No customers available*, *Select a report*) estão com fundo branco puro `#FFFFFF` no tema escuro.
* **Desalinhamento do formulário:** O `<Alert>` de *Draft* fica na coluna da esquerda ao lado do campo *Document name* na coluna da direita, desalinhando toda a grade de inputs abaixo.
* **Botões de ação espalhados e sem hierarquia:** Ícones soltos de lápis, olho e download flutuam perto da badge `Draft`, o botão `Refresh` fica isolado acima deles, `Download all (ZIP)` fica solto embaixo da lista lateral e `Save document version` fica isolado no canto inferior direito.
* **Typos:** `"Costumer"` e `"Costumers list"`.

#### Novo Design PatternFly v6 (Master-Detail Limpo em 2 Colunas)
1. **Unificação de Authors & Customers:**
   * Remova os dois cards soltos do topo quando nenhum relatório está aberto (ou mova o cadastro global de Autores/Clientes para um `<Modal>` acionado diretamente pelos botões `+ Add Author` e `+ Add Customer` dentro dos cards do editor, mantendo um único lugar consistente para gerenciá-los).
2. **Estrutura Master-Detail (`<Grid hasGutter>` ou `<Sidebar hasGutter>`):**
   * **Coluna Esquerda — Lista de Relatórios (`md={4}` ou `lg={4}` — `<Card isFullHeight>`):**
     * `<CardHeader>`: Título `Generated Reports` + contador sutil (`Total: 7`) e botão `<Button variant="plain" icon={<SyncAltIcon />} aria-label="Refresh" />` no canto direito do próprio card da lista.
     * Barra de filtro no `<CardBody>`: `<SearchInput placeholder={t('reports.searchPlaceholder')} />`.
     * Barra compacta logo abaixo da busca: Paginação compacta (`<Pagination isCompact variant="top" itemCount={total} ... />`) + botão `<Button variant="secondary" size="sm" icon={<DownloadIcon />}>Download all (ZIP)</Button>`.
     * **Lista Selecionável (`<DataList isCompact selectedDataListItemId={selectedId} onSelectDataListItem={...}>`):**
       * Cada `<DataListItem>` recebe destaque nativo PatternFly v6 (borda lateral azul `--pf-t--global--color--brand--default` e superfície selecionada suave, sem checkmarks improvisados que espremem o título).
       * Conteúdo do item: Ícone `FileAltIcon` + Nome do arquivo truncado com `<Tooltip>` se muito longo (`ml-ag-bkg-bil-prd.md`) + Linha secundária com timestamp formatado pelo locale + `<Label isCompact color="gold" icon={<PencilAltIcon />}>Draft</Label>` (ou `color="green"` quando versionado/salvo) + Ação `<Button variant="plain" aria-label="Delete report" icon={<TrashIcon />} />` à direita com confirmação modal.
   * **Coluna Direita — Editor / Visualizador do Relatório (`md={8}` ou `lg={8}` — `<Card isFullHeight>`):**
     * **Quando NENHUM relatório estiver selecionado:**
       * Renderize um `<EmptyState>` centralizado verticalmente usando **superfície nativa do tema** (transparente dentro do `<CardBody>`, NUNCA fundo branco fixo!), com `<EmptyStateHeader titleText={t('reports.selectReportTitle')} headingLevel="h3" icon={<EmptyStateIcon icon={FileAltIcon} />} />` e `<EmptyStateBody>{t('reports.selectReportBody')}</EmptyStateBody>`.
     * **Quando UM relatório estiver selecionado:**
       * **`<CardHeader>` do Editor:**
         * Esquerda: `<Flex alignItems={{ default: 'alignItemsCenter' }} spaceItems={{ default: 'spaceItemsSm' }}>` com `<CardTitle>{selectedReport.name}</CardTitle>` + `<Label isCompact color="gold" icon={<PencilAltIcon />}>Draft</Label>`.
         * Direita (`actions`): `<ToggleGroup isCompact>` para alternar claramente entre **Edit Metadata** (`PencilAltIcon`) e **Preview Report** (`EyeIcon`), seguido de `<Button variant="secondary" icon={<DownloadIcon />}>Download</Button>`.
       * **Banner Informativo Full-Width:**
         * Logo no topo do `<CardBody>`, ocupando **100% da largura** do editor (nunca dividido em meia coluna!): `<Alert variant="info" isInline isPlain={false} title={t('reports.draftVersionInfo')} />` (*"Version number is calculated automatically by the API (0.1, 0.2, ... increasing per saved title)."*). Remova a frase duplicada que antes repetia exatamente o mesmo texto no rodapé do formulário!
       * **Formulário Alinhado (`<Form>` com `<Grid hasGutter md={6}>`):**
         * **Linha 1 (2 colunas iguais):**
           * Esquerda: `<FormGroup label={t('reports.documentTitle')} isRequired fieldId="doc-title">` com `<TextInput isRequired ... />`.
           * Direita: `<FormGroup label={t('reports.documentName')} fieldId="doc-name">` com `<TextInput readOnlyVariant="default" ... />` (usando a variante nativa `readOnlyVariant` do PatternFly v6 que adapta a cor automaticamente no Light e Dark Mode, em vez de cinza claro hardcoded!) + `<FormHelperText><HelperText><HelperTextItem>{t('reports.uniqueIdHelper')}</HelperTextItem></HelperText></FormHelperText>`.
         * **Linha 2 (Largura total `md={12}`):**
           * `<FormGroup label={t('reports.description')} isRequired fieldId="doc-desc">` usando `<TextArea rows={3} resizeOrientation="vertical" />` (substituindo o input estreito de 1 linha para permitir descrições reais).
         * **Linha 3 (2 colunas iguais):**
           * Esquerda: `<FormGroup label={t('reports.projectManager')} isRequired fieldId="doc-pm">`.
           * Direita: `<FormGroup label={t('reports.customer')} isRequired fieldId="doc-customer">` *(corrigindo a grafia de "Costumer" para "Customer")*.
         * **Linha 4 — Sub-cards de Relacionamento (2 colunas iguais `md={6}`):**
           * **Sub-card Esquerdo (`<Card isCompact isFlat>`): `Author *`**
             * `<CardHeader>` com título `Authors ({selectedAuthors.length})` e ação `<Button variant="secondary" size="sm" icon={<PlusIcon />}>Add author</Button>`.
             * `<CardBody>`: Se vazio, `<EmptyState variant="xs">` com fundo nativo do tema (`--pf-t--global--background--color--secondary--default`, **zero fundo branco no Dark Mode**). Se houver autores cadastrados, lista selecionável limpa com chips/checkboxes.
           * **Sub-card Direito (`<Card isCompact isFlat>`): `Customers list *`** *(corrigindo "Costumers list")*
             * `<CardHeader>` com título `Customers ({selectedCustomers.length})` e ação `<Button variant="secondary" size="sm" icon={<PlusIcon />}>Add customer</Button>`.
             * `<CardBody>`: Mesmo padrão semântico de `<EmptyState variant="xs">` respeitando o tema ativo ou lista de seleção múltipla.
       * **Rodapé do Editor (`<CardFooter>`):**
         * `<ActionGroup>` alinhado com `<Button variant="primary" type="submit">Save document version</Button>` e `<Button variant="link" onClick={handleReset}>Reset changes</Button>`.

---

### ABA 4: Configurations (`System settings`)

#### Problemas Atuais a Corrigir
* Exibe o `ProgressStepper` (*Collect data -> Analyze -> Review reports*) no topo sem necessidade.
* Lista vertical estreita com grande espaço vazio à direita.
* Campos vazios (`Cursor model` e `LLM model`) aparecem completamente em branco sem indicar que não estão configurados, parecendo erro de renderização.
* `Status: Active` exibido como texto puro sem destaque semântico.
* `Created at` exibindo timestamp bruto com microssegundos (`2026-12-09T17:35:51.526693`).

#### Novo Design PatternFly v6
1. **Sem Stepper no Topo:** Renderize diretamente a `<PageSection>` de configurações do sistema, dando foco administrativo limpo.
2. **Card Estruturado de Configurações (`<Card>`):**
   * `<CardHeader>` com ícone `CogIcon` estilizado no `<Flex>`, `<CardTitle>System settings</CardTitle>`, subtítulo sutil (*"Manage global AI models, default extraction engines, branding, and localization preferences."*) e ação à direita: `<Button variant="primary" icon={<PencilAltIcon />}>Edit settings</Button>` (ou `variant="secondary"` abrindo o modo de edição/modal).
   * `<CardBody>`: Utilize `<DescriptionList columnModifier={{ default: '1Col', md: '2Col', lg: '3Col' }} isHorizontal={false}>` dividido em grupos lógicos (ou 3 colunas balanceadas com `<Divider />`):
     * **Grupo 1 — AI & Extraction Engine:**
       * `Default extraction method`: `<Label color="blue" icon={<CpuIcon />}>Machine learning</Label>` (ou `LLM`).
       * `LLM model`: Se vazio/null, renderizar explicitamente `<span className="pf-v6-u-color-200"><em>{t('common.notConfigured')}</em></span>` (ou badge neutra `Not configured`) — **nunca deixar célula vazia em branco**.
       * `Cursor model`: Mesmo tratamento explícito para estado vazio (`Not configured`) ou `<CodeBlock>`/tag monoespaçada se preenchido.
     * **Grupo 2 — Identity & Localization:**
       * `Language`: Nome legível do idioma + badge do código (`English (en-US)`).
       * `Status`: `<Label color="green" icon={<CheckCircleIcon />}>Active</Label>` (ou `grey`/`red` conforme status real).
       * `Logo`: Miniatura (*thumbnail* `24px` arredondada) se houver logo enviado, ou `<Label isCompact variant="outline">No custom logo uploaded</Label>`.
     * **Grupo 3 — Audit & Metadata:**
       * `Created at`: Data formatada amigavelmente via `Intl.DateTimeFormat` no idioma ativo (ex.: `Dec 9, 2026, 5:35 PM` em `en-US` ou `09/12/2026 17:35` em `pt-BR`), envolvida em `<Tooltip content={rawIsoDate}>` para inspeção técnica precisa.
3. **Rodapé Informativo Opcional (`<CardFooter>`):**
   * `<Alert variant="info" isInline isPlain title={t('configurations.globalScopeNote')} />` informando que alterações de modelo padrão e idioma impactam novas execuções do Analyzer e geração de relatórios.

---

## 4. Critérios de Aceite e Qualidade (Definition of Done)

1. **Paridade Light / Dark / System:** Nenhum componente pode exibir fundo branco (`#fff`) quando `.pf-v6-theme-dark` estiver ativo no `<html>`, e todos os textos devem respeitar contraste WCAG AA.
2. **Integridade nos 4 Idiomas (`pt-BR`, `en-US`, `it-IT`, `es-ES`):** Todas as novas chaves criadas devem existir nos 4 arquivos de tradução sem fallback faltando e sem quebrar linhas de botões.
3. **Zero Regressão Funcional:** Todos os endpoints de API, estados de carregamento (`isLoading`), modais existentes, downloads de ZIP/Markdown e fluxos de execução do Harvester, Analyzer, Reports e Configurations devem continuar funcionando exatamente como antes.
4. **Testes Atualizados (`Vitest`):** Atualizar seletores de testes unitários/componentes que dependiam de textos antigos com erro de digitação (`Costumer` -> `Customer`) ou classes DOM antigas, garantindo `npm test` e `npm run build` (`tsc`) com 100% de aprovação.