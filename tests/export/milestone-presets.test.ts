import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { demoSeed } from '../fixtures/demo-seed';
import { blankDocument } from '../../server/domain';
import { applyMilestonePreset, milestonePresetRows, synchronizePlanSop } from '../../shared/milestone-presets';
import { resolveAnchor } from '../../shared/time';
import { createExportBytes, createPresentationBytes, reportTimelineSVG, toLegacyPlan } from '../../lib/export';
import { TimelineSvg } from '../../web/timeline';
import { legacyJson } from '../../server/imports';

describe('marcos padrão no PDP, OPR e exports', () => {
  const fixture = () => {
    const plan = { ...structuredClone(demoSeed().plans[0]), sopDate: '', document: blankDocument() };
    plan.document.meta = { chartStart: '2027-01-01', chartEnd: '2028-06-01', axisMode: 'month', showTodayLine: false };
    plan.document.components = [{ id: 'component', name: 'Componente de teste', order: 0 }];
    let sequence = 0;
    return applyMilestonePreset(plan, '2028-03-01', milestonePresetRows(plan, () => `m${++sequence}`));
  };
  it('prévia completa e OPR conservam todos os nomes, inclusive os pares do mesmo dia', () => {
    const plan = fixture();
    for (const html of [renderToStaticMarkup(createElement(TimelineSvg, { plan })), reportTimelineSVG(plan, 'component')])
      for (const event of plan.document.events) expect(html).toContain(event.label);
    const html = renderToStaticMarkup(createElement(TimelineSvg, { plan }));
    expect(html.match(/class="milestone-label"/g)).toHaveLength(11);
    const legacy = toLegacyPlan(plan);
    expect(legacy.milestones.find((event: any) => event.code === 'X3').date).toBe('2028-01-05');
    expect(legacy.milestones.find((event: any) => event.code === 'LRM').date).toBe('2028-01-05');
    expect(legacy.milestones.find((event: any) => event.code === 'MPRM').date).toBe('2027-09-22');
    expect(legacy.milestones.find((event: any) => event.code === 'X1').date).toBe('2027-09-22');
  });
  it('JSON mantém as âncoras relativas após reimportação, sem transformar o vínculo em data fixa', () => {
    const plan = fixture(), roundtrip = legacyJson(JSON.parse(new TextDecoder().decode(createExportBytes(plan, 'json'))), 'preset.json');
    const { legacyPayload: _legacy, ...document } = roundtrip.document;
    expect(document).toEqual(plan.document); expect(roundtrip.sopDate).toBe(plan.sopDate);
    const next = synchronizePlanSop({ ...plan, ...roundtrip }, '2028-03-08');
    const x3 = next.document.events.find(event => event.code === 'X3')!;
    expect(resolveAnchor(x3.when, next.document, next.sopDate)).toBe('2028-01-12');
  });
  it('PowerPoint padrão e apresentação contêm os onze marcos em objetos editáveis', async () => {
    const plan = fixture();
    plan.document.presentation = { includeCover: false, includeOverview: false, reports: [] };
    for (const bytes of [createExportBytes(plan, 'pptx'), createPresentationBytes(plan)]) {
      const zip = await JSZip.loadAsync(bytes), xml = await zip.file('ppt/slides/slide1.xml')!.async('string');
      for (const event of plan.document.events) expect(xml).toContain(event.label);
      expect(xml.match(/<p:sp>/g)!.length).toBeGreaterThan(11);
    }
  });
});
