# Contexto Tecnológico
- Stack: Node.js, React, TypeScript (estrito), JavaScript (ES6+).
- Infraestrutura: Podman (substituto do Docker), Helm, Kubernetes, OpenShift.

# Diretrizes de Código (Frontend e Backend)
- Use TypeScript estrito: evite 'any', sempre defina interfaces e tipos para Props e APIs.
- Em React: prefira Componentes Funcionais, Hooks customizados e gerenciamento de estado nativo.
- Em Node.js: utilize programação assíncrona (async/await) com tratamento explícito de erros.
- **Acessibilidade (a11y):** Garanta tags semânticas (`<main>`, `<section>`, `<nav>`) e atributos ARIA adequados em elementos interativos.
- **Tipografia Dinâmica:** Utilize classes responsivas do Tailwind ou funções matemáticas de CSS como `clamp()` para garantir legibilidade em qualquer tamanho de tela.
- **Micro-interações:** Adicione estados de hover, focus e transições suaves (`transition-all duration-200`) em todos os botões e links para dar uma sensação nativa e fluida à aplicação.

# Diretrizes de Containers e Orquestração (Podman/K8s/OpenShift)
- Dockerfiles: configure builds multi-stage otimizados para imagens seguras e sem root.
- Helm: separe os valores (`values.yaml`) das definições dos templates.
- OpenShift: priorize objetos de implantação nativos como 'DeploymentConfig' ou 'Route' em vez de Ingress, respeitando as restrições de segurança (SCC - Security Context Constraints).

# Formato das Respostas
- Responda de forma direta e forneça apenas trechos de código relevantes.
- Evite explicações teóricas longas sobre Kubernetes ou React, a menos que solicitado.

# Internacionalização (i18n) — Obrigatória (`pt-BR`, `en-US`, `es-ES`, `it-IT`)
- **Zero strings hardcoded:** Todo texto visível ao usuário (títulos, labels, botões, placeholders, tooltips, mensagens de erro, estados vazios e atributos `aria-label`) deve vir exclusivamente das chaves i18n.
- **Paridade estrita nos 4 idiomas:** Sempre que criar, renomear ou remover uma chave de tradução, atualize simultaneamente os 4 locales: `pt-BR`, `en-US`, `es-ES` e `it-IT`. Nenhum locale pode ficar faltando chaves ou com texto no idioma errado (fallback em inglês vazando em `pt-BR`/`es-ES`/`it-IT`).
- **Formatação local:** Use `Intl.NumberFormat` / `Intl.DateTimeFormat` respeitando o locale ativo (`pt-BR`, `en-US`, `es-ES`, `it-IT`) para datas, horas, números e percentuais.
- **Layout resiliente:** Textos em `pt-BR`, `es-ES` e `it-IT` costumam ser mais longos que em `en-US` — evite larguras fixas rígidas que causem corte ou quebra de botões, tabelas e badges.
- **Consistência de termos:** Preserve nomes técnicos e acrônimos universais (ex.: `OpenShift`, `Pod`, `Deployment`, `Route`, `SCC`, `CPU`, `QoS`) sem traduções literais indevidas.

