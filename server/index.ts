import { readConfig } from './config.js';
import { PRODUCT_NAME } from '../shared/brand.js';
import { PostgresStore, SqliteStore } from './store.js';
import { localInitialState, loadKnowledge } from './seed.js';
import { createApp } from './app.js';
import { loadKnowledgeCorpus } from './knowledge-retrieval.js';
import { lakebasePoolConfig } from '../lib/lakebase.js';
const config=readConfig(),store=config.databaseUrl||config.production
  ? await PostgresStore.open(config.databaseUrl??lakebasePoolConfig(), { migrate: !config.production })
  : new SqliteStore(config.sqlitePath,config.authMode==='demo'?localInitialState():undefined);
await store.transact(state=>{loadKnowledge(state,config.root);for(const job of state.imports)if(job.status==='processing'&&!job.jobRunId){job.status='failed';job.error='Processamento interrompido por reinício. Reenvie o arquivo para retomar a revisão.';job.stage='Processamento interrompido';}});
const knowledgeCorpus=await loadKnowledgeCorpus(config);
const app=createApp(store,config,knowledgeCorpus),server=app.listen(config.port,config.host,()=>console.log(`${PRODUCT_NAME}: http://${config.host}:${config.port} · ${config.production?'Databricks':'demonstração local'} · ${store.kind} · ${knowledgeCorpus?.chunks.length??0} trechos documentais`));
async function shutdown(){await new Promise<void>(resolve=>server.close(()=>resolve()));await Promise.allSettled([...app.locals.pendingImports]);await store.close();process.exit(0);}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
