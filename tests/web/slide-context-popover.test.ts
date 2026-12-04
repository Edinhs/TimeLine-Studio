import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SlideElement } from '../../shared/slide-types';
import { SlideContextPopover, positionSlideContextPopover, type SlideContextPopoverProps } from '../../web/slide-context-popover';

// Exercise the actual handlers with persistent hook slots, without adding a browser dependency.
const hooks = vi.hoisted(() => ({
  states: [] as any[], refs: [] as any[], stateIndex: 0, refIndex: 0, effectIndex: 0,
  effects: [] as { run: () => void | (() => void); deps?: readonly unknown[]; cleanup?: () => void; pending: boolean }[],
  portal: vi.fn((node: any, _container: any) => node),
}));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: any) => {
    const slot = hooks.stateIndex++;
    if (!(slot in hooks.states)) hooks.states[slot] = typeof initial === 'function' ? initial() : initial;
    return [hooks.states[slot], (value: any) => { hooks.states[slot] = typeof value === 'function' ? value(hooks.states[slot]) : value; }];
  },
  useRef: (initial: any) => hooks.refs[hooks.refIndex++] ||= { current: initial },
  useLayoutEffect: (run: () => void | (() => void), deps?: readonly unknown[]) => {
    const slot = hooks.effectIndex++, old = hooks.effects[slot];
    const pending = !old || !deps || deps.some((value, index) => value !== old.deps?.[index]);
    hooks.effects[slot] = { run, deps, cleanup: old?.cleanup, pending };
  },
}));
vi.mock('react-dom', () => ({ createPortal: hooks.portal }));

type Element = ReactElement<any>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
const fixture = (patch: Partial<SlideElement> = {}): SlideElement => ({
  id: 'heading', type: 'text', x: 40, y: 100, w: 320, h: 80, text: 'Texto atual', font: 'Arial', size: 14, ...patch,
});
let props: SlideContextPopoverProps;
let nodes: Element[];
let documentEvents: Map<string, EventListener>;
let windowEvents: Map<string, EventListener>;
let doc: any, win: any, popup: any, textarea: any;
let rect: { left: number; top: number; bottom: number };
function render(patch: Partial<SlideContextPopoverProps> = {}) {
  props = { ...props, ...patch };
  hooks.stateIndex = hooks.refIndex = hooks.effectIndex = 0;
  const content = SlideContextPopover(props) as unknown as Element;
  const tree = (content.type as (props: SlideContextPopoverProps) => Element)(content.props);
  nodes = elements(tree);
  nodes.find(node => node.props.role === 'dialog')!.props.ref.current = popup;
  const input = nodes.find(node => node.type === 'textarea');
  if (input) input.props.ref.current = textarea;
  return tree;
}
function flushEffects() {
  for (const effect of hooks.effects) if (effect.pending) {
    effect.cleanup?.(); effect.cleanup = effect.run() || undefined; effect.pending = false;
  }
}
function control(label: string) {
  const node = nodes.find(node => node.props['aria-label'] === label || node.type === 'button' && node.props.children === label);
  if (!node) throw new Error(`Missing control: ${label}`);
  return node.props;
}
const change = (label: string, value: string) => control(label).onChange({ target: { value } });
const key = (name: string, extra = {}) => control(nodes.find(node => node.props.role === 'dialog')!.props['aria-label']).onKeyDown({
  key: name, ctrlKey: false, metaKey: false, nativeEvent: { isComposing: false }, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...extra,
});
const outside = () => documentEvents.get('pointerdown')!({ composedPath: () => [] } as unknown as Event);

beforeEach(() => {
  hooks.states = []; hooks.refs = []; hooks.effects = []; hooks.portal.mockClear();
  documentEvents = new Map(); windowEvents = new Map(); rect = { left: 60, top: 500, bottom: 550 };
  win = { innerWidth: 1024, innerHeight: 800,
    addEventListener: vi.fn((name, listener) => windowEvents.set(name, listener)), removeEventListener: vi.fn() };
  doc = { body: {}, defaultView: win,
    addEventListener: vi.fn((name, listener) => documentEvents.set(name, listener)), removeEventListener: vi.fn() };
  popup = { getBoundingClientRect: () => ({ width: 540, height: 300 }), focus: vi.fn() };
  textarea = { focus: vi.fn() };
  vi.stubGlobal('document', doc);
  props = { element: fixture(), anchor: { ownerDocument: doc, getBoundingClientRect: () => rect } as unknown as HTMLElement,
    editable: true, onPatch: vi.fn(), onTextCommit: vi.fn(), onClose: vi.fn() };
});
afterEach(() => {
  hooks.effects.forEach(effect => effect.cleanup?.());
  vi.unstubAllGlobals();
});

describe('Slide context popover positioning and lifecycle', () => {
  it('renders nothing during SSR without a document and never calls callbacks', () => {
    vi.stubGlobal('document', undefined);
    expect(SlideContextPopover(props)).toBeNull();
    expect(renderToStaticMarkup(createElement(SlideContextPopover, props))).toBe('');
    expect(hooks.portal).not.toHaveBeenCalled();
    expect(props.onPatch).not.toHaveBeenCalled(); expect(props.onClose).not.toHaveBeenCalled();
    expect(props.onTextCommit).not.toHaveBeenCalled();
  });
  it('also waits until the portal body exists', () => {
    doc.body = null; expect(SlideContextPopover(props)).toBeNull();
  });
  it('fits above the anchor and falls below when the top lacks room', () => {
    const size = { width: 540, height: 300 }, viewport = { width: 1024, height: 800 };
    expect(positionSlideContextPopover({ left: 60, top: 500, bottom: 550 }, size, viewport)).toEqual({ left: 60, top: 192, width: 540, maxHeight: 784 });
    expect(positionSlideContextPopover({ left: 60, top: 10, bottom: 50 }, size, viewport).top).toBe(58);
  });
  it('clamps every edge and caps dimensions in a narrow, short viewport', () => {
    const position = positionSlideContextPopover({ left: 900, top: 650, bottom: 700 }, { width: 540, height: 900 }, { width: 390, height: 400 });
    expect(position).toEqual({ left: 8, top: 8, width: 374, maxHeight: 384 });
    expect(positionSlideContextPopover({ left: -100, top: -100, bottom: -90 }, { width: 200, height: 60 }, { width: 400, height: 300 }).left).toBe(8);
  });
  it('chooses the larger side when neither side fits and keeps nonfinite geometry bounded', () => {
    expect(positionSlideContextPopover({ left: 10, top: 300, bottom: 320 }, { width: 500, height: 450 }, { width: 1000, height: 800 }).top).toBe(328);
    const result = positionSlideContextPopover({ left: NaN, top: Infinity, bottom: -Infinity }, { width: NaN, height: Infinity }, { width: 0, height: 0 });
    expect(result).toEqual({ left: 0, top: 0, width: 0, maxHeight: 0 });
  });
  it('portals to body, positions on layout, follows resize and captured scroll, and removes listeners', () => {
    render(); flushEffects();
    expect(textarea.focus).not.toHaveBeenCalled(); expect(popup.focus).not.toHaveBeenCalled();
    render(); flushEffects();
    expect(hooks.portal).toHaveBeenCalledWith(expect.anything(), doc.body);
    expect(control('Editar texto do slide').style).toMatchObject({ left: 60, top: 192, width: 540, visibility: 'visible' });
    expect(win.addEventListener).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(doc.addEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
    expect(textarea.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    win.innerWidth = 390; win.innerHeight = 400; rect = { left: 700, top: 10, bottom: 50 };
    windowEvents.get('resize')!({} as Event); render();
    expect(control('Editar texto do slide').style).toMatchObject({ left: 8, width: 374, maxHeight: 384, top: 58 });
    rect = { left: 10, top: 350, bottom: 375 }; windowEvents.get('scroll')!({} as Event); render();
    expect(control('Editar texto do slide').style.top).toBe(42);
    flushEffects(); expect(textarea.focus).toHaveBeenCalledOnce();
    hooks.effects.forEach(effect => { effect.cleanup?.(); effect.cleanup = undefined; });
    expect(win.removeEventListener).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    expect(win.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(doc.removeEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
  });
  it('observes anchor/panel layout changes and disconnects the observer', () => {
    const observe = vi.fn(), disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class { observe = observe; disconnect = disconnect; });
    render(); flushEffects();
    expect(observe).toHaveBeenCalledWith(props.anchor); expect(observe).toHaveBeenCalledWith(popup);
    hooks.effects.forEach(effect => { effect.cleanup?.(); effect.cleanup = undefined; });
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

describe('Slide context popover typography and drafts', () => {
  it('exposes a labelled nonmodal white popup with all font options and a custom current font', () => {
    const tree = render({ element: fixture({ font: 'Century Gothic' }) });
    const html = renderToStaticMarkup(tree);
    expect(html).toContain('role="dialog"'); expect(html).toContain('aria-modal="false"');
    expect(html).toContain('aria-label="Editar texto do slide"');
    expect(html).toContain('Esc descarta o texto pendente');
    expect(elements(control('Fonte').children).map(option => option.props.value)).toEqual([
      'Century Gothic', 'Segoe UI', 'Arial', 'Calibri', 'Aptos', 'Georgia', 'Verdana', 'Courier New',
    ]);
    expect(control('Tamanho da fonte')).toMatchObject({ min: 6, max: 160 });
    expect(control('Conteúdo do texto').maxLength).toBe(15000);
    expect(control('Sublinhado').children).toBe('S');
    expect(html).not.toContain('backdrop');
  });
  it('patches font, color, B/I/S and alignment using shared field names', () => {
    render(); change('Fonte', 'Aptos'); change('Cor do texto', '#123456');
    for (const label of ['Negrito', 'Itálico', 'Sublinhado', 'Alinhar à esquerda', 'Centralizar', 'Alinhar à direita']) control(label).onClick();
    expect(vi.mocked(props.onPatch).mock.calls.map(call => call[0])).toEqual([
      { font: 'Aptos' }, { color: '#123456' }, { bold: true }, { italic: true }, { underline: true }, { align: 'l' }, { align: 'ctr' }, { align: 'r' },
    ]);
    change('Cor do texto', 'invalid'); expect(props.onPatch).toHaveBeenCalledTimes(8);
    render({ element: fixture({ bold: true, italic: true, underline: true, align: 'ctr' }) });
    expect(control('Centralizar')['aria-pressed']).toBe(true);
    control('Negrito').onClick(); expect(props.onPatch).toHaveBeenLastCalledWith({ bold: false });
  });
  it('commits text once on blur and once per changed draft on Ctrl+Enter', () => {
    render(); change('Conteúdo do texto', 'Novo texto');
    expect(props.onTextCommit).not.toHaveBeenCalled();
    key('Enter', { ctrlKey: true }); control('Conteúdo do texto').onBlur();
    expect(props.onTextCommit).toHaveBeenCalledExactlyOnceWith('Novo texto');
    change('Conteúdo do texto', 'Outra edição'); control('Conteúdo do texto').onBlur();
    expect(props.onTextCommit).toHaveBeenCalledTimes(2);
    expect(props.onClose).not.toHaveBeenCalled();
  });
  it('supports empty content and ignores IME confirmation', () => {
    render(); change('Conteúdo do texto', ''); key('Enter', { ctrlKey: true, nativeEvent: { isComposing: true } });
    expect(props.onTextCommit).not.toHaveBeenCalled(); key('Enter', { metaKey: true });
    expect(props.onTextCommit).toHaveBeenCalledExactlyOnceWith('');
  });
  it('keeps font size as a draft and commits only finite values within 6..160', () => {
    render(); change('Tamanho da fonte', '32'); expect(props.onPatch).not.toHaveBeenCalled();
    control('Tamanho da fonte').onBlur(); control('Tamanho da fonte').onBlur();
    expect(props.onPatch).toHaveBeenCalledExactlyOnceWith({ size: 32 });
    for (const value of ['', 'NaN', 'Infinity', '5', '161']) {
      change('Tamanho da fonte', value); control('Tamanho da fonte').onBlur(); render();
      expect(control('Tamanho da fonte').value).toBe('32');
    }
    change('Tamanho da fonte', '6'); key('Enter', { ctrlKey: true });
    change('Tamanho da fonte', '160'); control('Tamanho da fonte').onBlur();
    expect(props.onPatch).toHaveBeenCalledTimes(3);
  });
  it('clears all typography in one patch without clearing content or object geometry', () => {
    render({ element: fixture({ size: 24, font: 'Georgia', bold: true, italic: true, underline: true, align: 'r' }) });
    change('Tamanho da fonte', '48'); control('Limpar formatação').onClick(); control('Tamanho da fonte').onBlur();
    expect(props.onPatch).toHaveBeenCalledExactlyOnceWith({ font: 'Arial', size: 14, color: '#172554', bold: false, italic: false, underline: false, align: 'l' });
    expect(props.onTextCommit).not.toHaveBeenCalled();
  });
  it('Escape discards both drafts and restores focus without a trailing blur commit', () => {
    render(); change('Conteúdo do texto', 'Descartado'); change('Tamanho da fonte', '42');
    key('Escape'); control('Conteúdo do texto').onBlur(); control('Tamanho da fonte').onBlur();
    expect(props.onClose).toHaveBeenCalledExactlyOnceWith(true);
    expect(props.onTextCommit).not.toHaveBeenCalled(); expect(props.onPatch).not.toHaveBeenCalled();
  });
  it('Escape preserves formatting already applied while discarding pending text', () => {
    render(); change('Cor do texto', '#FF0000'); control('Negrito').onClick();
    change('Conteúdo do texto', 'Texto pendente'); key('Escape'); control('Conteúdo do texto').onBlur();
    expect(vi.mocked(props.onPatch).mock.calls.map(call => call[0])).toEqual([{ color: '#FF0000' }, { bold: true }]);
    expect(props.onTextCommit).not.toHaveBeenCalled(); expect(props.onClose).toHaveBeenCalledExactlyOnceWith(true);
  });
  it('outside pointerdown applies valid drafts before closing, once, without restoring focus', () => {
    render(); flushEffects(); change('Conteúdo do texto', 'Salvar ao sair'); change('Tamanho da fonte', '26');
    outside(); control('Conteúdo do texto').onBlur(); outside();
    expect(props.onTextCommit).toHaveBeenCalledExactlyOnceWith('Salvar ao sair');
    expect(props.onPatch).toHaveBeenCalledExactlyOnceWith({ size: 26 });
    expect(props.onClose).toHaveBeenCalledExactlyOnceWith(false);
    expect(vi.mocked(props.onTextCommit).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(props.onClose).mock.invocationCallOrder[0]);
    expect(vi.mocked(props.onPatch).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(props.onClose).mock.invocationCallOrder[0]);
  });
  it('ignores pointers inside the portal and closes X with focus restoration', () => {
    render(); flushEffects();
    documentEvents.get('pointerdown')!({ composedPath: () => [popup] } as unknown as Event);
    expect(props.onClose).not.toHaveBeenCalled(); change('Conteúdo do texto', 'Salvar pelo X');
    control('Fechar edição do slide').onClick();
    expect(props.onTextCommit).toHaveBeenCalledExactlyOnceWith('Salvar pelo X');
    expect(props.onClose).toHaveBeenCalledExactlyOnceWith(true);
  });
  it('does not commit an oversized draft when closing outside', () => {
    render(); flushEffects(); change('Conteúdo do texto', 'a'.repeat(15001)); outside();
    expect(props.onTextCommit).not.toHaveBeenCalled(); expect(props.onClose).toHaveBeenCalledWith(false);
  });
  it('preserves a dirty draft when parent formatting changes and uses current callbacks', () => {
    render(); flushEffects(); change('Conteúdo do texto', 'Rascunho');
    const nextCommit = vi.fn(); render({ element: fixture({ font: 'Aptos', size: 18 }), onTextCommit: nextCommit }); flushEffects(); render();
    expect(control('Conteúdo do texto').value).toBe('Rascunho');
    expect(control('Tamanho da fonte').value).toBe('18'); outside();
    expect(nextCommit).toHaveBeenCalledExactlyOnceWith('Rascunho');
  });
  it('stops keyboard and pointer bubbling into canvas handlers', () => {
    render(); const event = { key: 'Delete', stopPropagation: vi.fn(), preventDefault: vi.fn(), nativeEvent: { isComposing: false } };
    control('Editar texto do slide').onKeyDown(event); expect(event.stopPropagation).toHaveBeenCalledOnce();
    control('Editar texto do slide').onPointerDown(event); expect(event.stopPropagation).toHaveBeenCalledTimes(2);
    expect(props.onPatch).not.toHaveBeenCalled();
  });
});

describe('Slide context popover cells, RISK and protection', () => {
  it('edits selected cell content through onTextCommit, leaving rows to the parent', () => {
    const element = fixture({ type: 'table', rows: [['Título'], ['Célula atual']] });
    render({ element, cell: { row: 1, column: 0 } });
    expect(control('Editar célula do slide')).toBeDefined();
    expect(control('Conteúdo da célula')).toMatchObject({ value: 'Célula atual', maxLength: 3000 });
    change('Conteúdo da célula', 'Nova célula'); control('Conteúdo da célula').onBlur();
    expect(props.onTextCommit).toHaveBeenCalledExactlyOnceWith('Nova célula');
    expect(element.rows).toEqual([['Título'], ['Célula atual']]); expect(props.onPatch).not.toHaveBeenCalled();
    change('Conteúdo da célula', 'x'.repeat(3001)); control('Conteúdo da célula').onBlur();
    expect(props.onTextCommit).toHaveBeenCalledOnce();
  });
  it('omits content editing for invalid or missing cells but permits table typography', () => {
    render({ element: fixture({ type: 'table', rows: [['Cell']] }), cell: { row: 2, column: 0 } });
    expect(nodes.some(node => node.type === 'textarea')).toBe(false);
    expect(renderToStaticMarkup(render())).toContain('Selecione uma célula');
    control('Negrito').onClick(); expect(props.onPatch).toHaveBeenCalledWith({ bold: true });
  });
  it('uses exact RISK colors and pressed levels including Não avaliado, without typography', () => {
    render({ element: fixture({ type: 'status', level: 1 }) });
    expect(control('Escolher cor do RISK')).toBeDefined();
    expect(nodes.some(node => node.type === 'select' || node.type === 'textarea')).toBe(false);
    expect(control('Amarelo')['aria-pressed']).toBe(true); expect(control('Verde')['aria-pressed']).toBe(false);
    for (const label of ['Verde', 'Amarelo', 'Vermelho', 'Não avaliado']) control(label).onClick();
    expect(vi.mocked(props.onPatch).mock.calls.map(call => call[0])).toEqual([{ level: 0 }, { level: 1 }, { level: 2 }, { level: -1 }]);
    expect(nodes.filter(node => node.props.className === 'slide-context-popover__swatch').map(node => node.props.style.backgroundColor)).toEqual(['#00B050', '#FFFF00', '#FF0000']);
    render({ element: fixture({ type: 'status' }) }); expect(control('Não avaliado')['aria-pressed']).toBe(true);
  });
  it.each([false, true])('blocks every text callback when protected (locked=%s)', locked => {
    const tree = render({ element: fixture({ locked }), editable: locked }); flushEffects(); render(); flushEffects();
    expect(control('Conteúdo do texto')).toMatchObject({ disabled: true, value: 'Texto atual' });
    expect(control('Formatação do texto').disabled).toBe(true);
    expect(renderToStaticMarkup(tree)).toContain(locked ? 'metadado é calculado' : 'reserve o plano');
    expect(popup.focus).toHaveBeenCalledWith({ preventScroll: true });
    change('Conteúdo do texto', 'Não permitido'); control('Conteúdo do texto').onBlur();
    change('Fonte', 'Georgia'); change('Cor do texto', '#FF0000');
    change('Tamanho da fonte', '24'); control('Tamanho da fonte').onBlur();
    for (const label of ['Negrito', 'Itálico', 'Sublinhado', 'Centralizar', 'Limpar formatação']) control(label).onClick();
    key('Enter', { ctrlKey: true }); outside();
    expect(props.onTextCommit).not.toHaveBeenCalled(); expect(props.onPatch).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledWith(false);
  });
  it.each([false, true])('blocks status callbacks when protected (locked=%s)', locked => {
    render({ element: fixture({ type: 'status', locked }), editable: locked });
    expect(control('Cor do RISK').disabled).toBe(true);
    for (const label of ['Verde', 'Amarelo', 'Vermelho', 'Não avaliado']) control(label).onClick();
    expect(props.onPatch).not.toHaveBeenCalled();
  });
  it('discards drafts and guards previously captured handlers when the reservation is lost', () => {
    render(); flushEffects(); change('Conteúdo do texto', 'Rascunho antigo'); change('Tamanho da fonte', '42');
    const oldBold = control('Negrito').onClick, oldBlur = control('Conteúdo do texto').onBlur;
    render({ editable: false }); flushEffects(); render(); oldBold(); oldBlur(); outside();
    expect(control('Conteúdo do texto').value).toBe('Texto atual'); expect(control('Tamanho da fonte').value).toBe('14');
    expect(props.onTextCommit).not.toHaveBeenCalled(); expect(props.onPatch).not.toHaveBeenCalled();
  });
  it('uses a new keyed content instance for another object or table cell', () => {
    const first = SlideContextPopover(props) as unknown as Element;
    const second = SlideContextPopover({ ...props, element: fixture({ id: 'other' }) }) as unknown as Element;
    const table = fixture({ type: 'table', rows: [['A', 'B']] });
    const a = SlideContextPopover({ ...props, element: table, cell: { row: 0, column: 0 } }) as unknown as Element;
    const b = SlideContextPopover({ ...props, element: table, cell: { row: 0, column: 1 } }) as unknown as Element;
    expect(first.key).not.toBe(second.key); expect(a.key).not.toBe(b.key);
  });
  it.each(['image', 'shape', 'timeline'] as const)('omits typography and RISK controls for %s', type => {
    render({ element: fixture({ type }) });
    expect(nodes.some(node => node.type === 'select' || node.type === 'textarea' || node.type === 'fieldset')).toBe(false);
    expect(props.onPatch).not.toHaveBeenCalled();
  });
});
