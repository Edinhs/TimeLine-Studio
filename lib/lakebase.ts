import type { PoolConfig } from 'pg';

/** Lakebase Autoscaling REST authentication; no credentials enter logs or files. */
export function lakebasePoolConfig(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): PoolConfig {
  const rawHost = env.DATABRICKS_HOST?.replace(/\/$/, '');
  const host = rawHost && (/^https:\/\//.test(rawHost) ? rawHost : `https://${rawHost}`), endpoint = env.ARGUS_LAKEBASE_ENDPOINT;
  if (!host || !/^https:\/\/[^/]+$/.test(host) || !endpoint || !/^projects\/[^/]+\/branches\/[^/]+\/endpoints\/[^/]+$/.test(endpoint) || !env.PGHOST || !env.PGUSER || !env.PGDATABASE || !env.DATABRICKS_CLIENT_ID || !env.DATABRICKS_CLIENT_SECRET) {
    throw new Error('Lakebase exige endpoint, PGHOST/PGUSER/PGDATABASE e credenciais OAuth injetadas pelo Databricks.');
  }
  let cached: { token: string; expiresAt: number } | undefined;
  let pending: Promise<string> | undefined;
  async function obtain(): Promise<string> {
    const oauth = await fetcher(host + '/oidc/v1/token', { method: 'POST', headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(env.DATABRICKS_CLIENT_ID + ':' + env.DATABRICKS_CLIENT_SECRET).toString('base64')
    }, body: 'grant_type=client_credentials&scope=all-apis', signal: AbortSignal.timeout(30000) });
    if (!oauth.ok) throw new Error('Falha na autenticação OAuth da aplicação.');
    const access = await oauth.json() as { access_token?: string };
    if (!access.access_token) throw new Error('Resposta OAuth sem credencial.');
    const result = await fetcher(host + '/api/2.0/postgres/credentials', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + access.access_token }, body: JSON.stringify({ endpoint }), signal: AbortSignal.timeout(30000) });
    if (!result.ok) throw new Error('Falha ao obter credencial do Lakebase.');
    const credential = await result.json() as { token?: string; expire_time?: string };
    const expiresAt = Date.parse(credential.expire_time || '');
    if (!credential.token || !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60000) throw new Error('Credencial Lakebase inválida ou expirada.');
    cached = { token: credential.token, expiresAt }; return credential.token;
  }
  const password = async () => {
    if (cached && cached.expiresAt > Date.now() + 5 * 60000) return cached.token;
    if (!pending) pending = obtain().finally(() => { pending = undefined; });
    return pending;
  };
  return { host: env.PGHOST, port: Number(env.PGPORT || 5432), user: env.PGUSER, database: env.PGDATABASE,
    password, application_name: env.PGAPPNAME || 'argus', ssl: { rejectUnauthorized: true },
    max: 10, connectionTimeoutMillis: 60000, idleTimeoutMillis: 900000, maxLifetimeSeconds: 3000 };
}
