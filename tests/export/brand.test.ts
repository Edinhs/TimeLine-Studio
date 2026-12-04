import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PRODUCT_NAME } from '../../shared/brand';
import { demoSeed } from '../fixtures/demo-seed';
import { createExportBytes, toLegacyPlan } from '../../lib/export';
import { legacyJson } from '../../server/imports';

describe('nome público sem migração de dados', () => {
  it('mantém a grafia solicitada e os metadados estáticos coerentes', () => {
    expect(PRODUCT_NAME).toBe('TimeLine Studio');
    const html = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
    expect(html).toContain(`<title>${PRODUCT_NAME} · Stellantis</title>`);
    expect(html).not.toContain('Argus');
  });
  it('preserva o envelope técnico e o documento no JSON exportado', () => {
    const plan = demoSeed().plans[0], before = structuredClone(plan), exported = toLegacyPlan(plan);
    expect(exported.argus.name).toBe(PRODUCT_NAME);
    expect(exported.argus.document).toEqual(plan.document);
    expect(exported.argus.document.schemaVersion).toBe('argus-1');
    expect(exported.argus.planId).toBe(plan.id);
    const imported = legacyJson(exported, 'branding-test');
    expect(imported.document.events).toEqual(plan.document.events);
    expect(imported.document.activities).toEqual(plan.document.activities);
    expect(imported.sopDate).toBe(plan.sopDate);
    expect(plan).toEqual(before);
  });
  it.each(['svg', 'pdf'] as const)('identifica o nome atual na exportação %s', format => {
    const content = new TextDecoder().decode(createExportBytes(demoSeed().plans[0], format));
    expect(content).toContain(PRODUCT_NAME);
    expect(content).not.toContain(' · Argus');
    if (format === 'pdf') expect(content).toContain(`/Producer (${PRODUCT_NAME})`);
  });
  it('usa o nome novo nas notificações de novas demonstrações', () => {
    expect(demoSeed().notifications[0].title).toBe(`Bem-vindo ao ${PRODUCT_NAME}`);
  });
});
