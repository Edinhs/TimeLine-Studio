import { isValidElement, Suspense, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Bootstrap } from '../../shared/types';
import { activeNavigationPage, routePlanId, samePlanWorkspace, type AppContextValue, type Route } from '../../web/context';
import App from '../../web/App';
import { PlanWorkspace } from '../../web/plan-workspace-route';
import { AssistantPanel } from '../../web/operations';
import { PresentationsHub } from '../../web/presentations-hub';
import { setLocale } from '../../web/i18n';
import { LanguageSelector } from '../../web/language-selector';
import { WorkspaceFooter } from '../../web/workspace-footer';
import { AboutPage } from '../../web/about';

// Execute shell handlers with persistent hook slots; child workspaces stay opaque.
// This verifies guards and the element identity used by React reconciliation.
const harness = vi.hoisted(() => ({ states: [] as any[], refs: [] as any[], stateIndex: 0, refIndex: 0, effects: [] as (() => void | (() => void))[], context: null as any }));
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return { ...react,
    useState: (initial: any) => {
      const index = harness.stateIndex++;
      if (!(index in harness.states)) harness.states[index] = typeof initial === 'function' ? initial() : initial;
      return [harness.states[index], (value: any) => { harness.states[index] = typeof value === 'function' ? value(harness.states[index]) : value; }];
    },
    useRef: (initial: any) => harness.refs[harness.refIndex++] ||= { current: initial },
    useEffect: (effect: () => void | (() => void)) => { harness.effects.push(effect); },
    useContext: () => harness.context,
  };
});
vi.mock('../../web/api', async importOriginal => ({ ...await importOriginal<typeof import('../../web/api')>(), api: vi.fn(async () => harness.states[0]) }));

type Element = ReactElement<any>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
function render(route?: Route) {
  if (route) harness.states[1] = route;
  harness.stateIndex = 0; harness.refIndex = 0; harness.effects = [];
  const tree = App() as Element;
  harness.context = tree.props.value;
  return { tree, nodes: elements(tree), context: tree.props.value as AppContextValue };
}
let dataset: Record<string, string>;
let hashListener: (() => void) | undefined;
let cleanups: (() => void)[];

beforeEach(() => {
  setLocale('pt-BR');
  const seed = demoSeed();
  const data: Bootstrap = { ...seed, user: seed.users[0], capabilities: { demo: true, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false, leaseSeconds: 120, maxUploadBytes: 1000000, warnings: [] }, incompleteCoverage: false };
  harness.states = [data]; harness.refs = []; harness.context = null;
  dataset = {}; hashListener = undefined; cleanups = [];
  vi.stubGlobal('location', { hash: '#/plan/one/project', replace: vi.fn() });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('document', { title: '', body: { dataset }, addEventListener: vi.fn(), removeEventListener: vi.fn(), querySelector: vi.fn(() => null) });
  vi.stubGlobal('window', { confirm: vi.fn(() => false), addEventListener: vi.fn((type: string, fn: () => void) => { if (type === 'hashchange') hashListener = fn; }), removeEventListener: vi.fn() });
});
afterEach(() => { cleanups.forEach(cleanup => cleanup()); setLocale('pt-BR'); vi.unstubAllGlobals(); });

describe('navegação global Apresentação', () => {
  it('abre Sobre por deep link e destaca o item próprio no menu', () => {
    location.hash = '#/about'; const { nodes } = render();
    expect(nodes.some(node => node.type === AboutPage)).toBe(true);
    expect(nodes.find(node => node.props['aria-label'] === 'Sobre')!.props['aria-current']).toBe('page');
    expect(nodes.filter(node => node.type === 'main')).toHaveLength(1);
    for (const effect of harness.effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); }
    expect(document.title).toBe('Sobre · TimeLine Studio');
  });
  it('Sobre respeita a proteção do rascunho', () => {
    const { nodes } = render({ page: 'presentation', id: 'one' }); dataset.argusUnsaved = 'true';
    nodes.find(node => node.props['aria-label'] === 'Sobre')!.props.onClick();
    expect(window.confirm).toHaveBeenCalledOnce(); expect(location.hash).toBe('#/plan/one/project');
    expect(dataset.argusUnsaved).toBe('true');
  });
  it('troca idioma sem remontar workspace, navegar, gravar ou descartar rascunho', () => {
    const first = render({ page: 'presentation', id: 'plan-module' });
    const before = first.nodes.find(node => node.type === PlanWorkspace)!;
    const data = JSON.stringify(harness.states[0]);
    const hash = location.hash;
    dataset.argusUnsaved = 'true';
    expect(first.nodes.some(node => node.type === LanguageSelector)).toBe(true);
    expect(first.nodes.find(node => node.type === WorkspaceFooter)!.props).toEqual({});
    const cleanup = harness.effects[0](); if (typeof cleanup === 'function') cleanups.push(cleanup);
    for (const [locale, label] of [['en', 'Presentation'], ['it', 'Presentazione'], ['pt-BR', 'Apresentação']] as const) {
      setLocale(locale);
      const next = render();
      const workspace = next.nodes.find(node => node.type === PlanWorkspace)!;
      expect(workspace.type).toBe(before.type); expect(workspace.key).toBe(before.key);
      expect(workspace.props).toEqual(before.props);
      expect(next.nodes.find(node => node.props['aria-label'] === label)!.props['aria-current']).toBe('page');
      expect(dataset.argusUnsaved).toBe('true'); expect(location.hash).toBe(hash);
      expect(JSON.stringify(harness.states[0])).toBe(data);
    }
    expect(window.confirm).not.toHaveBeenCalled();
  });
  it('exibe TimeLine Studio na marca e no acesso ao assistente', () => {
    const { nodes } = render({ page: 'home' });
    expect(nodes.find(node => node.props.className === 'brand')!.props['aria-label']).toBe('TimeLine Studio · Início');
    const launcher = nodes.find(node => node.props.className === 'assistant-launcher')!;
    expect(launcher.props['aria-label']).toBe('Assistente TimeLine');
  });
  it('ordena o menu por prioridade de ação, planejamento, acompanhamento e apoio', () => {
    const { nodes } = render({ page: 'home' });
    const sidebar = nodes.find(node => node.props['aria-label'] === 'Navegação principal')!;
    expect(elements(sidebar).filter(node => node.type === 'button').map(node => node.props['aria-label'])).toEqual([
      'Início', 'Pendências', 'Planos', 'Programas', 'Gestão de riscos', 'Apresentação',
      'Importações', 'Comunidade',
    ]);
    const sidebarBottom = nodes.find(node => node.props.className === 'sidebar-bottom')!;
    expect(elements(sidebarBottom).filter(node => node.type === 'button').map(node => node.props['aria-label'])).toEqual(['Sobre']);
  });
  it.each([
    { page: 'plan', id: 'one', tab: 'project' },
    { page: 'plan', id: 'one', tab: 'timeline' },
    { page: 'plan', id: 'one', tab: 'opr' },
    { page: 'presentation', id: 'one' },
  ] as Route[])('item lateral abre a apresentação do plano atual sem descartar o rascunho em %j', route => {
    const { nodes } = render(route);
    location.hash = `#/${route.page}/${route.id}${route.tab ? `/${route.tab}` : ''}`;
    dataset.argusUnsaved = 'true';
    nodes.find(node => node.props['aria-label'] === 'Apresentação')!.props.onClick();
    expect(location.hash).toBe('#/presentation/one');
    expect(window.confirm).not.toHaveBeenCalled();
    expect(dataset.argusUnsaved).toBe('true');
  });
  it.each([
    { page: 'home' }, { page: 'library' }, { page: 'program', id: 'one' }, { page: 'presentation' },
  ] as Route[])('item lateral abre o hub quando não há plano aberto em %j', route => {
    const { nodes } = render(route);
    location.hash = `#/${route.page}${route.id ? `/${route.id}` : ''}`;
    nodes.find(node => node.props['aria-label'] === 'Apresentação')!.props.onClick();
    expect(location.hash).toBe('#/presentation');
  });
  it.each(['presentation', 'opr'])('destaca somente Apresentação para o endereço legado plan/%s', tab => {
    const { nodes } = render({ page: 'plan', id: 'one', tab });
    const sidebar = nodes.find(node => node.props['aria-label'] === 'Navegação principal')!;
    const active = elements(sidebar).filter(node => node.props['aria-current'] === 'page');
    expect(active.map(node => node.props['aria-label'])).toEqual(['Apresentação']);
    const plans = elements(sidebar).find(node => node.props['aria-label'] === 'Planos')!;
    expect(plans.props.className).toBe('');
  });
  it('aceita deep link presentation/id e abre a mesma aba do workspace', () => {
    location.hash = '#/presentation/one';
    const { nodes } = render();
    const workspace = nodes.find(node => node.type === PlanWorkspace)!;
    expect(workspace.props).toMatchObject({ id: 'one', tab: 'presentation' });
    expect(nodes.some(node => node.type === PresentationsHub)).toBe(false);
  });
  it('sem id mostra o hub e o menu o abre pela navegação protegida', () => {
    const { nodes, context } = render({ page: 'presentation' });
    expect(nodes.some(node => node.type === PresentationsHub)).toBe(true);
    expect(nodes.some(node => node.type === PlanWorkspace)).toBe(false);
    const item = nodes.find(node => node.props['aria-label'] === 'Apresentação')!;
    expect(item.props['aria-current']).toBe('page');
    expect(context.navigate({ page: 'plan', id: 'one' })).toBe(true);
    expect(location.hash).toBe('#/plan/one');
  });
  it('preserva o guard e a identidade do workspace ao alternar as duas rotas do mesmo plano', () => {
    const before = render({ page: 'plan', id: 'one', tab: 'project' });
    dataset.argusUnsaved = 'true';
    expect(before.context.navigate({ page: 'presentation', id: 'one' })).toBe(true);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(dataset.argusUnsaved).toBe('true');
    const after = render({ page: 'presentation', id: 'one' });
    const previousMain = before.nodes.find(node => node.type === 'main')!, nextMain = after.nodes.find(node => node.type === 'main')!;
    const previousChildren = previousMain.props.children as ReactNode[], nextChildren = nextMain.props.children as ReactNode[];
    const slot = previousChildren.findIndex(node => isValidElement(node) && node.type === Suspense);
    const previousBoundary = previousChildren[slot] as Element, nextBoundary = nextChildren[slot] as Element;
    expect(nextBoundary.type).toBe(previousBoundary.type);
    const previous = previousBoundary.props.children as Element, next = nextBoundary.props.children as Element;
    expect(next.type).toBe(previous.type); expect(next.key).toBe('one'); expect(next.key).toBe(previous.key);
    expect(next.props.tab).toBe('presentation');
    expect(after.context.navigate({ page: 'plan', id: 'one', tab: 'timeline' })).toBe(true);
    expect(window.confirm).not.toHaveBeenCalled(); expect(dataset.argusUnsaved).toBe('true');
  });
  it.each([{ page: 'presentation' }, { page: 'presentation', id: 'two' }, { page: 'library' }] as Route[])('protege saída para %j quando há rascunho', target => {
    const { context } = render({ page: 'presentation', id: 'one' }); dataset.argusUnsaved = 'true';
    const before = location.hash;
    expect(context.navigate(target)).toBe(false);
    expect(window.confirm).toHaveBeenCalledOnce(); expect(location.hash).toBe(before); expect(dataset.argusUnsaved).toBe('true');
  });
  it('permite saída confirmada e limpa o guard somente quando o plano é abandonado', () => {
    const { context } = render({ page: 'presentation', id: 'one' }); dataset.argusUnsaved = 'true';
    vi.mocked(window.confirm).mockReturnValue(true);
    expect(context.navigate({ page: 'presentation' })).toBe(true);
    expect(location.hash).toBe('#/presentation'); expect(dataset.argusUnsaved).toBe('');
  });
  it('preserva os demais guards mesmo na troca de rota do mesmo plano', () => {
    const { context } = render({ page: 'plan', id: 'one' }); dataset.argusUnsaved = 'true'; dataset.argusPublicationUnsaved = 'true';
    expect(context.navigate({ page: 'presentation', id: 'one' })).toBe(false);
    expect(window.confirm).toHaveBeenCalledOnce(); expect(dataset.argusUnsaved).toBe('true');
  });
  it('aplica a mesma regra no hashchange e restaura a rota ao recusar sair', () => {
    render({ page: 'plan', id: 'one', tab: 'project' });
    for (const effect of harness.effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); }
    dataset.argusUnsaved = 'true'; location.hash = '#/presentation/one'; hashListener!();
    expect(window.confirm).not.toHaveBeenCalled(); expect(harness.states[1]).toMatchObject({ page: 'presentation', id: 'one' }); expect(dataset.argusUnsaved).toBe('true');
    render(); location.hash = '#/presentation'; hashListener!();
    expect(window.confirm).toHaveBeenCalledOnce(); expect(location.replace).toHaveBeenCalledWith('#/presentation/one');
    expect(harness.states[1]).toMatchObject({ page: 'presentation', id: 'one' });
  });
  it.each([{ page: 'presentation', id: 'one' }, { page: 'plan', id: 'one', tab: 'opr' }] as Route[])('corrige título e contexto do assistente para %j', route => {
    const { nodes } = render(route);
    for (const effect of harness.effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); }
    expect(document.title).toBe('Apresentação · TimeLine Studio');
    nodes.find(node => node.props.className === 'assistant-launcher')!.props.onClick();
    expect(render().nodes.find(node => node.type === AssistantPanel)!.props.planId).toBe('one');
  });
  it('seleção no hub usa navigate, preservando os guards da aplicação', () => {
    const { context } = render({ page: 'presentation' });
    harness.context = context; harness.stateIndex = harness.states.length;
    const nodes = elements(PresentationsHub());
    const link = nodes.find(node => node.type === 'a')!, event = { button: 0, preventDefault: vi.fn() };
    link.props.onClick(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(location.hash).toBe(link.props.href);
  });
  it('busca no hub atualiza resultados e permite limpar a consulta', () => {
    render({ page: 'presentation' });
    const slot = harness.states.length;
    const hub = () => { harness.stateIndex = slot; return elements(PresentationsHub()); };
    hub().find(node => node.props['aria-label'] === 'Buscar planos para apresentação')!.props.onChange({ target: { value: 'resultado inexistente' } });
    expect(hub().some(node => node.type === 'a')).toBe(false);
    hub().find(node => node.props.children === 'Limpar busca')!.props.onClick();
    expect(hub().filter(node => node.type === 'a')).toHaveLength(harness.context.data.plans.length);
  });
  it('trocar o id muda a identidade do workspace e o hub não envia id ao assistente', () => {
    const previous = render({ page: 'presentation', id: 'one' }).nodes.find(node => node.type === PlanWorkspace)!;
    const next = render({ page: 'presentation', id: 'two' }).nodes.find(node => node.type === PlanWorkspace)!;
    expect(next.key).not.toBe(previous.key);
    const { nodes } = render({ page: 'presentation' });
    nodes.find(node => node.props.className === 'assistant-launcher')!.props.onClick();
    expect(render().nodes.find(node => node.type === AssistantPanel)!.props.planId).toBeUndefined();
  });
  it('trata somente ids não vazios de plan/presentation como o mesmo workspace', () => {
    expect(samePlanWorkspace({ page: 'plan', id: 'one' }, { page: 'presentation', id: 'one' })).toBe(true);
    expect(samePlanWorkspace({ page: 'plan' }, { page: 'presentation' })).toBe(false);
    expect(samePlanWorkspace({ page: 'program', id: 'one' }, { page: 'presentation', id: 'one' })).toBe(false);
    expect(routePlanId({ page: 'presentation' })).toBeUndefined();
    expect(activeNavigationPage({ page: 'plan', id: 'one', tab: 'project' })).toBe('library');
  });
  it('na tabela de planos, Abrir plano abre o Editor visual e a seta Detalhar abre Marcos e eventos', () => {
    const { nodes } = render({ page: 'home' });
    const homeNode = nodes.find(node => typeof node.type === 'function' && node.type.name === 'Home')!;
    const homeNodes = elements((homeNode.type as (props: any) => ReactNode)(homeNode.props));
    const tableNode = homeNodes.find(node => typeof node.type === 'function' && node.type.name === 'PlanTable')!;
    const tableNodes = elements((tableNode.type as (props: any) => ReactNode)(tableNode.props));
    const plan = tableNode.props.plans[0];
    const openBtn = tableNodes.find(node => node.type === 'button' && node.props.children === 'Abrir plano')!;
    const arrowBtn = tableNodes.find(node => node.type === 'button' && node.props['aria-label'] === `Detalhar ${plan.name}`)!;
    openBtn.props.onClick();
    expect(location.hash).toBe(`#/plan/${plan.id}/studio`);
    arrowBtn.props.onClick();
    expect(location.hash).toBe(`#/plan/${plan.id}/milestones`);
  });
});
