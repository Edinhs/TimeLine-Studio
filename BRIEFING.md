# Briefing do TimeLine Studio

Atualizado em 11 de dezembro de 2026.

## Objetivo

O TimeLine Studio reúne cronogramas PDP, programas, marcos, riscos e entregáveis em um ambiente compartilhado. As equipes podem importar cronogramas, revisar o conteúdo antes de incorporá-lo ao plano, acompanhar versões e preparar apresentações OPR. Esta entrega prepara a publicação com um banco auditável e caminhos definidos para integração e recuperação.

## O que entra nesta entrega

- O esquema v2 separa os registros em tabelas por domínio, mantém os documentos de planejamento em JSON e migra as bases legadas de SQLite e PostgreSQL. Planos, versões e permissões continuam disponíveis pelos fluxos existentes.
- O editor registra alterações reais do autosave na trilha de auditoria, preserva a versão publicada e rejeita gravações feitas sobre um rascunho desatualizado.
- A aplicação valida a identidade corporativa pelo SCIM. A compatibilidade com contas sem perfil no workspace exige configuração explícita no proxy gerenciado.
- A importação de Gantt em PDF aproveita primeiro o texto do documento. O OCR continua disponível para casos em que a leitura nativa é insuficiente.
- Projetos integradores podem consultar metadados C1 pelas visões SQL versionadas com um papel de leitura. O acesso ao documento completo passa pela API autenticada e pelas permissões do plano.

## Situação e aceite

A versão técnica está no pull request de publicação. O GitHub Actions aprovou 1.130 testes em 90 arquivos, o build de produção e a compilação do worker Python. A execução usa Node.js 22 e PostgreSQL 17. A auditoria de dependências reportou zero vulnerabilidades naquela execução. [Pull request #1](https://github.com/Edinhs/TimeLine-Studio/pull/1) · [Evidência da validação técnica](https://github.com/Edinhs/TimeLine-Studio/actions/runs/48843551521)

O deploy definitivo está pendente de homologação no workspace Databricks de destino. O aceite operacional requer:

1. Confirmar o Lakebase, o Volume de uploads, os grupos corporativos e os papéis de migração e execução.
2. Validar a migração e a recuperação sobre uma cópia restaurável, conferindo planos, versões, auditoria e acesso aos arquivos.
3. Validar login, permissões por classificação, autosave e histórico. Testar também a visão SQL com a credencial de integração e os serviços opcionais habilitados no ambiente.
4. Medir a capacidade com volume de dados e simultaneidade representativos. O piloto automatizado de 20 sessões usa SQLite local.

Consulte o [relatório de revisão](RELATORIO-REVISAO.md) para os achados e o [guia de operação](OPERACAO.md) para os procedimentos de migração, homologação e reversão.
