import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Activity, Deliverable, Risk } from '../../shared/types';
import { defaultReport, presentationPages, removeReportBox, reportFor, saveComponentReport, sectionActivities, removeReportActivityReferences } from '../../shared/opr';
import { defaultSlideScene } from '../../shared/slide-scene';

function fixture() {
  const plan = structuredClone(demoSeed().plans[0]);
  plan.id = 'report-plan'; plan.name = 'Programa de teste'; plan.document.presentation = undefined;
  plan.document.events = [{ id: 'gate', label: 'Gate comum', kind: 'milestone', when: { kind: 'absolute', date: '2026-06-01' } }];
  plan.document.components = [{ id: 'a', name: 'Componente A', supplier: 'Fornecedor A', order: 2 }, { id: 'b', name: 'Componente B', order: 1 }];
  const activity = (id: string, componentId: string, name: string, status: Activity['status'] = 'planned'): Activity => ({ id, componentId, name, status, lane: 0, start: { kind: 'event', eventId: 'gate', weeks: 0 }, end: { kind: 'event', eventId: 'gate', weeks: 2 }, markers: [], delays: [] });
  plan.document.activities = [activity('a-sw', 'a', 'SW release'), activity('a-buy', 'a', 'Sourcing fornecedor'), activity('a-other', 'a', 'Etapa inédita'), activity('b-sw', 'b', 'Software confidencial B', 'delayed')];
  return plan;
}
describe('One Page Report automático por componente', () => {
  it('exclui apenas a caixa escolhida e mantém o gráfico quando a caixa do cronograma é removida', () => {
    const plan = fixture();
    plan.document.presentation = removeReportBox(plan.document, reportFor(plan, 'a'), 'software');
    let elements = defaultSlideScene(plan, 'component:a').elements;
    expect(elements.some(item => item.id === 'section-software-title')).toBe(false);
    expect(elements.some(item => item.id === 'section-hardware-title')).toBe(true);
    expect(reportFor(plan, 'b').sections.some(section => section.id === 'software')).toBe(true);

    plan.document.presentation = removeReportBox(plan.document, reportFor(plan, 'a'), 'schedule');
    elements = defaultSlideScene(plan, 'component:a').elements;
    expect(elements.some(item => item.id === 'section-schedule-box')).toBe(false);
    expect(elements.some(item => item.id === 'section-schedule-timeline')).toBe(true);
    expect(reportFor(plan, 'a').sections[0]).toMatchObject({ id: 'schedule', visible: false });
  });
  it('gera sete tópicos por componente em ordem estável sem modificar o plano nem copiar textos globais', () => {
    const plan = fixture(); plan.document.oprCards[0].text = 'Texto editorial global não atribuído';
    const before = structuredClone(plan), pages = presentationPages(plan);
    expect(pages.map(p => p.componentId)).toEqual(['b', 'a']);
    expect(pages.every(p => p.sections.length === 7)).toBe(true);
    expect(pages[1].title).toContain('Componente A [Fornecedor A]');
    expect(JSON.stringify(pages[1])).not.toContain('Software confidencial B');
    expect(JSON.stringify(pages)).not.toContain('Texto editorial global');
    expect(plan).toEqual(before);
  });
  it('reflete marcos comuns, datas relativas, duração e nomes personalizados da legenda ao vivo', () => {
    const plan = fixture(); plan.document.meta.legend = { statuses: { ontime: { label: 'Prevista pelo time' } } };
    let page = presentationPages(plan).find(p => p.componentId === 'a')!;
    expect(page.sections[0].content).toContain('Gate comum: 01/06/2026');
    expect(page.sections[3].content).toContain('2 sem');
    expect(page.sections[3].content).toContain('Prevista pelo time');
    plan.document.events[0].when = { kind: 'absolute', date: '2026-07-01' };
    page = presentationPages(plan).find(p => p.componentId === 'a')!;
    expect(page.sections[3].content).toContain('01/07/2026 → 15/07/2026');
  });
  it('permite corrigir sugestão temática e deixa atividade sem categoria no cronograma', () => {
    const plan = fixture(), report = defaultReport('a');
    expect(sectionActivities(plan, 'a', report.sections[3]).map(a => a.id)).toEqual(['a-sw']);
    report.sections[3].activityIds = ['a-other', 'b-sw'];
    expect(sectionActivities(plan, 'a', report.sections[3]).map(a => a.id)).toEqual(['a-other']);
    report.sections[3].activityIds = [];
    expect(sectionActivities(plan, 'a', report.sections[3])).toEqual([]);
    expect(sectionActivities(plan, 'a', report.sections[0])).toHaveLength(3);
  });
  it('preserva personalização independente e restaura o automático sem apagar notas', () => {
    const plan = fixture(), a = reportFor(plan, 'a'), b = reportFor(plan, 'b');
    a.title = 'Página individual'; a.sections[3].mode = 'manual'; a.sections[3].text = 'Texto só A'; a.sections[3].notes = 'Nota só A'; a.sections[3].status = 'green';
    plan.document.presentation = saveComponentReport(plan.document, a);
    plan.document.presentation = saveComponentReport(plan.document, b);
    let page = presentationPages(plan).find(p => p.componentId === 'a')!;
    expect(page.sections[3]).toMatchObject({ content: 'Texto só A\n\nNota só A', resolvedStatus: 'green' });
    expect(presentationPages(plan).find(p => p.componentId === 'b')!.sections[3].content).not.toContain('Texto só A');
    a.sections[3].mode = 'automatic'; a.sections[3].status = 'auto';
    plan.document.presentation = saveComponentReport(plan.document, a);
    page = presentationPages(plan).find(p => p.componentId === 'a')!;
    expect(page.sections[3].content).toContain('SW release'); expect(page.sections[3].content).toContain('Nota só A');
    expect(plan.document.presentation.reports).toHaveLength(2);
  });
  it('não transforma atividade planejada/em andamento em avaliação de risco verde', () => {
    const plan = fixture(); let page = presentationPages(plan).find(p => p.componentId === 'a')!;
    expect(page.sections[3].resolvedStatus).toBe('none');
    plan.document.activities[0].status = 'ongoing'; expect(presentationPages(plan)[1].sections[3].resolvedStatus).toBe('none');
    plan.document.activities[0].status = 'concluded'; expect(presentationPages(plan)[1].sections[3].resolvedStatus).toBe('green');
    plan.document.activities[0].delays = [{ start: '2026-06-16', end: '2026-06-22' }]; expect(presentationPages(plan)[1].sections[3].resolvedStatus).toBe('orange');
    plan.document.activities[0].status = 'delayed'; expect(presentationPages(plan)[1].sections[3].resolvedStatus).toBe('red');
  });
  it('só agrega riscos/entregáveis explicitamente vinculados e pertencentes ao plano autorizado', () => {
    const plan = fixture(), report = defaultReport('a'); report.sections[3].riskIds = ['risk', 'foreign']; report.sections[3].deliverableIds = ['del', 'foreign-del'];
    plan.document.presentation = saveComponentReport(plan.document, report);
    const risk: Risk = { id: 'risk', planId: plan.id, title: 'Risco escolhido', description: 'Evidência', ownerId: 'test', severity: 'high', status: 'open', dueDate: '2026-06-20', action: 'Recuperação' };
    const del: Deliverable = { id: 'del', planId: plan.id, title: 'Entrega escolhida', ownerId: 'test', dueDate: '2026-06-20', status: 'pending', p1: false, evidence: '', comment: '' };
    const pages = presentationPages(plan, { risks: [risk, { ...risk, id: 'foreign', planId: 'another', title: 'NÃO REVELAR' }], deliverables: [del, { ...del, id: 'foreign-del', planId: 'another', title: 'NÃO REVELAR' }] });
    expect(pages[1].sections[3].content).toContain('Risco escolhido'); expect(pages[1].sections[3].content).toContain('Entrega escolhida');
    expect(pages[1].sections[3].resolvedStatus).toBe('red'); expect(JSON.stringify(pages)).not.toContain('NÃO REVELAR');
    expect(pages[0].sections[3].content).not.toContain('Risco escolhido');
  });
  it('mantém conteúdo manual completo e avisa excesso de texto em vez de truncar', () => {
    const plan = fixture(), report = defaultReport('a'); report.sections[2].mode = 'manual'; report.sections[2].text = 'Informação completa '.repeat(100);
    plan.document.presentation = saveComponentReport(plan.document, report);
    const page = presentationPages(plan)[1]; expect(page.sections[2].content).toBe(report.sections[2].text); expect(page.warnings.join(' ')).toContain('Mechanical Development');
  });
  it('sumariza grande volume explicitamente e rejeita componente inexistente', () => {
    const plan = fixture(); for (let i = 0; i < 8; i++) plan.document.activities.push({ ...plan.document.activities[0], id: 'extra' + i });
    expect(presentationPages(plan)[1].sections[3].content).toContain('+ 5 atividades');
    expect(() => reportFor(plan, 'missing')).toThrow('Componente'); expect(() => saveComponentReport(plan.document, defaultReport('missing'))).toThrow('Componente');
  });
  it('remover atividade desvincula seleções explícitas sem apagar texto editorial e sem voltar ao automático', () => {
    const plan = fixture(), report = defaultReport('a'); report.sections[3].activityIds = ['a-sw']; report.sections[3].notes = 'Observação preservada';
    plan.document.presentation = saveComponentReport(plan.document, report);
    removeReportActivityReferences(plan.document, 'a-sw');
    expect(plan.document.presentation.reports[0].sections[3]).toMatchObject({ activityIds: [], notes: 'Observação preservada' });
    expect(plan.document.presentation.reports[0].sections[0].activityIds).toBeUndefined();
  });
});
