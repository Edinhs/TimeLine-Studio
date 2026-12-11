import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Bootstrap, PlanDetail } from '../../shared/types';
import type { AppContextValue } from '../../web/context';
import { api } from '../../web/api';
import { PdpStudioEditor } from '../../web/studio/PdpStudioEditor';
import { ActivityEditorModal, ComponentEditorModal, MilestoneEditorModal } from '../../web/studio/StudioPopups';
import { Timeline } from '../../web/timeline';
import { PlanWorkspace } from '../../web/workspace';

const harness = vi.hoisted(() => ({
  states: [] as any[],
  stateIndex: 0,
  context: null as any,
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
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
    harness.effects.push({ effect, deps });
  },
  useContext: () => harness.context,
}));

vi.mock('../../web/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../web/api')>(),
  api: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../../web/studio/PdpStudioEditor', () => ({ PdpStudioEditor: () => null }));
vi.mock('../../web/studio/StudioPopups', () => ({
  MilestoneEditorModal: () => null,
  ActivityEditorModal: () => null,
  ComponentEditorModal: () => null,
}));
vi.mock('../../web/timeline', async () => ({
  Timeline: () => null,
  resolveAnchor: (await import('../../shared/time')).resolveAnchor,
  activityStyles: { planned: {}, ongoing: {}, concluded: {}, concluded_delay: {}, delayed: {}, attention: {} },
}));
vi.mock('../../web/ui', () => ({
  Icon: () => null,
  Modal: () => null,
  Empty: () => null,
  ErrorBox: () => null,
  Status: () => null,
  Field: () => null,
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

function render(tab: string) {
  harness.stateIndex = 0;
  harness.effects = [];
  return elements(PlanWorkspace({ id: detail.plan.id, tab }));
}

async function mount(tab: string) {
  render(tab);
  harness.effects[0].effect();
  await vi.waitFor(() => expect(harness.states[3]).toBe(detail));
  return render(tab);
}

function findButton(nodes: Element[], label: string) {
  const result = nodes.find(node => node.type === 'button' && text(node.props.children) === label);
  expect(result, `botão ${label}`).toBeDefined();
  return result!;
}

beforeEach(() => {
  vi.resetAllMocks();
  const seed = demoSeed();
  const plan = structuredClone(seed.plans[0]);
  const data: Bootstrap = {
    ...seed,
    user: seed.users.find(user => user.id === plan.ownerId)!,
    capabilities: {
      demo: true,
      storage: 'sqlite',
      ai: { enabled: false, mode: 'rules-only' },
      visualImport: false,
      leaseSeconds: 120,
      maxUploadBytes: 1000000,
      warnings: [],
    },
    incompleteCoverage: false,
  };
  detail = {
    plan,
    access: { canRead: true, canEdit: true, isOwner: true },
    lock: {
      planId: plan.id,
      userId: data.user.id,
      acquiredAt: '2026-10-05T12:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
    versions: seed.versions.filter(version => version.planId === plan.id),
    baselines: [],
    scenarios: [],
    grants: [],
  };
  context = {
    data,
    refresh: vi.fn(async () => {}),
    navigate: vi.fn(() => true),
    notify: vi.fn(),
    createPlan: vi.fn(),
    importFile: vi.fn(),
    ask: vi.fn(),
  };
  vi.mocked(api).mockImplementation(async path => {
    if (path === `/plans/${plan.id}`) return detail as any;
    throw new Error(`Endpoint inesperado: ${path}`);
  });
  harness.states = [];
  harness.context = context;
  harness.effects = [];
  vi.stubGlobal('document', { body: { dataset: {} } });
  vi.stubGlobal('window', { confirm: vi.fn(() => false), addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlanWorkspace: pop-ups na mesma página e remoção do cronograma antigo', () => {
  it('Marcos e eventos remove o Timeline antigo e abre pop-up ao adicionar ou editar', async () => {
    const initial = await mount('milestones');
    expect(initial.some(node => node.type === Timeline)).toBe(false);
    expect(initial.some(node => node.type === PdpStudioEditor)).toBe(false);
    expect(initial.some(node => node.props.className?.includes('workspace-page'))).toBe(true);

    const existingEvent = detail.plan.document.events[0];
    const clickEvent = { stopPropagation: vi.fn() };
    findButton(initial, 'Editar').props.onClick(clickEvent);
    expect(clickEvent.stopPropagation).toHaveBeenCalledOnce();
    const editingNodes = render('milestones');
    expect(editingNodes.some(node => node.type === PdpStudioEditor)).toBe(false);
    const editModal = editingNodes.find(node => node.type === MilestoneEditorModal);
    expect(editModal).toBeDefined();
    expect(editModal!.props.title).toBe('Editar marco');
    expect(editModal!.props.event.id).toBe(existingEvent.id);

    editModal!.props.onUpdate({ label: 'Marco Atualizado' });
    editModal!.props.onClose();
    const afterEdit = render('milestones');
    expect(afterEdit.some(node => node.type === MilestoneEditorModal)).toBe(false);
    expect(afterEdit.some(node => node.type === 'strong' && text(node.props.children) === 'Marco Atualizado')).toBe(true);

    // Clicar diretamente na linha/item de Marcos e eventos também abre o pop-up
    const eventRow = afterEdit.find(node => node.type === 'tr' && node.props.className === 'workspace-clickable-row')!;
    eventRow.props.onClick();
    const rowModal = render('milestones').find(node => node.type === MilestoneEditorModal);
    expect(rowModal).toBeDefined();
    rowModal!.props.onClose();

    // Clicar no item (botão de título) ou no botão Remover usa stopPropagation
    const itemBtn = afterEdit.find(node => node.type === 'button' && node.props.className?.includes('workspace-item-trigger'))!;
    const itemEvt = { stopPropagation: vi.fn() };
    itemBtn.props.onClick(itemEvt);
    expect(itemEvt.stopPropagation).toHaveBeenCalledOnce();
    expect(render('milestones').find(node => node.type === MilestoneEditorModal)).toBeDefined();
    render('milestones').find(node => node.type === MilestoneEditorModal)!.props.onClose();

    const delBtn = afterEdit.find(node => node.type === 'button' && String(node.props['aria-label'] || '').startsWith('Remover '))!;
    const delEvt = { stopPropagation: vi.fn() };
    const eventsBeforeDelete = harness.states[4].document.events.length;
    delBtn.props.onClick(delEvt);
    expect(delEvt.stopPropagation).toHaveBeenCalledOnce();
    expect(render('milestones').some(node => node.type === MilestoneEditorModal)).toBe(false);
    expect(harness.states[4].document.events).toHaveLength(eventsBeforeDelete - 1);

    const countBefore = harness.states[4].document.events.length;
    findButton(render('milestones'), 'Adicionar evento').props.onClick();
    const creatingNodes = render('milestones');
    expect(creatingNodes.some(node => node.type === PdpStudioEditor)).toBe(false);
    const createModal = creatingNodes.find(node => node.type === MilestoneEditorModal);
    expect(createModal).toBeDefined();
    expect(createModal!.props.title).toBe('Adicionar evento');
    expect(harness.states[4].document.events).toHaveLength(countBefore + 1);
  });

  it('Atividades remove o Timeline antigo e abre pop-ups para atividade e componente na mesma página', async () => {
    const initial = await mount('timeline');
    expect(initial.some(node => node.type === Timeline)).toBe(false);
    expect(initial.some(node => node.type === PdpStudioEditor)).toBe(false);

    const actEditEvt = { stopPropagation: vi.fn() };
    findButton(initial, 'Editar').props.onClick(actEditEvt);
    expect(actEditEvt.stopPropagation).toHaveBeenCalledOnce();
    const editingActivity = render('timeline');
    expect(editingActivity.some(node => node.type === PdpStudioEditor)).toBe(false);
    const actModal = editingActivity.find(node => node.type === ActivityEditorModal);
    expect(actModal).toBeDefined();
    expect(actModal!.props.title).toBe('Editar atividade');

    actModal!.props.onUpdate({ name: 'Atividade Renomeada' });
    actModal!.props.onClose();
    const afterActEdit = render('timeline');
    expect(afterActEdit.some(node => node.type === ActivityEditorModal)).toBe(false);
    expect(afterActEdit.some(node => node.type === 'strong' && text(node.props.children) === 'Atividade Renomeada')).toBe(true);

    // Clicar diretamente na linha de atividade ou no título do componente também abre os pop-ups
    const actRow = afterActEdit.find(node => node.type === 'tr' && node.props.className === 'workspace-clickable-row')!;
    actRow.props.onClick();
    const actRowModal = render('timeline').find(node => node.type === ActivityEditorModal);
    expect(actRowModal).toBeDefined();
    actRowModal!.props.onClose();

    const compHeadingTrigger = afterActEdit.find(node => node.type === 'h3')?.props.children;
    expect(compHeadingTrigger.type).toBe('button');
    compHeadingTrigger.props.onClick();
    const compHeadingModal = render('timeline').find(node => node.type === ComponentEditorModal);
    expect(compHeadingModal).toBeDefined();
    compHeadingModal!.props.onClose();

    const actCountBefore = harness.states[4].document.activities.length;
    findButton(render('timeline'), 'Atividade').props.onClick();
    const creatingActivity = render('timeline');
    expect(creatingActivity.some(node => node.type === PdpStudioEditor)).toBe(false);
    const newActModal = creatingActivity.find(node => node.type === ActivityEditorModal);
    expect(newActModal).toBeDefined();
    expect(newActModal!.props.title).toBe('Nova atividade');
    expect(harness.states[4].document.activities).toHaveLength(actCountBefore + 1);
    newActModal!.props.onClose();

    findButton(render('timeline'), 'Editar componente').props.onClick();
    const editingComponent = render('timeline');
    expect(editingComponent.some(node => node.type === PdpStudioEditor)).toBe(false);
    const compModal = editingComponent.find(node => node.type === ComponentEditorModal);
    expect(compModal).toBeDefined();
    expect(compModal!.props.title).toBe('Editar componente');
    compModal!.props.onClose();

    const compCountBefore = harness.states[4].document.components.length;
    findButton(render('timeline'), 'Componente').props.onClick();
    const creatingComponent = render('timeline');
    expect(creatingComponent.some(node => node.type === PdpStudioEditor)).toBe(false);
    const newCompModal = creatingComponent.find(node => node.type === ComponentEditorModal);
    expect(newCompModal).toBeDefined();
    expect(newCompModal!.props.title).toBe('Novo componente');
    expect(harness.states[4].document.components).toHaveLength(compCountBefore + 1);
  });
});
