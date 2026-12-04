import express, { type NextFunction, type Request as ExpressRequest, type Response } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.js';
import { authMiddleware, identity } from '../../server/auth.js';
import { readConfig, type Config } from '../../server/config.js';
import { AppError } from '../../server/domain.js';
import { demoSeed } from '../fixtures/demo-seed';
import { SqliteStore } from '../../server/store.js';
import { registerUserPreferences } from '../../server/user-preferences.js';

const httpFetch = fetch;
const route = '/api/me/preferences';
const workspace = 'https://workspace.example.invalid';
const appOrigin = 'https://timeline.example.invalid';
let store: SqliteStore, directory: string, server: Server | undefined, base: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'argus-user-preferences-'));
  store = new SqliteStore(':memory:', demoSeed());
});

async function stop() {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    server = undefined;
  }
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await stop();
  await store.close();
  // The only on-disk database used here belongs to this test's temporary directory.
  await rm(directory, { recursive: true, force: true });
});

function corporateConfig(): Config {
  return readConfig({
    ARGUS_ROOT: directory, NODE_ENV: 'production', ARGUS_AUTH_MODE: 'databricks',
    DATABASE_URL: 'postgresql://not-contacted', DATABRICKS_HOST: workspace,
    ARGUS_UPLOAD_VOLUME: '/Volumes/main/argus/uploads', ARGUS_ADMIN_GROUP: 'ArgusAdmins',
    ARGUS_C3_GROUP: 'ArgusC3', ARGUS_APP_ORIGIN: appOrigin,
  });
}

// Route tests register the module independently of the coordinator's App edit.
// Origin rejection tests below exercise the real App middleware.
async function start(config = readConfig({ ARGUS_ROOT: directory }), options: { authenticated?: boolean; fullApp?: boolean } = {}) {
  const app = options.fullApp ? createApp(store, config) : express();
  if (!options.fullApp) {
    const auth = authMiddleware(config, store);
    app.use(express.json());
    if (options.authenticated !== false) app.use('/api', auth.middleware);
    if (config.authMode === 'demo') app.post('/api/test/session', (req, res) => {
      auth.setCookie(res, req.body.userId);
      res.json({});
    });
    registerUserPreferences(app, store);
    app.get('/api/test/identity', (req, res) => res.json({ user: identity(req).user }));
    app.use((error: unknown, _req: ExpressRequest, res: Response, _next: NextFunction) => {
      if (error instanceof AppError) return res.status(error.status).json({ error: { code: error.code } });
      if (error instanceof SyntaxError) return res.status(400).json({ error: { code: 'invalid_json' } });
      return res.status(500).json({ error: { code: 'internal' } });
    });
  }
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server!.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function client(headers: Record<string, string> = {}) {
  let cookie = '';
  return async (method = 'GET', body?: unknown, path = route) => {
    const response = await httpFetch(base + path, {
      method, headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies[cookies.length - 1].split(';')[0];
    return { status: response.status, value: await response.json() };
  };
}

async function demoClient(userId: string) {
  const request = client();
  expect((await request('POST', { userId }, '/api/test/session')).status).toBe(200);
  return request;
}

interface Profile {
  id: string; userName: string; displayName: string; active: boolean;
  groups: { display: string }[]; preferences?: unknown;
}

function mockProfiles(profiles: Record<string, Profile>) {
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) !== `${workspace}/api/2.0/preview/scim/v2/Me`) throw new Error('Unexpected remote request');
    const token = new Headers(init?.headers).get('Authorization')?.replace(/^Bearer /, '') ?? '';
    return profiles[token] ? Response.json(profiles[token]) : new Response('{}', { status: 401 });
  }));
}

const profile = (id: string, name = 'Corporate User'): Profile => ({
  id, userName: `${id}@example.invalid`, displayName: name, active: true,
  groups: [{ display: 'ArgusC3' }, { display: 'ArgusAdmins' }],
});

describe('Preferências do usuário autenticado', () => {
  it('persiste idiomas por usuário e não altera identidade, autorizações, planos ou versões', async () => {
    await start();
    const owner = await demoClient('u-owner'), reader = await demoClient('u-reader');
    const before = await store.read(state => structuredClone(state));
    expect(await owner()).toEqual({ status: 200, value: { preferences: { language: 'pt-BR' } } });
    expect(await owner('PATCH', { language: 'en' })).toEqual({ status: 200, value: { preferences: { language: 'en' } } });
    expect(await reader('PATCH', { language: 'it' })).toEqual({ status: 200, value: { preferences: { language: 'it' } } });
    expect((await owner()).value.preferences.language).toBe('en');
    expect((await reader('GET', undefined, route + '?userId=u-owner')).value.preferences.language).toBe('it');
    const after = await store.read(state => structuredClone(state));
    before.users.find(user => user.id === 'u-owner')!.preferences = { language: 'en' };
    before.users.find(user => user.id === 'u-reader')!.preferences = { language: 'it' };
    expect(after).toEqual(before);
  });

  it.each(['pt-BR', 'en', 'it'])('aceita o idioma contratual %s', async language => {
    await start();
    const request = await demoClient('u-reader');
    expect(await request('PATCH', { language })).toEqual({ status: 200, value: { preferences: { language } } });
  });

  it.each([
    {}, null, [], 'en', 12, { language: null }, { language: 1 }, { language: {} },
    { language: ['en'] }, { language: 'fr' }, { language: 'en-US' }, { language: 'EN' },
    { language: ' en ' }, { language: 'en', userId: 'u-owner' },
    { language: 'en', admin: true }, { language: 'en', groups: ['ArgusAdmins'] },
    { language: 'it', preferences: { language: 'en' } },
    { language: 'en', name: 'Forged' }, { language: 'en', c3: true },
  ])('rejeita payload inválido ou campos adicionais sem qualquer gravação: %j', async body => {
    await start();
    const request = await demoClient('u-reader'), before = await store.read(state => structuredClone(state));
    const result = await request('PATCH', body);
    expect(result.status).toBe(body === null || typeof body === 'string' || typeof body === 'number' ? 400 : 422);
    expect(await store.read(state => state)).toEqual(before);
  });

  it('rejeita body ausente e JSON malformado sem alterar preferências', async () => {
    await start();
    const request = await demoClient('u-owner');
    await request('PATCH', { language: 'it' });
    const before = await store.read(state => structuredClone(state));
    expect((await request('PATCH')).status).toBe(422);
    const malformed = await httpFetch(base + route, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"language":' });
    expect(malformed.status).toBe(400);
    expect(await store.read(state => state)).toEqual(before);
  });

  it.each([undefined, null, {}, { language: 'fr' }, { language: 42 }, { language: 'it', admin: true }])(
    'normaliza preferência legada na leitura sem gravar: %j', async preferences => {
      await store.transact(state => { Object.assign(state.users[0], { preferences }); });
      await start();
      const before = await store.read(state => structuredClone(state));
      expect(await client()()).toEqual({ status: 200, value: { preferences: { language: preferences?.language === 'it' ? 'it' : 'pt-BR' } } });
      expect(await store.read(state => state)).toEqual(before);
    },
  );

  it('nega leitura e escrita quando não existe identidade autenticada', async () => {
    await start(undefined, { authenticated: false });
    const before = await store.read(state => structuredClone(state)), request = client();
    expect((await request()).status).toBe(401);
    expect((await request('PATCH', { language: 'en' })).status).toBe(401);
    expect(await store.read(state => state)).toEqual(before);
  });

  it('nega usuário da sessão removido do armazenamento', async () => {
    await start();
    const request = await demoClient('u-reader');
    await store.transact(state => { state.users = state.users.filter(user => user.id !== 'u-reader'); });
    expect((await request()).status).toBe(401);
    expect((await request('PATCH', { language: 'en' })).status).toBe(401);
  });

  it('reconecta após reiniciar SQLite e autenticação com nome e grupos alterados', async () => {
    await store.close();
    const database = join(directory, 'preferences.sqlite');
    store = new SqliteStore(database, demoSeed());
    await start();
    const request = await demoClient('u-reader');
    await request('PATCH', { language: 'it' });
    await store.transact(state => {
      const user = state.users.find(user => user.id === 'u-reader')!;
      user.name = 'Novo nome'; user.groups = ['novo-grupo'];
    });
    await stop(); await store.close();
    store = new SqliteStore(database, demoSeed());
    await start();
    const reconnected = await demoClient('u-reader');
    expect((await reconnected()).value).toEqual({ preferences: { language: 'it' } });
    expect((await reconnected('GET', undefined, '/api/test/identity')).value.user).toMatchObject({ id: 'u-reader', name: 'Novo nome', groups: ['novo-grupo'], preferences: { language: 'it' } });
    expect((await (await demoClient('u-owner'))()).value.preferences.language).toBe('pt-BR');
  });
});

describe('Preferências independentes do perfil corporativo', () => {
  it('preserva preferência após reinício/reprovisionamento e reflete o cadastro persistido na identidade', async () => {
    await store.close();
    const database = join(directory, 'corporate.sqlite');
    store = new SqliteStore(database, demoSeed());
    const profiles = { owner: profile('u-owner'), reader: profile('u-reader') };
    profiles.owner.preferences = { language: 'it', admin: true };
    mockProfiles(profiles);
    await start(corporateConfig());
    const owner = client({ 'x-forwarded-access-token': 'owner' }), reader = client({ 'x-forwarded-access-token': 'reader' });
    expect((await owner()).value.preferences.language).toBe('pt-BR');
    expect(await store.read(state => state.users.find(user => user.id === 'u-owner')!.preferences)).toBeUndefined();
    expect((await owner('PATCH', { language: 'en' })).status).toBe(200);
    expect((await reader('PATCH', { language: 'it' })).status).toBe(200);
    await stop(); await store.close();
    store = new SqliteStore(database, demoSeed());
    profiles.owner = { ...profile('u-owner', 'Renamed Corporate User'), groups: [], preferences: { language: 'pt-BR' } };
    await start(corporateConfig());
    expect((await owner()).value.preferences.language).toBe('en');
    expect((await reader()).value.preferences.language).toBe('it');
    const returned = (await owner('GET', undefined, '/api/test/identity')).value.user;
    expect(returned).toMatchObject({ id: 'u-owner', name: 'Renamed Corporate User', groups: [], c3: false, admin: false, preferences: { language: 'en' } });
    expect(returned).toEqual(await store.read(state => state.users.find(user => user.id === 'u-owner')));
  });

  it('reprovisiona preferência legada inválida com o padrão e ignora preferências SCIM', async () => {
    await store.transact(state => { Object.assign(state.users[0], { preferences: { language: 'fr', admin: true } }); });
    mockProfiles({ owner: { ...profile('u-owner'), preferences: { language: 'it' } } });
    await start(corporateConfig());
    const result = await client({ 'x-forwarded-access-token': 'owner' })('GET', undefined, '/api/test/identity');
    expect(result.value.user.preferences).toEqual({ language: 'pt-BR' });
    expect(await store.read(state => state.users[0].preferences)).toEqual({ language: 'pt-BR' });
  });

  it('cadastra nova identidade corporativa sem importar preferências SCIM nem herdar de outra pessoa', async () => {
    await store.transact(state => { state.users[0].preferences = { language: 'it' }; });
    mockProfiles({ newcomer: { ...profile('new-user'), preferences: { language: 'en' } } });
    await start(corporateConfig());
    const request = client({ 'x-forwarded-access-token': 'newcomer' });
    expect((await request()).value.preferences.language).toBe('pt-BR');
    expect(await store.read(state => state.users.find(user => user.id === 'new-user')!.preferences)).toBeUndefined();
    expect((await request('PATCH', { language: 'en' })).status).toBe(200);
    expect(await store.read(state => state.users[0].preferences)).toEqual({ language: 'it' });
  });

  it('ignora headers de outra identidade e nega payload forjado sem tocar outra pessoa ou planos', async () => {
    mockProfiles({ reader: { ...profile('u-reader'), groups: [] } });
    await start(corporateConfig());
    const reader = client({ 'x-forwarded-access-token': 'reader', 'x-forwarded-user': 'u-owner', 'x-argus-user-id': 'u-owner', 'x-argus-c3': 'true' });
    await reader();
    const before = await store.read(state => structuredClone(state));
    expect((await reader('PATCH', { language: 'it', userId: 'u-owner' })).status).toBe(422);
    expect((await reader('PATCH', { language: 'fr' })).status).toBe(422);
    expect(await store.read(state => state)).toEqual(before);
    expect((await reader('PATCH', { language: 'it' })).status).toBe(200);
    before.users.find(user => user.id === 'u-reader')!.preferences = { language: 'it' };
    expect(await store.read(state => state)).toEqual(before);
  });

  it('nega token ausente, inválido e identidade corporativa inativa', async () => {
    mockProfiles({ inactive: { ...profile('u-owner'), active: false } });
    await start(corporateConfig());
    const before = await store.read(state => structuredClone(state));
    const deniedHeaders: Record<string, string>[] = [
      { Cookie: 'argus_demo=u-owner', 'x-forwarded-user': 'u-owner' },
      { 'x-forwarded-access-token': 'invalid' }, { 'x-forwarded-access-token': 'inactive' },
    ];
    for (const headers of deniedHeaders) {
      const request = client(headers);
      expect((await request()).status).toBe(401);
      expect((await request('PATCH', { language: 'en' })).status).toBe(401);
    }
    expect(await store.read(state => state)).toEqual(before);
  });

  const deniedOrigins: Record<string, string>[] = [{ Origin: 'https://attacker.example.invalid' }, { Origin: 'http://127.0.0.1:5173' }, { Origin: appOrigin, 'sec-fetch-site': 'cross-site' }];
  it.each(deniedOrigins)(
    'o App corporativo nega escrita com origem proibida antes da autenticação: %j', async headers => {
      mockProfiles({ owner: profile('u-owner') });
      await start(corporateConfig(), { fullApp: true });
      const before = await store.read(state => structuredClone(state));
      expect((await client({ ...headers, 'x-forwarded-access-token': 'owner' })('PATCH', { language: 'en' })).status).toBe(403);
      expect(fetch).not.toHaveBeenCalled();
      expect(await store.read(state => state)).toEqual(before);
    },
  );
});
