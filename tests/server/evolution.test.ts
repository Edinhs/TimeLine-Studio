import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';

let server: Server, store: SqliteStore, base: string, directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'argus-evolution-'));
  store = new SqliteStore(':memory:', demoSeed());
  server = createApp(store, readConfig({ ARGUS_ROOT: directory })).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await store.close(); await rm(directory, { recursive: true, force: true }); });
async function signIn(userId: string) {
  let cookie = '';
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(base + '/api' + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const cookies = response.headers.getSetCookie(); if (cookies.length) cookie = cookies.at(-1)!.split(';')[0];
    return { status: response.status, value: response.status === 204 ? null : await response.json() };
  };
  await request('/demo/session', 'POST', { userId }); return request;
}
async function privatePlan(level = 'C2') { const owner = await signIn('u-owner'); const created = await owner('/plans', 'POST', { name: 'NOME INTERNO RESERVADO', sopDate: '2027-12-01', classification: level }); return { owner, plan: created.value }; }
const publish = { title: 'Título para Comunidade', summary: 'Resumo autorizado para divulgação.' };
const riskInput = { planId: 'plan-csuv', title: 'Risco de fornecimento', description: 'Descrição', dueDate: '2026-10-10', probability: 4, impact: 5, eventId: 'SHRM', oprCardId: 'opr-1' };

describe('Comunidade e solicitação de acesso', () => {
  it('publicação C2 concede somente leitura/export e retirada preserva somente concessões individuais', async () => {
    const { owner, plan } = await privatePlan(), reader = await signIn('u-reader');
    expect((await reader('/community')).value).toEqual([]);
    expect((await reader(`/plans/${plan.id}`)).status).toBe(404);
    expect((await owner(`/plans/${plan.id}/publication`, 'PUT', { title: 'x', summary: '' })).status).toBe(422);
    expect((await owner(`/plans/${plan.id}/publication`, 'PUT', publish)).status).toBe(200);
    const catalog = (await reader('/community')).value;
    expect(catalog[0]).toEqual({ planId: plan.id, ...publish, classification: 'C2', eligible: true, canRead: true });
    expect((await reader(`/plans/${plan.id}/export-data`)).status).toBe(200);
    expect((await reader(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(403);
    expect((await reader(`/plans/${plan.id}/publication`, 'PUT', publish)).status).toBe(403);
    await owner(`/plans/${plan.id}/grants`, 'POST', { subjectId: 'u-planner', role: 'reader' });
    await owner(`/plans/${plan.id}/publication`, 'DELETE');
    expect((await reader(`/plans/${plan.id}`)).status).toBe(404);
    const planner = await signIn('u-planner'); expect((await planner(`/plans/${plan.id}`)).status).toBe(200);
    expect((await reader('/community')).value).toEqual([]);
  });
  it('catálogo C3 expõe apenas metadados públicos e revalida elegibilidade, decisão e revogação', async () => {
    const { owner, plan } = await privatePlan('C3'), reader = await signIn('u-reader'), planner = await signIn('u-planner');
    await owner(`/plans/${plan.id}/publication`, 'PUT', publish);
    const entry = (await reader('/community')).value[0];
    expect(Object.keys(entry).sort()).toEqual(['planId', 'title', 'summary', 'classification', 'eligible', 'canRead'].sort());
    expect(entry).toMatchObject({ canRead: false, eligible: false });
    expect((await reader(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Preciso consultar' })).status).toBe(403);
    const request = await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Análise do programa' });
    expect(request.status).toBe(201);
    expect((await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Repetida' })).status).toBe(409);
    expect((await planner(`/access-requests/${request.value.id}/decision`, 'POST', { status: 'approved' })).status).toBe(404);
    await store.transact(s => { s.users.find(u => u.id === 'u-planner')!.c3 = false; });
    expect((await owner(`/access-requests/${request.value.id}/decision`, 'POST', { status: 'approved' })).status).toBe(403);
    await store.transact(s => { s.users.find(u => u.id === 'u-planner')!.c3 = true; });
    expect((await owner(`/access-requests/${request.value.id}/decision`, 'POST', { status: 'approved' })).status).toBe(200);
    expect((await owner(`/access-requests/${request.value.id}/decision`, 'POST', { status: 'approved' })).status).toBe(409);
    expect((await planner(`/plans/${plan.id}/export-data`)).status).toBe(200);
    expect((await planner(`/plans/${plan.id}/lock`, 'POST', {})).status).toBe(403);
    await store.transact(s => { s.users.find(u => u.id === 'u-planner')!.c3 = false; });
    expect((await planner(`/plans/${plan.id}`)).status).toBe(404);
    await store.transact(s => { s.users.find(u => u.id === 'u-planner')!.c3 = true; });
    const grant = await store.read(s => s.grants.find(g => g.planId === plan.id && g.subjectId === 'u-planner')!);
    await owner(`/plans/${plan.id}/grants/${grant.id}`, 'DELETE');
    expect((await planner(`/plans/${plan.id}`)).status).toBe(404);
  });
  it('preserva editor concedido durante pedido pendente; recusas notificam sem conceder leitura', async () => {
    const { owner, plan } = await privatePlan('C3'), planner = await signIn('u-planner');
    await owner(`/plans/${plan.id}/publication`, 'PUT', publish);
    let request = (await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Análise' })).value;
    await owner(`/access-requests/${request.id}/decision`, 'POST', { status: 'rejected', decisionReason: 'Escopo diferente' });
    const bootstrap = (await planner('/bootstrap')).value;
    const notice = bootstrap.notifications.find((n: any) => n.accessRequestId === request.id);
    expect(notice).toMatchObject({ title: 'Acesso recusado' }); expect(notice.planId).toBeUndefined();
    expect((await planner(`/notifications/${notice.id}`, 'PATCH', { read: true })).status).toBe(200);
    expect((await planner(`/plans/${plan.id}`)).status).toBe(404);
    request = (await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Novo escopo' })).value;
    await owner(`/plans/${plan.id}/grants`, 'POST', { subjectId: 'u-planner', role: 'editor' });
    await owner(`/access-requests/${request.id}/decision`, 'POST', { status: 'approved' });
    expect((await planner(`/plans/${plan.id}`)).value.access.canEdit).toBe(true);
    expect(await store.read(s => s.grants.filter(g => g.planId === plan.id && g.subjectId === 'u-planner').length)).toBe(1);
  });
  it('decisões concorrentes persistem somente uma concessão e retirada impede aprovação', async () => {
    const { owner, plan } = await privatePlan('C3'), planner = await signIn('u-planner');
    await owner(`/plans/${plan.id}/publication`, 'PUT', publish);
    const request = (await planner(`/plans/${plan.id}/access-requests`, 'POST', { justification: 'Consultar' })).value;
    await owner(`/plans/${plan.id}/publication`, 'DELETE');
    expect((await owner(`/access-requests/${request.id}/decision`, 'POST', { status: 'approved' })).status).toBe(409);
    await owner(`/plans/${plan.id}/publication`, 'PUT', publish);
    const results = await Promise.all([owner(`/access-requests/${request.id}/decision`, 'POST', { status: 'approved' }), owner(`/access-requests/${request.id}/decision`, 'POST', { status: 'approved' })]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await store.read(s => s.grants.filter(g => g.planId === plan.id).length)).toBe(1);
  });
});

describe('Riscos, ações e revisão', () => {
  it('legado mantém prioridade/estado/contramedida e inicia observação na migração', async () => {
    const owner = await signIn('u-owner'), result = (await owner('/risks?programId=prog-csuv')).value;
    const risk = result.risks.find((r: any) => r.id === 'risk-supply');
    expect(risk).toMatchObject({ severity: 'medium', status: 'open', revision: 1 });
    expect(risk.probability).toBeUndefined(); expect(risk.impact).toBeUndefined(); expect(result.history).toHaveLength(2);
    expect(result.history.every((h: any) => h.at.slice(0, 10) === new Date().toISOString().slice(0, 10))).toBe(true);
    expect(risk.actions[0]).toMatchObject({ description: risk.action, dueDate: risk.dueDate, status: 'pending' });
  });
  it('exige permissão/reserva/revisão e concorrência não duplica eventos', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader');
    expect((await reader('/risks', 'POST', riskInput)).status).toBe(403);
    expect((await owner('/risks', 'POST', riskInput)).status).toBe(423);
    await owner('/plans/plan-csuv/lock', 'POST', {});
    const risk = (await owner('/risks', 'POST', { ...riskInput, id: 'risk-ev' })).value;
    expect(risk.id).not.toBe('risk-ev'); expect(risk.revision).toBe(1);
    expect((await owner(`/risks/${risk.id}`, 'PATCH', { title: 'Sem revisão' })).status).toBe(409);
    const results = await Promise.all([owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: 1, title: 'Primeiro' }), owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: 1, title: 'Segundo' })]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await store.read(s => s.riskHistory.filter(h => h.riskId === risk.id).length)).toBe(2);
    await store.transact(s => { s.locks[0].expiresAt = '2000-01-01T00:00:00.000Z'; });
    expect((await owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: 2, title: 'Reserva expirada' })).status).toBe(423);
  });
  it('valida 25 combinações, pares incompletos, limites e referências reais', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    for (let probability = 1; probability <= 5; probability++) for (let impact = 1; impact <= 5; impact++) expect((await owner('/risks', 'POST', { ...riskInput, probability, impact })).status).toBe(201);
    for (const invalid of [{ probability: 0 }, { impact: 6 }, { probability: 1.2 }, { probability: '3' }, { probability: null }, { residualProbability: 2 }, { eventId: 'INVENTADO' }, { oprCardId: 'opr-inexistente' }]) expect((await owner('/risks', 'POST', { ...riskInput, ...invalid })).status).toBe(422);
    const risk = (await owner('/risks', 'POST', riskInput)).value;
    const cleared = await owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: 1, probability: null, impact: null, eventId: '', oprCardId: '' });
    expect(cleared.status).toBe(200); expect(cleared.value.probability).toBeUndefined(); expect(cleared.value.eventId).toBeUndefined();
  });
  it('separa conclusão de ações, mitigação, fechamento e reabertura', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    let risk = (await owner('/risks', 'POST', { ...riskInput, actions: [{ description: 'Qualificar alternativa', dueDate: '2026-09-01' }, { description: 'Revisar contrato', dueDate: '2026-10-20' }] })).value;
    const patch = async (body: object) => owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: risk.revision, ...body });
    expect((await patch({ status: 'mitigated', justification: 'Alternativa aprovada' })).status).toBe(422);
    expect((await patch({ status: 'mitigated', residualProbability: 2, residualImpact: 2 })).status).toBe(422);
    risk = (await patch({ status: 'mitigated', justification: 'Alternativa aprovada', residualProbability: 2, residualImpact: 2 })).value;
    expect((await patch({ status: 'closed', evidence: 'Ata registrada' })).status).toBe(422);
    for (const action of risk.actions) risk = (await owner(`/risks/${risk.id}/actions/${action.id}`, 'PATCH', { expectedRevision: risk.revision, status: 'done', evidence: 'Relatório aprovado' })).value;
    expect(risk.status).toBe('mitigated');
    expect((await patch({ status: 'closed', evidence: '' })).status).toBe(422);
    risk = (await patch({ status: 'closed', evidence: 'Ata registrada', justification: 'Exposição eliminada' })).value;
    expect(risk.status).toBe('closed');
    expect((await patch({ status: 'open', justification: '' })).status).toBe(422);
    risk = (await patch({ status: 'open', justification: 'Nova exposição' })).value;
    expect(risk.status).toBe('open');
    const history = await store.read(s => s.riskHistory.filter(h => h.riskId === risk.id));
    expect(history.map(h => h.status)).toEqual(['open', 'mitigated', 'mitigated', 'mitigated', 'closed', 'open']);
  });
  it('ações CRUD validam revisão; riscos com contramedida pendente não nascem fechados', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    expect((await owner('/risks', 'POST', { ...riskInput, action: 'Ação legada', status: 'closed', evidence: 'Documento', justification: 'Explicação' })).status).toBe(422);
    let risk = (await owner('/risks', 'POST', riskInput)).value;
    risk = (await owner(`/risks/${risk.id}/actions`, 'POST', { expectedRevision: 1, description: 'Nova ação', dueDate: '2026-11-01' })).value;
    expect(risk.actions).toHaveLength(1); expect(risk.revision).toBe(2);
    expect((await owner(`/risks/${risk.id}/actions/${risk.actions[0].id}`, 'DELETE', { expectedRevision: 1 })).status).toBe(409);
    risk = (await owner(`/risks/${risk.id}/actions/${risk.actions[0].id}`, 'DELETE', { expectedRevision: 2 })).value;
    expect(risk.actions).toHaveLength(0); expect(risk.revision).toBe(3);
    const audit = (await owner('/audit?action=risks.update')).value.events;
    expect(audit.some((e: any) => e.changes.some((c: any) => c.field.includes('.actions.')))).toBe(true);
  });
  it('documento não remove milestone referenciado por risco', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    await owner('/risks', 'POST', { ...riskInput, eventId: 'PM' });
    const plan = (await owner('/plans/plan-csuv')).value.plan;
    plan.document.events = plan.document.events.filter((e: any) => e.id !== 'PM');
    expect((await owner('/plans/plan-csuv', 'PUT', { document: plan.document, expectedVersion: plan.version })).status).toBe(422);
  });
  it('legado encerrado/mitigado aceita metadados sem inventar avaliações ou evidências', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    await store.transact(s => { s.risks.find(r => r.id === 'risk-supply')!.status = 'closed'; });
    const old = (await owner('/risks?planId=plan-csuv')).value.risks.find((r: any) => r.id === 'risk-supply');
    const updated = await owner('/risks/risk-supply', 'PATCH', { ...old, title: 'Título legado corrigido', expectedRevision: old.revision, residualProbability: null, residualImpact: null });
    expect(updated.status).toBe(200); expect(updated.value.status).toBe('closed'); expect(updated.value.evidence).toBe(''); expect(updated.value.actions[0].status).toBe('pending');
    await store.transact(s => { s.risks.find(r => r.id === 'risk-supply')!.status = 'mitigated'; });
    expect((await owner('/risks/risk-supply', 'PATCH', { expectedRevision: updated.value.revision, title: 'Metadado mitigado', residualProbability: null, residualImpact: null })).status).toBe(200);
  });
  it('toda mudança de estado exige justificativa explícita sem reutilizar a anterior', async () => {
    const owner = await signIn('u-owner'); await owner('/plans/plan-csuv/lock', 'POST', {});
    let risk = (await owner('/risks', 'POST', { ...riskInput, justification: 'Contexto do cadastro', residualProbability: 1, residualImpact: 2, evidence: 'Relatório' })).value;
    for (const status of ['mitigated', 'closed', 'open']) {
      const before = await store.read(s => ({ events: s.audit.length, history: s.riskHistory.length }));
      expect((await owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: risk.revision, status })).status).toBe(422);
      expect((await owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: risk.revision, status, justification: '  ' })).status).toBe(422);
      expect(await store.read(s => ({ events: s.audit.length, history: s.riskHistory.length }))).toEqual(before);
      const saved = await owner(`/risks/${risk.id}`, 'PATCH', { expectedRevision: risk.revision, status, justification: `Justificativa atual para ${status}` });
      expect(saved.status).toBe(200); risk = saved.value;
      expect(risk.status).toBe(status); expect(risk.justification).toBe(`Justificativa atual para ${status}`);
    }
  });
});

describe('Gestão e auditoria transacional', () => {
  it('consolida somente planos autorizados e indica cobertura incompleta', async () => {
    const reader = await signIn('u-reader');
    await store.transact(s => { s.grants = s.grants.filter(g => !(g.subjectId === 'u-reader' && g.planId === 'plan-module')); });
    const data = (await reader('/management?programId=prog-csuv')).value;
    expect(data.plans.map((p: any) => p.plan.id)).toEqual(['plan-csuv']); expect(data.incompleteCoverage).toBe(true);
    expect(data.risks.map((r: any) => r.id)).toEqual(['risk-supply']); expect(data.dependencies).toEqual([]); expect(data.impacts).toEqual([]);
    expect(JSON.stringify(data)).not.toContain('Maturidade de software');
    expect((await reader('/management?programId=prog-ev')).status).toBe(404);
    expect((await reader('/risks?planId=plan-ev')).status).toBe(404);
    expect((await reader('/management?programId=prog-csuv&planId=plan-bhat')).status).toBe(404);
  });
  it('registra somente folhas alteradas e não duplica documento ao criar plano/baseline', async () => {
    const { owner, plan } = await privatePlan(); await owner(`/plans/${plan.id}/lock`, 'POST', {});
    await owner(`/plans/${plan.id}/baselines`, 'POST', { name: 'Antes' });
    plan.document.oprCards[0].text = 'Nova análise editorial';
    await owner(`/plans/${plan.id}`, 'PUT', { document: plan.document, expectedVersion: 1 });
    const reader = await signIn('u-reader'); await owner(`/plans/${plan.id}/grants`, 'POST', { subjectId: 'u-reader' });
    const events = (await reader(`/audit?planId=${plan.id}`)).value.events;
    expect(events.find((e: any) => e.action === 'plan.save').changes).toContainEqual({ field: 'document.oprCards.opr-0.text', before: '', after: 'Nova análise editorial' });
    for (const event of events.filter((e: any) => e.action === 'plan.create' || e.action === 'baseline.create')) expect(event.changes.some((c: any) => c.field.includes('document.oprCards'))).toBe(false);
    const before = await store.read(s => s.audit.length);
    expect((await owner(`/plans/${plan.id}`, 'PUT', { document: plan.document, expectedVersion: 1 })).status).toBe(409);
    expect(await store.read(s => s.audit.length)).toBe(before);
  });
  it('audita reordenação visual por IDs sem copiar conteúdo dos cards', async () => {
    const { owner, plan } = await privatePlan(); await owner(`/plans/${plan.id}/lock`, 'POST', {});
    const beforeOrder = plan.document.oprCards.map((c: any) => c.id);
    plan.document.oprCards.reverse();
    expect((await owner(`/plans/${plan.id}`, 'PUT', { document: plan.document, expectedVersion: 1 })).status).toBe(200);
    const events = (await owner(`/audit?planId=${plan.id}&action=plan.save`)).value.events;
    expect(events[0].changes).toContainEqual({ field: 'document.oprCards.order', before: beforeOrder, after: [...beforeOrder].reverse() });
    expect(events[0].changes.filter((c: any) => c.field.startsWith('document.'))).toHaveLength(1);
  });
  it('histórico de dependência removida não expõe origem após revogação', async () => {
    const owner = await signIn('u-owner'), reader = await signIn('u-reader');
    const dep = (await owner('/dependencies', 'POST', { fromPlanId: 'plan-module', fromItemId: 'SHRM', toPlanId: 'plan-csuv', toItemId: 'SOPM' })).value;
    await owner(`/dependencies/${dep.id}`, 'DELETE');
    expect((await reader('/audit?planId=plan-csuv&action=dependency.remove')).value.total).toBe(1);
    await owner('/plans/plan-module/grants/grant-reader-plan-module', 'DELETE');
    expect((await reader('/audit?planId=plan-csuv&action=dependency.remove')).value.total).toBe(0);
    expect((await reader('/audit?planId=plan-csuv&action=dependency.create')).value.total).toBe(0);
  });
  it('filtros por data civil, autor, operação, origem e páginas são consistentes', async () => {
    const reader = await signIn('u-reader');
    await store.transact(s => { for (const [i, at] of ['2026-10-01T02:59:59.999Z', '2026-10-01T03:00:00.000Z', '2026-10-02T02:59:59.999Z', '2026-10-02T03:00:00.000Z'].entries()) s.audit.push({ id: `date-${i}`, actorId: 'u-owner', targetId: 'plan-csuv', action: 'plan.save', at, origin: 'manual', summary: 'Data de teste' }); });
    const page = (await reader('/audit?programId=prog-csuv&from=2026-10-01&to=2026-10-01&actorId=u-owner&action=plan.save&origin=manual&page=1&pageSize=1')).value;
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 1 }); expect(page.events[0].id).toBe('date-2');
    expect((await reader('/audit?planId=plan-csuv&from=2026-10-01&to=2026-10-01&page=2&pageSize=1')).value.events[0].id).toBe('date-1');
    expect((await reader('/audit?pageSize=500')).status).toBe(422); expect((await reader('/audit?planId=plan-ev')).status).toBe(404);
  });
});

it('backup v1 valida hash original, normaliza coleções novas e preserva ações legadas', async () => {
  const state = demoSeed() as any; delete state.accessRequests; delete state.riskHistory;
  const backup = { schema: 'argus-backup-1', state, sha256: createHash('sha256').update(JSON.stringify(state)).digest('hex') };
  const file = join(directory, 'legacy-backup.json'), target = join(directory, 'restore.sqlite');
  await writeFile(file, JSON.stringify(backup));
  const run = spawnSync(process.execPath, ['--import', 'tsx', resolve('scripts/backup.ts'), '--restore', file, '--target', target], { encoding: 'utf8' });
  expect(run.status, run.stderr).toBe(0);
  const restored = new SqliteStore(target);
  const snapshot = await restored.read(s => s); await restored.close();
  expect(snapshot.accessRequests).toEqual([]); expect(snapshot.riskHistory).toHaveLength(3); expect(snapshot.locks).toEqual([]);
  expect(snapshot.risks[0].actions![0].description).toBe(state.risks[0].action);
  const reopened = new SqliteStore(target); expect(await reopened.read(s => s.riskHistory)).toEqual(snapshot.riskHistory); await reopened.close();
  const corrupt = JSON.parse(await readFile(file, 'utf8')); corrupt.state.risks[0].title = 'Manipulado'; await writeFile(file, JSON.stringify(corrupt));
  const badTarget = join(directory, 'bad.sqlite');
  const rejected = spawnSync(process.execPath, ['--import', 'tsx', resolve('scripts/backup.ts'), '--restore', file, '--target', badTarget], { encoding: 'utf8' });
  expect(rejected.status).toBe(1); expect(existsSync(badTarget)).toBe(false);
});
