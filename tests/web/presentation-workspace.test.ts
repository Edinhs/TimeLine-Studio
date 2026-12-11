import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Bootstrap, Plan, PlanDetail } from '../../shared/types';
import type { PlanPresentation } from '../../shared/opr-types';
import type { AppContextValue } from '../../web/context';
import { api, patch, post, put, remove } from '../../web/api';
import { exportPlan, exportPresentation } from '../../lib/export';
import { PresentationView, type PresentationViewProps } from '../../web/plan-presentation';
import { PdpStudioEditor } from '../../web/studio/PdpStudioEditor';
import { Timeline } from '../../web/timeline';
import { ErrorBox, Modal } from '../../web/ui';
import { PlanWorkspace } from '../../web/workspace';
import { getLocale } from '../../web/i18n';

// Invoke the real workspace with persistent hook slots, as in presentation-navigation.
// Effects are captured: only loading and the unsaved guard are explicitly exercised.
// Child components remain opaque; no browser, server, storage or export renderer runs.
const harness = vi.hoisted(() => ({
  states: [] as any[], stateIndex: 0, context: null as any,
  effects: [] as { effect: () => void | (() => void); deps?: readonly unknown[] }[],
}));
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: any) => {
    const index = harness.stateIndex++;
    if (!(index in harness.states)) harness.states[index] = typeof initial === 'function' ? initial() : initial;
    return [harness.states[index], (value: any) => {
      harness.states[index] = typeof value === 'function' ? value(harness.states[index]) : value;
    }];
  },
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => { harness.effects.push({ effect, deps }); },
  useContext: () => harness.context,
}));
vi.mock('../../web/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../web/api')>(),
  api: vi.fn(), patch: vi.fn(), post: vi.fn(), put: vi.fn(), remove: vi.fn(),
}));
vi.mock('../../lib/export', () => ({ exportPlan: vi.fn(), exportPresentation: vi.fn() }));
vi.mock('../../web/plan-presentation', () => ({ PresentationView: () => null }));
vi.mock('../../web/pdp-builder', () => ({ PdpBuilder: () => null }));
vi.mock('../../web/date-input', () => ({ DateInput: () => null }));
vi.mock('../../web/management', () => ({ PublicationPanel: () => null }));
vi.mock('../../web/confidentiality', async importOriginal => ({ ...await importOriginal<typeof import('../../web/confidentiality')>(), ClassificationBadge: () => null, classificationDescriptions: {} }));
vi.mock('../../web/timeline', async () => ({
  Timeline: () => null, resolveAnchor: (await import('../../shared/time')).resolveAnchor, activityStyles: {},
}));
vi.mock('../../web/ui', () => ({
  Icon: () => null, Modal: () => null, Empty: () => null,
  ErrorBox: () => null, Status: () => null, Field: () => null,
}));

type Element = ReactElement<any>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  return isValidElement(node) && typeof node.type === 'string' ? text((node as Element).props.children) : '';
}
let detail: PlanDetail;
let context: AppContextValue;
let verified: { plan: Plan; risks: Bootstrap['risks']; deliverables: Bootstrap['deliverables'] };
let dataset: Record<string, string>;
function render(tab = 'presentation') {
  harness.stateIndex = 0; harness.effects = [];
  return elements(PlanWorkspace({ id: detail.plan.id, tab }));
}
async function mount(tab = 'presentation') {
  render(tab);
  harness.effects[0].effect();
  await vi.waitFor(() => expect(harness.states[3]).toBe(detail));
  return render(tab);
}
function button(nodes: Element[], label: string) {
  const result = nodes.find(node => node.type === 'button' && text(node.props.children) === label);
  expect(result, `botão ${label}`).toBeDefined();
  return result!;
}
function presentation(nodes = render()): PresentationViewProps {
  const result = nodes.find(node => node.type === PresentationView);
  expect(result).toBeDefined();
  return result!.props;
}
function reserve(userId = context.data.user.id, expiresAt = '2099-01-01T00:00:00.000Z') {
  detail.lock = { planId: detail.plan.id, userId, acquiredAt: '2026-10-05T12:00:00.000Z', expiresAt };
}
const changedPresentation = (): PlanPresentation => ({ title: 'Resumo revisado', includeCover: false, reports: [] });

beforeEach(() => {
  vi.resetAllMocks();
  const seed = demoSeed(), plan = structuredClone(seed.plans[0]);
  const data: Bootstrap = { ...seed, user: seed.users.find(user => user.id === plan.ownerId)!,
    capabilities: { demo: true, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false, leaseSeconds: 120, maxUploadBytes: 1000000, warnings: [] }, incompleteCoverage: false };
  detail = { plan, access: { canRead: true, canEdit: true, isOwner: true }, lock: null,
    versions: seed.versions.filter(version => version.planId === plan.id), baselines: [], scenarios: [], grants: [] };
  context = { data, refresh: vi.fn(async () => {}), navigate: vi.fn(() => true), notify: vi.fn(),
    createPlan: vi.fn(), importFile: vi.fn(), ask: vi.fn() };
  verified = { plan: structuredClone(plan), risks: data.risks, deliverables: data.deliverables };
  vi.mocked(api).mockImplementation(async path => {
    if (path === `/plans/${plan.id}`) return detail as any;
    if (path === `/plans/${plan.id}/export-data`) return verified as any;
    throw new Error(`Endpoint inesperado: ${path}`);
  });
  vi.mocked(exportPlan).mockResolvedValue(undefined);
  vi.mocked(exportPresentation).mockResolvedValue(undefined);
  harness.states = []; harness.context = context; harness.effects = [];
  dataset = {};
  vi.stubGlobal('document', { body: { dataset } });
  vi.stubGlobal('window', { confirm: vi.fn(() => false), addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('PlanWorkspace real: área Apresentação', () => {
  it('troca o idioma do cronograma e da exportação sem alterar a interface nem o plano', async () => {
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value) });
    const initial = await mount();
    const interfaceLocale = getLocale();
    const picker = presentation(initial).languageSelector as Element;
    picker.props.onChange('en');
    const updated = presentation();
    expect(updated.sources?.locale).toBe('en');
    expect(updated.plan).toBe(presentation(initial).plan);
    expect(updated.dirty).toBe(false);
    expect(getLocale()).toBe(interfaceLocale);
    await updated.onExport();
    expect(exportPresentation).toHaveBeenCalledWith(verified.plan, undefined, expect.objectContaining({ locale: 'en' }));
    expect(render('studio').find(node => node.type === PdpStudioEditor)?.props.locale).toBe('en');
    harness.states = [];
    expect(presentation(await mount()).sources?.locale).toBe('en');
  });
  it.each(['presentation', 'opr'])('%s mostra título próprio e contexto do plano sem navegação/exportação do PDP', async tab => {
    const nodes = await mount(tab);
    expect(nodes.filter(node => node.type === 'h1').map(node => text(node.props.children))).toEqual(['Apresentação']);
    const heading = nodes.find(node => node.props.className?.includes('workspace-heading'))!;
    expect(text(heading.props.children)).toContain(detail.plan.name);
    expect(nodes.some(node => node.type === 'nav' && node.props['aria-label'] === 'Áreas do plano')).toBe(false);
    expect(nodes.some(node => node.type === 'select' && node.props['aria-label'] === 'Exportar plano')).toBe(false);
    expect(nodes.some(node => node.type === Timeline)).toBe(false);
    expect(presentation(nodes)).toMatchObject({ plan: detail.plan, editing: false, dirty: false, exporting: false,
      sources: { risks: context.data.risks, deliverables: context.data.deliverables } });
    expect(nodes.find(node => node.type === PresentationView)!.key).toBe(detail.plan.id);
    expect(button(nodes, 'Editar apresentação').props.disabled).toBe(false);
    expect(text(nodes.find(node => node.props.className === 'workspace-guide')!.props.children)).toContain('Editar apresentação');
    expect(nodes.some(node => node.type === 'button' && text(node.props.children) === 'Editar plano')).toBe(false);
  });

  it.each(['presentation', 'opr'])('%s encaminha os atalhos pelo navigate preservando reserva e rascunho', async tab => {
    reserve();
    await mount(tab);
    presentation(render(tab)).update(changedPresentation());
    const nodes = render(tab), draft = presentation(nodes).plan, lock = detail.lock;
    button(nodes, 'Abrir plano').props.onClick();
    expect(context.navigate).toHaveBeenLastCalledWith({ page: 'plan', id: detail.plan.id, tab: 'studio' });
    button(nodes, 'Trocar apresentação').props.onClick();
    expect(context.navigate).toHaveBeenLastCalledWith({ page: 'presentation' });
    button(nodes, 'Apresentação').props.onClick();
    expect(context.navigate).toHaveBeenLastCalledWith({ page: 'presentation' });
    expect(presentation(render(tab)).plan).toBe(draft);
    expect(detail.lock).toBe(lock);
    expect(remove).not.toHaveBeenCalled(); expect(put).not.toHaveBeenCalled();
  });

  it.each(['studio', 'project', ''])('abre o Editor visual para a rota %j', async tab => {
    const nodes = await mount(tab);
    const studio = nodes.find(node => node.type === PdpStudioEditor);
    expect(studio?.props.plan).toEqual(detail.plan);
    expect(studio?.props.canEdit).toBe(true);
    expect(nodes.some(node => node.props.className === 'workspace-page')).toBe(false);
  });

  it.each(['presentation', 'opr'])('%s reserva a edição pelo botão e habilita PresentationView', async tab => {
    const nodes = await mount(tab);
    const lock = { planId: detail.plan.id, userId: context.data.user.id, acquiredAt: '2026-10-05T12:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z' };
    vi.mocked(post).mockResolvedValue({ lock });
    await button(nodes, 'Editar apresentação').props.onClick();
    expect(post).toHaveBeenCalledExactlyOnceWith(`/plans/${detail.plan.id}/lock`);
    const editing = render(tab);
    expect(presentation(editing).editing).toBe(true);
    expect(text(editing.find(node => node.props.className === 'editing-badge')!.props.children)).toBe('Sua reserva está ativa');
    expect(button(editing, 'Salvar alterações').props.disabled).toBe(true);
    expect(button(editing, 'Encerrar edição')).toBeDefined();
  });

  it.each(['reader', 'other-owner', 'expired'] as const)('estado %s mantém PresentationView em consulta e bloqueia update', async state => {
    if (state === 'reader') { detail.access.canEdit = false; detail.access.isOwner = false; }
    if (state === 'other-owner') reserve(context.data.users.find(user => user.id !== context.data.user.id)!.id);
    if (state === 'expired') reserve(context.data.user.id, '2000-01-01T00:00:00.000Z');
    const nodes = await mount(), props = presentation(nodes), before = structuredClone(props.plan);
    expect(props.editing).toBe(false);
    if (state === 'reader') expect(nodes.some(node => node.type === 'button' && text(node.props.children) === 'Editar apresentação')).toBe(false);
    props.update(changedPresentation());
    expect(presentation().plan).toEqual(before); expect(presentation().dirty).toBe(false);
    expect(post).not.toHaveBeenCalled(); expect(put).not.toHaveBeenCalled();
  });

  it('update modifica apenas o rascunho, ativa dirty/guard e conserva a prévia ao alternar abas', async () => {
    reserve(); await mount();
    const saved = structuredClone(detail.plan), originalDraft = presentation().plan;
    presentation().update(changedPresentation());
    const nodes = render(), props = presentation(nodes);
    expect(props.plan).not.toBe(originalDraft);
    expect(props.plan.document.presentation).toEqual(changedPresentation());
    expect(detail.plan).toEqual(saved);
    expect(props).toMatchObject({ editing: true, dirty: true });
    expect(button(nodes, 'Salvar alterações •').props.disabled).toBe(false);
    const guard = harness.effects.find(entry => entry.deps?.length === 1 && entry.deps[0] === true)!;
    const cleanup = guard.effect();
    expect(dataset.argusUnsaved).toBe('true');
    const beforeUnload = vi.mocked(window.addEventListener).mock.calls.find(([name]) => name === 'beforeunload')![1] as (event: any) => void;
    const event = { preventDefault: vi.fn(), returnValue: undefined };
    beforeUnload(event); expect(event.preventDefault).toHaveBeenCalledOnce(); expect(event.returnValue).toBe('');
    expect(render('studio').find(node => node.type === PdpStudioEditor)!.props.plan).toBe(props.plan);
    expect(presentation(render('opr')).plan).toBe(props.plan);
    if (typeof cleanup === 'function') cleanup();
    expect(dataset.argusUnsaved).toBe('');
  });

  it('salva apresentação com expectedVersion, recarrega e limpa dirty', async () => {
    reserve(); await mount(); presentation().update(changedPresentation());
    const draft = presentation().plan, expectedVersion = detail.plan.version;
    button(render(), 'Salvar alterações •').props.onClick();
    const nodes = render();
    expect(nodes.find(node => node.type === Modal)!.props.title).toBe('Salvar uma nova versão');
    nodes.find(node => node.type === 'textarea')!.props.onChange({ target: { value: 'Revisão da apresentação' } });
    vi.mocked(put).mockImplementation(async () => {
      detail = { ...detail, plan: { ...structuredClone(draft), version: expectedVersion + 1 } };
      return undefined as any;
    });
    const event = { preventDefault: vi.fn() };
    await render().find(node => node.type === 'form')!.props.onSubmit(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(put).toHaveBeenCalledExactlyOnceWith(`/plans/${draft.id}`, {
      expectedVersion, expectedUpdatedAt: draft.updatedAt, document: draft.document, name: draft.name, sopDate: draft.sopDate, message: 'Revisão da apresentação',
    });
    expect(context.refresh).toHaveBeenCalledOnce();
    expect(presentation().dirty).toBe(false);
    expect(presentation().plan.version).toBe(expectedVersion + 1);
    expect(render().some(node => node.type === Modal)).toBe(false);
  });

  it('encerra o autosave após persistir e permite criar uma versão do rascunho salvo', async () => {
    reserve();
    await mount();
    presentation().update(changedPresentation());
    const edited = presentation().plan;
    const savedAt = '2026-10-01T12:00:00.000Z';
    vi.mocked(patch).mockResolvedValue({ plan: { ...edited, updatedAt: savedAt }, savedAt });
    vi.useFakeTimers();
    harness.effects.at(-1)?.effect();
    await vi.advanceTimersByTimeAsync(2400);
    const nodes = render();
    expect(presentation(nodes).dirty).toBe(false);
    expect(button(nodes, 'Salvar alterações').props.disabled).toBe(false);
    harness.effects.at(-1)?.effect();
    await vi.advanceTimersByTimeAsync(5000);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it('encerrar edição exige confirmação quando há alterações', async () => {
    reserve(); await mount(); presentation().update(changedPresentation());
    await button(render(), 'Encerrar edição').props.onClick();
    expect(window.confirm).toHaveBeenCalledOnce(); expect(remove).not.toHaveBeenCalled();
    expect(presentation().dirty).toBe(true);
    vi.mocked(window.confirm).mockReturnValue(true);
    vi.mocked(remove).mockImplementation(async () => { detail.lock = null; return undefined as any; });
    await button(render(), 'Encerrar edição').props.onClick();
    expect(remove).toHaveBeenCalledExactlyOnceWith(`/plans/${detail.plan.id}/lock`);
    expect(presentation()).toMatchObject({ editing: false, dirty: false });
    expect(presentation().plan.document.presentation).toEqual(detail.plan.document.presentation);
  });

  it.each([undefined, 'component-demo'])('onExport(%s) usa versão verificada e fontes autorizadas', async componentId => {
    await mount();
    const callback = presentation().onExport;
    const pending = callback(componentId);
    expect(presentation().exporting).toBe(true);
    await pending;
    expect(api).toHaveBeenLastCalledWith(`/plans/${detail.plan.id}/export-data`);
    expect(exportPresentation).toHaveBeenCalledExactlyOnceWith(verified.plan, componentId, { ...verified, locale: 'pt-BR' });
    expect(exportPlan).not.toHaveBeenCalled();
    expect(context.notify).toHaveBeenCalledWith('Exportação gerada com a última versão salva.');
    expect(presentation().exporting).toBe(false);
  });

  it('onExport bloqueia rascunho sujo antes de consultar export-data', async () => {
    reserve(); await mount(); presentation().update(changedPresentation());
    vi.mocked(api).mockClear();
    await presentation().onExport();
    expect(api).not.toHaveBeenCalled(); expect(exportPresentation).not.toHaveBeenCalled();
    expect(render().find(node => node.type === ErrorBox)!.props.error).toBe('Salve as alterações antes de exportar a apresentação.');
    expect(presentation()).toMatchObject({ dirty: true, exporting: false });
  });
});
