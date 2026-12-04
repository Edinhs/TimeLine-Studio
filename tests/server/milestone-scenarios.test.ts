import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { blankDocument } from '../../server/domain';
import { demoSeed } from '../fixtures/demo-seed';
import { SqliteStore } from '../../server/store';
import { applyMilestonePreset, milestonePresetRows } from '../../shared/milestone-presets';
import { resolveAnchor } from '../../shared/time';
import { createExportBytes } from '../../lib/export';
import { legacyJson } from '../../server/imports';
import type { Plan } from '../../shared/types';

let store: SqliteStore, server: Server, base: string, original: Plan;
type Client = (path: string, method?: string, body?: unknown) => Promise<{ status: number; value: any }>;
function client(): Client {
  let cookie = '';
  return async (path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    cookie = response.headers.getSetCookie().at(-1)?.split(';')[0] ?? cookie;
    return { status: response.status, value: await response.json() };
  };
}
async function signIn(id = 'u-owner') { const request = client(); await request('/api/demo/session', 'POST', { userId: id }); return request; }
const eventDate = (plan: Pick<Plan, 'document' | 'sopDate'>, code: string) => resolveAnchor(plan.document.events.find(event => event.code === code)!.when, plan.document, plan.sopDate);

beforeEach(async () => {
  const state = demoSeed(), plan = structuredClone(state.plans[0]);
  plan.document = blankDocument(); plan.sopDate = '';
  plan.document.components = [{ id: 'component', name: 'Módulo', order: 0 }];
  let id = 0;
  original = applyMilestonePreset(plan, '2028-02-29', milestonePresetRows(plan, () => `preset-${++id}`));
  original.document.activities = [
    { id: 'relative', componentId: 'component', name: 'Atividade vinculada', start: { kind: 'sop', weeks: -12 }, end: { kind: 'event', eventId: original.document.events.find(event => event.code === 'X3')!.id, weeks: 0 }, status: 'planned', lane: 0, markers: [], delays: [] },
    { id: 'fixed', componentId: 'component', name: 'Compromisso fixo', start: { kind: 'absolute', date: '2027-11-01' }, end: { kind: 'absolute', date: '2027-11-02' }, status: 'planned', lane: 1, markers: [], delays: [] },
  ];
  original.document.events.push({ id: 'fixed-event', label: 'Data fixa', kind: 'milestone', when: { kind: 'absolute', date: '2027-12-01' } });
  state.plans[0] = original; state.dependencies = []; state.deliverables = []; state.risks = []; state.governance = [];
  state.versions = [{ id: 'version-original', planId: original.id, version: original.version, name: original.name, document: structuredClone(original.document), sopDate: original.sopDate, authorId: 'u-owner', message: 'Preset inicial', origin: 'manual', createdAt: original.updatedAt }];
  store = new SqliteStore(':memory:', state);
  server = createApp(store, readConfig()).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await store.close(); });

describe('milestones padrão, cenários e persistência', () => {
  it('SOPM e marcos relativos acompanham cenário e promoção, preservando datas fixas e origem', async () => {
    const owner = await signIn(), path = `/api/plans/${original.id}`;
    await owner(path + '/lock', 'POST', {});
    const scenario = await owner(path + '/scenarios', 'POST', { name: 'Novo SOP', expectedVersion: original.version, sopDate: '2028-03-28' });
    expect(scenario.status).toBe(201);
    expect(scenario.value.sopDate).toBe('2028-03-28'); expect(eventDate(scenario.value, 'SOPM')).toBe('2028-03-28');
    expect(eventDate(scenario.value, 'X3')).toBe('2028-02-01'); expect(eventDate(scenario.value, 'LRM')).toBe('2028-02-01');
    const relative = scenario.value.document.activities.find((activity: any) => activity.id === 'relative');
    expect(resolveAnchor(relative.start, scenario.value.document, scenario.value.sopDate)).toBe('2028-01-04');
    expect(resolveAnchor(relative.end, scenario.value.document, scenario.value.sopDate)).toBe('2028-02-01');
    expect(scenario.value.document.activities[1]).toEqual(original.document.activities[1]);
    expect(scenario.value.document.events.find((event: any) => event.id === 'fixed-event')).toEqual(original.document.events.find(event => event.id === 'fixed-event'));
    expect((await owner(path)).value.plan).toEqual(original);
    const promoted = await owner(`/api/scenarios/${scenario.value.id}/promote`, 'POST', { expectedVersion: original.version });
    expect(promoted.status).toBe(200); expect(promoted.value.version).toBe(original.version + 1);
    expect(promoted.value.document).toEqual(scenario.value.document); expect(promoted.value.sopDate).toBe('2028-03-28');
    const detail = (await owner(path)).value;
    expect(detail.versions.find((version: any) => version.version === promoted.value.version).document).toEqual(promoted.value.document);
  });

  it('mantém reserva, autorização e versão antes de criar ou promover cenário', async () => {
    const owner = await signIn(), reader = await signIn('u-reader'), path = `/api/plans/${original.id}`;
    const input = { name: 'Protegido', expectedVersion: original.version, sopDate: '2028-03-28' };
    expect((await owner(path + '/scenarios', 'POST', input)).status).toBe(423);
    expect((await reader(path + '/scenarios', 'POST', input)).status).toBe(403);
    await owner(path + '/lock', 'POST', {});
    expect((await owner(path + '/scenarios', 'POST', { ...input, expectedVersion: 99 })).status).toBe(409);
    const scenario = await owner(path + '/scenarios', 'POST', input);
    expect((await owner(`/api/scenarios/${scenario.value.id}/promote`, 'POST', { expectedVersion: 99 })).status).toBe(409);
    expect((await reader(`/api/scenarios/${scenario.value.id}/promote`, 'POST', { expectedVersion: original.version })).status).toBe(403);
    expect((await owner(path)).value.plan).toEqual(original);
  });

  it('antecipa SOP sem rejeitar falsamente atividades com âncoras mistas de SOPM e SOP', async () => {
    const owner = await signIn(), path = `/api/plans/${original.id}`, document = structuredClone(original.document);
    document.activities.push({ id: 'mixed', componentId: 'component', name: 'Âncoras mistas', start: { kind: 'event', eventId: document.events.find(event => event.code === 'SOPM')!.id, weeks: -8 }, end: { kind: 'sop', weeks: -4 }, status: 'planned', lane: 2, markers: [], delays: [] });
    await owner(path + '/lock', 'POST', {});
    const scenario = await owner(path + '/scenarios', 'POST', { name: 'Antecipar produção', sopDate: '2027-02-28', document });
    expect(scenario.status).toBe(201);
    const activity = scenario.value.document.activities.find((item: any) => item.id === 'mixed');
    expect(resolveAnchor(activity.start, scenario.value.document, scenario.value.sopDate)).toBe('2027-01-03');
    expect(resolveAnchor(activity.end, scenario.value.document, scenario.value.sopDate)).toBe('2027-01-31');
    expect((await owner(path)).value.plan).toEqual(original);
  });

  it('grava alteração explícita de SOP de modo consistente e conserva o snapshot na restauração e no JSON', async () => {
    const owner = await signIn(), path = `/api/plans/${original.id}`;
    await owner(path + '/lock', 'POST', {});
    const saved = await owner(path, 'PUT', { expectedVersion: original.version, sopDate: '2028-03-28', document: original.document, message: 'Mover SOP' });
    expect(saved.status).toBe(200); expect(eventDate(saved.value, 'SOPM')).toBe('2028-03-28');
    expect(eventDate(saved.value, 'X3')).toBe('2028-02-01');
    const raw = JSON.parse(new TextDecoder().decode(createExportBytes(saved.value, 'json'))), imported = legacyJson(raw, 'preset.json');
    const { legacyPayload: _legacyPayload, ...importedDocument } = imported.document;
    expect(imported.sopDate).toBe(saved.value.sopDate); expect(importedDocument).toEqual(saved.value.document);
    const restored = await owner(path + '/restore', 'POST', { expectedVersion: saved.value.version, version: original.version });
    expect(restored.status).toBe(200); expect(restored.value.sopDate).toBe(original.sopDate); expect(restored.value.document).toEqual(original.document);
    expect((await owner(path)).value.plan.document).toEqual(original.document);
  });

  it('rejeita SOP inválido ou ambíguo como validação, sem criar cenário parcial', async () => {
    const owner = await signIn(), path = `/api/plans/${original.id}`;
    await owner(path + '/lock', 'POST', {});
    expect((await owner(path + '/scenarios', 'POST', { name: 'Data inválida', sopDate: '2028-02-30' })).status).toBe(422);
    const document = structuredClone(original.document);
    document.events.push({ id: 'another-sop', code: 'SOP', label: 'Outra produção', kind: 'milestone', when: { kind: 'absolute', date: '2028-06-01' } });
    const invalid = await owner(path + '/scenarios', 'POST', { name: 'Ambíguo', sopDate: '2028-03-28', document });
    expect(invalid.status).toBe(422); expect(invalid.value.error.message).toContain('mais de um milestone SOP');
    expect((await owner(path)).value.scenarios).toHaveLength(0);
  });

  it('ler e criar cenário sem novo SOP não normaliza conteúdo autoral ou legado', async () => {
    const owner = await signIn(), path = `/api/plans/${original.id}`;
    const legacy = await store.transact(state => {
      const plan = state.plans.find(plan => plan.id === original.id)!;
      plan.document.events.find(event => event.code === 'SOPM')!.when = { kind: 'absolute', date: '2028-04-01' };
      return structuredClone(plan);
    });
    expect((await owner(path)).value.plan.document).toEqual(legacy.document);
    await owner(path + '/lock', 'POST', {});
    const scenario = await owner(path + '/scenarios', 'POST', { name: 'Snapshot sem alteração de SOP' });
    expect(scenario.status).toBe(201); expect(scenario.value.document).toEqual(legacy.document);
    expect((await owner(path)).value.plan.document).toEqual(legacy.document);
  });
});
