import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JSZip from 'jszip';
import { createExportBytes, createOPRBytes, timelineSVG, toLegacyPlan } from '../../lib/export';
import { buildCompactDisplayList, buildDisplayList } from '../../lib/legacy-engine.mjs';
import { blankDocument } from '../../server/domain';
import type { Plan } from '../../shared/types';
import { TimelineSvg } from '../../web/timeline';

function fixture(): Plan {
 const document = blankDocument();
 document.meta.chartStart = '2026-01-01'; document.meta.chartEnd = '2026-12-31'; document.meta.showTodayLine = false;
 document.events = [{ id: 'mrd', label: 'X0(R) MRD', kind: 'milestone', when: { kind: 'absolute', date: '2026-10-14' }, lineColor: '#9C3D10' }];
 document.components = [{ id: 'c', name: 'Componente de teste', order: 0 }];
 document.activities = [{ id: 'a', componentId: 'c', name: 'Atividade de teste', start: { kind: 'absolute', date: '2026-09-01' }, end: { kind: 'absolute', date: '2026-11-01' }, status: 'planned', lane: 0, markers: [], delays: [] }];
 return { id: 'brown', name: 'Plano sintético', ownerId: 'owner', type: 'Module', region: 'LATAM', classification: 'C2', status: 'on_track', sopDate: '', version: 1, illustrative: true, programIds: [], folderIds: [], createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z', document };
}

describe('milestone marrom da referência', () => {
 it.each([false, true])('prévia compacta=%s mantém título, marcador e guia marrons', compact => {
  const plan = fixture(), before = structuredClone(plan);
  const svg = renderToStaticMarkup(createElement(TimelineSvg, { plan, compact }));
  expect(svg.match(/<text class="milestone-label"[^>]*>/)?.[0]).toContain('fill="#9C3D10"');
  expect(svg.match(/<path class="milestone-marker"[^>]*>/)?.[0]).toContain('fill="#9C3D10"');
  expect(svg.match(/<line class="milestone-guide"[^>]*>/)?.[0]).toContain('stroke="#9C3D10"');
  expect(svg).toContain('X0(R) MRD'); expect(plan).toEqual(before);
 });

 it('SVG completo e compacto preservam o marrom e a data, sem alterar a cor da atividade', () => {
  const plan = fixture(), legacy = toLegacyPlan(plan);
  for (const [compact, build] of [[false, buildDisplayList], [true, buildCompactDisplayList]] as const) {
   const dl = build(legacy), texts = dl.prims.filter((p: any) => p.k === 'text');
   expect(texts.find((p: any) => p.s === 'X0(R) MRD')?.fill).toBe('#9C3D10');
   expect(dl.prims.find((p: any) => p.k === 'poly' && p.role !== 'activity-bevel')).toMatchObject({ fill: '#9C3D10', stroke: '#9C3D10' });
   expect(dl.prims.find((p: any) => p.id === 'a')?.fill).toBe('#C5D2F2');
   const svg = timelineSVG(plan, compact, 'c');
   expect(svg).toContain('fill="#9C3D10"');
   if (compact) {
    expect(texts.find((p: any) => p.s === '14/Out/2026')?.fill).toBe('#9C3D10');
    expect(svg).toContain('14/Out/2026');
    // Compact export deliberately omits milestone guides, retaining label/date/marker.
    expect(dl.prims.filter((p: any) => p.k === 'line' && p.dash)).toHaveLength(0);
   } else expect(svg).toContain('stroke="#9C3D10"');
  }
 });

 it('PowerPoint mantém texto, seta e guia editáveis em marrom; OPR inclui data marrom', async () => {
  const plan = fixture();
  for (const [compact, bytes] of [[false, createExportBytes(plan, 'pptx')], [true, createOPRBytes(plan)]] as const) {
   const deck = await JSZip.loadAsync(bytes), slide = await deck.file('ppt/slides/slide1.xml')!.async('string');
   const shapes = [...slide.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map(([shape]) => shape);
   const title = shapes.find(shape => shape.includes('<a:t>X0(R) MRD</a:t>'));
   expect(title).toContain('<a:srgbClr val="9C3D10"/>');
   expect(shapes.some(shape => shape.includes('<a:custGeom>') && shape.includes('<a:srgbClr val="9C3D10"/>'))).toBe(true);
   if (compact) expect(shapes.find(shape => shape.includes('<a:t>14/Out/2026</a:t>'))).toContain('<a:srgbClr val="9C3D10"/>');
   else expect(shapes.some(shape => shape.includes('<a:prstDash val="dash"/>') && shape.includes('<a:srgbClr val="9C3D10"/>'))).toBe(true);
  }
 });
});
