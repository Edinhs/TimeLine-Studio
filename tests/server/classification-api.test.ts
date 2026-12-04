import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import { blankDocument } from '../../server/domain';
import { CLASSIFICATIONS, classificationRank } from '../../shared/classification';
import type { Classification } from '../../shared/types';
import { toLegacyPlan } from '../../lib/export';

let server: Server, store: SqliteStore, base: string, directory: string, pending: Set<Promise<void>>;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'argus-classification-'));
  store = new SqliteStore(':memory:', demoSeed());
  const app = createApp(store, readConfig({ ARGUS_ROOT: directory })); pending = app.locals.pendingImports;
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await Promise.allSettled([...pending]); await new Promise<void>(resolve => server.close(() => resolve()));
  await store.close(); await rm(directory, { recursive: true, force: true });
});
async function signIn(userId: string) {
  let cookie = '';
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(base + '/api' + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body instanceof FormData || body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) });
    const cookies = response.headers.getSetCookie(); if (cookies.length) cookie = cookies.at(-1)!.split(';')[0];
    return { status: response.status, value: response.status === 204 ? null : await response.json() };
  };
  await request('/demo/session', 'POST', { userId }); return request;
}
async function createPlan(level: Classification, owner: Awaited<ReturnType<typeof signIn>>, programIds: string[] = []) {
  const result = await owner('/plans', 'POST', { name: `Plano reservado ${level}`, sopDate: '2027-12-01', classification: level, programIds });
  expect(result.status).toBe(201); return result.value;
}
const publication = { title: 'Título autorizado', summary: 'Resumo público autorizado.' };

describe('Classificações C1 a C4', () => {
  it('C1 permite leitura/exportação autenticada sem publicação e não concede edição', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader'), plan = await createPlan('C1', owner);
    expect((await reader(`/plans/${plan.id}`)).value.access).toMatchObject({ canRead: true, canEdit: false, isOwner: false });
    expect((await reader(`/plans/${plan.id}/export-data`)).status).toBe(200);
    expect((await reader(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(403);
    expect((await reader(`/plans/${plan.id}`, 'PUT', { expectedVersion: 1, document: plan.document })).status).toBe(403);
    expect((await reader(`/plans/${plan.id}/publication`, 'PUT', publication)).status).toBe(403);
    expect((await reader('/bootstrap')).value.plans.some((p: any) => p.id === plan.id)).toBe(true);
    expect((await reader(`/audit?planId=${plan.id}`)).value.total).toBe(1);
    expect((await reader('/community')).value).toEqual([]);
    await owner(`/plans/${plan.id}/publication`, 'PUT', publication);
    expect((await reader('/community?classification=C1')).value).toEqual([expect.objectContaining({ planId: plan.id, classification: 'C1', canRead: true, eligible: true })]);
    await owner(`/plans/${plan.id}/publication`, 'DELETE');
    expect((await reader('/community')).value).toEqual([]);
    expect((await reader(`/plans/${plan.id}/export-data`)).status).toBe(200);
    expect(await store.read(s => s.plans.find(p => p.id === plan.id)!.version)).toBe(1);
  });

  it('C4 não aparece em planos, indicadores, riscos, auditoria ou IA de administrador sem concessão individual', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader');
    const program = (await owner('/programs', 'POST', { name: 'Programa restrito', classification: 'C4' })).value;
    await owner(`/programs/${program.id}`, 'PATCH', { memberIds: ['u-owner', 'u-reader'], adminIds: ['u-owner', 'u-reader'] });
    const plan = await createPlan('C4', owner, [program.id]);
    await owner(`/plans/${plan.id}/lock`, 'POST', {});
    await owner('/risks', 'POST', { planId: plan.id, title: 'RISCO C4 RESERVADO', dueDate: '2027-01-01' });
    await owner('/deliverables', 'POST', { planId: plan.id, title: 'ENTREGA C4 RESERVADA', dueDate: '2027-01-01' });
    const bootstrap = (await reader('/bootstrap')).value;
    expect(bootstrap.programs.some((p: any) => p.id === program.id)).toBe(true);
    expect(bootstrap.incompleteCoverage).toBe(true);
    expect(bootstrap.plans.some((p: any) => p.id === plan.id)).toBe(false);
    expect(JSON.stringify(bootstrap)).not.toContain('C4 RESERVAD');
    for (const route of [`/plans/${plan.id}`, `/plans/${plan.id}/export-data`, `/risks?planId=${plan.id}`, `/audit?planId=${plan.id}`]) expect((await reader(route)).status).toBe(404);
    expect((await reader('/assistant', 'POST', { query: 'Consultar plano', planId: plan.id })).status).toBe(404);
    const management = (await reader(`/management?programId=${program.id}`)).value;
    expect(management).toMatchObject({ plans: [], risks: [], deliverables: [], incompleteCoverage: true });
    expect((await reader(`/audit?programId=${program.id}`)).value.events.every((event: any) => event.targetId !== plan.id)).toBe(true);
  });

  it('C4 rejeita grupo e ignora grupo persistido; publicação artificial não abre catálogo ou solicitações', async () => {
    const owner = await signIn('u-owner'), planner = await signIn('u-planner'), plan = await createPlan('C4', owner);
    expect((await owner(`/plans/${plan.id}/grants`, 'POST', { subjectType: 'group', subjectId: 'engenharia', role: 'editor' })).status).toBe(422);
    expect((await owner(`/plans/${plan.id}/publication`, 'PUT', publication)).status).toBe(403);
    await store.transact(s => {
      s.grants.push({ id: 'legacy-c4-group', planId: plan.id, subjectType: 'group', subjectId: 'engenharia', role: 'editor', grantedBy: 'u-owner', createdAt: plan.createdAt });
      s.plans.find(p => p.id === plan.id)!.publication = publicationWithDate();
      s.accessRequests.push({ id: 'legacy-c4-request', planId: plan.id, requesterId: 'u-planner', justification: 'Legado', status: 'pending', createdAt: plan.createdAt });
    });
    expect((await planner(`/plans/${plan.id}`)).status).toBe(404);
    expect((await planner('/community')).value).toEqual([]); expect((await owner('/community')).value).toEqual([]);
    expect((await planner('/access-requests')).value).toEqual([]);
    expect((await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Consultar' })).status).toBe(404);
    expect((await owner('/access-requests/legacy-c4-request/decision', 'POST', { status: 'approved' })).status).toBe(403);
    expect(await store.read(s => s.grants.filter(g => g.planId === plan.id && g.subjectType === 'user'))).toEqual([]);
    expect((await owner(`/plans/${plan.id}/publication`, 'DELETE')).status).toBe(204);
    expect(await store.read(s => s.plans.find(p => p.id === plan.id)!.publication)).toBeUndefined();
  });

  it('C4 autoriza pessoa sem elegibilidade C3 e preserva reserva/revisão e revogação', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader'), plan = await createPlan('C4', owner);
    const grant = await owner(`/plans/${plan.id}/grants`, 'POST', { subjectType: 'user', subjectId: 'u-reader', role: 'reader' });
    expect(grant.status).toBe(201); expect((await reader(`/plans/${plan.id}/export-data`)).status).toBe(200);
    expect((await reader(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(403);
    const editor = await owner(`/plans/${plan.id}/grants`, 'POST', { subjectType: 'user', subjectId: 'u-reader', role: 'editor' });
    expect((await reader(`/plans/${plan.id}`, 'PUT', { expectedVersion: 1, document: plan.document })).status).toBe(423);
    expect((await reader(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(200);
    expect((await reader(`/plans/${plan.id}`, 'PUT', { expectedVersion: 0, document: plan.document })).status).toBe(409);
    expect((await reader(`/plans/${plan.id}`, 'PUT', { expectedVersion: 1, document: plan.document })).status).toBe(200);
    await owner(`/plans/${plan.id}/grants/${editor.value.id}`, 'DELETE');
    expect((await reader(`/plans/${plan.id}`)).status).toBe(404);
    expect(await store.read(s => s.locks.some(l => l.planId === plan.id))).toBe(false);
  });

  it('transferência C4 exige responsável cadastrado e não mantém acesso automático ao responsável anterior', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader'), plan = await createPlan('C4', owner);
    expect((await owner(`/plans/${plan.id}/owner`, 'POST', { ownerId: 'missing' })).status).toBe(422);
    expect((await owner(`/plans/${plan.id}/owner`, 'POST', { ownerId: 'u-reader' })).status).toBe(200);
    expect((await reader(`/plans/${plan.id}`)).value.access).toMatchObject({ isOwner: true, canEdit: true });
    expect((await owner(`/plans/${plan.id}`)).status).toBe(404);
  });

  it('C3 conserva elegibilidade atual; C2 conserva leitura apenas mediante publicação ou concessão', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader'), planner = await signIn('u-planner');
    const c2 = await createPlan('C2', owner), c3 = await createPlan('C3', owner);
    expect((await reader(`/plans/${c2.id}`)).status).toBe(404);
    await owner(`/plans/${c2.id}/publication`, 'PUT', publication);
    expect((await reader(`/plans/${c2.id}`)).status).toBe(200);
    await owner(`/plans/${c2.id}/publication`, 'DELETE');
    expect((await reader(`/plans/${c2.id}`)).status).toBe(404);
    await owner(`/plans/${c3.id}/grants`, 'POST', { subjectType: 'group', subjectId: 'engenharia', role: 'reader' });
    expect((await planner(`/plans/${c3.id}`)).status).toBe(200);
    await store.transact(s => { s.users.find(u => u.id === 'u-planner')!.c3 = false; });
    expect((await planner(`/plans/${c3.id}`)).status).toBe(404);
    expect((await reader('/plans', 'POST', { name: 'Sem elegibilidade', sopDate: '2027-12-01', classification: 'C3' })).status).toBe(403);
    expect((await reader('/plans', 'POST', { name: 'Individual C4', sopDate: '2027-12-01', classification: 'C4' })).status).toBe(201);
  });

  it('vínculo e criação obedecem a hierarquia nas 16 combinações de plano e programa', async () => {
    const owner = await signIn('u-owner');
    for (const container of CLASSIFICATIONS) {
      const program = (await owner('/programs', 'POST', { name: `Programa ${container}`, classification: container })).value;
      for (const content of CLASSIFICATIONS) {
        const plan = await createPlan(content, owner), expected = classificationRank(content) <= classificationRank(container) ? 200 : 422;
        expect((await owner(`/programs/${program.id}/links`, 'POST', { planId: plan.id })).status).toBe(expected);
        const created = await owner('/plans', 'POST', { name: `Plano ${content} em ${container}`, sopDate: '2027-12-01', classification: content, programIds: [program.id] });
        expect(created.status).toBe(expected === 200 ? 201 : 422);
      }
    }
  });

  it('rejeita classificações desconhecidas sem substituir por C2 nem gravar dados', async () => {
    const owner = await signIn('u-owner'), before = await store.read(s => ({ plans: s.plans.length, programs: s.programs.length, imports: s.imports.length, audit: s.audit.length }));
    for (const classification of ['C5', '', 'Internal', null, 3]) {
      expect((await owner('/plans', 'POST', { name: 'Inválido', sopDate: '2027-12-01', classification })).status).toBe(422);
      expect((await owner('/programs', 'POST', { name: 'Inválido', classification })).status).toBe(422);
    }
    const file = new FormData(); file.append('classification', 'C5'); file.append('file', new Blob(['{}']), 'invalid.json');
    expect((await owner('/imports', 'POST', file)).status).toBe(422);
    expect((await owner('/community?classification=C5')).status).toBe(422);
    expect(await store.read(s => ({ plans: s.plans.length, programs: s.programs.length, imports: s.imports.length, audit: s.audit.length }))).toEqual(before);
    expect((await owner('/plans', 'POST', { name: 'Compatibilidade padrão', sopDate: '2027-12-01' })).value.classification).toBe('C2');
  });

  it('nível inválido persistido falha fechado mesmo para responsável elegível e publicação existente', async () => {
    const owner = await signIn('u-owner'), plan = await createPlan('C2', owner);
    await store.transact(s => {
      s.plans.find(p => p.id === plan.id)!.classification = 'C5' as Classification;
      s.plans.find(p => p.id === plan.id)!.publication = publicationWithDate();
      s.programs.find(p => p.id === 'prog-csuv')!.classification = 'C5' as Classification;
    });
    expect((await owner(`/plans/${plan.id}`)).status).toBe(404);
    expect((await owner('/bootstrap')).value.plans.some((p: any) => p.id === plan.id)).toBe(false);
    expect((await owner('/bootstrap')).value.programs.some((p: any) => p.id === 'prog-csuv')).toBe(false);
    expect((await owner('/management?programId=prog-csuv')).status).toBe(404);
    expect((await owner('/community')).value).toEqual([]);
    expect((await owner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Consultar' })).status).toBe(404);
  });

  it('importação preserva C4 declarado, restringe arquivo/histórico ao autor e cria plano C4', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader');
    const fixture = { ...demoSeed().plans[0], classification: 'C4' as const, document: blankDocument() };
    fixture.document.events.push({ id: 'SOPM', label: 'SOPM', kind: 'milestone', when: { kind: 'sop', weeks: 0 } });
    const file = new FormData(); file.append('classification', 'C1'); file.append('file', new Blob([JSON.stringify(toLegacyPlan(fixture))], { type: 'application/json' }), 'secret.json');
    const upload = await owner('/imports', 'POST', file);
    expect(upload.status).toBe(202); expect(upload.value.classification).toBe('C4'); expect(upload.value.warnings).toContain('A classificação C4 declarada no arquivo foi preservada.');
    await Promise.allSettled([...pending]);
    expect((await reader(`/imports/${upload.value.id}`)).status).toBe(404);
    expect((await reader(`/imports/${upload.value.id}/file`)).status).toBe(404);
    expect((await reader('/bootstrap')).value.imports.some((job: any) => job.id === upload.value.id)).toBe(false);
    expect((await reader('/audit')).value.events.some((event: any) => event.targetId === upload.value.id)).toBe(false);
    const review = (await owner(`/imports/${upload.value.id}`)).value;
    await owner(`/imports/${upload.value.id}`, 'PATCH', { acceptedItemIds: review.items.map((item: any) => item.id) });
    const committed = await owner(`/imports/${upload.value.id}/commit`, 'POST', { name: 'Importado protegido' });
    expect(committed.status).toBe(200); expect(committed.value.classification).toBe('C4');
    expect((await reader(`/plans/${committed.value.id}`)).status).toBe(404);
    expect((await owner(`/plans/${committed.value.id}/export-data`)).value.classification).toBe('C4');
  });

  it('bootstrap e IA não expõem conhecimento C4 sem ACL; C1 é disponível a perfis sem C3', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader');
    await store.transact(s => { s.knowledge = CLASSIFICATIONS.map(classification => ({ id: `k-${classification}`, title: `Referencial ${classification}`, text: `Evidência ${classification}`, source: `${classification}.pdf`, section: '1', version: '1', classification, status: 'validated' })); });
    expect((await owner('/bootstrap')).value.knowledge.map((k: any) => k.classification)).toEqual(['C1', 'C2', 'C3']);
    expect((await reader('/bootstrap')).value.knowledge.map((k: any) => k.classification)).toEqual(['C1', 'C2']);
    const response = await owner('/assistant', 'POST', { query: 'Referencial C4' });
    expect(response.value.sources.some((s: any) => s.source === 'C4.pdf')).toBe(false);
    expect(response.value.answer).not.toContain('Evidência C4');
  });

  it('importação compara o nível solicitado com o declarado antes de conferir elegibilidade do resultado', async () => {
    const reader = await signIn('u-reader');
    const upload = async (declared: Classification, requested: Classification) => {
      const file = new FormData(); file.append('classification', requested);
      file.append('file', new Blob([JSON.stringify({ classification: declared, sopDate: '2027-12-01', document: blankDocument() })], { type: 'application/json' }), 'classified.json');
      return reader('/imports', 'POST', file);
    };
    expect((await upload('C4', 'C3')).value.classification).toBe('C4');
    expect((await upload('C1', 'C4')).value.classification).toBe('C4');
    expect((await upload('C1', 'C3')).status).toBe(403);
    expect(await store.read(s => s.imports.map(job => job.classification))).toEqual(['C4', 'C4']);
  });
});
function publicationWithDate() { return { ...publication, publishedAt: new Date().toISOString() }; }
