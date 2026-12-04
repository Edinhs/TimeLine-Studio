import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { Plan } from '../../shared/types';
import type { Locale } from '../../shared/locale';
import type { PresentationSources } from '../../shared/opr-types';
import type { SlideScene } from '../../shared/slide-types';
import { defaultReport, presentationPages } from '../../shared/opr';
import { defaultSlideScene, presentationSlideScene, saveSlideScene } from '../../shared/slide-scene';
import { validateDocument } from '../../server/domain';
import { createExportBytes, createPresentationBytes, timelineDisplayList, timelineSVG, toLegacyPlan } from '../../lib/export';
import { PresentationCover, PresentationOverview, PresentationComponent } from '../../web/presentation-slides';
import { PresentationView } from '../../web/plan-presentation';
import { SlideCanvas, localizeSlideHistory, slideHistory, type SlideCanvasProps } from '../../web/slide-editor';

// Exercise the real controller with persistent hook slots and dependency-aware
// layout effects, following the repository's canvas integration harness.
const hooks = vi.hoisted(() => ({ active: false, state: 0, ref: 0, effect: 0,
  states: [] as any[], refs: [] as any[], deps: [] as (readonly unknown[] | undefined)[], pending: [] as (() => unknown)[] }));
vi.mock('react', async original => {
  const react = await original<typeof import('react')>();
  const effect = (callback: () => unknown, deps?: readonly unknown[]) => {
    const index = hooks.effect++, previous = hooks.deps[index];
    if (!previous || !deps || deps.some((value, i) => value !== previous[i])) hooks.pending.push(callback);
    hooks.deps[index] = deps;
  };
  return { ...react,
    useState: (initial: any) => {
      if (!hooks.active) return react.useState(initial);
      const index = hooks.state++;
      if (!(index in hooks.states)) hooks.states[index] = typeof initial === 'function' ? initial() : initial;
      return [hooks.states[index], (next: any) => { hooks.states[index] = typeof next === 'function' ? next(hooks.states[index]) : next; }];
    },
    useRef: (initial: any) => hooks.active ? hooks.refs[hooks.ref++] ||= { current: initial } : react.useRef(initial),
    useEffect: (callback: any, deps: any) => hooks.active ? effect(callback, deps) : react.useEffect(callback, deps),
    useLayoutEffect: (callback: any, deps: any) => hooks.active ? effect(callback, deps) : react.useLayoutEffect(callback, deps),
  };
});
beforeEach(() => { hooks.active = false; hooks.state = hooks.ref = hooks.effect = 0; hooks.states = []; hooks.refs = []; hooks.deps = []; hooks.pending = []; });

function fixture(): Plan {
  const report = defaultReport('c');
  report.sections.find(section => section.topic === 'software')!.notes = 'Nota livre: Today / Fornecedor / Aggiornamento';
  report.sections.find(section => section.topic === 'software')!.riskIds = ['risk'];
  report.sections.find(section => section.topic === 'software')!.deliverableIds = ['delivery'];
  return { id: 'language', name: 'Projeto QA <Nome>', ownerId: 'qa', type: 'Module', region: 'LATAM', classification: 'C3', status: 'on_track',
    sopDate: '', version: 3, programIds: [], folderIds: [], illustrative: true, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
    document: { schemaVersion: 'argus-1', meta: { chartStart: '2026-01-01', chartEnd: '2026-12-31', axisMode: 'month', showTodayLine: true, todayDate: '2026-02-04', responsible: 'Pessoa QA', lastUpdate: 'CW41' },
      groups: [], components: [{ id: 'c', name: 'Componente QA', supplier: 'Supplier QA', order: 0 }],
      events: [{ id: 'gate', label: 'Today', kind: 'milestone', when: { kind: 'absolute', date: '2026-02-04' } }],
      activities: [{ id: 'a', componentId: 'c', name: 'Software QA', owner: 'Nome próprio', description: 'Descrição original', status: 'delayed', lane: 0,
        start: { kind: 'absolute', date: '2026-02-03' }, end: { kind: 'absolute', date: '2026-11-04' }, markers: [], delays: [{ start: '2026-03-01', end: '2026-03-02' }] }],
      oprCards: [{ id: 'card', title: 'Card QA', text: 'Texto original QA', status: 'none' }], presentation: { reports: [report] },
    } };
}
function sources(locale?: Locale): PresentationSources {
  return { locale, risks: [{ id: 'risk', planId: 'language', title: 'Risco QA', description: 'Descrição do risco', ownerId: 'qa', severity: 'high', status: 'mitigated', dueDate: '2026-10-09', action: 'Ação livre' }],
    deliverables: [{ id: 'delivery', planId: 'language', title: 'Entrega QA', ownerId: 'qa', dueDate: '2026-10-09', status: 'in_progress', p1: false, evidence: '', comment: 'Comentário livre' }] };
}
const element = (scene: SlideScene, id: string) => scene.elements.find(item => item.id === id)!;
async function slides(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  return Promise.all(Object.keys(zip.files).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path)).sort().map(path => zip.file(path)!.async('string')));
}
const xmlEscape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

describe('explicit presentation language and legacy compatibility', () => {
  it('keeps omitted locale output, document, business values and JSON unchanged', () => {
    const plan = fixture(), snapshot = structuredClone(plan);
    expect(presentationPages(plan, sources())[0].title).toContain('Project Management');
    expect(element(defaultSlideScene(plan, 'cover'), 'cover-title').text).toContain('Project status');
    expect(new TextDecoder().decode(createExportBytes(plan, 'json', 'it'))).toBe(new TextDecoder().decode(createExportBytes(plan, 'json')));
    for (const locale of ['pt-BR','en','it'] as const) {
      presentationPages(plan, sources(locale)); defaultSlideScene(plan, 'overview', sources(locale)); timelineSVG(plan, true, 'c', locale);
      expect(toLegacyPlan(plan, locale).argus.document).toEqual(snapshot.document);
    }
    expect(plan).toEqual(snapshot);
  });

  it.each([
    ['pt-BR','Gestão do projeto','Desenvolvimento de software','Fornecedor','Atrasado','Mitigado','Recuperação','Em andamento'],
    ['en','Project Management','Software Development','Supplier','Delayed','Mitigated','Recovery','In progress'],
    ['it','Gestione del progetto','Sviluppo software','Fornitore','In ritardo','Mitigato','Recupero','In corso'],
  ] as const)('%s translates generated facts, defaults and states while retaining free text', (locale, title, software, supplier, delayed, mitigated, recovery, progress) => {
    const page = presentationPages(fixture(), sources(locale))[0], section = page.sections.find(item => item.topic === 'software')!;
    expect(page.title).toContain(title); expect(section.title).toBe(software);
    expect(page.sections.find(item => item.topic === 'sourcing')!.content).toContain(supplier + ': Supplier QA');
    for (const value of [delayed, mitigated, recovery, progress, 'Descrição original', 'Nome próprio', 'Ação livre', 'Comentário livre', 'Nota livre: Today / Fornecedor / Aggiornamento']) expect(section.content).toContain(value);
    const plan = fixture(); plan.document.presentation!.title = 'Título livre';
    plan.document.presentation!.reports[0].title = 'Página livre';
    const manual = plan.document.presentation!.reports[0].sections[0]; manual.title = 'Manual Development Schedule'; manual.mode = 'manual'; manual.text = 'Texto manual: Fornecedor'; manual.notes = 'Notas próprias';
    expect(element(defaultSlideScene(plan, 'cover', sources(locale)), 'cover-title').text).toBe('Título livre');
    expect(presentationPages(plan, sources(locale))[0]).toMatchObject({ title: 'Página livre', sections: [expect.objectContaining({ title: manual.title, content: manual.text + '\n\n' + manual.notes }), ...Array.from({ length: 6 }, () => expect.anything())] });
  });

  it.each(['en','it'] as const)('%s aligns native PPTX copy and scene/HTML with edited geometry and fonts', async locale => {
    const plan = fixture(), original = structuredClone(plan), src = sources(locale);
    const base = defaultSlideScene(plan, 'component:c', src), moved = structuredClone(base);
    const title = element(moved, 'section-software-title'); title.x += 4; title.font = 'Georgia'; title.size = 14;
    const custom = element(moved, 'subtitle'); custom.text = 'Manual: Fornecedor / Software Development';
    plan.document.presentation = saveSlideScene(plan.document.presentation!, base, moved);
    validateDocument(plan.document, plan.sopDate);
    const scene = presentationSlideScene(plan, 'component:c', src), xml = (await slides(createPresentationBytes(plan, undefined, src))).join('\n');
    for (const item of scene.elements.filter(item => item.type === 'text')) {
      for (const line of item.text!.split('\n').filter(Boolean)) expect(xml).toContain(xmlEscape(line));
    }
    expect(xml).toContain('typeface="Georgia"'); expect(xml).toContain(`x="${Math.round(title.x * 12700)}"`);
    expect(xml).toContain('Manual: Fornecedor / Software Development');
    expect(plan.document.activities).toEqual(original.document.activities);
    const cover = renderToStaticMarkup(createElement(PresentationCover, { plan, locale }));
    const overview = renderToStaticMarkup(createElement(PresentationOverview, { plan, locale }));
    expect(cover).toContain(xmlEscape(element(defaultSlideScene(plan, 'cover', src), 'cover-title').text!));
    expect(overview).toContain(element(defaultSlideScene(plan, 'overview', src), 'overview-title').text!);
    const page = presentationPages(plan, src)[0];
    const markup = renderToStaticMarkup(createElement(PresentationComponent, { plan, page, report: plan.document.presentation!.reports[0], locale }));
    expect(markup).toContain(xmlEscape(page.title)); expect(markup).toContain(locale === 'it' ? 'RISCHIO' : 'RISK');
  });

  it('spatial edits saved before or after a locale change remain automatic and validate on JSON roundtrip', () => {
    const plan = fixture(), base = defaultSlideScene(plan, 'overview'), moved = structuredClone(base);
    element(moved, 'overview-title').x += 5;
    element(moved, 'overview-next-steps').y += 3;
    plan.document.presentation = saveSlideScene(plan.document.presentation!, base, moved);
    let expectedX = 53;
    for (const locale of ['it','en','pt-BR'] as const) {
      const translatedBase = defaultSlideScene(plan, 'overview', sources(locale));
      const translated = presentationSlideScene(plan, 'overview', sources(locale));
      expect(element(translated, 'overview-title').text).toBe(element(translatedBase, 'overview-title').text);
      expect(element(translated, 'overview-next-steps').rows).toEqual(element(translatedBase, 'overview-next-steps').rows);
      expect(element(translated, 'overview-title').x).toBe(expectedX++);
      element(translated, 'overview-title').x += 1;
      plan.document.presentation = saveSlideScene(plan.document.presentation!, translatedBase, translated);
      const restored = JSON.parse(new TextDecoder().decode(createExportBytes(plan, 'json', locale))).argus.document;
      expect(validateDocument(restored, '').presentation).toEqual(plan.document.presentation);
    }
  });

  it.each(['month','week'] as const)('%s timeline translates generated slots and preserves every primitive geometry and custom label', axis => {
    const plan = fixture(); plan.document.meta.axisMode = axis;
    plan.document.meta.legend = { title: 'Legenda manual Today', statuses: { attention: { label: 'Manual Ongoing' } } };
    for (const compact of [false, true]) {
      const base = timelineDisplayList(toLegacyPlan(plan), compact, 'c');
      for (const locale of ['pt-BR','en','it'] as const) {
        const localized = timelineDisplayList(toLegacyPlan(plan, locale), compact, 'c');
        expect(localized.prims.map(({ s, ...geometry }) => geometry)).toEqual(base.prims.map(({ s, ...geometry }) => geometry));
        expect(localized.prims.some(item => item.s === 'Today')).toBe(true); // user milestone
        expect(localized.prims.some(item => item.s === (locale === 'it' ? 'Oggi' : locale === 'en' ? 'Today' : 'Hoje'))).toBe(true);
        if (!compact) {
          expect(localized.prims.some(item => item.s === 'Legenda manual Today')).toBe(true);
          expect(localized.prims.some(item => item.s === 'Manual Ongoing')).toBe(true);
        }
      }
    }
    const it = timelineSVG(plan, false, undefined, 'it'), en = timelineSVG(plan, false, undefined, 'en');
    expect(it).toContain('Responsabile: Pessoa QA'); expect(it).toContain('Aggiornamento: CW41');
    expect(it).toContain(axis === 'month' ? '>Gen<' : '>Gen/2026<');
    expect(en).toContain(axis === 'month' ? '>Feb<' : '>Feb/2026<');
    expect(it).toContain('Software QA');
  });

  it.each(['en','it'] as const)('%s exports PDP and CSV with the same language; XLSX keeps input contracts and localizes audit', locale => {
    const plan = fixture(); plan.document.components[0].supplier = '';
    expect(new TextDecoder().decode(createExportBytes(plan, 'svg', locale))).toBe(timelineSVG(plan, false, undefined, locale));
    expect(new TextDecoder().decode(createExportBytes(plan, 'csv', locale))).toContain(locale === 'it' ? '"Attività"' : '"Activity"');
    const workbook = XLSX.read(createExportBytes(plan, 'xlsx', locale), { type: 'array' });
    expect(workbook.SheetNames.slice(0, 3)).toEqual(['Input Timeline','Input Milestone','Schedule']);
    expect(workbook.SheetNames[3]).toBe('Audit');
    const audit = XLSX.utils.sheet_to_json(workbook.Sheets.Audit, { header: 1 }).flat().join('\n');
    expect(audit).toContain(locale === 'it' ? 'non ha un fornitore indicato' : 'has no supplier provided');
    expect(audit).toContain('Componente QA');
  });

  it.each(['pt-BR','en','it'] as const)('%s shows translated configuration defaults as placeholders, preserving custom titles without a write', locale => {
    const plan = fixture(), update = vi.fn(), before = structuredClone(plan);
    const defaultTitle = presentationPages(plan, sources(locale))[0].sections[0].title;
    const markup = renderToStaticMarkup(createElement(PresentationView, { plan, sources: sources(locale), editing: true, update, onExport: vi.fn() }));
    expect(markup).toContain(`1. ${defaultTitle}`); expect(markup).toContain(`placeholder="${defaultTitle}"`);
    expect(update).not.toHaveBeenCalled(); expect(plan).toEqual(before);
    plan.document.presentation!.reports[0].sections[0].title = 'Nome manual Development Schedule';
    const custom = renderToStaticMarkup(createElement(PresentationView, { plan, sources: sources(locale), editing: true, update, onExport: vi.fn() }));
    expect(custom).toContain('value="Nome manual Development Schedule"');
  });
});

function nodes(node: ReactNode): ReactElement<any>[] {
  return Array.isArray(node) ? node.flatMap(nodes) : isValidElement(node) ? [node as ReactElement<any>, ...nodes((node as ReactElement<any>).props.children)] : [];
}
function controller(props: SlideCanvasProps): any {
  hooks.active = true; hooks.state = hooks.ref = hooks.effect = 0;
  const child = SlideCanvas(props);
  const tree = (child.type as (props: any) => ReactNode)(child.props);
  const result = nodes(tree).find(node => typeof node.type === 'function' && node.type.name === 'CanvasSurface')!.props.controller;
  hooks.active = false;
  const effects = hooks.pending.splice(0); effects.forEach(effect => effect());
  return result;
}

describe('locale changes in the actual slide controller', () => {
  it('preserves unapplied inline buffer, pointer preview, selection and undo without onChange', () => {
    const plan = fixture(), base = defaultSlideScene(plan, 'overview', sources('pt-BR')), change = vi.fn();
    let props: SlideCanvasProps = { plan, baseScene: base, scene: base, locale: 'pt-BR', editing: true, onChange: change };
    let c = controller(props);
    c.select('overview-title'); c.setInline({ id: 'overview-title', text: 'Rascunho não confirmado' });
    c.setPreview({ ...element(base, 'overview-title'), x: 77 }); c = controller(props);
    const draft = c.inline;
    const nextBase = defaultSlideScene(plan, 'overview', sources('it'));
    props = { ...props, baseScene: nextBase, scene: nextBase, locale: 'it' };
    controller(props); c = controller(props);
    expect(c.inline).toEqual(draft); expect(c.inlineRef.current).toEqual(draft);
    expect(c.preview.x).toBe(77); expect(c.selectedId).toBe('overview-title');
    expect(c.history.past).toHaveLength(0); expect(change).not.toHaveBeenCalled();
    expect(element(c.history.present, 'overview-title').text).toBe('Cronoprogramma del programma');
    c.finishText(true);
    expect(change).toHaveBeenCalledTimes(1);
    expect(element(change.mock.calls[0][0], 'overview-title').text).toBe('Rascunho não confirmado');
  });

  it('normal reload clears an inline buffer; rebased undo/redo never stores another language as custom text', () => {
    const plan = fixture(), base = defaultSlideScene(plan, 'overview', sources('en')), moved = structuredClone(base);
    element(moved, 'overview-title').x += 7;
    const history = slideHistory({ present: base, past: [], future: [] }, { type: 'commit', scene: moved });
    const itBase = defaultSlideScene(plan, 'overview', sources('it'));
    const localized = localizeSlideHistory(history, base, itBase);
    const undone = slideHistory(localized, { type: 'undo' }), redone = slideHistory(undone, { type: 'redo' });
    for (const state of [localized, undone, redone]) {
      expect(element(state.present, 'overview-title').text).toBe('Cronoprogramma del programma');
      plan.document.presentation = saveSlideScene(plan.document.presentation!, itBase, state.present);
      expect(element(presentationSlideScene(plan, 'overview', sources('en')), 'overview-title').text).toBe('Program schedule');
    }
    const props: SlideCanvasProps = { plan, baseScene: base, scene: base, locale: 'en', editing: true, onChange: vi.fn() };
    const c = controller(props); c.setInline({ id: 'overview-title', text: 'Buffer' }); controller(props);
    const reloaded = { ...props, plan: structuredClone(plan), scene: moved };
    controller(reloaded);
    expect(controller(reloaded).inline).toBeNull();
  });
});
