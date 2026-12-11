import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { SqliteStore } from '../../server/store';
import { validateDocument } from '../../server/domain';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultReport, setReportBoxCount } from '../../shared/opr';

let server: Server;
let store: SqliteStore;
let base: string;
let directory: string;
let pending: Set<Promise<void>>;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'argus-studio-'));
  store = new SqliteStore(':memory:', demoSeed());
  const app = createApp(store, readConfig({ ARGUS_ROOT: directory }));
  pending = app.locals.pendingImports;
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await Promise.allSettled([...pending]);
  await new Promise<void>(resolve => server.close(() => resolve()));
  await store.close();
  await rm(directory, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies[cookies.length - 1].split(';')[0];
    const value = response.status === 204 ? null : await response.json();
    return { status: response.status, value };
  };
}

const signIn = async (user: string) => {
  const req = client();
  await req('/api/demo/session', 'POST', { userId: user });
  return req;
};

describe('validação de propriedades visuais e salvamento automático do estúdio', () => {
  it('rejeita cores e imagens inválidas na validação do documento', () => {
    const plan = demoSeed().plans[0];
    plan.document.activities[0].fillColor = 'red" onload="alert(1)';
    expect(() => validateDocument(plan.document, plan.sopDate)).toThrow('Revise');

    const plan2 = demoSeed().plans[0];
    plan2.document.studio = {
      images: [{ id: 'bad-img', name: 'fake.png', data: 'data:image/png;base64,QUJDREVGRw==', x: 10, y: 10, w: 100, h: 100 }],
    };
    expect(() => validateDocument(plan2.document, plan2.sopDate)).toThrow('Revise');
  });

  it('PATCH /api/plans/:id/autosave exige reserva ativa, persiste studio no SQLite e preserva versão', async () => {
    const owner = await signIn('u-owner');
    const detail = (await owner('/api/plans/plan-csuv')).value;
    const doc = structuredClone(detail.plan.document);
    doc.meta.axisMode = 'quarter';
    doc.events[0].shape = 'star';
    doc.events[0].size = 20;
    doc.activities[0].progress = 65;
    doc.activities[0].hidden = true;
    doc.components[0].hidden = true;
    let boxId = 0;
    doc.presentation = {
      reports: [setReportBoxCount(defaultReport(doc.components[0].id), 12, () => `qa-${++boxId}`)],
      slideEdits: [{ slideId: 'cover', order: ['cover-subtitle', 'cover-title'], hiddenIds: ['cover-title'], elements: [], removedIds: [] }],
    };
    doc.activities[0].fillColor = '#2563EB';
    doc.activities[0].textColor = '#AE37B5';
    doc.activities[0].icons = [{ id: 'arrow-1', kind: 'arrow', when: doc.activities[0].start, color: '#7A28B3' }];
    doc.studio = {
      dependencies: [{ id: 'dep-1', fromId: 'a-design', toId: 'a-sw', type: 'FS', color: '#152D83' }],
      shapes: [{ id: 'sh-1', kind: 'roundRect', x: 240, y: 180, w: 140, h: 52, fill: '#EFF6FF', stroke: '#2563EB', label: 'Gate' },
        { id: 'sh-2', kind: 'line', x: 340, y: 300, w: 120, h: 1, rotation: 45, lineStyle: 'dotted' }],
      layers: [{ key: 'milestones', visible: true, locked: false }],
      background: { color: '#FFFFFF', showGrid: true, gridColor: '#E2E8F0', stripedMonths: true, headerColor: '#1B3584' },
    };

    const unlocked = await owner('/api/plans/plan-csuv/autosave', 'PATCH', {
      expectedVersion: detail.plan.version,
      document: doc,
    });
    expect(unlocked.status).toBe(423);

    expect((await owner('/api/plans/plan-csuv/lock', 'POST', {})).status).toBe(200);
    const saved = await owner('/api/plans/plan-csuv/autosave', 'PATCH', {
      expectedVersion: detail.plan.version,
      document: doc,
      name: detail.plan.name,
      sopDate: detail.plan.sopDate,
    });
    expect(saved.status).toBe(200);
    expect(saved.value.plan.version).toBe(detail.plan.version);
    expect(saved.value.plan.document.events[0].shape).toBe('star');
    expect(saved.value.plan.document.activities[0].progress).toBe(65);
    expect(saved.value.plan.document.studio.shapes).toHaveLength(2);

    const reloaded = await owner('/api/plans/plan-csuv');
    expect(reloaded.value.plan.document.activities[0].hidden).toBe(true);
    expect(reloaded.value.plan.document.activities[0].textColor).toBe('#AE37B5');
    expect(reloaded.value.plan.document.components[0].hidden).toBe(true);
    expect(reloaded.value.plan.document.presentation.reports[0].sections.filter((item: { visible: boolean }) => item.visible)).toHaveLength(12);
    expect(reloaded.value.plan.document.presentation.slideEdits).toEqual(doc.presentation.slideEdits);
    expect(reloaded.value.plan.document.meta.axisMode).toBe('quarter');
    expect(reloaded.value.plan.document.activities[0].icons).toEqual(doc.activities[0].icons);
    expect(reloaded.value.plan.document.studio.shapes).toContainEqual(doc.studio.shapes[1]);
    expect(reloaded.value.plan.document.studio.dependencies).toHaveLength(1);
    expect(reloaded.value.versions).toHaveLength(detail.versions.length);
  });

  it('audita uma alteração real e preserva o rascunho quando outra sessão usa um carimbo antigo', async () => {
    const owner = await signIn('u-owner');
    const path = '/api/plans/plan-csuv';
    const { plan } = (await owner(path)).value;
    await owner(path + '/lock', 'POST', {});
    const first = { expectedVersion: plan.version, expectedUpdatedAt: plan.updatedAt, document: plan.document, name: 'Rascunho atualizado' };
    const saved = await owner(path + '/autosave', 'PATCH', first);
    expect(saved.status).toBe(200);
    expect(saved.value.savedAt).not.toBe(plan.updatedAt);
    const repeated = await owner(path + '/autosave', 'PATCH', { ...first, expectedUpdatedAt: saved.value.savedAt });
    expect(repeated.value.savedAt).toBe(saved.value.savedAt);
    expect((await owner(path + '/autosave', 'PATCH', { ...first, name: 'Rascunho antigo' })).status).toBe(409);
    expect((await owner(path, 'PUT', { ...first, name: 'Versão com dados antigos' })).status).toBe(409);
    const events = await store.read(s => s.audit.filter(event => event.action === 'plan.autosave'));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ planId: plan.id, actorId: 'u-owner', version: plan.version });
    expect(events[0].changes).toContainEqual({ field: 'name', before: plan.name, after: first.name });
  });
});
