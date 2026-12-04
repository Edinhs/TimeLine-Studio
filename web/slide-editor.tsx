import { t } from './i18n';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Plan } from '../shared/types';
import type { SlideElement, SlideScene } from '../shared/slide-types';
import { slideAssetPath, saveSlideScene, resolveSlideScene } from '../shared/slide-scene';
import type { Locale } from '../shared/locale';
import { validSlideImage } from '../shared/slide-validation';
import { timelineSVG, reportTimelineSVG } from '../lib/export';
import { SlideContextPopover } from './slide-context-popover';
import './slide-editor.css';

const WIDTH = 960, HEIGHT = 540, MAX_OBJECTS = 200;
export const SLIDE_IMAGE_MAX_BYTES = 400 * 1024;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const sameScene = (a: SlideScene, b: SlideScene) => JSON.stringify(a) === JSON.stringify(b);
const labels: Record<SlideElement['type'], string> = { text: 'Texto', image: 'Imagem', shape: 'Forma', timeline: 'Cronograma', table: 'Tabela', status: 'Semáforo' };
const shapeLabels: Record<NonNullable<SlideElement['shape']>, string> = { rect: 'Retângulo', roundRect: 'Retângulo arredondado', ellipse: 'Elipse', line: 'Linha' };
const statusLabels = ['Em dia', 'Atenção', 'Risco'];
const isTextInput = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable="true"]');

/** Pure geometry helpers are also used by keyboard and property edits. */
export function slideGeometry(element: SlideElement, patch: Partial<SlideElement>): SlideElement {
  const finite = (key: 'x' | 'y' | 'w' | 'h' | 'rotation') => Number.isFinite(patch[key]) ? patch[key]! : element[key] ?? 0;
  const w = clamp(finite('w'), 1, WIDTH), h = clamp(finite('h'), 1, HEIGHT);
  return { ...element, ...patch, id: element.id, type: element.type, locked: element.locked,
    x: clamp(finite('x'), 0, WIDTH - w), y: clamp(finite('y'), 0, HEIGHT - h), w, h,
    rotation: ['text', 'image', 'shape'].includes(element.type) && (element.rotation !== undefined || patch.rotation !== undefined)
      ? clamp(finite('rotation'), -360, 360) : undefined };
}

export function changeSlideElement(scene: SlideScene, id: string, patch: Partial<SlideElement>): SlideScene {
  const element = scene.elements.find(item => item.id === id);
  if (!element || element.locked) return scene;
  const safePatch = { ...patch };
  if (patch.font !== undefined && !/^[A-Za-z0-9 ._-]{1,40}$/.test(patch.font)) delete safePatch.font;
  if (patch.size !== undefined) { if (Number.isFinite(patch.size)) safePatch.size = clamp(patch.size, 6, 160); else delete safePatch.size; }
  if (patch.text !== undefined) safePatch.text = patch.text.slice(0, 15000);
  return { ...scene, elements: scene.elements.map(item => item.id === id ? slideGeometry(item, safePatch) : item) };
}

export function deleteSlideElement(scene: SlideScene, id: string): SlideScene {
  if (!scene.elements.some(item => item.id === id && !item.locked)) return scene;
  return { ...scene, elements: scene.elements.filter(item => item.id !== id) };
}

export function duplicateSlideElement(scene: SlideScene, id: string, nextId: string): SlideScene {
  const original = scene.elements.find(item => item.id === id);
  if (!original || original.locked || scene.elements.length >= MAX_OBJECTS || !nextId || scene.elements.some(item => item.id === nextId)) return scene;
  const copy = slideGeometry(structuredClone(original), { x: original.x + 16, y: original.y + 16 });
  return { ...scene, elements: [...scene.elements.filter(item => !item.locked), { ...copy, id: nextId }, ...scene.elements.filter(item => item.locked)] };
}

export function layerSlideElement(scene: SlideScene, id: string, where: 'front' | 'back'): SlideScene {
  const item = scene.elements.find(element => element.id === id);
  if (!item || item.locked) return scene;
  const editable = scene.elements.filter(element => !element.locked && element.id !== id);
  return { ...scene, elements: [...(where === 'front' ? [...editable, item] : [item, ...editable]), ...scene.elements.filter(element => element.locked)] };
}

export function alignSlideElement(scene: SlideScene, id: string, alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'): SlideScene {
  const item = scene.elements.find(element => element.id === id);
  if (!item || item.locked) return scene;
  const patch = alignment === 'left' ? { x: 0 } : alignment === 'center' ? { x: (WIDTH - item.w) / 2 } : alignment === 'right' ? { x: WIDTH - item.w }
    : alignment === 'top' ? { y: 0 } : alignment === 'middle' ? { y: (HEIGHT - item.h) / 2 } : { y: HEIGHT - item.h };
  return changeSlideElement(scene, id, patch);
}

export function changeSlideCell(scene: SlideScene, id: string, row: number, column: number, text: string): SlideScene {
  const item = scene.elements.find(element => element.id === id);
  if (!item || item.type !== 'table' || item.locked || item.rows?.[row]?.[column] === undefined) return scene;
  return changeSlideElement(scene, id, { rows: item.rows.map((cells, r) => cells.map((cell, c) => r === row && c === column ? text.slice(0, 3000) : cell)) });
}

export function replaceSlideImage(scene: SlideScene, id: string, src: string, label: string): SlideScene {
  const item = scene.elements.find(element => element.id === id);
  if (!item || item.type !== 'image' || item.locked || !validSlideImage(src)) return scene;
  return changeSlideElement(scene, id, { src, asset: undefined, label: label.slice(0, 100) });
}

export function slideKeyMovement(key: string, shift = false): { dx: number; dy: number } | undefined {
  const step = shift ? 10 : 1;
  return { ArrowLeft: { dx: -step, dy: 0 }, ArrowRight: { dx: step, dy: 0 }, ArrowUp: { dx: 0, dy: -step }, ArrowDown: { dx: 0, dy: step } }[key];
}

export interface SlideUploadContext { key: string; editing: boolean; generation: number; request: number }
export function slideUploadIsCurrent(start: SlideUploadContext, current: SlideUploadContext): boolean {
  return start.editing && current.editing && start.key === current.key && start.generation === current.generation && start.request === current.request;
}

export interface SlideHistory { present: SlideScene; past: SlideScene[]; future: SlideScene[] }
export function slideHistory(state: SlideHistory, action: { type: 'commit'; scene: SlideScene } | { type: 'undo' | 'redo' }): SlideHistory {
  if (action.type === 'commit') return sameScene(state.present, action.scene) ? state : { present: action.scene, past: [...state.past, state.present].slice(-50), future: [] };
  if (action.type === 'undo') return state.past.length ? { present: state.past.at(-1)!, past: state.past.slice(0, -1), future: [state.present, ...state.future].slice(0, 50) } : state;
  return state.future.length ? { present: state.future[0], past: [...state.past, state.present].slice(-50), future: state.future.slice(1) } : state;
}

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
/** rect is the rendered, scaled canvas, never the rotated object's rectangle. */
export function slidePointerGeometry(element: SlideElement, dx: number, dy: number, rect: { width: number; height: number }, corner?: ResizeCorner): SlideElement {
  if (![dx, dy, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) return element;
  const x = dx * WIDTH / rect.width, y = dy * HEIGHT / rect.height;
  if (!corner) return slideGeometry(element, { x: element.x + x, y: element.y + y });
  // Keep the opposite visual corner stationary, including for rotated objects.
  const angle = (element.rotation ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  const localX = x * cos + y * sin, localY = -x * sin + y * cos;
  const sx = corner.endsWith('e') ? 1 : -1, sy = corner.startsWith('s') ? 1 : -1;
  const w = clamp(element.w + sx * localX, 1, WIDTH), h = clamp(element.h + sy * localY, 1, HEIGHT);
  const shiftX = sx * (w - element.w) / 2, shiftY = sy * (h - element.h) / 2;
  return slideGeometry(element, { w, h,
    x: element.x + element.w / 2 + shiftX * cos - shiftY * sin - w / 2,
    y: element.y + element.h / 2 + shiftX * sin + shiftY * cos - h / 2 });
}

/** Reject mislabeled uploads before the browser decodes the image. */
export function slideImageError(file: { type: string; size: number }, bytes?: Uint8Array): string | undefined {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size <= 0 || file.size > SLIDE_IMAGE_MAX_BYTES) return 'Use uma imagem PNG ou JPEG de até 400 KB.';
  if (bytes) {
    const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (file.type === 'image/png' ? !png : !jpeg) return 'O conteúdo do arquivo não corresponde a uma imagem PNG ou JPEG.';
  }
  return undefined;
}

export interface SlideCanvasProps { plan: Plan; scene: SlideScene; baseScene?: SlideScene; locale?: Locale; editing: boolean; onChange?: (scene: SlideScene) => void }
export interface SlideEditorProps extends SlideCanvasProps { onChange: (scene: SlideScene) => void; onReset: () => void }
const contextKey = ({ plan, scene, editing }: SlideCanvasProps) => JSON.stringify([plan.id, plan.version, scene.id, editing]);

/** Rebase every undo snapshot onto the new automatic language, without a commit. */
export function localizeSlideHistory(history: SlideHistory, previousBase: SlideScene, nextBase: SlideScene): SlideHistory {
  const rebase = (scene: SlideScene) => resolveSlideScene(nextBase, saveSlideScene({ reports: [] }, previousBase, scene), [previousBase]);
  return { present: rebase(history.present), past: history.past.map(rebase), future: history.future.map(rebase) };
}

function useSlideController(props: SlideCanvasProps) {
  const [history, setHistory] = useState<SlideHistory>(() => ({ present: props.scene, past: [], future: [] }));
  const historyRef = useRef(history);
  const languageBase = useRef({ locale: props.locale, base: props.baseScene, plan: props.plan });
  const latest = useRef(props); latest.current = props;
  const alive = useRef(true), generation = useRef(0), resetPending = useRef(false);
  const [selectedId, select] = useState<string | null>(null);
  const [preview, setPreview] = useState<SlideElement | null>(null);
  const [inline, setInline] = useState<{ id: string; text: string } | null>(null);
  const inlineRef = useRef(inline); inlineRef.current = inline;
  const canEdit = props.editing && !!props.onChange;
  const store = (next: SlideHistory) => { historyRef.current = next; setHistory(next); };
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; generation.current++; };
  }, []);
  useLayoutEffect(() => {
    let current = historyRef.current;
    const previous = languageBase.current;
    const languageOnly = previous.locale !== props.locale && previous.plan === props.plan && !resetPending.current;
    if (languageOnly && previous.base && props.baseScene) {
      current = localizeSlideHistory(current, previous.base, props.baseScene);
      store(current);
    }
    languageBase.current = { locale: props.locale, base: props.baseScene, plan: props.plan };
    if (!sameScene(props.scene, current.present)) {
      generation.current++;
      store(resetPending.current ? slideHistory(current, { type: 'commit', scene: props.scene }) : { ...current, present: props.scene });
      if (!languageOnly) { setPreview(null); setInline(null); inlineRef.current = null; }
      select(id => props.scene.elements.some(item => item.id === id && !item.locked) ? id : null);
    }
    resetPending.current = false;
  }, [props.scene, props.locale, props.baseScene]);
  const commit = (scene: SlideScene) => {
    if (!alive.current || !latest.current.editing || !latest.current.onChange) return;
    const next = slideHistory(historyRef.current, { type: 'commit', scene });
    if (next === historyRef.current) return;
    generation.current++; store(next); latest.current.onChange(scene);
  };
  const travel = (type: 'undo' | 'redo') => {
    if (!canEdit) return;
    const next = slideHistory(historyRef.current, { type });
    if (next === historyRef.current) return;
    generation.current++; setPreview(null); setInline(null); store(next);
    select(id => next.present.elements.some(item => item.id === id && !item.locked) ? id : null);
    latest.current.onChange?.(next.present);
  };
  const finishText = (save: boolean) => {
    const draft = inlineRef.current; inlineRef.current = null; setInline(null);
    if (save && draft) commit(changeSlideElement(historyRef.current.present, draft.id, { text: draft.text.slice(0, 15000) }));
  };
  const change = (patch: Partial<SlideElement>) => selectedId && commit(changeSlideElement(historyRef.current.present, selectedId, patch));
  const remove = () => { if (selectedId) { commit(deleteSlideElement(historyRef.current.present, selectedId)); select(null); } };
  const keyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (!canEdit || isTextInput(event.target) || event.nativeEvent.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'z') { event.preventDefault(); event.stopPropagation(); travel(event.shiftKey ? 'redo' : 'undo'); return; }
    if (event.key === 'Escape') { setPreview(null); finishText(false); select(null); event.stopPropagation(); return; }
    if (!selectedId) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); remove(); return; }
    const item = historyRef.current.present.elements.find(element => element.id === selectedId);
    if (!item || item.locked || modifier || event.altKey) return;
    if (event.key === 'Enter' && item.type === 'text') { event.preventDefault(); event.stopPropagation(); setInline({ id: item.id, text: item.text ?? '' }); return; }
    const movement = slideKeyMovement(event.key, event.shiftKey);
    if (movement) { event.preventDefault(); event.stopPropagation(); change({ x: item.x + movement.dx, y: item.y + movement.dy }); }
  };
  const selected = history.present.elements.find(item => item.id === selectedId && !item.locked);
  return { history, historyRef, selectedId, selected, select, preview, setPreview, inline, inlineRef, setInline, finishText, canEdit, commit, change, remove, travel, keyboard, latest, alive, generation, resetPending };
}
type Controller = ReturnType<typeof useSlideController>;

function SlideObject({ element, plan, locale }: { element: SlideElement; plan: Plan; locale?: Locale }) {
  const svg = useMemo(() => element.type === 'timeline' ? element.componentId ? reportTimelineSVG(plan, element.componentId, locale) : timelineSVG(plan, false, undefined, locale) : '', [plan, element.type, element.componentId, locale]);
  const textStyle: CSSProperties = { fontFamily: element.font || 'Arial', fontSize: element.size ?? 14, fontWeight: element.bold ? 700 : 400,
    fontStyle: element.italic ? 'italic' : 'normal', textDecoration: element.underline ? 'underline' : 'none', color: element.color || '#172554',
    textAlign: element.align === 'ctr' ? 'center' : element.align === 'r' ? 'right' : 'left' };
  if (element.type === 'text') return <div className="slide-object-text" style={{ ...textStyle, background: element.fill, border: element.stroke ? `1px solid ${element.stroke}` : undefined }}>{element.text}</div>;
  if (element.type === 'image') return <img className="slide-object-image" src={element.asset ? slideAssetPath(element.asset) : element.src} alt={element.label || (element.asset ? t("Stellantis") : t("Imagem do slide"))} draggable={false}/>;
  if (element.type === 'timeline') return <div className="slide-object-timeline" aria-label={t("Cronograma do plano")} dangerouslySetInnerHTML={{ __html: svg }}/>;
  if (element.type === 'table') return <table className="slide-object-table" style={textStyle} aria-label={element.label || (t("Tabela do slide"))}><tbody>{element.rows?.map((row, index) => <tr key={index}>{row.map((cell, col) => index === 0
    ? <th key={col} data-slide-cell-row={index} data-slide-cell-column={col} style={{ background: element.fill || '#243782', color: '#FFFFFF', borderColor: element.stroke || '#BFC9DD' }}>{cell}</th>
    : <td key={col} data-slide-cell-row={index} data-slide-cell-column={col} style={{ borderColor: element.stroke || '#BFC9DD' }}>{cell}</td>)}</tr>)}</tbody></table>;
  if (element.type === 'status') return <div className="slide-object-status" aria-label={t("Situação: {0}", [t(statusLabels[element.level ?? -1] || 'Não avaliado')])} style={textStyle}><b>{element.label || (t("RISK"))}</b><span>{['#00B050', '#FFFF00', '#FF0000'].map((color, index) => <i key={color} style={{ background: element.level === index ? color : '#FFFFFF' }}/>)}</span></div>;
  return <svg className="slide-object-shape" viewBox={`0 0 ${element.w} ${element.h}`} preserveAspectRatio="none" aria-label={t(element.shape ? shapeLabels[element.shape] : 'Forma')}>
    {element.shape === 'line' ? <line x1="0" y1="0" x2={element.w} y2={element.h} stroke={element.stroke || element.fill || '#243782'} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      : element.shape === 'ellipse' ? <ellipse cx={element.w / 2} cy={element.h / 2} rx={Math.max(0, element.w / 2 - 1)} ry={Math.max(0, element.h / 2 - 1)} fill={element.fill || 'none'} stroke={element.stroke || 'none'}/>
        : <rect x=".5" y=".5" width={Math.max(0, element.w - 1)} height={Math.max(0, element.h - 1)} rx={element.shape === 'roundRect' ? 10 : 0} fill={element.fill || 'none'} stroke={element.stroke || 'none'}/>}
  </svg>;
}

function CanvasSurface({ plan, controller: c, zoom = 100, fit = true }: { plan: Plan; controller: Controller; zoom?: number; fit?: boolean }) {
  const viewport = useRef<HTMLDivElement>(null), canvas = useRef<HTMLDivElement>(null);
  const [context, setContext] = useState<{ id: string; anchor: HTMLElement; cell?: { row: number; column: number } } | null>(null);
  const suppressClick = useRef(false), pointerTarget = useRef<HTMLElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(WIDTH);
  const gesture = useRef<{ pointer: number; x: number; y: number; item: SlideElement; rect: { width: number; height: number }; corner?: ResizeCorner; original: SlideScene; target: HTMLElement; next: SlideElement } | null>(null);
  useEffect(() => {
    const node = viewport.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const measure = () => setAvailableWidth(Math.max(1, node.clientWidth - 32));
    measure(); const observer = new ResizeObserver(measure); observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const scale = fit ? Math.min(1.5, availableWidth / WIDTH) : zoom / 100;
  const cancelGesture = () => {
    const active = gesture.current; gesture.current = null; c.setPreview(null);
    if (active?.target.hasPointerCapture(active.pointer)) active.target.releasePointerCapture(active.pointer);
  };
  useEffect(() => () => { const active = gesture.current; gesture.current = null; if (active?.target.hasPointerCapture(active.pointer)) active.target.releasePointerCapture(active.pointer); }, []);
  useEffect(() => { if (gesture.current && gesture.current.original !== c.history.present) cancelGesture(); }, [c.history.present]);
  const contextElement = c.history.present.elements.find(item => item.id === context?.id);
  useEffect(() => { if (context && !contextElement) setContext(null); }, [contextElement]);
  useEffect(() => { if (contextElement && !contextElement.locked && c.canEdit && c.selectedId !== contextElement.id) setContext(null); }, [c.selectedId]);
  const openContext = (item: SlideElement, anchor: HTMLElement, source?: EventTarget | null) => {
    if (!['text', 'status', 'table'].includes(item.type)) { setContext(null); return; }
    const cellAnchor = item.type === 'table' && source instanceof HTMLElement ? source.closest<HTMLElement>('[data-slide-cell-row]') : null;
    const cell = cellAnchor ? { row: Number(cellAnchor.dataset.slideCellRow), column: Number(cellAnchor.dataset.slideCellColumn) } : item.type === 'table' ? { row: 0, column: 0 } : undefined;
    setContext({ id: item.id, anchor: cellAnchor || anchor, cell });
  };
  const begin = (event: PointerEvent<HTMLElement>, item: SlideElement, corner?: ResizeCorner) => {
    if (!c.canEdit || item.locked || event.button !== 0 || c.inline) return;
    suppressClick.current = false;
    pointerTarget.current = event.target instanceof HTMLElement ? event.target : null;
    setContext(null);
    event.preventDefault(); event.stopPropagation(); c.select(item.id);
    event.currentTarget.focus({ preventScroll: true });
    const rect = canvas.current?.getBoundingClientRect(); if (!rect?.width || !rect.height) return;
    if (gesture.current) cancelGesture();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, item, rect, corner, original: c.historyRef.current.present, target: event.currentTarget, next: item };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const active = gesture.current; if (!active || event.pointerId !== active.pointer) return;
    active.next = slidePointerGeometry(active.item, event.clientX - active.x, event.clientY - active.y, active.rect, active.corner);
    c.setPreview(active.next);
  };
  const end = (event: PointerEvent<HTMLElement>, cancelled = false) => {
    const active = gesture.current; if (!active || event.pointerId !== active.pointer) return;
    suppressClick.current = cancelled || !!active.corner || Math.hypot(event.clientX - active.x, event.clientY - active.y) > 3;
    if (!cancelled) active.next = slidePointerGeometry(active.item, event.clientX - active.x, event.clientY - active.y, active.rect, active.corner);
    gesture.current = null; c.setPreview(null);
    if (active.target.hasPointerCapture(active.pointer)) active.target.releasePointerCapture(active.pointer);
    if (!cancelled && active.original === c.historyRef.current.present) c.commit(changeSlideElement(active.original, active.item.id, active.next));
  };
  const corners: ResizeCorner[] = ['nw', 'ne', 'sw', 'se'];
  // Locked provenance always remains above editable objects in both editor and preview.
  const objects = [...c.history.present.elements.filter(item => !item.locked), ...c.history.present.elements.filter(item => item.locked)];
  return <><div className="slide-editor-viewport" ref={viewport} aria-label={t("Área do slide")} onKeyDown={event => {
    if (event.key === 'Escape' && gesture.current) { event.preventDefault(); event.stopPropagation(); cancelGesture(); return; }
    c.keyboard(event);
  }}>
    <div className="slide-editor-scale-box" style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
      <div ref={canvas} className={`slide-editor-canvas${c.canEdit ? ' is-editable' : ''}`} role="group" aria-label={t("Slide {0}", [c.history.present.id])} tabIndex={c.canEdit ? 0 : undefined}
        style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})`, background: c.history.present.background }}
        onPointerDown={event => { if (event.target === event.currentTarget) { setContext(null); c.select(null); event.currentTarget.focus(); } }}>
        {objects.map(original => {
          const item = c.preview?.id === original.id ? c.preview : original;
          const selected = c.canEdit && c.selectedId === item.id && !item.locked;
          const editable = c.canEdit && !item.locked;
          const contextual = ['text', 'status', 'table'].includes(item.type);
          return <div key={item.id} data-slide-object={item.id} data-locked={item.locked || undefined}
            className={`slide-editor-object${selected ? ' is-selected' : ''}${editable ? ' is-selectable' : ''}${contextual ? ' is-contextual' : ''}`}
            style={{ left: item.x, top: item.y, width: item.w, height: item.h, transform: `rotate(${item.rotation ?? 0}deg)` }}
            role={editable ? 'button' : undefined} aria-label={editable ? `${t(labels[item.type])}: ${(item.text || item.label || item.id).slice(0, 90)}` : undefined}
            aria-pressed={editable ? selected : undefined} tabIndex={editable ? 0 : undefined}
            onFocus={() => { if (editable) c.select(item.id); }}
            onClick={event => {
              if ((event.target as HTMLElement).closest('.slide-editor-handle') || suppressClick.current) { suppressClick.current = false; pointerTarget.current = null; return; }
              if (c.inline) return;
              event.stopPropagation(); if (editable) c.select(item.id); else if (contextual) c.select(null);
              openContext(item, event.currentTarget, pointerTarget.current || event.target); pointerTarget.current = null;
            }}
            onDoubleClick={event => { if (editable && item.type === 'text') { event.stopPropagation(); setContext(null); c.setInline({ id: item.id, text: item.text || '' }); } }}
            onKeyDown={event => { if ((event.key === ' ' || event.key === 'Enter') && !isTextInput(event.target) && editable) {
              event.preventDefault(); event.stopPropagation(); c.select(item.id); openContext(item, event.currentTarget);
            } }}
            onPointerDown={event => begin(event, item)} onPointerMove={move} onPointerUp={event => end(event)} onPointerCancel={event => end(event, true)}
            onLostPointerCapture={event => { if (gesture.current?.pointer === event.pointerId) cancelGesture(); }}>
            <SlideObject element={item} plan={plan} locale={c.latest.current.locale}/>
            {c.inline?.id === item.id && editable && <textarea className="slide-editor-inline" aria-label={t("Editar texto do slide")} autoFocus maxLength={15000}
              style={{ fontFamily: item.font || 'Arial', fontSize: item.size ?? 14, color: item.color || '#172554', fontWeight: item.bold ? 700 : 400,
                fontStyle: item.italic ? 'italic' : 'normal', textDecoration: item.underline ? 'underline' : 'none', textAlign: item.align === 'ctr' ? 'center' : item.align === 'r' ? 'right' : 'left' }}
              value={c.inline.text} onChange={event => { const draft = { id: item.id, text: event.target.value }; c.inlineRef.current = draft; c.setInline(draft); }}
              onPointerDown={event => event.stopPropagation()} onBlur={() => c.finishText(true)} onKeyDown={event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); c.finishText(false); }
                else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); c.finishText(true); }
              }}/ >}
            {selected && !c.inline && corners.map(corner => <button key={corner} type="button" className={`slide-editor-handle handle-${corner}`}
              aria-label={t("Redimensionar {0} {1}", [t(labels[item.type]).toLowerCase(), corner])} onPointerDown={event => begin(event, item, corner)}/ >)}
          </div>;
        })}
      </div>
    </div>
  </div>{context && contextElement && <SlideContextPopover key={`${context.id}:${context.cell?.row ?? ''}:${context.cell?.column ?? ''}`} element={contextElement} anchor={context.anchor}
    cell={context.cell} editable={c.canEdit && !contextElement.locked}
    onPatch={patch => c.commit(changeSlideElement(c.historyRef.current.present, context.id, patch))}
    onTextCommit={text => c.commit(context.cell ? changeSlideCell(c.historyRef.current.present, context.id, context.cell.row, context.cell.column, text)
      : changeSlideElement(c.historyRef.current.present, context.id, { text }))}
    onClose={restoreFocus => { setContext(null); if (restoreFocus && context.anchor.isConnected) context.anchor.focus({ preventScroll: true }); }}/>}</>;
}

/** Standalone renderer: optional editing, the same scene and native objects as SlideEditor. */
export function SlideCanvas(props: SlideCanvasProps) {
  return <StandaloneCanvas key={contextKey(props)} {...props}/>;
}
function StandaloneCanvas(props: SlideCanvasProps) {
  const controller = useSlideController(props);
  return <div className="slide-editor slide-editor-preview"><CanvasSurface plan={props.plan} controller={controller}/></div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="slide-editor-field"><span>{label}</span>{children}</label>;
}
/** Draft inputs commit once on blur/Enter and keep native undo while focused. */
function DraftInput({ value, label, onCommit, type = 'text', min, max, maxLength = 15000, multiline = false, validate }: {
  value: string | number; label: string; onCommit: (value: string) => void; type?: 'text' | 'number'; min?: number; max?: number; maxLength?: number; multiline?: boolean; validate?: (value: string) => string | undefined;
}) {
  const [draft, setDraft] = useState(String(value)), draftRef = useRef(String(value)), dirty = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => { draftRef.current = String(value); setDraft(String(value)); dirty.current = false; }, [value]);
  const finish = (save: boolean) => {
    const invalid = save ? validate?.(draftRef.current) : undefined;
    if (invalid) { setError(invalid); return; }
    setError('');
    if (save && dirty.current && draftRef.current !== String(value) && (type !== 'number' || draftRef.current.trim() !== '' && Number.isFinite(Number(draftRef.current)))) onCommit(draftRef.current);
    dirty.current = false; draftRef.current = String(value); setDraft(String(value));
  };
  const common = { 'aria-label': label, 'aria-invalid': !!error, value: draft, onChange: (event: { target: { value: string } }) => { dirty.current = true; draftRef.current = event.target.value; setDraft(event.target.value); },
    onBlur: () => finish(true), onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
      if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) { event.preventDefault(); finish(true); }
    } };
  return <>{multiline ? <textarea {...common} maxLength={maxLength} rows={3}/> : <input {...common} type={type} min={min} max={max} step={type === 'number' ? .1 : undefined} maxLength={maxLength}/>} {error && <span role="alert">{t(error)}</span>}</>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  const [draft, setDraft] = useState(value), dirty = useRef(false);
  useEffect(() => { setDraft(value); dirty.current = false; }, [value]);
  const commit = () => { if (dirty.current) { dirty.current = false; onChange(draft); } };
  return <Field label={label}><input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : '#FFFFFF'}
    onChange={event => { dirty.current = true; setDraft(event.target.value); }} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') commit(); }}/></Field>;
}

function Properties({ controller: c }: { controller: Controller }) {
  const item = c.selected;
  return <aside className="slide-editor-properties" aria-label={t("Propriedades do slide")} onKeyDown={c.keyboard}>
    <header><span>{t("INSPECTOR")}</span><h3>{item ? t(labels[item.type]) : t("Slide")}</h3></header>
    <fieldset disabled={!c.canEdit}>
      <ColorField label={t("Cor de fundo do slide")} value={c.history.present.background} onChange={background => c.commit({ ...c.historyRef.current.present, background })}/>
    </fieldset>
    {!item ? <p className="slide-editor-empty">{t("Selecione um objeto no slide ou na lista de camadas para ajustar suas propriedades.")}</p> : <fieldset key={item.id} disabled={!c.canEdit}>
      <legend>{t("Posição e tamanho")}</legend>
      <div className="slide-editor-grid">{(['x', 'y', 'w', 'h', 'rotation'] as const).map(property => {
        if (property === 'rotation' && !['text', 'image', 'shape'].includes(item.type)) return null;
        const label = { x: 'Posição X', y: 'Posição Y', w: 'Largura', h: 'Altura', rotation: 'Rotação' }[property];
        return <Field key={property} label={t(label)}><DraftInput type="number" label={t(label)} value={item[property] ?? 0} min={property === 'rotation' ? -360 : property === 'w' || property === 'h' ? 1 : 0}
          max={property === 'rotation' ? 360 : property === 'y' || property === 'h' ? HEIGHT : WIDTH} onCommit={value => c.change({ [property]: Number(value) })}/></Field>;
      })}</div>
      <div className="slide-editor-button-grid" aria-label={t("Alinhar objeto ao slide")}>{([['left', 'À esquerda'], ['center', 'Centro horizontal'], ['right', 'À direita'], ['top', 'Ao topo'], ['middle', 'Centro vertical'], ['bottom', 'À base']] as const).map(([alignment, label]) =>
        <button key={alignment} type="button" onClick={() => c.commit(alignSlideElement(c.historyRef.current.present, item.id, alignment))}>{t(label)}</button>)}</div>
      {(item.type === 'text' || item.type === 'table' || item.type === 'status') && <>
        <h4>{t("Tipografia")}</h4>
        {item.type === 'text' && <Field label={t("Conteúdo do texto")}><DraftInput multiline label={t("Conteúdo do texto")} value={item.text || ''} onCommit={text => c.change({ text })}/></Field>}
        <Field label={t('Fonte', [], 'font')}><DraftInput label={t('Fonte', [], 'font')} maxLength={40} value={item.font || 'Arial'} validate={font => /^[A-Za-z0-9 ._-]{1,40}$/.test(font.trim()) ? undefined : 'Use até 40 letras ASCII, números, espaços, ponto, hífen ou sublinhado.'} onCommit={font => c.change({ font: font.trim() })}/></Field>
        <Field label={t("Tamanho da fonte")}><DraftInput type="number" label={t("Tamanho da fonte")} min={6} max={160} value={item.size ?? 14} onCommit={size => c.change({ size: clamp(Number(size), 6, 160) })}/></Field>
        <ColorField label={t("Cor do texto")} value={item.color || '#172554'} onChange={color => c.change({ color })}/>
        <div className="slide-editor-formatting">{([['bold', 'Negrito', 'B'], ['italic', 'Itálico', 'I'], ['underline', 'Sublinhado', 'U']] as const).map(([property, label, glyph]) =>
          <button key={property} type="button" aria-label={t(label)} aria-pressed={!!item[property]} className={`format-${property}`} onClick={() => c.change({ [property]: !item[property] })}>{glyph}</button>)}
          <select aria-label={t("Alinhamento do texto")} value={item.align || 'l'} onChange={event => c.change({ align: event.target.value as SlideElement['align'] })}>
            <option value="l">{t("Esquerda")}</option><option value="ctr">{t("Centro")}</option><option value="r">{t("Direita")}</option>
          </select>
        </div>
      </>}
      {['text', 'shape', 'table'].includes(item.type) && <div className="slide-editor-grid">
        <ColorField label={t("Preenchimento")} value={item.fill || '#FFFFFF'} onChange={fill => c.change({ fill })}/>
        <ColorField label={t("Contorno")} value={item.stroke || '#243782'} onChange={stroke => c.change({ stroke })}/>
        <button type="button" onClick={() => c.change({ fill: undefined })}>{t("Sem preenchimento")}</button><button type="button" onClick={() => c.change({ stroke: undefined })}>{t("Sem contorno")}</button>
      </div>}
      {item.type === 'table' && <div className="slide-editor-cell-list"><h4>{t("Células da tabela")}</h4>{item.rows?.map((row, r) => <div key={r}>{row.map((text, col) =>
        <Field key={col} label={t("Linha {0}, coluna {1}", [r + 1, col + 1])}><DraftInput multiline maxLength={3000} label={t("Linha {0}, coluna {1}", [r + 1, col + 1])} value={text}
          onCommit={value => c.commit(changeSlideCell(c.historyRef.current.present, item.id, r, col, value))}/></Field>)}</div>)}</div>}
      {item.type === 'status' && <>
        <Field label={t("Situação")}><select aria-label={t("Situação")} value={item.level ?? -1} onChange={event => c.change({ level: Number(event.target.value) })}><option value={-1}>{t("Não avaliado")}</option>{statusLabels.map((label, level) => <option key={level} value={level}>{t(label)}</option>)}</select></Field>
        <Field label={t("Rótulo do semáforo")}><DraftInput label={t("Rótulo do semáforo")} maxLength={100} value={item.label || 'RISK'} onCommit={label => c.change({ label })}/></Field>
      </>}
      {item.type === 'timeline' && <p className="slide-editor-note">{t("O cronograma acompanha os dados do plano. Posição e tamanho ajustam sua apresentação.")}</p>}
      <h4>{t("Organizar")}</h4><div className="slide-editor-button-grid">
        <button type="button" onClick={() => c.commit(layerSlideElement(c.historyRef.current.present, item.id, 'front'))}>{t("Trazer à frente")}</button>
        <button type="button" onClick={() => c.commit(layerSlideElement(c.historyRef.current.present, item.id, 'back'))}>{t("Enviar ao fundo")}</button>
        <button type="button" disabled={c.history.present.elements.length >= MAX_OBJECTS} onClick={() => { const id = `user-${crypto.randomUUID()}`; const next = duplicateSlideElement(c.historyRef.current.present, item.id, id); c.commit(next); if (next.elements.some(element => element.id === id)) c.select(id); }}>{t("Duplicar objeto")}</button>
        <button type="button" className="slide-editor-danger" onClick={c.remove}>{t("Excluir objeto")}</button>
      </div>
    </fieldset>}
    <details className="slide-editor-layers" open><summary>{t("Camadas · ")}{c.history.present.elements.length}</summary><ul>{[...c.history.present.elements].reverse().map(element => <li key={element.id}>
      <button type="button" disabled={!c.canEdit || element.locked} aria-pressed={c.selectedId === element.id} aria-label={`${element.locked ? t('Protegido') : t('Selecionar')}: ${t(labels[element.type])} ${element.id}`}
        onClick={() => { c.select(element.id); c.finishText(true); }}>{element.locked ? '⌑ ' : ''}{t(labels[element.type])}<span>{(element.text || element.label || element.id).slice(0, 60)}</span></button>
    </li>)}</ul></details>
  </aside>;
}

export function SlideEditor(props: SlideEditorProps) { return <EditorSession key={contextKey(props)} {...props}/>; }

function EditorSession(props: SlideEditorProps) {
  const c = useSlideController(props);
  const [zoom, setZoom] = useState(100), [fit, setFit] = useState(true), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const uploadSerial = useRef(0);
  const insert = (element: SlideElement) => {
    const scene = c.historyRef.current.present;
    if (!c.canEdit || scene.elements.length >= MAX_OBJECTS) return;
    c.commit({ ...scene, elements: [...scene.elements.filter(item => !item.locked), element, ...scene.elements.filter(item => item.locked)] }); c.select(element.id);
  };
  const insertShape = (shape: SlideElement['shape']) => insert({ id: `user-${crypto.randomUUID()}`, type: 'shape', shape, x: 100, y: 100, w: 200, h: shape === 'line' ? 2 : 100, fill: shape === 'line' ? undefined : '#DDE6FA', stroke: '#243782' });
  const upload = async (file: File | undefined, replaceId?: string) => {
    if (!file || !c.canEdit) return;
    const serial = ++uploadSerial.current, generation = c.generation.current;
    const original: SlideUploadContext = { key: contextKey(c.latest.current), editing: c.latest.current.editing, generation, request: serial };
    const valid = () => c.alive.current && slideUploadIsCurrent(original, { key: contextKey(c.latest.current), editing: c.latest.current.editing, generation: c.generation.current, request: uploadSerial.current })
      && (!replaceId || c.historyRef.current.present.elements.some(item => item.id === replaceId && item.type === 'image' && !item.locked));
    setError(''); const validation = slideImageError(file); if (validation) { setError(validation); setLoading(false); return; }
    setLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer()); if (!valid()) return;
      const signatureError = slideImageError(file, bytes); if (signatureError) throw new Error(signatureError);
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Imagem inválida.')); reader.readAsDataURL(file); });
      if (!valid()) return;
      if (!validSlideImage(data)) throw new Error('Imagem local inválida: use PNG ou JPEG de até 400 KB.');
      const dimensions = await new Promise<{ w: number; h: number }>((resolve, reject) => { const image = new Image(); image.onload = () => {
        if (!image.naturalWidth || !image.naturalHeight) reject(new Error('A imagem não possui dimensões válidas.')); else resolve({ w: image.naturalWidth, h: image.naturalHeight });
      }; image.onerror = () => reject(new Error('Não foi possível decodificar a imagem.')); image.src = data; });
      if (!valid()) return;
      if (replaceId) { c.commit(replaceSlideImage(c.historyRef.current.present, replaceId, data, file.name)); return; }
      const scale = Math.min(400 / dimensions.w, 280 / dimensions.h, 1);
      const scene = c.historyRef.current.present;
      if (scene.elements.length >= MAX_OBJECTS) throw new Error('O slide atingiu o limite de 200 objetos.');
      insert({ id: `user-${crypto.randomUUID()}`, type: 'image', src: data, x: 100, y: 100, w: Math.max(1, dimensions.w * scale), h: Math.max(1, dimensions.h * scale), label: file.name.slice(0, 100) });
    } catch (cause) { if (valid()) setError(cause instanceof Error ? cause.message : 'Não foi possível inserir a imagem.'); }
    finally { if (c.alive.current && serial === uploadSerial.current) setLoading(false); }
  };
  const limit = c.history.present.elements.length >= MAX_OBJECTS;
  return <section className="slide-editor" aria-label={t("Editor visual de slides")} onKeyDown={c.keyboard}>
    <div className="slide-editor-toolbar" role="group" aria-label={t("Ferramentas do slide")}>
      <div className="slide-editor-tool-group"><button type="button" aria-label={t("Desfazer")} title={t("Desfazer (Ctrl+Z)")} disabled={!c.canEdit || !c.history.past.length} onClick={() => c.travel('undo')}>↶ <span>{t("Desfazer")}</span></button>
        <button type="button" aria-label={t("Refazer")} title={t("Refazer (Ctrl+Shift+Z)")} disabled={!c.canEdit || !c.history.future.length} onClick={() => c.travel('redo')}>↷ <span>{t("Refazer")}</span></button></div>
      <div className="slide-editor-tool-group"><button type="button" disabled={!c.canEdit || limit} onClick={() => insert({ id: `user-${crypto.randomUUID()}`, type: 'text', x: 100, y: 100, w: 320, h: 70, text: 'Novo texto', size: 24, font: 'Arial', color: '#243782' })}>{t("+ Texto")}</button>
        <label className={`slide-editor-upload${!c.canEdit || limit || loading ? ' is-disabled' : ''}`}>{t("+ Imagem")}<input type="file" aria-label={t("Inserir imagem local PNG ou JPEG")} accept="image/png,image/jpeg" disabled={!c.canEdit || limit || loading}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void upload(file); }}/></label>
        {c.selected?.type === 'image' && <label className={`slide-editor-upload${!c.canEdit || loading ? ' is-disabled' : ''}`}>{t("Substituir imagem")}<input type="file" aria-label={t("Substituir imagem selecionada")} accept="image/png,image/jpeg" disabled={!c.canEdit || loading}
          onChange={event => { const file = event.target.files?.[0], id = c.selected?.id; event.target.value = ''; if (id) void upload(file, id); }}/></label>}
        <select aria-label={t("Inserir forma")} disabled={!c.canEdit || limit} value="" onChange={event => { if (event.target.value) insertShape(event.target.value as SlideElement['shape']); }}>
          <option value="">{t("+ Forma")}</option><option value="rect">{t("Retângulo")}</option><option value="roundRect">{t("Retângulo arredondado")}</option><option value="ellipse">{t("Elipse")}</option><option value="line">{t("Linha")}</option>
        </select>
      </div>
      <div className="slide-editor-tool-group slide-editor-zoom"><Field label={t("Zoom")}><input type="range" aria-label={t("Zoom do slide")} min={50} max={150} step={10} value={zoom} onChange={event => { setZoom(Number(event.target.value)); setFit(false); }}/></Field><output>{fit ? t("Ajustado") : `${zoom}%`}</output>
        <button type="button" aria-pressed={fit} onClick={() => setFit(true)}>{t("Ajustar")}</button></div>
      <button type="button" disabled={!c.canEdit} onClick={() => { c.finishText(true); c.generation.current++; c.resetPending.current = true; props.onReset(); }}>{t("Restaurar slide")}</button>
    </div>
    {!c.canEdit && <p className="slide-editor-readonly">{t("Modo leitura. Reserve o plano em Editar para personalizar o slide.")}</p>}
    {error && <p className="slide-editor-error" role="alert">{t(error)}</p>}
    {loading && <p className="slide-editor-note" role="status">{t("Validando imagem local…")}</p>}
    <div className="slide-editor-workspace"><CanvasSurface plan={props.plan} controller={c} zoom={zoom} fit={fit}/><Properties controller={c}/></div>
    <footer className="slide-editor-footer"><span>{c.canEdit ? t("Clique no texto ou RISK para editar · arraste para mover · duplo clique para texto direto") : t("Prévia da apresentação")}</span><span>{t("960 × 540 · ")}{c.selected ? t(labels[c.selected.type]) : t("Nenhum objeto selecionado")}</span></footer>
  </section>;
}
