import { expect, it } from 'vitest';
import { createExportBytes } from '../../lib/export';
import { extractImport } from '../../server/imports';
import { readConfig } from '../../server/config';
import type { Plan } from '../../shared/types';

const plan: Plan = { id: 'roundtrip', name: 'Roundtrip PDP', type: 'Module', region: 'LATAM', ownerId: 'u', classification: 'C2', status: 'on_track', sopDate: '2027-12-01', version: 1, programIds: [], folderIds: [], createdAt: '2026-09-29T00:00:00Z', updatedAt: '2026-09-29T00:00:00Z', illustrative: true,
  document: { schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2027-12-31', axisMode: 'month', showTodayLine: true }, groups: [], components: [{ id: 'c', name: 'Módulo', order: 0 }], events: [{ id: 'SOP', label: 'SOP', kind: 'milestone', when: { kind: 'sop', weeks: 0 } }], activities: [{ id: 'a', name: 'Validação', componentId: 'c', start: { kind: 'sop', weeks: -20 }, end: { kind: 'sop', weeks: -4 }, status: 'planned', lane: 0, markers: [], delays: [] }], oprCards: [{ id: 'opr', title: 'Development Schedule', text: 'Revisar marco', status: 'red' }] } };
const config = readConfig({ ARGUS_ROOT: process.cwd() });
it('JSON exportado reimporta sem perder âncora, status, SOP e OPR', async () => {
  const imported = await extractImport(config, Buffer.from(createExportBytes(plan, 'json')), 'plan.json', 'test');
  expect(imported.sopDate).toBe(plan.sopDate); expect(imported.document.activities[0].start).toEqual(plan.document.activities[0].start);
  expect(imported.document.activities[0].status).toBe('planned'); expect(imported.document.oprCards[0].status).toBe('red');
});
it('XLSX legado exportado reimporta tabela estruturada sem chamar modelo', async () => {
  const imported = await extractImport(config, Buffer.from(createExportBytes(plan, 'xlsx')), 'plan.xlsx', 'test');
  expect(imported.requiresModel).toBe(false); expect(imported.document.activities[0].name).toBe('Validação');
  expect(imported.document.activities[0].start).toEqual({ kind: 'absolute', date: '2027-07-14' });
});
it('PDF exportado reconstrói o gráfico localmente e sinaliza as datas estimadas', async () => {
  const imported = await extractImport(config, Buffer.from(createExportBytes(plan, 'pdf')), 'plan.pdf', 'test');
  expect(imported.extractedText).toContain('Roundtrip PDP');
  expect(imported.requiresModel).toBe(false);
  expect(imported.document.activities.map(activity => activity.name)).toEqual(['Validação']);
  expect(imported.document.events.map(event => event.label)).toEqual(['SOP']);
  expect(imported.warnings.some(warning => warning.includes('estimadas'))).toBe(true);
});
