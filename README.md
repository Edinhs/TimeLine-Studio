# TimeLine Studio

Aplicação de planejamento com programas, PDP, diagramas de cronograma, OPR, importação, exportação e gestão de riscos. A interface usa React e TypeScript. O servidor usa Express, SQLite no ambiente local e PostgreSQL na implantação configurada.

## Execução local

Requer Node.js 22.13 ou superior. Na raiz do projeto, execute:

~~~powershell
npm ci
npm run build
npm start
~~~

Acesse [TimeLine Studio](http://127.0.0.1:4100). A instalação local cria um banco vazio e uma identidade fictícia para abrir a interface. Planos, programas, documentos e demais registros operacionais são inseridos durante o uso. O banco e os arquivos enviados ficam em .data/.

Para desenvolvimento, execute npm run dev e npm run dev:web em terminais separados. A interface de desenvolvimento usa a porta 5173. Para rodar a suíte automatizada, use npm test.

## Configuração

O arquivo .env.example lista as variáveis disponíveis. Defina os valores no ambiente do processo. O arquivo app.example.yaml é um modelo para configurar recursos do Databricks.

A base documental e o catálogo oficial de veículos são opcionais. O código vem com catálogo vazio. A galeria de ilustrações e o envio de imagens continuam disponíveis. A pasta tests/ contém somente exemplos sintéticos usados pela suíte automatizada.

## Importação de cronogramas visuais

Em **Importações**, envie um PDF, PPTX ou uma imagem PNG/JPEG. Para gráficos com eixo mensal reconhecido, o rascunho usa a posição das barras e dos marcos para estimar as datas. Confira os itens no original e edite o cronograma antes de salvar em **Planos**.

Imagens e PDFs digitalizados usam o OCR do Windows com um idioma de reconhecimento instalado ou o executável `tesseract` no PATH em outros sistemas. O Model Serving ou Lakeflow configurado pode interpretar arquivos que a leitura local não reconhece. A montagem manual fica disponível na tela da importação.

## Deploy no Databricks

Use a pasta que contém o `package.json` e o `package-lock.json` como raiz do app. Use `app.example.yaml` como base para o `app.yaml` do ambiente e vincule os recursos descritos em `.env.example`.

O Databricks instala as dependências, executa `npm run build` e inicia o servidor com `npm start`. Antes da primeira inicialização, aplique `npm run db:migrate` à base PostgreSQL do ambiente com a identidade de migração. O [guia de operação](OPERACAO.md) documenta permissões, integração, validação e recuperação.

O banco `.data/`, as dependências `node_modules/`, o build `dist/`, os backups e os resultados de teste ficam fora do repositório. O GitHub Actions executa o build, a suíte com PostgreSQL 17 e a análise das dependências a cada envio.
