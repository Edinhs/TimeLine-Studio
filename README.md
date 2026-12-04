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
