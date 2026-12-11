# Relatório de revisão e preparação para publicação

Revisão de 11 de dezembro de 2026.

## Achados e correções

| Prioridade | Achado | Correção |
| --- | --- | --- |
| Alta | O SQL histórico criava tabelas no esquema `public`, enquanto a aplicação inicializava e lia as tabelas do esquema `argus`. Uma implantação podia iniciar com uma base vazia apesar de já haver registros. | A migração v2 detecta as duas origens, preserva os registros em uma transação e interrompe a execução se ambas contiverem dados. A aplicação de produção exige o esquema atualizado. |
| Alta | As alterações feitas pelo autosave ficavam fora da trilha de auditoria. Os autosaves também podiam repetir gravações e sobrescrever alterações de outra aba com a mesma versão. | O autosave registra alterações reais, preserva a versão publicada e verifica o carimbo do rascunho enviado pelo editor. A interface encerra o ciclo ao receber a confirmação e mantém disponível o salvamento de uma nova versão. |
| Alta | Com os cabeçalhos encaminhados, a autenticação podia recorrer à identidade do proxy após rejeição do token pelo SCIM. | A aplicação rejeita token inválido e perfil inativo. A compatibilidade com contas sem perfil no workspace exige habilitação explícita e aceita somente as respostas 403 e 404, sem atribuir C3 ou administração. |
| Média | O banco misturava planos, usuários, eventos de auditoria e outros registros na mesma tabela JSON. As projeções de vínculo exigiam sincronização manual. | O esquema v2 usa uma tabela por coleção, chaves estrangeiras para as principais relações, índices e visões derivadas do conteúdo atual. Os dados de integração usam duas visões versionadas para metadados C1. |
| Média | A auditoria aceitava alterações nos próprios registros e podia copiar dados binários embutidos para o histórico. | A auditoria é gravada na mesma transação da operação. Atualizações e exclusões são bloqueadas pelo armazenamento e por gatilhos. Conteúdo binário em novos deltas usa SHA-256. |
| Média | A exportação do backup SQLite podia modificar o banco durante a abertura. A restauração escrevia diretamente no destino. | O backup SQLite lê o formato antigo e o atual sem migrar a origem. A restauração verifica o hash, fecha o banco temporário e publica o arquivo apenas quando o destino está livre. |
| Média | A leitura de um Gantt em PDF com pouco texto descartava os rótulos nativos antes de tentar o OCR. O teste também dependia da fonte Arial instalada no sistema. | A importação tenta reconstruir o Gantt com o texto do PDF antes de chamar o OCR. O teste usa uma fonte distribuída com o projeto. |

## Verificações

- O GitHub Actions aprovou o build de produção do TypeScript e Vite, 1.130 testes em 90 arquivos com SQLite e PostgreSQL 17 e a compilação sintática do worker Python. A auditoria do npm reportou zero vulnerabilidades na execução do commit `9a2c67d`. [Resultados da execução](https://github.com/Edinhs/TimeLine-Studio/actions/runs/48843551521)
- Os cenários de migração exercitam banco novo, formato legado, reexecução, origens PostgreSQL conflitantes, concorrência, rollback, chaves estrangeiras, trilha de auditoria e isolamento das visões de integração.
- A atualização também foi ensaiada em uma cópia do SQLite existente, com preservação dos registros e verificações de integridade.
- O workflow de CI usa Node.js 22, a versão do ambiente Databricks.

## Pendências de homologação

A confirmação operacional depende de um workspace Databricks com identidade de migração, Lakebase, Volume e grupos configurados. Rode o ensaio no ambiente de homologação e valide os recursos externos contratados para a implantação, inclusive Lakeflow e Model Serving quando aplicáveis. [Guia de operação](OPERACAO.md)

Cada operação de armazenamento ainda carrega o estado usado pelo domínio e o PostgreSQL serializa as escritas. O teste existente de 20 sessões cobre SQLite local. A capacidade de produção deve ser medida com volume e simultaneidade representativos. O Vite também sinaliza bundles individuais superiores a 500 kB.
