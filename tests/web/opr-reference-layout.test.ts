import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { demoSeed } from '../fixtures/demo-seed';
import { defaultReport } from '../../shared/opr';
import { defaultSlideScene, presentationSlideScene } from '../../shared/slide-scene';
import { slideEditsSchema } from '../../shared/slide-validation';
import { createPresentationBytes, reportTimelineDisplayList, toLegacyPlan } from '../../lib/export';

const fixture = () => {
  const plan = structuredClone(demoSeed().plans[0]);
  plan.document.presentation = { includeCover: false, includeOverview: false, reports: [] };
  return plan;
};

describe('OPR conforme referência visual de 29/10/2026', () => {
  it.each([1, 2, 4, 7, 8])('acomoda %s painéis sem sobreposição, com ou sem cronograma', count => {
    for (const showTimeline of [true, false]) {
      const plan = fixture(), componentId = plan.document.components[0].id;
      const report = defaultReport(componentId);
      report.sections.push({ ...report.sections[1], id: 'extra', topic: 'custom' });
      report.sections.forEach((section, index) => { section.visible = index < count; });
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

  it('preenche o cabeçalho horizontal e isola as atividades do componente', () => {
    const plan = fixture(), id = plan.document.components[0].id;
    const dl = reportTimelineDisplayList(toLegacyPlan(plan), id);
    expect(dl.width / dl.height).toBeGreaterThanOrEqual(900 / 95 - .0001);
    const activityIds = dl.prims.map(primitive => primitive.id).filter(Boolean);
    expect(activityIds).toContain(plan.document.activities.find(item => item.componentId === id)!.id);
    for (const activity of plan.document.activities.filter(item => item.componentId !== id)) expect(activityIds).not.toContain(activity.id);
  });
});
