Leia `.github/copilot-instructions.md` antes de qualquer ação e siga todas as regras (especialmente anti-verbosidade, economia de tokens e disciplina de contexto).

Em seguida, leia e implemente com rigor a issue #<NUMERO_DA_ISSUE> no frontend.

# Regras de Execução
1. **Contexto mínimo:** inspecione apenas os arquivos diretamente afetados (`src/`, `package.json`, `tsconfig.json`, `vite.config.*` e `Containerfile`/chart Helm somente se a issue exigir). Ignore `node_modules/`, `dist/`, `build/`, `.next/`, `coverage/`, lockfiles, caches, metadados de IDE/VCS e dumps extensos.
2. **Escopo estrito e edições cirúrgicas:** altere somente o necessário para cumprir 100% dos critérios de aceite da issue. Não refatore código não relacionado e não quebre o contrato de APIs existentes.
3. **Conformidade Frontend & OpenShift:**
   - TypeScript estrito (proibido `any`; tipar `Props`, estados, hooks e payloads).
   - Componentes funcionais React, hooks customizados e `async`/`await` com tratamento explícito de erros em chamadas Node.js/API.
   - Respeitar *design tokens* PatternFly/Tailwind (Light e Dark Mode com contraste WCAG), acessibilidade (`aria-*`, tags semânticas), micro-interações e chaves i18n (sem strings hardcoded se o projeto usar i18n)[cite: 7].
   - Se tocar em container/deploy: build multi-stage rootless (Podman/UBI), `Deployment` (não `DeploymentConfig`) e `Route` respeitando SCC.
4. **Validação obrigatória antes de encerrar:** execute os comandos aplicáveis:
   - TypeScript / Build: `npx tsc --noEmit` e `npm run build` (e `npm test` se aplicável)
   - Helm (se alterado): `helm lint <chart>`

# Formato de Saída Final (ZERO narração, ZERO explicações, ZERO perguntas)
Responda **estritamente** com:
1. Arquivos alterados (1 linha por caminho).
2. Comando(s) de validação executados + `PASS`/`FAIL`.
3. Bloqueios ou erros (somente se existirem).
4. Resumo das alterações para o commit.