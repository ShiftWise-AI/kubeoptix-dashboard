# Anonimização de logs de aplicação

Implante primeiro o serviço de configurações com o contrato de
`anonymizeApplicationLogs` e o Harvester com `GET /collect/status/details`;
depois implante o dashboard. Os contratos são acompanhados em
ShiftWise-AI/kubeoptix-configurations#44 e ShiftWise-AI/kubeoptix-harvester#90.

O valor persistido em `/system-settings` é a fonte de verdade. O formulário
inicial do dashboard começa com a opção desligada e solicita confirmação para
ativá-la. O padrão do serviço para registros existentes e para o campo omitido
continua sendo `true`. A alteração salva aplica-se às próximas coletas; a
sanitização independente permanece ativa mesmo quando a anonimização está
desligada.

A anonimização pode alterar ou remover informações úteis e não garante a
proteção de todos os dados sensíveis. Revise os resultados antes de compartilhá-los.
Se a configuração estiver indisponível ou inválida, a coleta não é iniciada.
Se a anonimização falhar, os artefatos da coleta ficam indisponíveis: verifique
os serviços e tente novamente ou limpe a coleta.
