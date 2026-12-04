import { expect, it, vi } from 'vitest';
import { lakebasePoolConfig } from '../../lib/lakebase';
it('obtém e reutiliza credencial Lakebase, renovando antes de expirar', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-29T12:00:00Z'));
  const request = vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/token') ? { access_token: 'workspace-secret' } : { token: 'db-secret', expire_time: new Date(Date.now() + 3600000).toISOString() }), { status: 200 }));
  const config = lakebasePoolConfig({ DATABRICKS_HOST: 'https://test.azuredatabricks.net', ARGUS_LAKEBASE_ENDPOINT: 'projects/p/branches/b/endpoints/e', PGHOST: 'db.test', PGUSER: 'service', PGDATABASE: 'argus', DATABRICKS_CLIENT_ID: 'client', DATABRICKS_CLIENT_SECRET: 'secret' }, request as unknown as typeof fetch);
  const password = config.password as () => Promise<string>;
  expect(await password()).toBe('db-secret'); await Promise.all([password(), password()]); expect(request).toHaveBeenCalledTimes(2);
  vi.setSystemTime(new Date('2026-09-29T12:56:00Z')); await password(); expect(request).toHaveBeenCalledTimes(4);
  expect(config.ssl).toEqual({ rejectUnauthorized: true }); vi.useRealTimers();
});
