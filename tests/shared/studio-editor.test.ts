import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import {
  addStudioAnnotation,
  addStudioDependency,
  addStudioImage,
  addStudioShape,
  addStudioTable,
  addStudioTableCol,
  addStudioTableRow,
  addSubordinateActivity,
  createStudioHistory,
  duplicateActivity,
  duplicateEvent,
  getLayers,
  isLayerLocked,
  isLayerVisible,
  jumpStudioHistory,
  moveEventDate,
  moveMultiSelection,
  pushStudioHistory,
  redoStudioHistory,
  reorderLayers,
  setActivityDurationDays,
  toggleLayerLock,
  toggleLayerVisibility,
  undoStudioHistory,
  updateStudioTableCell,
} from '../../shared/studio-editor';
import { resolveAnchor } from '../../shared/time';

const fixture = () => structuredClone(demoSeed().plans[0]);

describe('engine do editor visual do cronograma', () => {
  it('gerencia camadas: ocultar, bloquear e reorganizar ordem', () => {
    const plan = fixture();
    expect(getLayers(plan.document)).toHaveLength(8);
    expect(isLayerVisible(plan.document, 'milestones')).toBe(true);
    expect(isLayerLocked(plan.document, 'milestones')).toBe(false);

    const hidden = toggleLayerVisibility(plan, 'milestones');
    expect(isLayerVisible(hidden.document, 'milestones')).toBe(false);

    const locked = toggleLayerLock(hidden, 'activities');
    expect(isLayerLocked(locked.document, 'activities')).toBe(true);

    const reordered = reorderLayers(locked, 0, 2);
    expect(getLayers(reordered.document)[2].key).toBe('milestones');
  });

  it('move marcos respeitando sincronização SOP e duplica marcos/atividades', () => {
    const plan = fixture();
    const sopMoved = moveEventDate(plan, 'SOPM', '2028-01-15');
    expect(sopMoved.sopDate).toBe('2028-01-15');

    const evDup = duplicateEvent(plan, 'PM', 'PM-copy');
    expect(evDup.document.events.some(e => e.id === 'PM-copy' && e.label.includes('cópia'))).toBe(true);

    const actDup = duplicateActivity(plan, 'a-design', 'a-design-copy');
    expect(actDup.document.activities.some(a => a.id === 'a-design-copy')).toBe(true);
  });

  it('cria atividade subordinada e recalcula duração em dias', () => {
    const plan = fixture();
    const withSub = addSubordinateActivity(plan, 'a-design', 'a-sub-1');
    const sub = withSub.document.activities.find(a => a.id === 'a-sub-1');
    expect(sub?.parentId).toBe('a-design');
    expect(sub?.componentId).toBe('c-structure');

    const resized = setActivityDurationDays(withSub, 'a-sub-1', 21);
    const updatedSub = resized.document.activities.find(a => a.id === 'a-sub-1')!;
    const start = resolveAnchor(updatedSub.start, resized.document, resized.sopDate);
    const end = resolveAnchor(updatedSub.end, resized.document, resized.sopDate);
    const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
    expect(days).toBe(21);
  });

  it('cria dependências sem duplicatas nem auto-referência e suporta formas, imagens, textos e tabelas', () => {
    let plan = fixture();
    plan = addStudioDependency(plan, 'a-design', 'a-design', 'FS', 'dep-self');
    expect(plan.document.studio?.dependencies ?? []).toHaveLength(0);

    plan = addStudioDependency(plan, 'a-design', 'a-sw', 'FS', 'dep-1');
    plan = addStudioDependency(plan, 'a-design', 'a-sw', 'SS', 'dep-dup');
    expect(plan.document.studio?.dependencies).toHaveLength(1);

    plan = addStudioShape(plan, { id: 'sh-1', kind: 'roundRect', x: 100, y: 120, w: 140, h: 60, fill: '#EFF6FF', stroke: '#2563EB' });
    plan = addStudioImage(plan, { id: 'img-1', name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgo=', x: 200, y: 200, w: 120, h: 80 });
    plan = addStudioAnnotation(plan, { id: 'txt-1', text: 'Observação', date: '2026-10-01', y: 0.4 });
    plan = addStudioTable(plan, { id: 'tbl-1', x: 300, y: 240, w: 220, h: 100, headers: ['A', 'B'], rows: [['1', '2']] });
    plan = updateStudioTableCell(plan, 'tbl-1', 0, 1, 'Atualizado');
    plan = addStudioTableRow(plan, 'tbl-1');
    plan = addStudioTableCol(plan, 'tbl-1');

    expect(plan.document.studio?.shapes).toHaveLength(1);
    expect(plan.document.studio?.images).toHaveLength(1);
    expect(plan.document.annotations).toHaveLength(1);
    expect(plan.document.studio?.tables?.[0].rows).toHaveLength(2);
    expect(plan.document.studio?.tables?.[0].headers).toHaveLength(3);
    expect(plan.document.studio?.tables?.[0].rows[0][1]).toBe('Atualizado');

    const moved = moveMultiSelection(plan, [{ kind: 'shape', id: 'sh-1' }, { kind: 'table', id: 'tbl-1' }], 0, 25, 15);
    expect(moved.document.studio?.shapes?.[0].x).toBe(125);
    expect(moved.document.studio?.tables?.[0].y).toBe(255);
  });

  it('mantém histórico de desfazer, refazer e salto direto até 50 entradas', () => {
    const p0 = fixture();
    const p1 = addStudioShape(p0, { id: 's1', kind: 'rect', x: 10, y: 10, w: 50, h: 50 });
    const p2 = addStudioShape(p1, { id: 's2', kind: 'ellipse', x: 30, y: 30, w: 50, h: 50 });

    let hist = createStudioHistory(p0, 'Inicial');
    hist = pushStudioHistory(hist, p1, 'Retângulo', 'h-1');
    hist = pushStudioHistory(hist, p2, 'Elipse', 'h-2');
    expect(hist.present.id).toBe('h-2');

    hist = undoStudioHistory(hist);
    expect(hist.present.id).toBe('h-1');
    expect(hist.present.snapshot.document.studio?.shapes).toHaveLength(1);

    hist = redoStudioHistory(hist);
    expect(hist.present.id).toBe('h-2');

    hist = jumpStudioHistory(hist, 'hist-0');
    expect(hist.present.snapshot.document.studio?.shapes ?? []).toHaveLength(0);
    expect(hist.future).toHaveLength(2);
  });
});
