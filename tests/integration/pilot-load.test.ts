import { expect, it } from 'vitest';
import { once } from 'node:events';
import { createApp } from '../../server/app';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import { readConfig } from '../../server/config';

it('200 cadastros e 20 sessões locais gravam planos distintos com isolamento', async () => {
  const seed = demoSeed(); const template = seed.users[0];
  seed.users = Array.from({ length: 200 }, (_, i) => ({ ...template, id: i === 0 ? 'u-owner' : `pilot-user-${i}`, name: `Piloto sintético ${i}`, email: `pilot-${i}@example.invalid`, groups: [], c3: false, admin: false }));
  const store = new SqliteStore(':memory:', seed); const app = createApp(store, readConfig({ ARGUS_ROOT: process.cwd() }));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address() as { port: number }; const base = `http://127.0.0.1:${address.port}/api`;
  try {
    const sessions = await Promise.all(Array.from({ length: 20 }, async (_, i) => {
      const userId = i === 0 ? 'u-owner' : `pilot-user-${i}`;
      const login = await fetch(base + '/demo/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) });
      expect(login.status).toBe(200); const cookie = login.headers.getSetCookie().at(-1)!.split(';')[0];
      const request = async (path: string, method = 'GET', body?: unknown) => fetch(base + path, { method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const bootstrap = await request('/bootstrap'); const b = await bootstrap.json(); expect(b.users).toHaveLength(200); expect(b.user.id).toBe(userId);
      const create = await request('/plans', 'POST', { name: `Plano sintético ${i}`, sopDate: '2028-01-01', classification: 'C2' }); expect(create.status).toBe(201);
      const plan = await create.json(); expect((await request(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(200);
      const document = structuredClone(plan.document); document.oprCards[0].text = `Sessão ${i}`;
      const save = await request(`/plans/${plan.id}`, 'PUT', { document, expectedVersion: 1, message: 'Teste local de 20 sessões' }); expect(save.status).toBe(200); expect((await save.json()).version).toBe(2);
      return { id: plan.id, request };
    }));
    for (let i = 0; i < sessions.length; i++) {
      expect((await sessions[i].request(`/plans/${sessions[(i + 1) % sessions.length].id}`)).status).toBe(404);
    }
    const created = await store.read(s => s.plans.filter(p => p.name.startsWith('Plano sintético')));
    expect(created).toHaveLength(20); expect(new Set(created.map(p => p.ownerId)).size).toBe(20);
    expect(created.every(p => p.version === 2)).toBe(true);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); await store.close(); }
});
