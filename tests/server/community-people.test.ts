import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppState, Classification, Plan, User } from '../../shared/types';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { blankDocument } from '../../server/domain';
import { emptyState, SqliteStore } from '../../server/store';

let server: Server, store: SqliteStore, base: string, directory: string;
const user = (id: string, name: string, department: string, c3 = false, groups: string[] = []): User => ({ id, name, department, c3, groups, email: `${id}@example.invalid`, admin: true });

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'argus-people-'));
  const state = emptyState();
  state.users = [user('u-owner', 'Álvaro Exemplo', ' Engenharia ', true), user('u-reader', 'Bia Exemplo', 'Produto'), user('u-planner', 'Caio Exemplo', 'Engenharia', true, ['planejamento']), user('u-other', 'Débora Exemplo', 'Qualidade'), user('u-empty', 'Érica Exemplo', '')];
  store = new SqliteStore(':memory:', state);
  server = createApp(store, readConfig({ ARGUS_ROOT: directory })).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await store.close(); await rm(directory, { recursive: true, force: true });
});

async function signIn(userId: string) {
  let cookie = '';
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(base + '/api' + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const cookies = response.headers.getSetCookie(); if (cookies.length) cookie = cookies.at(-1)!.split(';')[0];
    return { status: response.status, value: await response.json() };
  };
  await request('/demo/session', 'POST', { userId }); return request;
}

function plan(state: AppState, id: string, classification: Classification = 'C2', ownerId = 'u-owner', updatedAt = '2026-10-01T10:00:00.000Z'): Plan {
  const result: Plan = { id, name: `Projeto ${id}`, classification, ownerId, updatedAt, createdAt: updatedAt, type: 'module', region: 'GLOBAL', status: 'on_track', sopDate: '2027-12-01', version: 3, document: blankDocument(), programIds: [], folderIds: [], illustrative: true };
  state.plans.push(result); return result;
}

function grant(state: AppState, planId: string, subjectId: string, subjectType: 'user' | 'group' = 'user') {
  state.grants.push({ id: `${planId}-${subjectId}`, planId, subjectId, subjectType, role: 'reader', grantedBy: 'u-owner', createdAt: '2026-10-01T10:00:00.000Z' });
}

function publish(project: Plan) { project.publication = { title: 'Título público', summary: 'Resumo público', publishedAt: '2026-10-01T10:00:00.000Z' }; }

describe('Pessoas na Comunidade — autorização e projeções', () => {
  it('exige identidade corporativa validada, sem aceitar cookies demo ou identidade declarada pelo cliente', async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    const config = readConfig({ ARGUS_ROOT: directory, NODE_ENV: 'production', ARGUS_AUTH_MODE: 'databricks', DATABASE_URL: 'postgresql://not-contacted', DATABRICKS_HOST: 'https://workspace.example.invalid', ARGUS_UPLOAD_VOLUME: '/Volumes/main/argus/uploads', ARGUS_ADMIN_GROUP: 'ArgusAdmins', ARGUS_APP_ORIGIN: 'https://argus.example.invalid' });
    server = createApp(store, config).listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const route of ['/community/people', '/community/people/u-owner/projects']) {
      const response = await fetch(base + '/api' + route, { headers: { 'x-forwarded-user': 'u-owner', 'x-argus-user-id': 'u-owner', Cookie: 'argus_demo=u-owner' } });
      expect(response.status).toBe(401); expect(await response.json()).toMatchObject({ error: { code: 'unauthenticated' } });
    }
  });

  it('lista o diretório inteiro sem email, grupos ou atributos de autorização e não grava alterações', async () => {
    const reader = await signIn('u-reader'), before = await store.read(state => state);
    const result = await reader('/community/people');
    expect(result.status).toBe(200);
    expect(result.value).toMatchObject({ total: 5, page: 1, pageSize: 10, departments: ['Engenharia', 'Produto', 'Qualidade'] });
    expect(result.value.people.map((person: any) => person.name)).toEqual(['Álvaro Exemplo', 'Bia Exemplo', 'Caio Exemplo', 'Débora Exemplo', 'Érica Exemplo']);
    for (const person of result.value.people) {
      expect(Object.keys(person).sort()).toEqual(['id', 'name', 'department', 'projectCount', 'projects'].sort());
      expect(person).toMatchObject({ projectCount: 0, projects: [] });
    }
    expect(await store.read(state => state)).toEqual(before);
    expect((await reader('/community/people?withProjects=true')).value).toMatchObject({ total: 0, people: [] });
  });

  it('agrupa por responsável apenas C1, C2 publicado, C2 autorizado e planos próprios, sem anunciar C3/C4', async () => {
    await store.transact(state => {
      plan(state, 'c1', 'C1'); plan(state, 'C2-NOME-RESTRITO'); publish(plan(state, 'c2-public'));
      plan(state, 'c2-granted'); grant(state, 'c2-granted', 'u-reader');
      publish(plan(state, 'C3-NOME-RESTRITO', 'C3')); publish(plan(state, 'C4-NOME-RESTRITO', 'C4'));
      grant(state, 'C4-NOME-RESTRITO', 'u-reader');
      plan(state, 'reader-owned', 'C2', 'u-reader'); plan(state, 'other-owned', 'C2', 'u-other'); grant(state, 'other-owned', 'u-reader');
    });
    const reader = await signIn('u-reader'), result = (await reader('/community/people?withProjects=1')).value;
    expect(result.total).toBe(3);
    const owner = result.people.find((person: any) => person.id === 'u-owner');
    expect(owner.projectCount).toBe(3); expect(owner.projects.map((project: any) => project.id)).toEqual(['c1', 'c2-granted', 'c2-public']);
    expect(result.people.find((person: any) => person.id === 'u-reader')).toMatchObject({ projectCount: 1, projects: [expect.objectContaining({ id: 'reader-owned' })] });
    expect(result.people.find((person: any) => person.id === 'u-other')).toMatchObject({ projectCount: 1, projects: [expect.objectContaining({ id: 'other-owned' })] });
    expect(JSON.stringify(result)).not.toContain('NOME-RESTRITO');
    const detail = (await reader('/community/people/u-owner/projects')).value;
    expect(detail.total).toBe(3); expect(detail.projects).toEqual(owner.projects);
    expect(Object.keys(detail.person).sort()).toEqual(['id', 'name', 'department'].sort());
    for (const project of detail.projects) expect(Object.keys(project).sort()).toEqual(['id', 'name', 'type', 'classification', 'status', 'updatedAt', 'version'].sort());
    const ownerSession = await signIn('u-owner');
    expect(JSON.stringify((await ownerSession('/community/people')).value)).not.toContain('C4-NOME-RESTRITO');
    expect(JSON.stringify((await ownerSession('/community/people/u-owner/projects')).value)).not.toContain('C4-NOME-RESTRITO');
    expect((await reader('/community')).value.find((entry: any) => entry.planId === 'C3-NOME-RESTRITO')).toMatchObject({ canRead: false });
  });

  it('revalida concessões individuais C3 e a elegibilidade atual em cada consulta', async () => {
    await store.transact(state => { plan(state, 'confidential', 'C3'); grant(state, 'confidential', 'u-reader'); });
    const reader = await signIn('u-reader');
    expect((await reader('/community/people/u-owner/projects')).value.total).toBe(0);
    await store.transact(state => { state.users.find(person => person.id === 'u-reader')!.c3 = true; });
    expect((await reader('/community/people/u-owner/projects')).value.total).toBe(1);
    expect((await reader('/community/people?withProjects=true')).value.people[0].projectCount).toBe(1);
    await store.transact(state => { state.users.find(person => person.id === 'u-reader')!.c3 = false; });
    expect((await reader('/community/people/u-owner/projects')).value.projects).toEqual([]);
    expect((await reader('/community/people?withProjects=true')).value.people).toEqual([]);
    await store.transact(state => { state.users.find(person => person.id === 'u-reader')!.c3 = true; state.grants = []; });
    expect((await reader('/community/people/u-owner/projects')).value.total).toBe(0);
  });

  it('revalida grupos e exclui C4 mesmo com uma concessão de grupo persistida', async () => {
    await store.transact(state => {
      plan(state, 'group-internal'); plan(state, 'group-confidential', 'C3'); plan(state, 'group-secret', 'C4');
      for (const id of ['group-internal', 'group-confidential', 'group-secret']) grant(state, id, 'planejamento', 'group');
    });
    const planner = await signIn('u-planner');
    expect((await planner('/community/people/u-owner/projects')).value.projects.map((project: any) => project.id)).toEqual(['group-confidential', 'group-internal']);
    await store.transact(state => { state.users.find(person => person.id === 'u-planner')!.groups = []; });
    expect((await planner('/community/people?withProjects=1')).value.people).toEqual([]);
    expect((await planner('/community/people/u-owner/projects')).value.total).toBe(0);
  });

  it('retirada de publicação C2 e transferência de responsabilidade são refletidas sem alterar permissões', async () => {
    await store.transact(state => { publish(plan(state, 'public-internal')); plan(state, 'public-by-classification', 'C1'); });
    const reader = await signIn('u-reader');
    expect((await reader('/community/people/u-owner/projects')).value.total).toBe(2);
    await store.transact(state => { delete state.plans.find(project => project.id === 'public-internal')!.publication; state.plans.find(project => project.id === 'public-by-classification')!.ownerId = 'u-other'; });
    expect((await reader('/community/people/u-owner/projects')).value.total).toBe(0);
    expect((await reader('/community/people/u-other/projects')).value.projects).toEqual([expect.objectContaining({ id: 'public-by-classification' })]);
  });
});

describe('Pessoas na Comunidade — busca e paginação', () => {
  it('limita as prévias a seis e pagina todos os projetos autorizados por atualização e identificador', async () => {
    await store.transact(state => {
      for (let index = 0; index < 9; index++) plan(state, `project-${index}`, 'C1', 'u-owner', index === 8 ? '2026-10-02T10:00:00.000Z' : '2026-10-01T10:00:00.000Z');
      for (let index = 0; index < 3; index++) plan(state, `other-${index}`, 'C1', 'u-other');
    });
    const reader = await signIn('u-reader'), directoryResult = (await reader('/community/people')).value;
    expect(directoryResult.people[0]).toMatchObject({ id: 'u-owner', projectCount: 9 });
    expect(directoryResult.people[0].projects.map((project: any) => project.id)).toEqual(['project-8', 'project-0', 'project-1', 'project-2', 'project-3', 'project-4']);
    const first = (await reader('/community/people/u-owner/projects?pageSize=4')).value;
    const second = (await reader('/community/people/u-owner/projects?page=2&pageSize=4')).value;
    expect(first).toMatchObject({ total: 9, page: 1, pageSize: 4 });
    expect([...first.projects, ...second.projects].map((project: any) => project.id)).toEqual(['project-8', 'project-0', 'project-1', 'project-2', 'project-3', 'project-4', 'project-5', 'project-6']);
    expect((await reader('/community/people/u-owner/projects?page=4&pageSize=4')).value).toMatchObject({ projects: [], total: 9, page: 4, pageSize: 4 });
    expect((await reader('/community/people?page=3&pageSize=2')).value).toMatchObject({ total: 5, page: 3, pageSize: 2, people: [expect.objectContaining({ id: 'u-empty' })] });
    expect((await reader('/community/people?page=4&pageSize=2')).value).toMatchObject({ total: 5, people: [] });
  });

  it('busca nomes sem acentos/capitalização, combina área e projetos, e permite ordenar por nome', async () => {
    await store.transact(state => { plan(state, 'one', 'C1', 'u-other'); plan(state, 'two', 'C1', 'u-other'); plan(state, 'three', 'C1', 'u-owner'); });
    const reader = await signIn('u-reader');
    expect((await reader('/community/people?q=ALVARO')).value.people.map((person: any) => person.id)).toEqual(['u-owner']);
    expect((await reader('/community/people?q=exemplo&department=Engenharia&withProjects=true&sort=name')).value.people.map((person: any) => person.id)).toEqual(['u-owner']);
    expect((await reader('/community/people?department=Engenharia&withProjects=false')).value.people.map((person: any) => person.id)).toEqual(['u-owner', 'u-planner']);
    expect((await reader('/community/people?department=engenharia')).value.people).toEqual([]);
    expect((await reader('/community/people?sort=name&withProjects=1')).value.people.map((person: any) => person.id)).toEqual(['u-owner', 'u-other']);
    expect((await reader('/community/people?withProjects=1')).value.people.map((person: any) => person.id)).toEqual(['u-other', 'u-owner']);
    expect((await reader('/community/people?q=inexistente')).value).toMatchObject({ total: 0, departments: ['Engenharia', 'Produto', 'Qualidade'] });
  });

  it('busca projetos autorizados sem acentos e nunca conta correspondências restritas', async () => {
    await store.transact(state => { plan(state, 'visible', 'C1').name = 'Validação da função'; plan(state, 'hidden').name = 'Validação interna restrita'; });
    const reader = await signIn('u-reader');
    expect((await reader('/community/people/u-owner/projects?q=VALIDACAO')).value).toMatchObject({ total: 1, projects: [expect.objectContaining({ id: 'visible' })] });
    expect((await reader('/community/people/u-owner/projects?q=restrita')).value).toMatchObject({ total: 0, projects: [] });
    expect((await reader('/community/people/u-empty/projects')).value).toMatchObject({ total: 0, projects: [], page: 1, pageSize: 12 });
    expect((await reader('/community/people/unknown/projects')).status).toBe(404);
  });

  it('usa identificador para desempatar nomes iguais e limita página ao máximo de 30', async () => {
    await store.transact(state => { state.users.push(user('same-b', 'Mesmo nome', 'Engenharia'), user('same-a', 'Mesmo nome', 'Engenharia')); });
    const reader = await signIn('u-reader');
    expect((await reader('/community/people?q=mesmo&sort=name&pageSize=30')).value.people.map((person: any) => person.id)).toEqual(['same-a', 'same-b']);
    expect((await reader('/community/people/u-owner/projects?pageSize=30')).value.pageSize).toBe(30);
  });

  it('rejeita paginação e filtros inválidos nos dois endpoints', async () => {
    const reader = await signIn('u-reader');
    for (const query of ['page=0', 'page=-1', 'page=1.5', 'page=foo', 'page=', 'page=9007199254740992', 'page=1&page=2', 'pageSize=31', 'pageSize=0', 'pageSize=NaN', 'q=a&q=b', 'q[]=a', 'q[field]=a', 'unknown=filter', `q=${'a'.repeat(251)}`]) {
      expect((await reader(`/community/people?${query}`)).status, query).toBe(422);
      expect((await reader(`/community/people/u-owner/projects?${query}`)).status, query).toBe(422);
    }
    for (const query of ['sort=unknown', 'sort=name&sort=projects', 'withProjects=yes', 'withProjects=true&withProjects=false', 'department=one&department=two']) expect((await reader(`/community/people?${query}`)).status, query).toBe(422);
  });
});
