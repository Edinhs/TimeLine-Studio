import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildCompactDisplayList, buildDisplayList, toSVG } from '../../lib/legacy-engine.mjs';
import { createExportBytes, createOPRBytes, timelineSVG } from '../../lib/export';
import type { Plan } from '../../shared/types';
import { LEGEND_STATUSES } from '../../shared/presentation';

const legacyFixture = (axis: 'month' | 'week' = 'month', scale = 1): any => ({
  project: { name: 'Geometria dos marcos', chart_start: '2026-01-01', chart_end: '2026-12-31',
    axis_mode: axis, today: '2026-06-01', show_today_line: true, logo_path: 'none',
    layout: { font_scale: scale, band_h: 60 }, legend: { hidden: true } },
  milestones: [
    { id: 'sop', label: 'SOP', date: '2026-06-01', style: 'gate', show_line: true, show_marker: true },
    { id: 'review', label: 'Review de validação', date: '2026-06-02', style: 'xgate', show_line: true, show_marker: true },
    { id: 'focus', label: 'Focus do programa', date: '2026-06-03', style: 'gate', show_line: true, show_marker: false },
  ],
  groups: [], components: [{ id: 'c', name: 'Novo componente', order: 0 }],
  activities: [{ id: 'a', component_id: 'c', name: 'Validação', start: '2026-07-01',
    end: '2026-11-01', status: 'ontime', lane: 0, markers: [] }],
});
const prims = (dl: any): any[] => dl.prims;
const vertical = (dl: any) => prims(dl).filter(p => p.k === 'line' && p.x1 === p.x2);
const todayLabel = (dl: any) => prims(dl).find(p => p.k === 'text' && p.s === 'Today');
const textBottom = (p: any) => p.y + p.size * 0.3;

describe('faixa protegida de rótulos no cronograma exportado', () => {
  it.each([['month', 0.7], ['month', 1], ['month', 2], ['week', 1], ['week', 2]] as const)(
    'inicia todas as guias abaixo de textos e marcadores, eixo %s e escala %s', (axis, scale) => {
      const fixture = legacyFixture(axis, scale);
      const dl = buildDisplayList(fixture);
      const labels = prims(dl).filter(p => p.k === 'text' && fixture.milestones.some((m: any) => m.label === p.s));
      const markerBottom = Math.max(...prims(dl).filter(p => p.k === 'poly' && p.role !== 'activity-bevel').flatMap(p => p.pts.map((pt: number[]) => pt[1])));
      const protectedBottom = Math.max(markerBottom, ...labels.map(textBottom), textBottom(todayLabel(dl)));
      const bodyLines = vertical(dl).filter(p => p.y2 > dl.height - 1);
      expect(bodyLines.length).toBeGreaterThan(3);
      expect(new Set(bodyLines.map(p => p.y1)).size).toBe(1);
      for (const line of bodyLines) expect(line.y1).toBeGreaterThan(protectedBottom);
      expect(todayLabel(dl).y).toBeLessThan(Math.min(...labels.map(p => p.y - p.size)));
      const bar = prims(dl).find(p => p.k === 'rect' && p.id === 'a');
      expect(bar.y).toBeGreaterThan(protectedBottom);
      const guideTop = bodyLines[0].y1;
      for (const line of vertical(dl)) expect(line.y2 <= todayLabel(dl).y - todayLabel(dl).size || line.y1 >= guideTop).toBe(true);
    },
  );

  it('conserva componentes em caixas azuis com texto branco centralizado', () => {
    const dl = buildDisplayList(legacyFixture());
    const label = prims(dl).find(p => p.k === 'text' && p.s === 'Novo componente');
    const box = prims(dl).find(p => p.k === 'rect' && p.fill === '#243782' && p.x < label.x && p.y < label.y);
    expect(box).toBeDefined(); expect(label.fill).toBe('#FFFFFF'); expect(label.anchor).toBe('middle');
    expect(label.x).toBe(box.x + box.w / 2);
    expect(label.y).toBeGreaterThan(box.y); expect(label.y).toBeLessThan(box.y + box.h);
  });

  it('show_line=false preserva rótulo e marcador, ocultando apenas sua guia', () => {
    const fixture = legacyFixture();
    fixture.milestones[1].show_line = false;
    fixture.milestones[1].color_override = '#ABCDEF';
    fixture.milestones.push({ id: 'hidden', label: 'Oculto', date: '2026-06-01', hidden: true });
    const dl = buildDisplayList(fixture);
    expect(prims(dl).some(p => p.k === 'text' && p.s === 'Review de validação')).toBe(true);
    expect(prims(dl).some(p => p.k === 'poly' && p.fill === '#ABCDEF')).toBe(true);
    expect(vertical(dl).some(p => p.stroke === '#ABCDEF')).toBe(false);
    expect(prims(dl).some(p => p.k === 'text' && p.s === 'Oculto')).toBe(false);
  });

  it.each([['full', buildDisplayList], ['compact', buildCompactDisplayList]] as const)(
    '%s usa cor da situação, quatro faces chanfradas, sombra difusa e texto escuro bold', (_name, build) => {
      for (const status of ['ontime', 'attention', 'delayed', 'concluded', 'concluded_delay']) {
        const fixture = legacyFixture(); fixture.activities[0].status = status;
        const snapshot = structuredClone(fixture);
        const dl = build(fixture);
        const bar = prims(dl).find(p => p.k === 'rect' && p.id === 'a');
        const palette = LEGEND_STATUSES.find(s => s.key === status)!;
        expect(bar.fill).toBe(palette.fill); expect(bar.stroke).toBe(palette.stroke); expect(bar.rx).toBeUndefined();
        const shadows = prims(dl).filter(p => p.role === 'activity-shadow');
        expect(shadows).toHaveLength(6);
        for (const shadow of shadows) { expect(shadow.y).toBeGreaterThanOrEqual(bar.y + bar.h); expect(shadow.w).toBeGreaterThanOrEqual(bar.w); }
        expect(shadows.at(-1).y + shadows.at(-1).h - bar.y - bar.h).toBeGreaterThan(bar.h * 0.7);
        const faces = prims(dl).filter(p => p.role === 'activity-bevel');
        expect(faces).toHaveLength(4); expect(faces[0].fill).not.toBe(bar.fill); expect(faces[1].fill).not.toBe(bar.fill);
        for (const face of faces) { expect(face.k).toBe('poly'); expect(face.pts).toHaveLength(4); }
        const label = prims(dl).find(p => p.k === 'text' && p.s.startsWith('Validação'));
        expect(label.fill).toBe('#28364A'); expect(label.weight).toBe(700); expect(label.anchor).toBe('middle');
        expect(label.x).toBe(bar.x + bar.w / 2); expect(label.y).toBeGreaterThan(bar.y); expect(label.y).toBeLessThan(bar.y + bar.h);
        expect(fixture).toEqual(snapshot);
      }
    },
  );

  it.each([['full', buildDisplayList], ['compact', buildCompactDisplayList]] as const)(
    '%s respeita cores personalizadas explícitas e mantém a mesma composição', (_name, build) => {
      const fixture = legacyFixture();
      fixture.project.legend = { statuses: { ontime: { fill: '#123456', stroke: '#234567', text: '#FEDCBA' } } };
      const dl = build(fixture);
      const bar = prims(dl).find(p => p.id === 'a');
      expect(bar.fill).toBe('#123456'); expect(bar.stroke).toBe('#234567');
      expect(prims(dl).filter(p => p.role === 'activity-bevel')).toHaveLength(4);
      expect(prims(dl).find(p => p.k === 'text' && p.s.startsWith('Validação')).fill).toBe('#FEDCBA');
    },
  );

  it('legenda mostra as cinco amostras padronizadas que correspondem às barras', () => {
    const fixture = legacyFixture(); fixture.project.legend.hidden = false;
    const dl = buildDisplayList(fixture);
    const samples = prims(dl).filter(p => p.k === 'rect' && p.w === 11 && p.h === 8);
    expect(samples.map(p => p.fill)).toEqual(['#FFE79A', '#BCE0BE', '#F8D294', '#FAC4C6', '#C5D2F2']);
    expect(prims(dl).find(p => p.id === 'a').fill).toBe('#C5D2F2');
    for (const state of ['Planned', 'Delayed', 'Concluded', 'Concluded w/ Delay', 'Ongoing'])
      expect(prims(dl).some(p => p.k === 'text' && p.s === state)).toBe(true);
  });

  it.each([['full', buildDisplayList], ['compact', buildCompactDisplayList]] as const)(
    '%s não inclui Today desligado ou fora da janela', (_name, build) => {
      for (const variant of ['disabled', 'before', 'after']) {
        const fixture = legacyFixture();
        if (variant === 'disabled') fixture.project.show_today_line = false;
        else fixture.project.today = variant === 'before' ? '2025-12-31' : '2027-01-01';
        const dl = build(fixture);
        expect(todayLabel(dl)).toBeUndefined(); expect(vertical(dl).some(p => p.stroke === '#FF0000')).toBe(false);
      }
    },
  );

  it.each([0.7, 1, 2])('compacto mantém guias de marcos ausentes e Today abaixo de todos os rótulos, escala %s', scale => {
    const fixture = legacyFixture('month', scale);
    fixture.activities[0].markers = [{ label: 'PV individual', date: '2026-06-02', color: '#123456' }];
    const dl = buildCompactDisplayList(fixture);
    const labels = prims(dl).filter(p => p.k === 'text' && fixture.milestones.some((m: any) => m.label === p.s));
    const labelBottom = Math.max(...labels.map(textBottom));
    const bodyLines = vertical(dl).filter(p => p.stroke === '#FF0000' || p.stroke === '#123456');
    expect(bodyLines).toHaveLength(1);
    for (const line of bodyLines) expect(line.y1).toBeGreaterThan(labelBottom);
    expect(new Set(bodyLines.map(p => p.y1)).size).toBe(1);
    expect(vertical(dl).filter(p => p.dash)).toHaveLength(1);
    expect(todayLabel(dl).y).toBeLessThan(Math.min(...labels.map(p => p.y - p.size)));
    expect(toSVG(dl)).toContain('>Today</text>');
  });

  it('compacto sem marcos ou atividades mantém Today abaixo da palavra', () => {
    const fixture = legacyFixture(); fixture.milestones = []; fixture.activities = [];
    const dl = buildCompactDisplayList(fixture);
    const guide = vertical(dl).find(p => p.stroke === '#FF0000');
    expect(guide.y1).toBeGreaterThan(textBottom(todayLabel(dl)));
  });

  it('SVG, PDF, PPTX e OPR reutilizam a composição e preservam os sete cards', async () => {
    const plan: Plan = { id: 'geometry', name: 'Geometria dos marcos', type: 'Module', region: 'LATAM',
      ownerId: 'owner', classification: 'C2', status: 'on_track', sopDate: '', version: 1,
      programIds: [], folderIds: [], illustrative: true, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
      document: { schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2026-12-31', axisMode: 'month', todayDate: '2026-06-01', showTodayLine: true },
        groups: [], components: [{ id: 'c', name: 'Novo componente', order: 0 }],
        events: [{ id: 'sop', label: 'SOP', kind: 'milestone', when: { kind: 'absolute', date: '2026-06-01' } }],
        activities: [{ id: 'a', componentId: 'c', name: 'Validação', start: { kind: 'absolute', date: '2026-07-01' }, end: { kind: 'absolute', date: '2026-11-01' }, status: 'planned', lane: 0, markers: [], delays: [] }],
        oprCards: Array.from({ length: 7 }, (_, i) => ({ id: 'opr' + i, title: 'Card ' + i, text: 'Revisão ' + i, status: 'green' })) },
    };
    expect(new TextDecoder().decode(createExportBytes(plan, 'svg'))).toBe(timelineSVG(plan));
    expect(timelineSVG(plan)).toContain('fill="#C5D2F2"'); expect(timelineSVG(plan)).not.toContain('fill="#B4C7E7"');
    expect(timelineSVG(plan)).toContain('>Today</text>'); expect(timelineSVG(plan, true)).toContain('>Today</text>');
    expect(new TextDecoder().decode(createExportBytes(plan, 'pdf').slice(0, 8))).toContain('%PDF-1.');
    const deck = await JSZip.loadAsync(createExportBytes(plan, 'pptx'));
    const full = await deck.file('ppt/slides/slide1.xml')!.async('string');
    expect(full).toContain('<a:t>Today</a:t>'); expect(full).toContain('<a:t>Novo componente</a:t>');
    expect(full).toContain('val="C5D2F2"'); expect(full).toContain('val="152D83"'); expect(full).toContain('<a:custGeom>');
    const activityText = full.match(/<p:sp>[\s\S]*?<\/p:sp>/g)!.find(shape => /<a:t>Validação/.test(shape) && shape.includes('<a:pPr algn="ctr"/>'))!;
    expect(activityText).toContain('<a:pPr algn="ctr"/>');
    expect(activityText).toMatch(/<a:rPr[^>]*b="1"/); expect(activityText).toContain('<a:srgbClr val="28364A"/>');
    const opr = await JSZip.loadAsync(createOPRBytes(plan));
    const slide = await opr.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide).toContain('<a:t>Today</a:t>');
    for (const card of plan.document.oprCards) expect(slide).toContain(card.title);
  });
});
