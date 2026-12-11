import { resolve } from 'node:path';
export interface Config { root:string; production:boolean; authMode:'demo'|'databricks'; databaseUrl?:string; sqlitePath:string; host:string; port:number; databricksHost?:string; servingEndpoint?:string; databricksToken?:string; clientId?:string; clientSecret?:string; c3Group?:string; adminGroup?:string; uploadVolume?:string; knowledgeCorpusPath?:string; maxUploadBytes:number; appOrigin?:string; importJobId?:string; trustDatabricksAccountProxy?:boolean }
export function readConfig(env:NodeJS.ProcessEnv=process.env):Config {
 const root=resolve(env.ARGUS_ROOT??process.cwd()), production=env.NODE_ENV==='production', authMode=env.ARGUS_AUTH_MODE??(production?'databricks':'demo');
 if(authMode!=='demo'&&authMode!=='databricks')throw new Error('ARGUS_AUTH_MODE inválido.');
 const databricksHost=env.DATABRICKS_HOST?.replace(/\/$/,'');
 const config:Config={root,production,authMode,databaseUrl:env.DATABASE_URL,sqlitePath:resolve(root,env.ARGUS_SQLITE_PATH??'.data/argus.sqlite'),host:production?'0.0.0.0':'127.0.0.1',port:Number(env.DATABRICKS_APP_PORT??env.PORT??4100),databricksHost:databricksHost&&(/^https:\/\//.test(databricksHost)?databricksHost:`https://${databricksHost}`),servingEndpoint:env.ARGUS_SERVING_ENDPOINT,databricksToken:env.DATABRICKS_TOKEN,clientId:env.DATABRICKS_CLIENT_ID,clientSecret:env.DATABRICKS_CLIENT_SECRET,c3Group:env.ARGUS_C3_GROUP,adminGroup:env.ARGUS_ADMIN_GROUP,uploadVolume:env.ARGUS_UPLOAD_VOLUME,knowledgeCorpusPath:env.ARGUS_KNOWLEDGE_CORPUS_PATH,maxUploadBytes:Number(env.ARGUS_MAX_UPLOAD_MB??20)*1024*1024,appOrigin:env.ARGUS_APP_ORIGIN,importJobId:env.ARGUS_IMPORT_JOB_ID};
 const lakebaseConfigured=!!(env.PGHOST&&env.PGUSER&&env.PGDATABASE&&env.ARGUS_LAKEBASE_ENDPOINT&&env.DATABRICKS_CLIENT_ID&&env.DATABRICKS_CLIENT_SECRET);
 config.trustDatabricksAccountProxy=env.ARGUS_TRUST_DATABRICKS_ACCOUNT_PROXY==='true';
 if(!Number.isInteger(config.port)||config.port<0||config.port>65535)throw new Error('Porta HTTP inválida.');
 if(production&&(authMode!=='databricks'||(!config.databaseUrl&&!lakebaseConfigured)||!config.databricksHost||!config.uploadVolume||!config.adminGroup||!config.appOrigin))throw new Error('Produção exige ARGUS_AUTH_MODE databricks, DATABASE_URL ou Lakebase PG/OAuth, DATABRICKS_HOST, ARGUS_UPLOAD_VOLUME, ARGUS_ADMIN_GROUP e ARGUS_APP_ORIGIN; não existe fallback demonstrativo.');
 if(config.appOrigin&&!/^https?:\/\/[^/]+$/.test(config.appOrigin)||production&&config.appOrigin&&!config.appOrigin.startsWith('https://'))throw new Error('ARGUS_APP_ORIGIN deve ser uma origem válida e HTTPS em produção.');
 if(config.databricksHost&&!/^https:\/\/[^/]+$/.test(config.databricksHost))throw new Error('DATABRICKS_HOST deve ser a origem HTTPS do workspace.');
 if(config.uploadVolume&&!/^\/Volumes\/[^/]+\/[^/]+\/[^/]+(?:\/[^.][^]*)?$/.test(config.uploadVolume))throw new Error('ARGUS_UPLOAD_VOLUME deve começar com /Volumes/catalog/schema/volume.');
 if(production&&config.knowledgeCorpusPath&&!config.knowledgeCorpusPath.startsWith(`${config.uploadVolume?.replace(/\/$/,'')}/`))throw new Error('ARGUS_KNOWLEDGE_CORPUS_PATH deve ficar dentro do Volume configurado.');
 if(!Number.isSafeInteger(config.maxUploadBytes)||config.maxUploadBytes<1024||config.maxUploadBytes>100*1024*1024)throw new Error('Limite de upload inválido.');return config;
}
