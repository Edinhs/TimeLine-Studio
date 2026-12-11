import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultReport, setReportBoxCount } from '../../shared/opr';
import { defaultSlideScene, presentationSlideScene, saveSlideScene } from '../../shared/slide-scene';
import { slideEditsSchema } from '../../shared/slide-validation';
import { buildStudioDisplayList, createPresentationBytes, reportTimelineDisplayList, reportTimelineSVG } from '../../lib/export';

const fixture = () => {
  const plan = structuredClone(demoSeed().plans[0]);
  plan.document.presentation = { includeCover: false, includeOverview: false, reports: [] };
  return plan;
};

describe('OPR conforme referência visual de 29/10/2026', () => {
  it.each([0, 1, 2, 4, 7, 8, 12])('acomoda %s painéis sem sobreposição, com ou sem cronograma', count => {
    for (const showTimeline of [true, false]) {
      const plan = fixture(), componentId = plan.document.components[0].id;
      let id = 0;
      const report = setReportBoxCount(defaultReport(componentId), count, () => `extra-${++id}`);
      report.showTimeline = showTimeline;
      plan.document.presentation!.reports = [report];
      const scene = defaultSlideScene(plan, `component:${componentId}`);
      const panels = scene.elements.filter(element => element.id.endsWith('-box'));
      expect(panels).toHaveLength(count);
      const timeline = scene.elements.find(element => element.type === 'timeline');
      expect(!!timeline).toBe(showTimeline);
      for (const panel of panels) {
        expect(panel.x).toBeGreaterThanOrEqual(0); expect(panel.x + panel.w).toBeLessThanOrEqual(960);
        expect(panel.y + panel.h).toBeLessThanOrEqual(518);
        if (timeline) expect(panel.y).toBeGreaterThan(timeline.y + timeline.h);
        for (const other of panels.filter(item => item !== panel))
          expect(panel.x + panel.w <= other.x || other.x + other.w <= panel.x || panel.y + panel.h <= other.y || other.y + other.h <= panel.y).toBe(true);
      }
      expect(slideEditsSchema.safeParse([{ slideId: scene.id, elements: scene.elements, removedIds: [], order: scene.elements.map(element => element.id) }]).success).toBe(true);
    }
  });

  it('exportação padrão e cena editável vazia têm a mesma geometria e conteúdo', async () => {
    const plan = fixture(), id = plan.document.components[0].id;
    const before = structuredClone(plan);
    const standard = await JSZip.loadAsync(createPresentationBytes(plan, id));
    expect(plan).toEqual(before);
    plan.document.presentation!.slideEdits = [{ slideId: `component:${id}`, elements: [], removedIds: [], order: [] }];
    const edited = await JSZip.loadAsync(createPresentationBytes(plan, id));
    expect(await standard.file('ppt/slides/slide1.xml')!.async('string')).toBe(await edited.file('ppt/slides/slide1.xml')!.async('string'));
  });

  it('conserva a posição e o texto de objetos personalizados anteriores', () => {
    const plan = fixture(), id = `component:${plan.document.components[0].id}`;
    const title = { ...defaultSlideScene(plan, id).elements.find(element => element.id === 'title')!, x: 42, y: 35, text: 'Título autoral' };
    plan.document.presentation!.slideEdits = [{ slideId: id, elements: [title], removedIds: [], order: [] }];
    expect(presentationSlideScene(plan, id).elements.find(element => element.id === 'title')).toEqual(title);
  });

  it('usa a linha atual do Studio em cada OPR sem esticar as formas', () => {
    const plan = fixture(), first = plan.document.activities[0];
    first.fillColor = '#37AE85';
    const studio = buildStudioDisplayList(plan);
    for (const component of plan.document.components) {
      const report = reportTimelineDisplayList(plan, component.id);
      expect(report.width).toBeLessThan(studio.width);
      expect(report.height).toBeLessThan(studio.height);
      expect(report.prims.some(primitive => primitive.k === 'text' && primitive.s === component.name)).toBe(false);
      for (const activity of plan.document.activities) {
        const studioBar = studio.prims.find(primitive => primitive.id === activity.id);
        const reportBar = report.prims.find(primitive => primitive.id === activity.id);
        if (activity.componentId !== component.id || !studioBar) expect(reportBar).toBeUndefined();
        else {
          expect(reportBar?.x).toBeLessThan(studioBar.x);
          expect(reportBar?.w).toBeCloseTo(studioBar.w);
          expect(reportBar?.h).toBeLessThanOrEqual(studioBar.h);
          expect(reportBar).toMatchObject({ fill: studioBar.fill });
        }
      }
    }
    const svg = reportTimelineSVG(plan, first.componentId);
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('#37AE85');
    expect(svg).not.toContain('<image');
  });

  it('mantém marcos coincidentes em níveis distintos e reduz o espaço até a primeira atividade', () => {
    const plan = fixture();
    const [component] = plan.document.components;
    plan.document.meta.chartStart = '2026-01-01';
    plan.document.meta.chartEnd = '2026-12-31';
    plan.document.meta.showTodayLine = false;
    const activity = plan.document.activities.find(item => item.componentId === component.id)!;
    activity.start = { kind: 'absolute', date: '2026-05-01' };
    activity.end = { kind: 'absolute', date: '2026-08-01' };
    plan.document.events = ['Verificação A', 'Verificação B', 'Verificação C'].map((label, index) => ({
      id: `event-${index}`, label, kind: 'milestone', when: { kind: 'absolute', date: '2026-05-01' },
    }));
    const report = reportTimelineDisplayList(plan, component.id);
    const studio = buildStudioDisplayList(plan);
    const labels = (dl: typeof report) => dl.prims.filter(p => p.k === 'text' && p.s.startsWith('Verificação'));
    expect(labels(report)).toHaveLength(3);
    expect(new Set(labels(report).map(p => p.y)).size).toBe(3);
    expect(report.prims.find(p => p.id === activity.id)?.y).toBeLessThan(studio.prims.find(p => p.id === activity.id)?.y);
  });

  it('a caixa oculta sai da prévia e suas edições voltam ao reexibi-la', () => {
    const plan = fixture(), componentId = plan.document.components[0].id, id = `component:${componentId}`;
    const report = defaultReport(componentId);
    const initial = defaultSlideScene(plan, id);
    const chosen = initial.elements.find(element => element.id === 'section-sourcing-title')!;
    plan.document.presentation = { reports: [report], slideEdits: [{
      slideId: id, elements: [{ ...chosen, text: 'Título editado' }], order: [], removedIds: [],
    }] };
    plan.document.presentation.reports = [setReportBoxCount(report, 0, () => 'unused')];
    const hidden = presentationSlideScene(plan, id);
    expect(hidden.elements.some(element => element.id === chosen.id)).toBe(false);
    plan.document.presentation = saveSlideScene(plan.document.presentation, defaultSlideScene(plan, id), {
      ...hidden, background: '#F0F0F0',
    });
    plan.document.presentation.reports = [setReportBoxCount(report, 2, () => 'unused')];
    expect(presentationSlideScene(plan, id).elements.find(element => element.id === chosen.id)?.text).toBe('Título editado');
  });
});
