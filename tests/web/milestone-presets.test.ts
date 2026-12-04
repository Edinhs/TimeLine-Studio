import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { demoSeed } from '../fixtures/demo-seed';
import { blankDocument } from '../../server/domain';
import { PdpBuilder } from '../../web/pdp-builder';
import { MilestonePresetDialog } from '../../web/milestone-presets';
import { getLocale, setLocale } from '../../web/i18n';

const originalLocale = getLocale();
afterEach(() => setLocale(originalLocale));
describe('jornada dos milestones padrão', () => {
  it('oferece o botão junto de Novo, com bloqueio em consulta', () => {
    const plan = demoSeed().plans[0];
    for (const editable of [true, false]) {
      const html = renderToStaticMarkup(createElement(PdpBuilder, { plan, selection: { kind: 'event' }, editable, onPreview: () => {}, onDone: () => {}, AnchorField: () => null }));
      expect(html).toContain('builder-milestone-selector');
      const button = html.match(/<button[^>]*class="secondary-button small milestone-preset-trigger"[^>]*>/)![0];
      expect(button.includes('disabled')).toBe(!editable); expect(html).toContain('Milestones padrão');
    }
  });
  it('exige SOP sem preencher data presumida e não modifica o plano ao abrir', () => {
    const plan = { ...structuredClone(demoSeed().plans[0]), sopDate: '', document: blankDocument() }, before = structuredClone(plan);
    const html = renderToStaticMarkup(createElement(MilestonePresetDialog, { plan, editable: true, onApply: () => { throw new Error('Não aplicar ao abrir'); }, onClose: () => {} }));
    expect(html).toContain('Data do SOP'); expect(html).toContain('Informe uma data válida para o SOP.');
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
    expect(html).toContain('CAD Advanced (PM)'); expect(html.match(/<tbody><tr|<\/tr><tr/g)).toHaveLength(11);
    expect(html).toContain('value="116"'); expect(html).toContain('value=""'); expect(plan).toEqual(before);
  });
  it.each(['en', 'it'] as const)('localiza os controles em %s preservando nomes dos marcos', locale => {
    setLocale(locale); const plan = structuredClone(demoSeed().plans[0]);
    const html = renderToStaticMarkup(createElement(MilestonePresetDialog, { plan, editable: true, onApply: () => {}, onClose: () => {} }));
    expect(html).toContain(locale === 'en' ? 'Standard milestones' : 'Milestone standard');
    expect(html).toContain(locale === 'en' ? 'Apply to schedule' : 'Applica al cronoprogramma');
    expect(html).not.toContain('Semanas antes do SOP'); expect(html).toContain('CAD Advanced (PM)');
  });
});
