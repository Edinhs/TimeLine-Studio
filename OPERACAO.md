# Operação do TimeLine Studio

## Banco e histórico

O armazenamento v2 tem tabelas próprias para usuários, planos, programas, pastas, versões, permissões, importações, riscos e os demais registros do aplicativo. Colunas geradas extraem os campos de consulta e permitem índices, unicidade de versão por plano e chaves estrangeiras para as relações principais. Documentos PDP, layouts de apresentação e outros dados estruturados permanecem em JSON para preservar as versões existentes e os contratos da aplicação.

O registro `schema_migrations` identifica a versão instalada. O migrador v2 lê a tabela legada, copia os registros e bloqueia escritas na origem dentro da mesma transação. Os vínculos e os grupos são derivados do conteúdo atual. No PostgreSQL, o migrador encontra tanto a instalação feita pelo SQL histórico em `public` quanto a criada pelo servidor em `argus`. Se houver registros nos dois lugares, a instalação é interrompida para permitir reconciliação. O arquivo `migrations/001-initial.sql` descreve a estrutura histórica. Use `npm run db:migrate` nas novas instalações.

A auditoria registra ação, autoria, origem, instante, alvo e, quando disponíveis, versão e alterações de campo. Uma falha na transação cancela a operação e seu evento. Alterações e exclusões de eventos existentes são bloqueadas pelo aplicativo e por gatilhos do banco. O proprietário técnico e os administradores do banco controlam os gatilhos. Separe a identidade de migração da identidade de execução. Trate o histórico com a mesma classificação dos registros auditados.

## Integração entre projetos

No PostgreSQL, `argus.integration_plans_v1` expõe metadados de planos C1 e `argus.integration_plan_programs_v1` expõe vínculos entre planos C1 e programas C1. Em SQLite, os nomes correspondentes são `argus_integration_plans_v1` e `argus_integration_plan_programs_v1`. O campo `sop_date` é texto no formato ISO `AAAA-MM-DD` e pode estar vazio. `created_at` e `updated_at` contêm carimbos ISO em UTC. As visões deixam de listar um registro se ele deixar de ser C1.

Exemplo de permissões para uma identidade de integração já criada pelo administrador.

~~~sql
GRANT USAGE ON SCHEMA argus TO timeline_integracao;
GRANT SELECT ON argus.integration_plans_v1, argus.integration_plan_programs_v1 TO timeline_integracao;

SELECT id, name, status, version, sop_date, updated_at
FROM argus.integration_plans_v1
ORDER BY updated_at DESC, id;
~~~

A API autenticada aplica as autorizações do aplicativo para dados de uso interno ou restrito. `GET /api/plans/:id/export-data` fornece o documento e os dados de exportação ao usuário autorizado. Uma sincronização deve detectar registros que saíram da visão e removê-los no destino. Use os IDs como referência estável, inclusive quando os nomes mudarem.

## Homologação e publicação no Databricks

1. Vincule o Volume de uploads e o Lakebase Autoscaling ao aplicativo. Monte o `app.yaml` do ambiente usando `app.example.yaml`. Para PostgreSQL externo, configure `DATABASE_URL` por um segredo e TLS com verificação do servidor. [Recursos e variáveis de ambiente no Azure Databricks](https://learn.microsoft.com/en-us/azure/databricks/dev-tools/databricks-apps/environment-variables)
2. Configure a autorização de usuário no Databricks Apps. Valide o acesso ao perfil SCIM e a resolução dos grupos corporativos. A opção `ARGUS_TRUST_DATABRICKS_ACCOUNT_PROXY=true` permite contas sem perfil no workspace quando o SCIM responde 403 ou 404. Habilite-a apenas com o app acessível exclusivamente pelo proxy gerenciado. [Autorização no Databricks Apps](https://learn.microsoft.com/en-us/azure/databricks/dev-tools/databricks-apps/auth)
3. Ensaie a migração em uma cópia restaurável do banco. Para a troca de versão, pare os escritores antigos e faça um snapshot do Lakebase ou um `pg_dump` do PostgreSQL. Preserve também os arquivos do Volume. Execute `npm ci` e `npm run db:migrate` pelo pipeline de implantação ou pelo terminal autorizado, com a identidade que possui as tabelas legadas e pode criar o esquema `argus`.
4. Configure as permissões do papel PostgreSQL usado pelo aplicativo. Execute o SQL abaixo como proprietário do esquema e substitua `timeline_app` pelo papel de execução. Conceda conexão no banco quando necessário.
5. Faça o deploy pela revisão validada. A inicialização em produção verifica a versão da base e o Databricks executa o build do Node.js. Valide `/api/health`, login de um usuário comum e de um membro C3, criação e autosave de um plano de teste, histórico, uso do Volume e integração SQL com o papel de leitura. Quando configurados no ambiente, verifique também Lakeflow e Model Serving. [Publicação de aplicativos Node.js no Azure Databricks](https://learn.microsoft.com/en-us/azure/databricks/dev-tools/databricks-apps/deploy)

~~~sql
GRANT USAGE ON SCHEMA argus TO timeline_app;
GRANT SELECT ON argus.schema_migrations TO timeline_app;
GRANT SELECT, UPDATE ON argus.write_guard TO timeline_app;
GRANT SELECT, INSERT ON argus.audit_event TO timeline_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA argus TO timeline_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  argus.user_account, argus.program, argus.folder, argus.plan, argus.plan_grant,
  argus.edit_lock, argus.plan_version, argus.baseline, argus.scenario, argus.dependency,
  argus.deliverable, argus.risk, argus.import_job, argus.proposal,
  argus.notification, argus.knowledge_item, argus.access_request,
  argus.risk_history, argus.plan_governance TO timeline_app;
~~~

## Backup e reversão

Para o SQLite, `npm run backup -- --output backups/timeline.json` exporta o estado em leitura, inclusive para o formato legado. `npm run backup -- --restore backups/timeline.json --target backups/restaurado.sqlite` valida o SHA-256 e restaura em um arquivo novo, sem reservas de edição. O backup lógico contém dados classificados. Os arquivos importados são armazenados à parte. Para PostgreSQL em produção, use snapshot ou dump para preservar também permissões e estruturas do banco.

Se a troca falhar, use uma instância restaurada do snapshot anterior juntamente com a versão anterior do app. Se já houver escritas no esquema v2, preserve essa base para reconciliar as alterações antes de redirecionar o tráfego. As tabelas legadas congeladas refletem o momento da migração.
