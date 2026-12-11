import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { SlideScene } from '../../shared/slide-types';
import { SlideCanvas } from '../../web/slide-editor';
import { SlideContextPopover } from '../../web/slide-context-popover';

const hooks = vi.hoisted(() => ({ active: '' as string, slots: {} as Record<string, { states: any[]; refs: any[] }>, state: 0, ref: 0 }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (initial: any) => {
    const slots = hooks.slots[hooks.active].states, index = hooks.state++;
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
    return [slots[index], (next: any) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
  },
  useRef: (initial: any) => hooks.slots[hooks.active].refs[hooks.ref++] ||= { current: initial },
  useMemo: (calculate: () => unknown) => calculate(),
  useEffect: () => {}, useLayoutEffect: () => {},
}));
vi.mock('../../web/slide-context-popover', () => ({ SlideContextPopover: () => null }));
type Element = ReactElement<any>;
const elements = (node: ReactNode): Element[] => Array.isArray(node) ? node.flatMap(elements) : isValidElement(node) ? [node as Element, ...elements((node as Element).props.children)] : [];
function scope(name: string, component: Element) {
  hooks.active = name; hooks.state = 0; hooks.ref = 0;
  hooks.slots[name] ||= { states: [], refs: [] };
  return (component.type as (props: any) => ReactNode)(component.props);
}
class Anchor {
  dataset: Record<string, string> = {};
  isConnected = true;
  cell: Anchor | null = null;
  focus = vi.fn(); setPointerCapture = vi.fn(); releasePointerCapture = vi.fn();
  hasPointerCapture = () => false;
  closest(selector: string) { return selector === '[data-slide-cell-row]' ? this.cell : null; }
  getBoundingClientRect() { return { width: 960, height: 540 }; }
}
let scene: SlideScene;
let editing: boolean;
let change = vi.fn<(scene: SlideScene) => void>();
let anchor: Anchor;
function render() {
  const p = demoSeed().plans[0];
  const standalone = SlideCanvas({ plan: p, scene, editing, onChange: change });
  const root = scope('controller', standalone);
  const surface = elements(root).find(node => typeof node.type === 'function' && node.type.name === 'CanvasSurface')!;
  const nodes = elements(scope('surface', surface));
  nodes.find(node => node.props.className?.includes('slide-editor-canvas'))!.props.ref.current = anchor;
  return nodes;
}
function object(id: string, nodes = render()) { return nodes.find(node => node.props['data-slide-object'] === id)!; }
const popup = (nodes = render()) => nodes.find(node => node.type === SlideContextPopover);
const click = (id: string, target: Anchor = anchor) => object(id).props.onClick({ target, currentTarget: anchor, stopPropagation: vi.fn() });
beforeEach(() => {
  hooks.slots = {}; editing = true; change = vi.fn<(scene: SlideScene) => void>(); anchor = new Anchor();
  scene = { id: 'overview', background: '#FFFFFF', elements: [
    { id: 'text', type: 'text', x: 30, y: 40, w: 300, h: 40, text: 'Título', font: 'Segoe UI', size: 24 },
    { id: 'risk', type: 'status', x: 500, y: 90, w: 80, h: 30, label: 'RISK', level: -1 },
    { id: 'table', type: 'table', x: 30, y: 200, w: 500, h: 100, rows: [['Etapa', 'Lead'], ['Teste', 'Ana']] },
    { id: 'classification', type: 'text', x: 750, y: 20, w: 200, h: 20, text: 'Internal (C2)', locked: true },
  ] };
  vi.stubGlobal('HTMLElement', Anchor);
});
afterEach(() => vi.unstubAllGlobals());

describe('clique contextual no canvas real com controlador de cena', () => {
  it('um clique em texto abre popup; edição e estilo atualizam a cena e o histórico', () => {
    click('text');
    expect(popup()!.props).toMatchObject({ element: scene.elements[0], editable: true, anchor });
    popup()!.props.onTextCommit('Texto revisado');
    popup()!.props.onPatch({ bold: true, color: '#123456' });
    expect(popup()!.props.element).toMatchObject({ text: 'Texto revisado', bold: true, color: '#123456' });
    expect(change).toHaveBeenCalledTimes(2);
    expect(scene.elements[0].text).toBe('Título');
  });
  it('RISK edita verde/amarelo/vermelho somente no objeto clicado', () => {
    click('risk');
    for (const level of [0, 1, 2, -1]) {
      popup()!.props.onPatch({ level });
      expect(popup()!.props.element.level).toBe(level);
    }
    expect(change).toHaveBeenCalledTimes(4);
    expect(scene.elements[1].level).toBe(-1);
    expect(change.mock.lastCall![0].elements[0]).toEqual(scene.elements[0]);
  });
  it('texto protegido e modo consulta abrem informação sem permitir mutações', () => {
    for (const id of ['classification', 'text']) {
      if (id === 'text') editing = false;
      click(id); expect(popup()!.props.editable).toBe(false);
      popup()!.props.onTextCommit('Alteração bloqueada'); popup()!.props.onPatch({ color: '#FF0000' });
      expect(change).not.toHaveBeenCalled();
    }
  });
  it('célula clicada abre conteúdo próprio e altera apenas aquela célula', () => {
    const target = new Anchor(), cell = new Anchor();
    cell.dataset = { slideCellRow: '1', slideCellColumn: '1' }; target.cell = cell;
    click('table', target);
    expect(popup()!.props.cell).toEqual({ row: 1, column: 1 });
    expect(popup()!.props.anchor).toBe(cell);
    popup()!.props.onTextCommit('Maria');
    expect(popup()!.props.element.rows).toEqual([['Etapa', 'Lead'], ['Teste', 'Maria']]);
  });
  it('Enter abre popup e fechar restaura foco sem modificar conteúdo', () => {
    object('text').props.onKeyDown({ key: 'Enter', target: anchor, currentTarget: anchor, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    expect(popup()).toBeDefined(); popup()!.props.onClose(true);
    expect(popup()).toBeUndefined(); expect(anchor.focus).toHaveBeenCalled(); expect(change).not.toHaveBeenCalled();
  });
  it('duplo clique conserva edição inline sem manter popup concorrente', () => {
    click('text'); object('text').props.onDoubleClick({ stopPropagation: vi.fn() });
    expect(popup()).toBeUndefined();
    expect(render().find(node => node.type === 'textarea')!.props['aria-label']).toBe('Editar texto do slide');
  });
  it('arraste não abre popup nem acrescenta outra operação ao terminar', () => {
    const node = object('text');
    const event = (x: number) => ({ button: 0, pointerId: 1, clientX: x, clientY: 20, target: anchor, currentTarget: anchor, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    node.props.onPointerDown(event(20)); node.props.onPointerMove(event(40)); node.props.onPointerUp(event(40));
    click('text');
    expect(popup()).toBeUndefined(); expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.lastCall![0].elements[0].x).toBe(50);
  });
  it('clique sem arraste abre popup sem mudar geometria ou dirty', () => {
    const node = object('risk'), event = { button: 0, pointerId: 1, clientX: 20, clientY: 20, target: anchor, currentTarget: anchor, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    node.props.onPointerDown(event); node.props.onPointerUp(event); click('risk');
    expect(popup()).toBeDefined(); expect(change).not.toHaveBeenCalled();
  });
});
