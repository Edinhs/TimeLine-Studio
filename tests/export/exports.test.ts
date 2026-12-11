import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildStudioDisplayList, createExportBytes, createOPRBytes, timelineDisplayList, toLegacyPlan } from '../../lib/export';
import { lineGeometryFromEndpoints } from '../../shared/studio-line';
import { buildStudioRows } from '../../shared/studio-rows';
import type { Plan } from '../../shared/types';
import { CLASSIFICATIONS, CLASSIFICATION_NAMES } from '../../shared/classification';

export const exportFixture: Plan = {
  id: 'test-plan', name: 'Módulo integrado', ownerId: 'test-owner', type: 'Module', region: 'LATAM',
  classification: 'C2', status: 'on_track', sopDate: '2027-10-04', version: 2, programIds: [], folderIds: [],
  illustrative: true, createdAt: '2026-09-29T12:00:00Z', updatedAt: '2026-09-29T12:00:00Z',
  document: { schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2027-12-31', axisMode: 'month', showTodayLine: true },
    groups: [{ id: 'g', label: '1', order: 0 }], components: [{ id: 'c', name: 'Cluster', order: 0, groupId: 'g' }],
    events: [{ id: 'sop', label: 'SOP', kind: 'milestone', when: { kind: 'sop', weeks: 0 } }, { id: 'review', label: 'Review', kind: 'review', when: { kind: 'event', eventId: 'sop', weeks: -8 } }],
    activities: [{ id: 'a', componentId: 'c', name: '=HYPERLINK("unsafe")', start: { kind: 'absolute', date: '2026-10-01' }, end: { kind: 'event', eventId: 'review', weeks: -2 }, status: 'ongoing', lane: 0, markers: [{ id: 'marker', label: 'PV', when: { kind: 'sop', weeks: -4 } }], delays: [] }],
    oprCards: ['Development Schedule', 'Sourcing status', 'Mechanical Development', 'Software Development', 'Hardware Design', 'EHE Validation', 'Functional requirements'].map((title, i) => ({ id: 'card' + i, title, text: 'Open Points and Risks: revisão necessária.', status: 'green' })) }
};
describe('interoperabilidade PDP e OPR', () => {
  it('exporta trimestres e mantém a primeira atividade na linha do grupo recolhido', () => {
    const plan = structuredClone(exportFixture);
    Object.assign(plan.document.meta, { axisMode: 'quarter', chartStart: '2027-01-01', chartEnd: '2027-12-31' });
    plan.document.components[0].collapsed = true;
    const [group, activity] = buildStudioRows(plan.document, 100, 40).rows;
    expect(group.kind).toBe('component');
    expect(activity).toMatchObject({ kind: 'activity', y: group.y, h: group.h });
    if (group.kind !== 'component' || activity.kind !== 'activity') throw new Error('Linhas esperadas ausentes');
    expect(group.labelY).toBe(group.y + group.h / 2);
    const studio = buildStudioDisplayList(plan);
    const compact = timelineDisplayList(toLegacyPlan(plan), true);
    for (const display of [studio, compact]) {
      expect(display.prims.filter(item => item.k === 'text' && /^Q[1-4]$/.test(item.s)).map(item => item.s)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    }
  });
  it('estende o bloco do grupo e omite atividades ocultadas dos cronogramas', () => {
    const plan = structuredClone(exportFixture);
    const visible = plan.document.activities[0];
    plan.document.activities.push(
      { ...visible, id: 'second', name: 'Atividade B', lane: 1 },
      { ...visible, id: 'hidden', name: 'Ocultada', lane: 2, hidden: true },
    );
    const [group, , last] = buildStudioRows(plan.document, 100, 40).rows;
    expect(last).toMatchObject({ kind: 'activity', activity: { id: 'second' } });
    expect(group.y + group.h).toBe(last.y + last.h);
    expect(buildStudioRows(plan.document, 100, 40).rows).toHaveLength(3);
    plan.document.components[0].hidden = true;
    expect(buildStudioRows(plan.document, 100, 40).rows).toHaveLength(0);
    expect(timelineDisplayList(toLegacyPlan(plan), true, 'c').prims.some(p => p.role === 'activity-bar')).toBe(false);
  });
  it('preserva a direção, o pontilhado e a ponta de seta das linhas do plano', async () => {
    const plan = structuredClone(exportFixture);
    plan.document.studio = {
      shapes: [
        { id: 'dotted', kind: 'line', lineStyle: 'dotted', stroke: '#AE37B5', ...lineGeometryFromEndpoints({ x: 300, y: 280 }, { x: 400, y: 205 }) },
        { id: 'arrow', kind: 'arrow', stroke: '#37AE85', ...lineGeometryFromEndpoints({ x: 470, y: 200 }, { x: 470, y: 300 }) },
      ],
    };
    const svg = new TextDecoder().decode(createExportBytes(plan, 'svg'));
    expect(svg).toContain('x1="300.00" y1="280.00" x2="400.00" y2="205.00" stroke="#AE37B5"');
    expect(svg).toContain('stroke-dasharray="2 4.8"');
    expect(svg).toMatch(/<polygon points="470\.00,300\.00 [^"]+" fill="#37AE85"/);
    const zip = await JSZip.loadAsync(createExportBytes(plan, 'pptx'));
    const slide = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide).toMatch(/<a:xfrm flipV="1">(?:(?!<\/p:sp>).)*<a:prstDash val="sysDot"\/>/s);
  });
  it.each(CLASSIFICATIONS)('preserva %s no JSON e identifica o nível correto na OPR', async classification => {
    const plan = { ...exportFixture, classification };
    const json = JSON.parse(new TextDecoder().decode(createExportBytes(plan, 'json')));
    expect(json.project.classification).toBe(classification);
    expect(json.argus.classification).toBe(classification);
    const zip = await JSZip.loadAsync(createOPRBytes(plan));
    const slide = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide).toContain(`${CLASSIFICATION_NAMES[classification]} (${classification})`);
  });
  it('preserva âncoras no JSON e resolve datas para consumidores legados', () => {
    const p = JSON.parse(new TextDecoder().decode(createExportBytes(exportFixture, 'json')));
    expect(p.schema_version).toBe('1.13'); expect(p.milestones[1].date).toBe('2027-08-09');
    expect(p.activities[0].end).toBe('2027-07-26'); expect(p.argus.document.activities[0].end.kind).toBe('event');
    expect(toLegacyPlan({ ...exportFixture, sopDate: '2027-10-11' }).activities[0].start).toBe('2026-10-01');
  });
  it('CSV neutraliza fórmula e XLSX pode ser lido por uma biblioteca independente', () => {
    const csv = new TextDecoder().decode(createExportBytes(exportFixture, 'csv')); expect(csv).toContain("'=HYPERLINK");
    const workbook = XLSX.read(createExportBytes(exportFixture, 'xlsx'), { type: 'array' });
    expect(workbook.SheetNames).toEqual(['Input Timeline', 'Input Milestone', 'Schedule', 'Auditoria']);
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets['Input Timeline'], { header: 1 }) as unknown[][];
    expect(rows[2][1]).toBe(exportFixture.document.activities[0].name);
  });
  it('PDF tem estrutura real, SVG escapa conteúdo e PPTX contém formas editáveis', async () => {
    const pdf = createExportBytes(exportFixture, 'pdf'); expect(new TextDecoder().decode(pdf.slice(0, 8))).toContain('%PDF-1.');
    mkdirSync('test-results', { recursive: true }); writeFileSync('test-results/pdp.pdf', pdf);
    const svg = new TextDecoder().decode(createExportBytes(exportFixture, 'svg')); expect(svg).toContain('<svg'); expect(svg).not.toContain('<script');
    const zip = await JSZip.loadAsync(createExportBytes(exportFixture, 'pptx'));
    const slide = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide).toContain('<a:t>Módulo integrado'); expect(slide).toContain('<a:custGeom>'); expect(slide.match(/<p:sp>/g)!.length).toBeGreaterThan(20);
  });
  it('OPR conserva sete tópicos, grade e cronograma com texto editável', async () => {
    const zip = await JSZip.loadAsync(createOPRBytes(exportFixture)); const slide = await zip.file('ppt/slides/slide1.xml')!.async('string');
    for (const card of exportFixture.document.oprCards) expect(slide).toContain(card.title);
    expect(slide).toContain('Internal (C2)'); expect(slide).toContain('Review'); expect(slide).toContain('<p:pic>');
    expect(slide.match(/Open Points and Risks:/g)!.length).toBe(7);
    writeFileSync('test-results/opr.pptx', createOPRBytes(exportFixture));
  });
  it('SVG não aceita atributos ou URLs injetados em cores de marcadores', () => {
    const plan = structuredClone(exportFixture);
    plan.document.activities[0].markers[0].color = '\" onload=\"alert(1)';
    const svg = new TextDecoder().decode(createExportBytes(plan, 'svg'));
    expect(svg).not.toContain('onload='); expect(svg).not.toContain('alert(1)');
  });
  it('exporta com o layout visual principal do Timeline Studio (logo, responsável, update e legenda)', async () => {
    const plan = structuredClone(exportFixture);
    plan.document.meta.responsible = 'Ederson QA';
    plan.document.meta.lastUpdate = '2026-12-09';
    plan.document.activities[0].fillColor = '#2563EB';
    plan.document.studio = {
      shapes: [{ id: 'sh1', kind: 'roundRect', x: 320, y: 220, w: 90, h: 36, fill: '#EFF6FF', stroke: '#152D83', label: 'Gate Studio' }],
      dependencies: [{ id: 'dep1', fromId: 'a', toId: 'sop', type: 'FS', color: '#0F766E' }],
    };
    const svg = new TextDecoder().decode(createExportBytes(plan, 'svg'));
    expect(svg).toContain('Responsável: Ederson QA');
    expect(svg).toContain('Update: 2026-12-09');
    expect(svg).not.toContain('Marco / Atividade');
    expect(svg).toContain('Gate Studio');
    expect(svg).toContain('fill="#2563EB"');
    expect(svg).toContain('<image');
    const pdf = createExportBytes(plan, 'pdf');
    expect(new TextDecoder().decode(pdf.slice(0, 8))).toContain('%PDF-1.');
    const zip = await JSZip.loadAsync(createExportBytes(plan, 'pptx'));
    const slide = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(slide).toContain('Gate Studio');
    expect(slide).toContain('Responsável: Ederson QA');
  });
});
