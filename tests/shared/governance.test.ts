import { describe, expect, it } from 'vitest';
import { blankDocument } from '../../server/domain';
import { analyzeCpm, baselineVariances, cpmKey, governanceIndicators } from '../../shared/governance';
import { emptyGovernance } from '../../shared/governance-types';
import type { Activity, Baseline, Deliverable, Plan } from '../../shared/types';

const absolute = (date: string) => ({ kind: 'absolute' as const, date });
function plan(id = 'p', durations = [3, 2, 4]): Plan {
  const document = blankDocument();
  document.activities = durations.map((duration, i): Activity => ({ id: `${i}`, componentId: 'c', name: `Atividade ${i}`, start: absolute('2026-01-01'), end: absolute(`2026-01-${String(duration + 1).padStart(2, '0')}`), status: 'planned', lane: 0, markers: [], delays: [] }));
  return { id, name: id, type: '', region: '', ownerId: '', classification: 'C1', status: 'on_track', sopDate: '2026-01-01', version: 1, programIds: [], folderIds: [], document, createdAt: '', updatedAt: '', illustrative: false };
}
function config(id = 'p', links: [string, string, number?][] = []) {
  return { ...emptyGovernance(id), scheduleLinks: links.map(([fromItemId, toItemId, lagDays = 0], i) => ({ id: `${i}`, fromItemId, toItemId, lagDays })) };
}

describe('CPM com durações em dias corridos', () => {
  it('calcula cadeia e lag; preserva documentos e ignora datas como restrições', () => {
    const p = plan(), before = JSON.stringify(p);
    p.document.activities[1].start = absolute('2027-01-01'); p.document.activities[1].end = absolute('2027-01-03');
    const result = analyzeCpm([p], [config('p', [['0', '1', 1], ['1', '2']])], []);
    expect(result.durationDays).toBe(10);
    expect(result.nodes.map(n => [n.earliestStart, n.latestStart, n.floatDays])).toEqual([[0, 0, 0], [4, 4, 0], [6, 6, 0]]);
    expect(result.nodes.every(n => n.critical)).toBe(true);
    const original = plan(); analyzeCpm([original], [config()], []); expect(JSON.stringify(original)).toBe(before);
  });
  it('calcula ramificação diamond e folga do ramo menor', () => {
    const result = analyzeCpm([plan('p', [2, 3, 6, 1])], [config('p', [['0', '1'], ['0', '2'], ['1', '3'], ['2', '3']])], []);
    expect(result.durationDays).toBe(9);
    expect(result.nodes.map(n => n.floatDays)).toEqual([0, 3, 0, 0]);
  });
  it('trata eventos como duração zero e resolve âncoras relativas', () => {
    const p = plan('p', [7]);
    p.document.events = [{ id: 'sop', label: 'SOP', kind: 'milestone', when: absolute('2026-02-01') }];
    p.sopDate = ''; p.document.activities[0].start = { kind: 'sop', weeks: -2 }; p.document.activities[0].end = { kind: 'event', eventId: 'sop', weeks: -1 };
    const result = analyzeCpm([p], [config('p', [['0', 'sop']])], []);
    expect(result.durationDays).toBe(7); expect(result.nodes[1].durationDays).toBe(0); expect(result.nodes[1].earliestStart).toBe(7);
  });
  it('aceita lag negativo sem inícios negativos e limita todos os fins ao makespan', () => {
    const result = analyzeCpm([plan('p', [10, 2])], [config('p', [['0', '1', -20]])], []);
    expect(result.durationDays).toBe(10); expect(result.nodes.map(n => n.earliestStart)).toEqual([0, 0]);
    expect(result.nodes.map(n => n.floatDays)).toEqual([0, 8]);
  });
  it('calcula rede composta somente por marcos de duração zero', () => {
    const p = plan('p', []);
    p.document.events = ['a', 'b', 'c'].map(id => ({ id, label: id, kind: 'milestone', when: absolute('2026-02-01') }));
    const result = analyzeCpm([p], [config('p', [['a', 'b'], ['b', 'c']])], []);
    expect(result.status).toBe('valid'); expect(result.durationDays).toBe(0);
    expect(result.nodes.every(n => n.durationDays === 0 && n.floatDays === 0 && n.critical)).toBe(true);
  });
  it.each([Number.MAX_SAFE_INTEGER + 1, 3651, -3651, Infinity])('rejeita lag fora do limite seguro: %s', lag => {
    expect(analyzeCpm([plan()], [config('p', [['0', '1', lag]])], []).status).toBe('invalid');
  });
  it('separa IDs iguais e IDs contendo separadores entre planos', () => {
    const a = plan('p:q', [2]), b = plan('p', [4]); b.document.activities[0].id = 'q:0';
    const result = analyzeCpm([a, b], [], [{ id: 'd', fromPlanId: a.id, fromItemId: '0', toPlanId: b.id, toItemId: 'q:0', lagDays: 0, description: '' }]);
    expect(result.nodes[0].key).not.toBe(result.nodes[1].key); expect(result.nodes[0].key).toBe(cpmKey('p:q', '0')); expect(result.durationDays).toBe(6);
  });
  it('sinaliza componentes desconectados, vínculos ausentes e cobertura incompleta', () => {
    const result = analyzeCpm([plan()], [config()], [], true);
    expect(result.status).toBe('valid'); expect(result.warnings.join(' ')).toMatch(/Cobertura incompleta/); expect(result.warnings.join(' ')).toMatch(/desconectados/); expect(result.warnings.join(' ')).toMatch(/nenhum vínculo/);
    expect(analyzeCpm([], [], []).status).toBe('empty');
  });
  it.each(([ [[ '0', '1' ], [ '1', '0' ]], [['0', 'missing']], [['0', '1', 0.5]] ] as [string, string, number?][][]).map(links => ({ links })))('invalida ciclo, item ausente ou lag fracionário %j', ({ links }) => {
    const result = analyzeCpm([plan()], [config('p', links)], []);
    expect(result.status).toBe('invalid'); expect(result.nodes).toEqual([]);
  });
  it('invalida datas, duração negativa e referência relativa ausente', () => {
    for (const bad of [absolute('2026-02-30'), absolute('2025-12-01'), { kind: 'event' as const, eventId: 'missing', weeks: 0 }]) {
      const p = plan(); p.document.activities[0].end = bad;
      expect(analyzeCpm([p], [config()], []).status).toBe('invalid');
    }
  });
});

describe('avanço por aceite de folhas EAP', () => {
  it.each([Infinity, NaN, 0, -1, Number.MAX_VALUE])('retorna desconhecido para pesos inválidos ou overflow: %s', weight => {
    const g = emptyGovernance('p');
    g.workPackages = ['a', 'b'].map(id => ({ id, title: id, weight, acceptanceCriteria: '', raci: { responsibleId: '', accountableId: '', consultedIds: [], informedIds: [] } }));
    const result = governanceIndicators(g, []);
    expect(result.weightedProgress).toBeNull(); expect(result.warnings.join(' ')).toMatch(/Pesos inválidos/);
  });
  it('exclui pais e exige entregável próprio concluído com evidência', () => {
    const g = emptyGovernance('p');
    g.workPackages = [ ['parent', undefined, 100, 'd1'], ['a', 'parent', 3, 'd1'], ['b', 'parent', 1, 'd2'], ['c', undefined, 2, undefined] ].map(([id, parentId, weight, deliverableId]) => ({ id: id as string, parentId: parentId as string | undefined, title: id as string, weight: weight as number, deliverableId: deliverableId as string | undefined, acceptanceCriteria: '', raci: { responsibleId: '', accountableId: '', consultedIds: [], informedIds: [] } }));
    const deliveries: Deliverable[] = ['d1', 'd2'].map(id => ({ id, planId: 'p', title: id, ownerId: '', dueDate: '', status: 'done', evidence: id === 'd1' ? 'Documento aprovado' : '  ', p1: false, comment: '' }));
    const result = governanceIndicators(g, deliveries);
    expect(result.weightedProgress).toBe(50); expect(result.acceptedPackages).toBe(1); expect(result.totalLeafPackages).toBe(3); expect(result.warnings).toHaveLength(2);
    expect(governanceIndicators(g, deliveries.map(d => ({ ...d, planId: 'other' }))).weightedProgress).toBe(0);
    expect(governanceIndicators(emptyGovernance('p'), []).weightedProgress).toBeNull();
  });
});

describe('desvios de baseline', () => {
  it('resolve SOP de cada versão, inclui removidos e preserva snapshots', () => {
    const p = plan(), b: Baseline = { id: 'base', planId: p.id, name: '', version: 1, sopDate: p.sopDate, document: structuredClone(p.document), authorId: '', createdAt: '' };
    p.document.activities[0].start = { kind: 'sop', weeks: 0 }; p.document.activities[0].end = { kind: 'sop', weeks: 1 };
    b.document.activities[0] = structuredClone(p.document.activities[0]); p.sopDate = '2026-01-08';
    p.document.activities.splice(1, 1); p.document.activities.push({ ...p.document.activities[0], id: 'added' });
    p.document.activities[1].end = { kind: 'event', eventId: 'missing', weeks: 0 };
    const snapshots = JSON.stringify([p, b]), results = baselineVariances(p, b);
    expect(results.find(r => r.itemId === '0')).toMatchObject({ status: 'changed', startDeltaDays: 7, endDeltaDays: 7 });
    expect(results.find(r => r.itemId === '1')?.status).toBe('removed'); expect(results.find(r => r.itemId === '2')?.status).toBe('unresolved'); expect(results.find(r => r.itemId === 'added')?.status).toBe('added');
    expect(JSON.stringify([p, b])).toBe(snapshots);
  });
  it('compara marcos de duração zero e desvios negativos', () => {
    const p = plan('p', []); p.document.events = [{ id: 'm', label: 'Marco', kind: 'milestone', when: absolute('2026-01-01') }];
    const b: Baseline = { id: 'b', planId: 'p', name: '', version: 1, sopDate: '', document: structuredClone(p.document), authorId: '', createdAt: '' }; b.document.events[0].when = absolute('2026-01-03');
    expect(baselineVariances(p, b)[0]).toMatchObject({ kind: 'event', startDeltaDays: -2, endDeltaDays: -2 });
  });
});
