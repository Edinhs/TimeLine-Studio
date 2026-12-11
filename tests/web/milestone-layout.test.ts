import { describe, expect, it } from 'vitest';
import type { TimelineEvent } from '../../shared/types';
import { placeMilestones } from '../../shared/milestone-layout';

const mark = (id: string, x: number, labelPosition: TimelineEvent['labelPosition'] = 'above') => ({
  event: { id, kind: 'milestone', label: id + ' (cópia)', when: { kind: 'absolute', date: '2026-12-10' }, labelPosition, size: 24 } satisfies TimelineEvent,
  x, date: '2026-12-10',
});

describe('faixas dos marcos', () => {
  it('separa rótulos e símbolos concorrentes e reaproveita a faixa para marcos distantes', () => {
    const layout = placeMilestones([mark('LRM', 190), mark('X1', 190), mark('X2', 225, 'below'), mark('SOP', 420, 'on_line')], 110, 445, 106, 160, size => size);
    const [lrm, x1, x2, sop] = ['LRM', 'X1', 'X2', 'SOP'].map(id => layout.items.find(item => item.event.id === id)!);
    expect(lrm.x).toBe(x1.x);
    expect(x1.y - x1.above).toBeGreaterThan(lrm.y + lrm.below);
    expect(x2.y - x2.above).toBeGreaterThan(x1.y + x1.below);
    expect(sop.y).toBe(lrm.y);
    expect(sop.anchor).toBe('end');
    expect(sop.labelX).toBeLessThan(sop.x - sop.size / 2);
    expect(layout.bottom).toBeGreaterThan(x2.y + x2.below);
  });

  it('mantém marcos na mesma linha quando visualmente próximos e só quebra abaixo perto de sobreposição', () => {
    const mk = (id: string, label: string, x: number) => ({
      event: { id, kind: 'milestone', label, when: { kind: 'absolute', date: '2026-12-10' }, labelPosition: 'above', size: 16 } satisfies TimelineEvent,
      x, date: '2026-12-10',
    });

    const sameRow = placeMilestones([mk('cad', 'CAD Advanced (PM)', 200), mk('sfm', 'SFM', 285)], 110, 800, 100, 140, size => size);
    const cadSame = sameRow.items.find(i => i.event.id === 'cad')!;
    const sfmSame = sameRow.items.find(i => i.event.id === 'sfm')!;
    expect(sfmSame.y).toBe(cadSame.y);

    const stacked = placeMilestones([mk('cad', 'CAD Advanced (PM)', 200), mk('sfm', 'SFM', 255)], 110, 800, 100, 140, size => size);
    const cadStack = stacked.items.find(i => i.event.id === 'cad')!;
    const sfmStack = stacked.items.find(i => i.event.id === 'sfm')!;
    expect(sfmStack.y).toBeGreaterThan(cadStack.y);
  });
});
