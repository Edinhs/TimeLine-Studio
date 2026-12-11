# TimeLine Studio

Aplicação de planejamento com programas, PDP, diagramas de cronograma, OPR, importação, exportação e gestão de riscos. A interface usa React e TypeScript. O servidor usa Express, SQLite no ambiente local e PostgreSQL na implantação configurada.

## Documentação

- [Briefing da entrega](BRIEFING.md) para objetivo, escopo, validação e critérios de aceite.
- [Guia de operação](OPERACAO.md) para configuração, auditoria, integração SQL, deploy e recuperação.
- [Relatório de revisão](RELATORIO-REVISAO.md) para achados, correções e resultados dos testes.

## Execução local

Requer Node.js 22.13 ou superior. Na raiz do projeto, execute os comandos abaixo.

~~~powershell
npm ci
npm run build
npm start
~~~

Acesse [TimeLine Studio](http://127.0.0.1:4100). Uma instalação nova usa uma identidade fictícia e começa sem planos nem programas. O banco e os arquivos enviados ficam em `.data/`. Ao atualizar uma instalação existente, faça um backup antes de iniciar a nova versão. O servidor aplica a migração do SQLite na abertura.

Para desenvolvimento, execute `npm run dev` e `npm run dev:web` em terminais separados. A interface de desenvolvimento usa a porta 5173.

## Configuração

O arquivo [`.env.example`](.env.example) lista as variáveis disponíveis. Defina os valores no ambiente do processo. Use [`app.example.yaml`](app.example.yaml) como modelo dos recursos do Databricks.

A base documental e o catálogo oficial de veículos são opcionais. O código vem com catálogo vazio. A galeria de ilustrações e o envio de imagens continuam disponíveis. A pasta tests/ contém somente exemplos sintéticos usados pela suíte automatizada.

## Importação de cronogramas visuais

Em **Importações**, envie um PDF, PPTX ou uma imagem PNG/JPEG. Para gráficos com eixo mensal reconhecido, o rascunho usa a posição das barras e dos marcos para estimar as datas. Confira os itens no original e edite o cronograma antes de salvar em **Planos**.

Para reconstruir gráficos em PDF, a aplicação tenta primeiro o texto do próprio documento. Imagens e PDFs digitalizados usam o OCR do Windows com um idioma de reconhecimento instalado ou o executável `tesseract` no PATH em outros sistemas. O Model Serving ou Lakeflow configurado pode interpretar arquivos que a leitura local não reconhece. A montagem manual fica disponível na tela da importação.

## Testes

Execute `npm test` para rodar a suíte local. Para incluir os cenários de PostgreSQL, defina `ARGUS_TEST_POSTGRES_URL` com a conexão de uma instância PostgreSQL 17 de testes. A credencial precisa poder criar bases temporárias e um papel de leitura utilizado pelos testes. O GitHub Actions executa a suíte completa em pull requests e envios à branch `main`, além do build, da compilação sintática do worker Python e da auditoria do npm. [Workflow de verificação](.github/workflows/verify.yml)

## Deploy no Databricks

Use a pasta que contém o `package.json` e o `package-lock.json` como raiz do app. Use `app.example.yaml` como base para o `app.yaml` do ambiente e vincule os recursos descritos em `.env.example`.

O Databricks instala as dependências, executa `npm run build` e inicia o servidor com `npm start`. Antes da primeira inicialização, aplique `npm run db:migrate` à base PostgreSQL do ambiente com a identidade de migração. O [guia de operação](OPERACAO.md) documenta permissões, integração, validação e recuperação.

O banco `.data/`, as dependências `node_modules/`, o build `dist/`, os backups e os resultados de teste ficam fora do repositório.
