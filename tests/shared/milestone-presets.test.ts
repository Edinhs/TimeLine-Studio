import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { blankDocument, validateDocument } from '../../server/domain';
import { applyEditableMilestonePreset, applyMilestonePreset, editableMilestoneRows, editPlanMilestone, LIGHT_RESKIN_MILESTONES, milestoneDateChanges, milestonePresetRows, presetCandidates, synchronizePlanSop } from '../../shared/milestone-presets';
import { resolveAnchor } from '../../shared/time';
import type { Plan } from '../../shared/types';

const fixture = (): Plan => ({ ...structuredClone(demoSeed().plans[0]), sopDate: '', document: { ...blankDocument(), meta: { chartStart: '2027-01-01', chartEnd: '2029-01-01', axisMode: 'week', showTodayLine: false } } });
let sequence = 0;
const rowsFor = (plan: Plan) => milestonePresetRows(plan, () => `preset-${++sequence}`);
const date = (plan: Plan, code: string) => resolveAnchor(plan.document.events.find(event => event.code === code)!.when, plan.document, plan.sopDate);

describe('modelo Light Reskin PDP', () => {
  it('calcula os onze marcos por semanas exatas, inclusive ano bissexto e PM a 116', () => {
    const plan = fixture(), before = structuredClone(plan), rows = rowsFor(plan);
    const next = applyMilestonePreset(plan, '2028-03-01', rows);
    expect(next.document.events).toHaveLength(11);
    const expected = { SOPM: '2028-03-01', X3: '2028-01-05', LRM: '2028-01-05', X2: '2027-12-08', MPRM: '2027-09-22', X1: '2027-09-22', X0: '2027-06-30', SHRM: '2026-10-28', SFM: '2026-04-29', CM: '2026-03-04', PM: '2025-12-10' };
    for (const [code, expectedDate] of Object.entries(expected)) expect(date(next, code)).toBe(expectedDate);
    expect(next.document.meta).toMatchObject({ chartStart: '2025-12-10', chartEnd: '2029-01-01', axisMode: 'week' });
    expect(next.sopDate).toBe('2028-03-01'); expect(next.document.events.find(event => event.code === 'X3')!.when).toEqual({ kind: 'sop', weeks: -8 });
    expect(validateDocument(next.document, next.sopDate)).toEqual(next.document); expect(plan).toEqual(before);
  });

  it('revisão completa os ausentes e permite aplicar padrão sem perder identidade, vínculos ou aparência', () => {
    const plan = fixture();
    plan.document.events = [{ id: 'original-pm', label: 'PM', kind: 'milestone', when: { kind: 'absolute', date: '2027-02-01' }, lineColor: '#123456', showLine: false, source: { kind: 'import', ref: 'source' } }];
    plan.document.components = [{ id: 'component', name: 'Componente', order: 0 }];
    plan.document.activities = [{ id: 'activity', componentId: 'component', name: 'Atividade vinculada', start: { kind: 'event', eventId: 'original-pm', weeks: 0 }, end: { kind: 'absolute', date: '2028-03-01' }, lane: 0, status: 'planned', markers: [], delays: [] }];
    const rows = rowsFor(plan), pm = rows.find(row => row.code === 'PM')!;
    expect(pm.apply).toBe(false); expect(pm.targetId).toBe('original-pm');
    const preserved = applyMilestonePreset(plan, '2028-03-01', rows);
    expect(preserved.document.events.find(event => event.id === 'original-pm')).toEqual(plan.document.events[0]);
    pm.apply = true; pm.label = 'PM revisado';
    const applied = applyMilestonePreset(plan, '2028-03-01', rows);
    expect(applied.document.events.find(event => event.id === 'original-pm')).toMatchObject({ id: 'original-pm', label: 'PM revisado', code: 'PM', lineColor: '#123456', showLine: false, source: plan.document.events[0].source });
    expect(applied.document.activities).toEqual(plan.document.activities);
    expect(milestoneDateChanges(plan, applied)).toContainEqual(expect.objectContaining({ kind: 'activity-start', id: 'activity', before: '2027-02-01', after: '2025-12-10' }));
    expect(applyMilestonePreset(applied, '2028-03-01', rowsFor(applied)).document.events).toHaveLength(11);
  });

  it('reconhece somente códigos e aliases exatos; duplicatas exigem correspondência explícita', () => {
    const plan = fixture();
    plan.document.events = ['PM', ' pm ', 'Pré-PM', 'X0 Review'].map((label, i) => ({ id: `e${i}`, label, kind: 'milestone', when: { kind: 'absolute', date: '2027-01-01' } }));
    expect(presetCandidates(plan.document, 'PM').map(event => event.id)).toEqual(['e0', 'e1']);
    expect(presetCandidates(plan.document, 'X0').map(event => event.id)).toEqual(['e3']);
    const rows = rowsFor(plan); expect(() => applyMilestonePreset(plan, '2028-03-01', rows)).toThrow('Selecione qual marco');
    const pm = rows.find(row => row.code === 'PM')!; pm.targetId = 'e1'; pm.apply = true;
    const next = applyMilestonePreset(plan, '2028-03-01', rows);
    expect(next.document.events.find(event => event.id === 'e0')).toEqual(plan.document.events[0]);
    expect(next.document.events.find(event => event.id === 'e1')!.when).toEqual({ kind: 'sop', weeks: -116 });
  });

  it('SOP posterior move âncoras relativas e mantém marco fixado individualmente', () => {
    const base = fixture(), original = applyMilestonePreset(base, '2028-03-01', rowsFor(base));
    const fixed = editPlanMilestone(original, original.document.events.find(event => event.code === 'X3')!.id, { when: { kind: 'absolute', date: '2028-01-10' } });
    const next = editPlanMilestone(fixed, fixed.document.events.find(event => event.code === 'SOPM')!.id, { when: { kind: 'absolute', date: '2028-03-08' } });
    expect(next.sopDate).toBe('2028-03-08'); expect(date(next, 'SOPM')).toBe('2028-03-08');
    expect(date(next, 'LRM')).toBe('2028-01-12'); expect(date(next, 'X3')).toBe('2028-01-10');
    const adjusted = editPlanMilestone(next, next.document.events.find(event => event.code === 'X1')!.id, { when: { kind: 'sop', weeks: -22 } });
    expect(adjusted.document.events.find(event => event.code === 'X1')!.when).toEqual({ kind: 'sop', weeks: -22 });
  });

  it('exige SOP válido e bloqueia ambiguidade sem modificar plano ou seleção', () => {
    const plan = fixture(), rows = rowsFor(plan), before = structuredClone(plan);
    for (const invalid of ['', '2028-02-30', '29/10/2026']) expect(() => applyMilestonePreset(plan, invalid, rows)).toThrow('data válida');
    rows[2].weeks = 2.5; expect(() => applyMilestonePreset(plan, '2028-03-01', rows)).toThrow('semanas inteiras');
    expect(plan).toEqual(before);
    plan.document.events = ['SOP', 'SOPM'].map(id => ({ id, label: id, kind: 'milestone', when: { kind: 'absolute', date: '2028-03-01' } }));
    expect(() => applyMilestonePreset(plan, '2028-03-01', rowsFor(plan))).toThrow('mais de um');
    expect(() => synchronizePlanSop(plan, '2028-03-08')).toThrow('mais de um');
  });

  it('permite desmarcar marcos novos, mantendo o SOP e apenas as seleções solicitadas', () => {
    const plan = fixture(), rows = rowsFor(plan);
    rows.forEach(row => { row.apply = ['SOPM', 'X3'].includes(row.code); });
    const next = applyMilestonePreset(plan, '2028-03-01', rows);
    expect(next.document.events.map(event => event.code)).toEqual(['SOPM', 'X3']);
    expect(LIGHT_RESKIN_MILESTONES).toHaveLength(11);
  });

  it('editableMilestoneRows e applyEditableMilestonePreset suportam data manual, adição, edição de estilo e exclusão', () => {
    const base = fixture();
    const initial = applyMilestonePreset(base, '2028-03-01', rowsFor(base));
    const rows = editableMilestoneRows(initial, () => `custom-${++sequence}`);
    expect(rows.length).toBeGreaterThanOrEqual(11);

    const x2 = rows.find(r => r.code === 'X2')!;
    x2.dateMode = 'manual';
    x2.manualDate = '2027-12-15';
    x2.kind = 'review';
    x2.lineColor = '#0F766E';

    const x3 = rows.find(r => r.code === 'X3')!;
    x3.deleted = true;

    rows.push({
      code: 'CUSTOM-TEST',
      label: 'Design Freeze',
      weeks: 0,
      apply: true,
      targetId: '',
      newId: 'custom-freeze',
      dateMode: 'manual',
      manualDate: '2027-08-10',
      kind: 'style_event',
      lineColor: '#7C3AED',
      isCustom: true,
    });

    const updated = applyEditableMilestonePreset(initial, '2028-03-01', rows);
    expect(updated.document.events.some(e => e.code === 'X3')).toBe(false);
    const updatedX2 = updated.document.events.find(e => e.code === 'X2')!;
    expect(updatedX2.when).toEqual({ kind: 'absolute', date: '2027-12-15' });
    expect(updatedX2.kind).toBe('review');
    expect(updatedX2.lineColor).toBe('#0F766E');
    const customEv = updated.document.events.find(e => e.id === 'custom-freeze')!;
    expect(customEv).toMatchObject({ label: 'Design Freeze', kind: 'style_event', lineColor: '#7C3AED', when: { kind: 'absolute', date: '2027-08-10' } });
  });
});
