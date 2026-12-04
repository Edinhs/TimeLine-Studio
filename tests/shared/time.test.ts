import { describe, expect, it } from 'vitest';
import { blankDocument } from '../../server/domain';
import { resolveAnchor, sopDateFor } from '../../shared/time';

describe('SOP como milestone opcional', () => {
  it('datas absolutas não dependem de SOP e referências relativas exigem um marco real', () => {
    const doc = blankDocument();
    expect(resolveAnchor({ kind: 'absolute', date: '2027-05-01' }, doc, '')).toBe('2027-05-01');
    expect(() => resolveAnchor({ kind: 'sop', weeks: 0 }, doc, '')).toThrow('Cadastre o milestone SOP');
  });
  it('usa o milestone SOP sem inventar uma data e conserva a referência legada', () => {
    const doc = blankDocument();
    doc.events = [{ id: 'production', label: 'Início de produção', code: 'SOP', kind: 'milestone', when: { kind: 'absolute', date: '2027-05-01' } }];
    expect(sopDateFor(doc, '')).toBe('2027-05-01');
    expect(resolveAnchor({ kind: 'sop', weeks: -1 }, doc, '')).toBe('2027-04-24');
    expect(resolveAnchor({ kind: 'sop', weeks: -1 }, doc, '2027-06-01')).toBe('2027-05-25');
  });
  it('não escolhe uma referência ambígua e rejeita ciclo no próprio SOP', () => {
    const doc = blankDocument();
    doc.events = [{ id: 'production', label: 'SOP', kind: 'milestone', when: { kind: 'sop', weeks: 0 } }];
    expect(() => sopDateFor(doc, '')).toThrow('ciclo');
    doc.events[0].when = { kind: 'absolute', date: '2027-05-01' };
    doc.events.push({ id: 'other', code: 'SOP', label: 'Outra produção', kind: 'milestone', when: { kind: 'absolute', date: '2027-06-01' } });
    expect(() => sopDateFor(doc, '')).toThrow('mais de um');
    expect(resolveAnchor({ kind: 'event', eventId: 'other', weeks: 1 }, doc, '')).toBe('2027-06-08');
  });
});
