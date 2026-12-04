import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { validateDocument } from '../../server/domain';
import { presentationSettings, presentationNextSteps, presentationStepRows } from '../../shared/presentation-layout';
import { createExportBytes } from '../../lib/export';

describe('modelo de apresentação e próximos passos', () => {
  it('aplica capa e cronograma por padrão sem gravar ou alterar o plano', () => {
    const plan = structuredClone(demoSeed().plans[0]), before = structuredClone(plan);
    expect(presentationSettings(plan)).toMatchObject({ includeCover: true, includeOverview: true, title: `${plan.name} – Project status` });
    presentationNextSteps(plan); presentationStepRows(plan);
    expect(plan).toEqual(before);
  });
  it('preserva a opção explícita de omitir slides, inclusive em validação e JSON', () => {
    const plan = structuredClone(demoSeed().plans[0]);
    plan.document.presentation = { includeCover: false, includeOverview: false, reports: [] };
    expect(presentationSettings(plan)).toMatchObject({ includeCover: false, includeOverview: false });
    expect(validateDocument(plan.document, plan.sopDate).presentation).toEqual(plan.document.presentation);
    expect(JSON.parse(new TextDecoder().decode(createExportBytes(plan, 'json'))).argus.document.presentation).toEqual(plan.document.presentation);
  });
  it('gera Next Steps de atividades abertas e resolve âncoras reais, sem duplicar concluídas', () => {
    const plan = structuredClone(demoSeed().plans[0]);
    const base = structuredClone(plan.document.activities[0]);
    plan.document.activities = [
      { ...base, id: 'closed', name: 'Concluída', status: 'concluded' },
      { ...base, id: 'later', name: 'Entrega posterior', status: 'planned', owner: 'Líder real', start: { kind: 'absolute', date: '2026-10-01' }, end: { kind: 'absolute', date: '2026-12-01' } },
      { ...base, id: 'sooner', name: 'Entrega próxima', status: 'ongoing', owner: undefined, start: { kind: 'absolute', date: '2026-09-01' }, end: { kind: 'absolute', date: '2026-11-01' } },
    ];
    expect(presentationNextSteps(plan).map(step => step.id)).toEqual(['sooner', 'later']);
    expect(presentationStepRows(plan)[1]).toEqual(['Entrega próxima', '01/09/2026', '01/11/2026', 'Não informado']);
    expect(presentationStepRows(plan)[2]).toEqual(['Entrega posterior', '01/10/2026', '01/12/2026', 'Líder real']);
    expect(presentationStepRows(plan)).toHaveLength(5);
  });
  it('mantém linhas vazias do modelo quando não há próximas atividades', () => {
    const plan = structuredClone(demoSeed().plans[0]); plan.document.activities = [];
    expect(presentationStepRows(plan)).toEqual([['Next Steps', 'Start Date', 'Close Date', 'Lead Name'], ...Array.from({ length: 4 }, () => ['', '', '', ''])]);
  });
});
