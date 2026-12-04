import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createExportBytes, createOPRBytes, toLegacyPlan } from '../../lib/export';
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
});
