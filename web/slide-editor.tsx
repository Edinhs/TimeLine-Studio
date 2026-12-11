import { t } from './i18n';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Plan } from '../shared/types';
import type { SlideElement, SlideScene } from '../shared/slide-types';
import { isSlideElementVisible, slideAssetPath, saveSlideScene, resolveSlideScene } from '../shared/slide-scene';
import type { Locale } from '../shared/locale';
import { validSlideImage } from '../shared/slide-validation';
import { timelineSVG, reportTimelineDisplayList, reportTimelineSVG } from '../lib/export';
import { fitPresentationGraphic } from '../shared/presentation-layout';
import { SlideContextPopover } from './slide-context-popover';
import { slideConnection } from '../shared/slide-connection';
import { lineDashArray } from '../shared/studio-line';
import { slideBoxLayer, reportBoxStatusScale } from '../shared/opr';
import { legendSettings } from '../shared/presentation';
import { DEFAULT_SLIDE_TOOLS, SLIDE_TOOLS, SLIDE_TOOL_IDS, loadSlideToolbar, saveSlideToolbar, type SlideTool } from './slide-toolbar-prefs';
import { ToolbarLayout } from './studio/StudioToolbarLayout';
import { Modal } from './ui';
import { SIDEBAR_DEFAULT, SidebarResizeHandle } from './sidebar';
import { useToolbarReorder } from './toolbar-reorder';
import {
  AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart,
  BringToFront, ChartNoAxesGantt, ChevronDown, CircleDot, Copy, Eraser, Eye, EyeOff, GripVertical,
  Image as ImageIcon, Lock, PanelRightClose, PanelRightOpen, SendToBack, Square, Table2, Trash2, Type,
} from 'lucide-react';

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
  return { ...scene, elements: scene.elements.filter(item => item.id !== id && item.connection?.from !== id && item.connection?.to !== id) };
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

export function reorderSlideLayers(scene: SlideScene, frontToBack: readonly string[]): SlideScene {
  const editable = new Map(scene.elements.filter(element => !element.locked).map(element => [element.id, element]));
  if (frontToBack.length !== editable.size || new Set(frontToBack).size !== editable.size) return scene;
  const bottomToTop = [...frontToBack].reverse().map(id => editable.get(id));
  if (!bottomToTop.every(element => element !== undefined)) return scene;
  return { ...scene, elements: [...bottomToTop, ...scene.elements.filter(element => element.locked)] };
}

export function setSlideLayerVisibility(scene: SlideScene, id: string, visible: boolean): SlideScene {
  const element = scene.elements.find(item => item.id === id);
  if (!element || element.locked || isSlideElementVisible(element) === visible) return scene;
  return { ...scene, elements: scene.elements.map(item => item.id === id ? { ...item, hidden: visible ? undefined : true } : item) };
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
  let w = clamp(element.w + sx * localX, 1, WIDTH), h = clamp(element.h + sy * localY, 1, HEIGHT);
  if (element.type === 'timeline' && element.componentId) {
    const byWidth = w / element.w, byHeight = h / element.h;
    const candidate = Math.abs(byWidth - 1) >= Math.abs(byHeight - 1) ? byWidth : byHeight;
    const scale = clamp(candidate, Math.max(1 / element.w, 1 / element.h), Math.min(WIDTH / element.w, HEIGHT / element.h));
    w = element.w * scale;
    h = element.h * scale;
  }
  const shiftX = sx * (w - element.w) / 2, shiftY = sy * (h - element.h) / 2;
  return slideGeometry(element, { w, h,
    x: element.x + element.w / 2 + shiftX * cos - shiftY * sin - w / 2,
    y: element.y + element.h / 2 + shiftX * sin + shiftY * cos - h / 2 });
}

function slideInformationBox(scene: SlideScene, item: SlideElement) {
  const part = slideBoxLayer(item.id);
  if (!scene.id.startsWith('component:') || !part) return undefined;
  const members = scene.elements.filter(layer => !layer.locked && slideBoxLayer(layer.id)?.id === part.id);
  if (members.length < 2) return undefined;
  const visible = members.filter(isSlideElementVisible);
  const frame = visible.find(layer => slideBoxLayer(layer.id)?.part === 'box')
    ?? visible.find(layer => slideBoxLayer(layer.id)?.part === 'rail')
    ?? visible[0];
  return frame && { members, frame };
}

function slideBoxBounds(members: readonly SlideElement[]) {
  const x = Math.min(...members.map(item => item.x)), y = Math.min(...members.map(item => item.y));
  return {
    x, y,
    w: Math.max(...members.map(item => item.x + item.w)) - x,
    h: Math.max(...members.map(item => item.y + item.h)) - y,
  };
}

export function duplicateSlideBox(scene: SlideScene, frameId: string, key: string) {
  const frame = scene.elements.find(item => item.id === frameId);
  const box = frame && slideInformationBox(scene, frame);
  if (!box || box.frame.id !== frameId || !key || scene.elements.length + box.members.length > MAX_OBJECTS) return undefined;
  const prefix = 'user-group-' + key;
  const bounds = slideBoxBounds(box.members);
  const offset = (start: number, length: number, limit: number) => {
    const space = Math.max(0, limit - start - length);
    return space >= 16 || space >= start ? Math.min(16, space) : -Math.min(16, start);
  };
  const dx = offset(bounds.x, bounds.w, WIDTH), dy = offset(bounds.y, bounds.h, HEIGHT);
  const copies = box.members.map(item => ({
    ...structuredClone(item), id: prefix + '-' + slideBoxLayer(item.id)!.part,
    x: item.x + dx, y: item.y + dy,
  }));
  const ids = new Set(scene.elements.map(item => item.id));
  if (copies.some(item => ids.has(item.id))) return undefined;
  return {
    scene: { ...scene, elements: [...scene.elements.filter(item => !item.locked), ...copies, ...scene.elements.filter(item => item.locked)] },
    frameId: prefix + '-' + slideBoxLayer(frameId)!.part,
  };
}

export function slideBoxPointerGeometry(
  members: SlideElement[], dx: number, dy: number,
  rect: { width: number; height: number }, corner?: ResizeCorner,
): SlideElement[] {
  if (!members.length || ![dx, dy, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) return members;
  const bounds = slideBoxBounds(members);
  const x = dx * WIDTH / rect.width, y = dy * HEIGHT / rect.height;
  if (!corner) {
    const shiftX = clamp(x, -bounds.x, WIDTH - bounds.x - bounds.w);
    const shiftY = clamp(y, -bounds.y, HEIGHT - bounds.y - bounds.h);
    return members.map(item => ({ ...item, x: item.x + shiftX, y: item.y + shiftY }));
  }

  // Use a uniform scale around the opposite corner so the contents retain their relative positions and proportions.
  const east = corner.endsWith('e'), south = corner.startsWith('s');
  const anchorX = east ? bounds.x : bounds.x + bounds.w;
  const anchorY = south ? bounds.y : bounds.y + bounds.h;
  const growth = ((east ? x : -x) * bounds.w + (south ? y : -y) * bounds.h) / (bounds.w ** 2 + bounds.h ** 2);
  const min = Math.max(...members.map(item => Math.max(1 / item.w, 1 / item.h)));
  const max = Math.min((east ? WIDTH - anchorX : anchorX) / bounds.w, (south ? HEIGHT - anchorY : anchorY) / bounds.h);
  const scale = clamp(1 + growth, min, max);
  return members.map(item => slideGeometry(item, {
    x: anchorX + (item.x - anchorX) * scale, y: anchorY + (item.y - anchorY) * scale,
    w: item.w * scale, h: item.h * scale,
    ...(scale !== 1 && item.type === 'text' ? { size: clamp((item.size ?? 14) * scale, 6, 160) } : {}),
  }));
}

function applySlideGeometry(scene: SlideScene, updated: SlideElement[]): SlideScene {
  const byId = new Map(updated.map(item => [item.id, item]));
  return { ...scene, elements: scene.elements.map(item => byId.get(item.id) ?? item) };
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
type SlideBox = { id: string; title: string };

export interface SlideEditorProps extends SlideCanvasProps {
  onChange: (scene: SlideScene) => void;
  onReset: () => void;
  tools?: ReactNode;
  toolbarEnd?: ReactNode;
  boxes?: readonly SlideBox[];
  onRemoveBox?: (id: string) => void;
}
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
  const [selectedIds, selectMany] = useState<string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const select = (id: string | null) => selectMany(id ? [id] : []);
  const [preview, setPreview] = useState<SlideElement[] | null>(null);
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
      selectMany(ids => ids.filter(id => props.scene.elements.some(item => item.id === id && !item.locked && !item.hidden)));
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
    selectMany(ids => ids.filter(id => next.present.elements.some(item => item.id === id && !item.locked && !item.hidden)));
    latest.current.onChange?.(next.present);
  };
  const finishText = (save: boolean) => {
    const draft = inlineRef.current; inlineRef.current = null; setInline(null);
    if (save && draft) commit(changeSlideElement(historyRef.current.present, draft.id, { text: draft.text.slice(0, 15000) }));
  };
  const change = (patch: Partial<SlideElement>) => selectedId && commit(changeSlideElement(historyRef.current.present, selectedId, patch));
  const remove = () => {
    if (!selectedIds.length) return;
    commit(selectedIds.reduce(deleteSlideElement, historyRef.current.present));
    select(null);
  };
  const keyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (!canEdit || isTextInput(event.target) || event.nativeEvent.isComposing) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'z') { event.preventDefault(); event.stopPropagation(); travel(event.shiftKey ? 'redo' : 'undo'); return; }
    if (event.key === 'Escape') { setPreview(null); finishText(false); select(null); event.stopPropagation(); return; }
    if (!selectedIds.length) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); remove(); return; }
    if (selectedIds.length > 1 && !modifier && !event.altKey) {
      const movement = slideKeyMovement(event.key, event.shiftKey);
      if (movement) {
        event.preventDefault(); event.stopPropagation();
        const scene = historyRef.current.present;
        commit(scene.elements.reduce((next, element) => selectedIds.includes(element.id) && !element.connection
          ? changeSlideElement(next, element.id, { x: element.x + movement.dx, y: element.y + movement.dy }) : next, scene));
      }
      return;
    }
    const item = historyRef.current.present.elements.find(element => element.id === selectedId);
    if (!item || item.locked || modifier || event.altKey) return;
    if (event.key === 'Enter' && item.type === 'text') { event.preventDefault(); event.stopPropagation(); setInline({ id: item.id, text: item.text ?? '' }); return; }
    const movement = slideKeyMovement(event.key, event.shiftKey);
    if (movement) {
      event.preventDefault(); event.stopPropagation();
      const scene = historyRef.current.present;
      const box = slideInformationBox(scene, item);
      if (box?.frame.id === item.id) {
        commit(applySlideGeometry(scene, slideBoxPointerGeometry(box.members, movement.dx, movement.dy, { width: WIDTH, height: HEIGHT })));
      } else change({ x: item.x + movement.dx, y: item.y + movement.dy });
    }
  };
  const selected = history.present.elements.find(item => item.id === selectedId && !item.locked && !item.hidden);
  const selectedBox = selected && slideInformationBox(history.present, selected);
  const isBoxSelected = !!selectedBox && selectedBox.frame.id === selectedId;
  const canDuplicate = canEdit && !!selected && history.present.elements.length + (isBoxSelected ? selectedBox.members.length : 1) <= MAX_OBJECTS;
  const duplicate = () => {
    if (!canDuplicate || !selected) return;
    finishText(true);
    const scene = historyRef.current.present, key = crypto.randomUUID();
    if (isBoxSelected) {
      const copy = duplicateSlideBox(scene, selected.id, key);
      if (copy) { commit(copy.scene); select(copy.frameId); }
      return;
    }
    const id = (selected.id.startsWith('user-box-') ? 'user-box-' : 'user-') + key;
    const copy = duplicateSlideElement(scene, selected.id, id);
    if (copy !== scene) { commit(copy); select(id); }
  };
  return { history, historyRef, selectedId, selectedIds, selected, select, selectMany, preview, setPreview, inline, inlineRef, setInline, finishText, canEdit, canDuplicate, isBoxSelected, duplicate, commit, change, remove, travel, keyboard, latest, alive, generation, resetPending };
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
  if (element.type === 'status') {
    const scale = slideBoxLayer(element.id)?.part === 'status' ? reportBoxStatusScale(element) : 1;
    return <div className="slide-object-status" aria-label={t("Situação: {0}", [t(statusLabels[element.level ?? -1] || 'Não avaliado')])}
      style={{ ...textStyle, '--slide-status-scale': scale } as CSSProperties}>
      <b>{element.label || t("RISK")}</b><span>{['#00B050', '#FFFF00', '#FF0000'].map((color, index) =>
        <i key={color} style={{ background: element.level === index ? color : '#FFFFFF' }}/>)}</span>
    </div>;
  }
  return <svg className="slide-object-shape" viewBox={`0 0 ${element.w} ${element.h}`} preserveAspectRatio="none" aria-label={t(element.shape ? shapeLabels[element.shape] : 'Forma')}>
    {element.shape === 'line' ? <g fill={element.stroke || element.fill || '#243782'}>
      <line x1="0" y1={element.lineStyle || element.arrow ? element.h / 2 : 0} x2={element.w} y2={element.lineStyle || element.arrow ? element.h / 2 : element.h} stroke={element.stroke || element.fill || '#243782'} strokeWidth="2" strokeDasharray={lineDashArray(element.lineStyle, 2)} strokeLinecap={element.lineStyle === 'dotted' ? 'round' : undefined}/>
      {element.arrow && <path d={`M ${element.w} ${element.h / 2} l -8 -4 v 8 Z`}/>}
    </g>
      : element.shape === 'ellipse' ? <ellipse cx={element.w / 2} cy={element.h / 2} rx={Math.max(0, element.w / 2 - 1)} ry={Math.max(0, element.h / 2 - 1)} fill={element.fill || 'none'} stroke={element.stroke || 'none'}/>
        : <rect x=".5" y=".5" width={Math.max(0, element.w - 1)} height={Math.max(0, element.h - 1)} rx={element.shape === 'roundRect' ? 10 : 0} fill={element.fill || 'none'} stroke={element.stroke || 'none'}/>}
  </svg>;
}

type CanvasMode = 'select' | 'pan' | 'marquee' | 'connect';
type SelectionRect = { x: number; y: number; w: number; h: number };

function CanvasSurface({ plan, controller: c, zoom = 100, fit = true, mode = 'select', onConnect }: {
  plan: Plan; controller: Controller; zoom?: number; fit?: boolean; mode?: CanvasMode; onConnect?: (from: string, to: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null), canvas = useRef<HTMLDivElement>(null);
  const [context, setContext] = useState<{ id: string; anchor: HTMLElement; cell?: { row: number; column: number } } | null>(null);
  const suppressClick = useRef(false), pointerTarget = useRef<HTMLElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(WIDTH);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const areaGesture = useRef<{ pointer: number; x: number; y: number; left: number; top: number } | null>(null);
  const connectFrom = useRef<string | null>(null);
  useEffect(() => { areaGesture.current = null; setSelectionRect(null); connectFrom.current = null; }, [mode, c.history.present]);
  const gesture = useRef<{
    pointer: number; x: number; y: number; item: SlideElement; rect: { width: number; height: number };
    corner?: ResizeCorner; original: SlideScene; target: HTMLElement; box?: ReturnType<typeof slideInformationBox>;
  } | null>(null);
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
  const contextElement = c.history.present.elements.find(item => item.id === context?.id && isSlideElementVisible(item));
  useEffect(() => { if (context && !contextElement) setContext(null); }, [contextElement]);
  useEffect(() => { if (contextElement && !contextElement.locked && c.canEdit && c.selectedId !== contextElement.id) setContext(null); }, [c.selectedId]);
  const openContext = (item: SlideElement, anchor: HTMLElement, source?: EventTarget | null) => {
    if (!['text', 'status', 'table'].includes(item.type)) { setContext(null); return; }
    const cellAnchor = item.type === 'table' && source instanceof HTMLElement ? source.closest<HTMLElement>('[data-slide-cell-row]') : null;
    const cell = cellAnchor ? { row: Number(cellAnchor.dataset.slideCellRow), column: Number(cellAnchor.dataset.slideCellColumn) } : item.type === 'table' ? { row: 0, column: 0 } : undefined;
    setContext({ id: item.id, anchor: cellAnchor || anchor, cell });
  };
  const selectObject = (item: SlideElement) => {
    const part = slideBoxLayer(item.id)?.part;
    const frame = (part === 'box' || part === 'rail') ? slideInformationBox(c.historyRef.current.present, item)?.frame : undefined;
    c.select(frame?.id ?? item.id);
  };
  const begin = (event: PointerEvent<HTMLElement>, item: SlideElement, corner?: ResizeCorner) => {
    if (!c.canEdit || item.locked || item.connection || event.button !== 0 || c.inline) return;
    suppressClick.current = false;
    pointerTarget.current = event.target instanceof HTMLElement ? event.target : null;
    setContext(null);
    event.preventDefault(); event.stopPropagation(); selectObject(item);
    event.currentTarget.focus({ preventScroll: true });
    const rect = canvas.current?.getBoundingClientRect(); if (!rect?.width || !rect.height) return;
    if (gesture.current) cancelGesture();
    event.currentTarget.setPointerCapture(event.pointerId);
    const original = c.historyRef.current.present;
    const box = slideInformationBox(original, item);
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, item, rect, corner, original,
      target: event.currentTarget, box: !corner || box?.frame.id === item.id ? box : undefined,
    };
  };
  const gestureGeometry = (active: NonNullable<typeof gesture.current>, event: PointerEvent<HTMLElement>) => {
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    if (!active.corner && Math.hypot(dx, dy) <= 3) return [];
    return active.box
      ? slideBoxPointerGeometry(active.box.members, dx, dy, active.rect, active.corner)
      : [slidePointerGeometry(active.item, dx, dy, active.rect, active.corner)];
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const active = gesture.current; if (!active || event.pointerId !== active.pointer) return;
    const next = gestureGeometry(active, event);
    if (active.box && next.length && c.selectedId !== active.box.frame.id) c.select(active.box.frame.id);
    c.setPreview(next);
  };
  const end = (event: PointerEvent<HTMLElement>, cancelled = false) => {
    const active = gesture.current; if (!active || event.pointerId !== active.pointer) return;
    suppressClick.current = cancelled || !!active.corner || Math.hypot(event.clientX - active.x, event.clientY - active.y) > 3;
    const next = cancelled ? [] : gestureGeometry(active, event);
    gesture.current = null; c.setPreview(null);
    if (active.target.hasPointerCapture(active.pointer)) active.target.releasePointerCapture(active.pointer);
    if (next.length && active.original === c.historyRef.current.present) {
      if (active.box) c.select(active.box.frame.id);
      c.commit(applySlideGeometry(active.original, next));
    }
  };
  const corners: ResizeCorner[] = ['nw', 'ne', 'sw', 'se'];
  // Locked provenance always remains above editable objects in both editor and preview.
  const visible = c.history.present.elements.filter(isSlideElementVisible);
  const objects = [...visible.filter(item => !item.locked), ...visible.filter(item => item.locked)];
  const previewById = new Map(c.preview?.map(item => [item.id, item]));
  const reportId = c.history.present.id.startsWith('component:') ? c.history.present.id.slice(10) : undefined;
  const locale = c.latest.current.locale;
  const reportGraphic = useMemo(() => reportId ? reportTimelineDisplayList(plan, reportId, locale) : undefined, [plan, reportId, locale]);
  const displayed = new Map(objects.map(original => {
    const item = previewById.get(original.id) ?? original;
    return [item.id, reportGraphic && item.type === 'timeline' && item.componentId === reportId
      ? { ...item, ...fitPresentationGraphic(item, reportGraphic) } : item];
  }));
  const selectedBox = c.selected && slideInformationBox(c.history.present, c.selected);
  const boxBounds = selectedBox && selectedBox.frame.id === c.selectedId
    ? slideBoxBounds(selectedBox.members.map(item => previewById.get(item.id) ?? item)) : null;
  const bounds = (event: PointerEvent<HTMLElement>, start: { x: number; y: number }): SelectionRect => {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: (Math.min(event.clientX, start.x) - rect.left) / scale, y: (Math.min(event.clientY, start.y) - rect.top) / scale,
      w: Math.abs(event.clientX - start.x) / scale, h: Math.abs(event.clientY - start.y) / scale };
  };
  const beginArea = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || mode === 'select' || !viewport.current || !canvas.current) return;
    if (mode !== 'pan' && (!c.canEdit || !canvas.current.contains(event.target as Node))) return;
    event.preventDefault(); event.stopPropagation(); c.finishText(true); setContext(null);
    if (mode === 'connect') {
      const id = (event.target as HTMLElement).closest<HTMLElement>('[data-slide-object]')?.dataset.slideObject;
      const target = id && displayed.get(id);
      if (!target || target.locked || target.connection) return;
      if (connectFrom.current && connectFrom.current !== target.id) {
        onConnect?.(connectFrom.current, target.id);
        connectFrom.current = null;
      } else {
        connectFrom.current = target.id;
        c.select(target.id);
      }
      return;
    }
    const { scrollLeft: left, scrollTop: top } = viewport.current;
    areaGesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, left, top };
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveArea = (event: PointerEvent<HTMLDivElement>) => {
    const start = areaGesture.current;
    if (!start || event.pointerId !== start.pointer) return;
    if (mode === 'pan') event.currentTarget.scrollTo(start.left + start.x - event.clientX, start.top + start.y - event.clientY);
    if (mode === 'marquee') setSelectionRect(bounds(event, start));
  };
  const endArea = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const start = areaGesture.current;
    if (!start || event.pointerId !== start.pointer) return;
    areaGesture.current = null;
    setSelectionRect(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (mode !== 'marquee' || cancelled) return;
    const area = bounds(event, start);
    c.selectMany([...displayed.values()].filter(item => !item.locked && !item.connection && area.w > 2 && area.h > 2 &&
      item.x < area.x + area.w && item.x + item.w > area.x && item.y < area.y + area.h && item.y + item.h > area.y).map(item => item.id));
  };
  return <><div className={`slide-editor-viewport mode-${mode}`} ref={viewport} tabIndex={-1} aria-label={t("Área do slide")}
    onPointerDownCapture={beginArea} onPointerMove={moveArea} onPointerUp={endArea} onPointerCancel={event => endArea(event, true)}
    onClickCapture={event => { if (mode !== 'select') event.stopPropagation(); }} onKeyDown={event => {
    if (event.key === 'Escape') { connectFrom.current = null; areaGesture.current = null; setSelectionRect(null); }
    if (event.key === 'Escape' && gesture.current) { event.preventDefault(); event.stopPropagation(); cancelGesture(); return; }
    c.keyboard(event);
  }}>
    <div className="slide-editor-scale-box" style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
      <div ref={canvas} className={`slide-editor-canvas${c.canEdit ? ' is-editable' : ''}`} role="group" aria-label={t("Slide {0}", [c.history.present.id])} tabIndex={c.canEdit ? 0 : undefined}
        style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})`, background: c.history.present.background }}
        onPointerDown={event => { if (event.target === event.currentTarget) { setContext(null); c.select(null); event.currentTarget.focus(); } }}>
        {objects.map(original => {
          const item = slideConnection(displayed.get(original.id)!, displayed);
          if (!item) return null;
          const selected = c.canEdit && c.selectedIds.includes(item.id) && !item.locked;
          const editable = c.canEdit && !item.locked;
          const contextual = ['text', 'status', 'table'].includes(item.type);
          return <div key={item.id} data-slide-object={item.id} data-locked={item.locked || undefined}
            className={`slide-editor-object${selected && !boxBounds ? ' is-selected' : ''}${editable ? ' is-selectable' : ''}${contextual ? ' is-contextual' : ''}`}
            style={{ left: item.x, top: item.y, width: item.w, height: item.h, transform: `rotate(${item.rotation ?? 0}deg)` }}
            role={editable ? 'button' : undefined} aria-label={editable ? `${t(labels[item.type])}: ${(item.text || item.label || item.id).slice(0, 90)}` : undefined}
            aria-pressed={editable ? selected : undefined} tabIndex={editable ? 0 : undefined}
            onFocus={() => { if (editable) selectObject(item); }}
            onClick={event => {
              if ((event.target as HTMLElement).closest('.slide-editor-handle') || suppressClick.current) { suppressClick.current = false; pointerTarget.current = null; return; }
              if (c.inline) return;
              event.stopPropagation(); if (editable) selectObject(item); else if (contextual) c.select(null);
              openContext(item, event.currentTarget, pointerTarget.current || event.target); pointerTarget.current = null;
            }}
            onDoubleClick={event => { if (editable && item.type === 'text') { event.stopPropagation(); setContext(null); c.setInline({ id: item.id, text: item.text || '' }); } }}
            onKeyDown={event => { if ((event.key === ' ' || event.key === 'Enter') && !isTextInput(event.target) && editable) {
              event.preventDefault(); event.stopPropagation(); selectObject(item); openContext(item, event.currentTarget);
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
            {selected && c.selectedId === item.id && !boxBounds && !item.connection && !c.inline && corners.map(corner => <button key={corner} type="button" className={`slide-editor-handle handle-${corner}`}
              aria-label={t("Redimensionar {0} {1}", [t(labels[item.type]).toLowerCase(), corner])} onPointerDown={event => begin(event, item, corner)}/ >)}
          </div>;
        })}
        {boxBounds && selectedBox && c.canEdit && !c.inline && mode === 'select' && (
          <div className="slide-editor-box-selection" data-slide-box-selection={slideBoxLayer(selectedBox.frame.id)?.id}
            style={{ left: boxBounds.x, top: boxBounds.y, width: boxBounds.w, height: boxBounds.h }}>
            <button type="button" className="slide-box-duplicate" data-inside={boxBounds.y < 35 || undefined}
              aria-label={t('Duplicar caixa')} title={t('Duplicar caixa')} disabled={!c.canDuplicate}
              onClick={event => { event.stopPropagation(); c.duplicate(); }}><Copy size={15}/></button>
            {corners.map(corner => <button key={corner} type="button" className={`slide-editor-handle handle-${corner}`}
              aria-label={t('Redimensionar caixa {0}', [corner])} onPointerDown={event => begin(event, selectedBox.frame, corner)}
              onPointerMove={move} onPointerUp={end} onPointerCancel={event => end(event, true)}
              onLostPointerCapture={event => { if (gesture.current?.pointer === event.pointerId) cancelGesture(); }}/>)}
          </div>
        )}
        {selectionRect && <div className="slide-editor-selection-area" style={{ left: selectionRect.x, top: selectionRect.y, width: selectionRect.w, height: selectionRect.h }}/>}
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
  return <>{multiline ? <textarea {...common} maxLength={maxLength} rows={3}/> : <input {...common} type={type} min={min} max={max} step={type === 'number' ? .01 : undefined} maxLength={maxLength}/>} {error && <span role="alert">{t(error)}</span>}</>;
}

function ColorField({ label, value, onChange, showHex = false }: { label: string; value: string; onChange: (color: string) => void; showHex?: boolean }) {
  const [draft, setDraft] = useState(value), dirty = useRef(false);
  useEffect(() => { setDraft(value); dirty.current = false; }, [value]);
  const commit = () => { if (dirty.current) { dirty.current = false; onChange(draft); } };
  const input = <input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : '#FFFFFF'}
    onChange={event => { dirty.current = true; setDraft(event.target.value); }} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') commit(); }}/>;
  return <Field label={label}>{showHex ? <span className="slide-inspector-color">{input}<code>{draft.toUpperCase()}</code></span> : input}</Field>;
}

const inspectorIcons = { text: Type, image: ImageIcon, shape: Square, timeline: ChartNoAxesGantt, table: Table2, status: CircleDot };
const alignments = [
  ['left', 'À esquerda', AlignHorizontalJustifyStart],
  ['center', 'Centro horizontal', AlignHorizontalJustifyCenter],
  ['right', 'À direita', AlignHorizontalJustifyEnd],
  ['top', 'Ao topo', AlignVerticalJustifyStart],
  ['middle', 'Centro vertical', AlignVerticalJustifyCenter],
  ['bottom', 'À base', AlignVerticalJustifyEnd],
] as const;

function InspectorSection({ title, children, initiallyOpen = false, onSelect }: { title: string; children: ReactNode; initiallyOpen?: boolean; onSelect?: () => void }) {
  return <details className="slide-inspector-section" open={initiallyOpen}>
    <summary onClick={onSelect}>{title}<ChevronDown size={14}/></summary>
    <div className="slide-inspector-section-body">{children}</div>
  </details>;
}

const layerNames = { box: 'Fundo da caixa', rail: 'Faixa lateral', title: 'Título', status: 'Semáforo', image: 'Imagem', content: 'Conteúdo' } as const;

function SlideSidePanel({ controller: c, id, width, onResize, onHide, boxes = [], onRemoveBox }: {
  controller: Controller; id: string; width: number; onResize: (width: number) => void; onHide: () => void;
  boxes?: readonly SlideBox[]; onRemoveBox?: (id: string) => void;
}) {
  const item = c.selected;
  const ItemIcon = item ? inspectorIcons[item.type] : Square;
  const name = item ? (item.text?.trim() || item.label || t(labels[item.type])) : t('Slide');
  const layers = [...c.history.present.elements].reverse();
  const editableLayers = layers.filter(element => !element.locked).map(element => element.id);
  const reorderLayers = useToolbarReorder(editableLayers, ids => {
    c.finishText(true);
    c.commit(reorderSlideLayers(c.historyRef.current.present, ids));
  });

  const boxById = new Map(boxes.map(box => [box.id, box]));
  const groups = new Map<string, SlideElement[]>();
  const entries: ({ kind: 'box'; box: SlideBox } | { kind: 'layer'; element: SlideElement })[] = [];
  for (const element of layers) {
    const part = slideBoxLayer(element.id);
    const box = part && (boxById.get(part.id) ??
      (part.id.startsWith('user-group-') ? { id: part.id, title: t('Caixa de informação') } : undefined));
    if (!box) {
      entries.push({ kind: 'layer', element });
      continue;
    }
    const group = groups.get(box.id);
    if (group) group.push(element);
    else {
      groups.set(box.id, [element]);
      entries.push({ kind: 'box', box });
    }
  }

  const layerRow = (element: SlideElement, part?: keyof typeof layerNames) => {
    const LayerIcon = inspectorIcons[element.type];
    const typeLabel = t(labels[element.type]);
    const layerName = part ? t(layerNames[part]) : element.text?.trim() || element.label || typeLabel;
    const editable = c.canEdit && !element.locked;
    const visible = isSlideElementVisible(element);
    const visibilityAction = t(visible ? 'Ocultar camada' : 'Exibir camada');
    const freeBox = element.id.startsWith('user-box-');
    return <li key={element.id} data-slide-layer={element.id} data-layer-hidden={!visible || undefined}
      className={freeBox ? 'slide-free-box-layer' : undefined} {...(editable ? reorderLayers.item(element.id) : {})}>
      <span className="slide-layer-grip" aria-hidden="true" title={editable ? t('Arraste para reordenar') : undefined}>
        {element.locked ? <Lock size={13}/> : <GripVertical size={15}/>}
      </span>
      <button type="button" className="slide-layer-selection" disabled={!editable || !visible} aria-pressed={c.selectedId === element.id}
        aria-label={(element.locked ? t('Protegido') : t('Selecionar')) + ': ' + typeLabel + ' ' + element.id}
        onClick={() => { c.finishText(true); c.select(element.id); }}>
        <LayerIcon size={15}/><span><strong title={layerName}>{layerName}</strong>{!part && layerName !== typeLabel && <small>{typeLabel}</small>}</span>
      </button>
      <button type="button" className="slide-inspector-icon slide-layer-eye" disabled={!editable}
        aria-label={visibilityAction + ': ' + layerName.slice(0, 90)} title={visibilityAction}
        onClick={() => {
          if (visible && c.selectedIds.includes(element.id)) {
            c.finishText(true);
            c.selectMany(ids => ids.filter(id => id !== element.id));
          }
          c.commit(setSlideLayerVisibility(c.historyRef.current.present, element.id, !visible));
        }}>
        {visible ? <Eye size={15}/> : <EyeOff size={15}/>}
      </button>
      {freeBox && <button type="button" className="slide-inspector-icon slide-editor-danger" disabled={!editable}
        aria-label={t('Excluir caixa {0}', [layerName])} title={t('Excluir caixa de informação')} onClick={() => {
          c.finishText(true);
          c.commit(deleteSlideElement(c.historyRef.current.present, element.id));
          c.selectMany(ids => ids.filter(id => id !== element.id));
        }}><Trash2 size={15}/></button>}
    </li>;
  };

  return <aside id={id} className="slide-editor-properties" aria-labelledby={id + '-heading'}>
    <SidebarResizeHandle width={width} onResize={onResize} edge="left" controls={id} className="slide-inspector-resize"/>
    <header className="slide-inspector-header">
      <h3 id={id + '-heading'}>{t('Painel lateral')}</h3>
      <button id={id + '-hide'} type="button" className="slide-inspector-icon" aria-label={t('Ocultar painel lateral')}
        title={t('Ocultar painel lateral')} onClick={onHide}><PanelRightClose size={16}/></button>
    </header>
    <div className="slide-inspector-scroll">
      {item && <div className="slide-inspector-selection">
        <span className="slide-inspector-object-icon"><ItemIcon size={16}/></span>
        <div><h3 title={name}>{name}</h3>
          {name !== t(labels[item.type]) && <small>{t(labels[item.type])}</small>}
        </div>
        <button type="button" className="slide-inspector-icon" aria-label={t(c.isBoxSelected ? 'Duplicar caixa' : 'Duplicar objeto')}
          title={t(c.isBoxSelected ? 'Duplicar caixa' : 'Duplicar objeto')} disabled={!c.canDuplicate} onClick={c.duplicate}><Copy size={15}/></button>
        <button type="button" className="slide-inspector-icon slide-editor-danger" aria-label={t('Excluir objeto')} title={t('Excluir objeto')}
          disabled={!c.canEdit} onClick={c.remove}><Trash2 size={15}/></button>
      </div>}
      {item && <fieldset key={item.id} disabled={!c.canEdit} className="slide-inspector-fields">
        {!item.connection && <InspectorSection title={t('Posição e tamanho')} initiallyOpen>
          <div className="slide-editor-grid">{(['x', 'y', 'w', 'h', 'rotation'] as const).map(property => {
            if (property === 'rotation' && !['text', 'image', 'shape'].includes(item.type)) return null;
            const label = { x: 'Posição X', y: 'Posição Y', w: 'Largura', h: 'Altura', rotation: 'Rotação' }[property];
            const shown = Number((item[property] ?? 0).toFixed(2));
            return <Field key={property} label={t(label)}>
              <DraftInput type="number" label={t(label)} value={shown} min={property === 'rotation' ? -360 : property === 'w' || property === 'h' ? 1 : 0}
                max={property === 'rotation' ? 360 : property === 'y' || property === 'h' ? HEIGHT : WIDTH}
                onCommit={value => c.change({ [property]: Number(value) })}/>
            </Field>;
          })}</div>
          <div className="slide-inspector-align" role="group" aria-label={t('Alinhar objeto ao slide')}>
            {alignments.map(([alignment, label, Icon]) => <button key={alignment} type="button" className="slide-inspector-icon"
              aria-label={t(label)} title={t(label)} onClick={() => c.commit(alignSlideElement(c.historyRef.current.present, item.id, alignment))}><Icon size={15}/></button>)}
          </div>
        </InspectorSection>}
        {(item.type === 'text' || item.type === 'table' || item.type === 'status') && <InspectorSection title={t('Tipografia')} initiallyOpen={item.type === 'text'}>
        {item.type === 'text' && <Field label={t("Conteúdo do texto")}><DraftInput multiline label={t("Conteúdo do texto")} value={item.text || ''} onCommit={text => c.change({ text })}/></Field>}
        <Field label={t('Fonte', [], 'font')}><DraftInput label={t('Fonte', [], 'font')} maxLength={40} value={item.font || 'Arial'} validate={font => /^[A-Za-z0-9 ._-]{1,40}$/.test(font.trim()) ? undefined : 'Use até 40 letras ASCII, números, espaços, ponto, hífen ou sublinhado.'} onCommit={font => c.change({ font: font.trim() })}/></Field>
        <Field label={t("Tamanho da fonte")}><DraftInput type="number" label={t("Tamanho da fonte")} min={6} max={160} value={item.size ?? 14} onCommit={size => c.change({ size: clamp(Number(size), 6, 160) })}/></Field>
        <ColorField showHex label={t("Cor do texto")} value={item.color || '#172554'} onChange={color => c.change({ color })}/>
        <div className="slide-editor-formatting">{([['bold', 'Negrito', 'B'], ['italic', 'Itálico', 'I'], ['underline', 'Sublinhado', 'U']] as const).map(([property, label, glyph]) =>
          <button key={property} type="button" aria-label={t(label)} aria-pressed={!!item[property]} className={`format-${property}`} onClick={() => c.change({ [property]: !item[property] })}>{glyph}</button>)}
          <select aria-label={t("Alinhamento do texto")} value={item.align || 'l'} onChange={event => c.change({ align: event.target.value as SlideElement['align'] })}>
            <option value="l">{t("Esquerda")}</option><option value="ctr">{t("Centro")}</option><option value="r">{t("Direita")}</option>
          </select>
        </div>
        </InspectorSection>}
        {['text', 'shape', 'table'].includes(item.type) && <InspectorSection title={t('Aparência')}>
          <ColorField showHex label={t('Preenchimento')} value={item.fill || '#FFFFFF'} onChange={fill => c.change({ fill })}/>
          <ColorField showHex label={t('Contorno')} value={item.stroke || '#243782'} onChange={stroke => c.change({ stroke })}/>
          <div className="slide-editor-button-grid">
            <button type="button" onClick={() => c.change({ fill: undefined })}>{t('Sem preenchimento')}</button>
            <button type="button" onClick={() => c.change({ stroke: undefined })}>{t('Sem contorno')}</button>
          </div>
        </InspectorSection>}
        {item.type === 'table' && <InspectorSection title={t('Células da tabela')}>
          <div className="slide-editor-cell-list">{item.rows?.map((row, r) => <div key={r}>{row.map((text, col) =>
        <Field key={col} label={t("Linha {0}, coluna {1}", [r + 1, col + 1])}><DraftInput multiline maxLength={3000} label={t("Linha {0}, coluna {1}", [r + 1, col + 1])} value={text}
          onCommit={value => c.commit(changeSlideCell(c.historyRef.current.present, item.id, r, col, value))}/></Field>)}</div>)}</div>
        </InspectorSection>}
        {item.type === 'status' && <InspectorSection title={t('Situação')} initiallyOpen>
        <Field label={t("Situação")}><select aria-label={t("Situação")} value={item.level ?? -1} onChange={event => c.change({ level: Number(event.target.value) })}><option value={-1}>{t("Não avaliado")}</option>{statusLabels.map((label, level) => <option key={level} value={level}>{t(label)}</option>)}</select></Field>
        <Field label={t("Rótulo do semáforo")}><DraftInput label={t("Rótulo do semáforo")} maxLength={100} value={item.label || 'RISK'} onCommit={label => c.change({ label })}/></Field>
        </InspectorSection>}
        <InspectorSection title={t('Organizar')}>
          <div className="slide-editor-button-grid">
            <button type="button" onClick={() => c.commit(layerSlideElement(c.historyRef.current.present, item.id, 'front'))}><BringToFront size={14}/>{t('Trazer à frente')}</button>
            <button type="button" onClick={() => c.commit(layerSlideElement(c.historyRef.current.present, item.id, 'back'))}><SendToBack size={14}/>{t('Enviar ao fundo')}</button>
          </div>
        </InspectorSection>
      </fieldset>}
      <InspectorSection title={t('Camadas')} initiallyOpen>
        <div className="slide-editor-layers">
          {entries.map(entry => {
            if (entry.kind === 'layer') return <ul key={entry.element.id}>{layerRow(entry.element)}</ul>;
            const group = groups.get(entry.box.id)!;
            const title = group.find(element => slideBoxLayer(element.id)?.part === 'title')?.text?.trim() || entry.box.title;
            const box = slideInformationBox(c.history.present, group[0]);
            return <div className="slide-box-layers" key={'box-' + entry.box.id}>
              <InspectorSection title={title} initiallyOpen={group.some(element => element.id === c.selectedId)}
                onSelect={box && c.canEdit ? () => { c.finishText(true); c.select(box.frame.id); } : undefined}>
                <ul>{group.map(element => layerRow(element, slideBoxLayer(element.id)?.part))}</ul>
              </InspectorSection>
              {(onRemoveBox || entry.box.id.startsWith('user-group-')) && <button type="button" className="slide-inspector-icon slide-editor-danger slide-box-delete" disabled={!c.canEdit}
                aria-label={t('Excluir caixa {0}', [title])} title={t('Excluir caixa de informação')}
                onClick={() => {
                  if (entry.box.id.startsWith('user-group-')) {
                    c.finishText(true);
                    const ids = group.map(layer => layer.id);
                    c.commit(ids.reduce(deleteSlideElement, c.historyRef.current.present));
                    c.selectMany(selection => selection.filter(id => !ids.includes(id)));
                  } else onRemoveBox?.(entry.box.id);
                }}><Trash2 size={15}/></button>}
            </div>;
          })}
        </div>
      </InspectorSection>
    </div>
  </aside>;
}

export function SlideEditor(props: SlideEditorProps) { return <EditorSession key={contextKey(props)} {...props}/>; }

function EditorSession(props: SlideEditorProps) {
  const c = useSlideController(props);
  const [zoom, setZoom] = useState(100), [fit, setFit] = useState(true), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const [showProperties, setShowProperties] = useState(true);
  const [propertiesWidth, setPropertiesWidth] = useState(SIDEBAR_DEFAULT);
  const propertiesId = useId();
  const setPanelVisible = (visible: boolean) => {
    setShowProperties(visible);
    requestAnimationFrame(() => document.getElementById(propertiesId + (visible ? "-hide" : "-show"))?.focus());
  };
  const [mode, setMode] = useState<CanvasMode>('select');
  const [toolbarItems, setToolbarItems] = useState(loadSlideToolbar);
  const [organizing, setOrganizing] = useState(false);
  const updateToolbar = (items: SlideTool[]) => { setToolbarItems(items); saveSlideToolbar(items); };
  const reorder = useToolbarReorder(toolbarItems, updateToolbar);
  const moreDetails = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const details = moreDetails.current;
    const summary = details?.querySelector('summary');
    const menu = details?.querySelector<HTMLElement>('.slide-toolbar-more-panel');
    if (!details || !summary || !menu) return;
    const align = () => {
      if (!details.open) return;
      const { left } = summary.getBoundingClientRect();
      const width = menu.offsetWidth;
      const inset = Math.max(8, Math.min(left, document.documentElement.clientWidth - width - 8)) - left;
      details.style.setProperty('--more-inset', `${inset}px`);
    };
    details.addEventListener('toggle', align);
    window.addEventListener('resize', align);
    align();
    return () => {
      details.removeEventListener('toggle', align);
      window.removeEventListener('resize', align);
    };
  }, [toolbarItems, reorder.fromMore]);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageIntent = useRef<string | undefined>(undefined);
  const uploadSerial = useRef(0);
  const insert = (element: SlideElement) => {
    const scene = c.historyRef.current.present;
    if (!c.canEdit || scene.elements.length >= MAX_OBJECTS) return;
    c.commit({ ...scene, elements: [...scene.elements.filter(item => !item.locked), element, ...scene.elements.filter(item => item.locked)] });
    c.select(element.id);
    setMode('select');
  };
  const insertShape = (shape: SlideElement['shape'], line: Partial<Pick<SlideElement, 'arrow' | 'lineStyle' | 'connection'>> = {}) =>
    insert({ id: `user-${crypto.randomUUID()}`, type: 'shape', shape, x: 100, y: 100, w: 200, h: shape === 'line' ? 10 : 100, fill: shape === 'line' ? undefined : '#DDE6FA', stroke: '#243782', ...line });
  const insertBox = () => {
    const offset = c.historyRef.current.present.elements.filter(item => item.id.startsWith('user-box-')).length % 8 * 16;
    insert({ id: `user-box-${crypto.randomUUID()}`, type: 'text', text: t('Nova caixa de informação'),
      x: 160 + offset, y: 205 + offset, w: 260, h: 90, fill: '#F0F5FF', stroke: '#8EA8D7',
      color: '#243782', size: 16, font: 'Segoe UI' });
  };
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
  const selected = c.selected;
  const timeline = selected?.type === 'timeline' ? selected : c.history.present.elements.find(element => element.type === 'timeline' && !element.locked && !element.hidden);
  const legend = legendSettings(props.plan.document.meta);
  const legendItems = legend.statuses.filter(item => !item.hidden);
  const changeMode = (next: CanvasMode) => { c.finishText(true); setMode(next); };
  const updateZoom = (next: number) => { setZoom(clamp(next, 25, 200)); setFit(false); };
  const tool = (id: SlideTool, action: () => void, disabled = false, pressed?: boolean, withLabel = false) => {
    const { label, Icon } = SLIDE_TOOLS[id];
    return <button type="button" aria-label={t(label)} title={t(label)} disabled={disabled} aria-pressed={pressed} onClick={action}>
      <Icon size={16}/><span className={withLabel ? undefined : 'slide-toolbar-overflow-label'}>{t(label)}</span>
    </button>;
  };
  const applyFill = (fill: string) => c.change(selected?.shape === 'line' ? { stroke: fill } : { fill });
  const originalTimeline = selected?.type === 'timeline'
    ? props.baseScene?.elements.find(element => element.id === selected.id)
    : undefined;

  const canSetFill = c.canEdit && !!selected && ['shape', 'text', 'table'].includes(selected.type);
  const canSetFont = c.canEdit && !!selected && ['text', 'table', 'status'].includes(selected.type);
  const tools: Record<SlideTool, ReactNode> = {
    undo: tool('undo', () => c.travel('undo'), !c.canEdit || !c.history.past.length),
    redo: tool('redo', () => c.travel('redo'), !c.canEdit || !c.history.future.length),
    zoomOut: tool('zoomOut', () => updateZoom(zoom - 10), !fit && zoom <= 25),
    zoom: <label className="slide-toolbar-zoom">
      <span className="slide-toolbar-overflow-label">{t(SLIDE_TOOLS.zoom.label)}</span>
      <select aria-label={t(SLIDE_TOOLS.zoom.label)} value={fit ? 'fit' : zoom}
        onChange={event => event.target.value === 'fit' ? setFit(true) : updateZoom(Number(event.target.value))}>
        <option value="fit">{t('Ajustado')}</option>
        {[...new Set([25, 50, 75, 100, 125, 150, 175, 200, zoom])].sort((a, b) => a - b)
          .map(value => <option key={value} value={value}>{value}%</option>)}
      </select>
    </label>,
    zoomIn: tool('zoomIn', () => updateZoom(zoom + 10), !fit && zoom >= 200),
    fit: tool('fit', () => setFit(true), false, fit, true),
    pan: tool('pan', () => changeMode('pan'), false, mode === 'pan'),
    select: tool('select', () => changeMode('select'), false, mode === 'select'),
    marquee: tool('marquee', () => changeMode('marquee'), !c.canEdit, mode === 'marquee'),
    text: tool('text', () => insert({ id: 'user-' + crypto.randomUUID(), type: 'text', x: 100, y: 100, w: 320, h: 70,
      text: t('Novo texto'), size: 24, font: 'Arial', color: '#243782' }), !c.canEdit || limit),
    rect: tool('rect', () => insertShape('rect'), !c.canEdit || limit),
    ellipse: tool('ellipse', () => insertShape('ellipse'), !c.canEdit || limit),
    line: <details className="slide-tool-menu">
      <summary aria-label={t(SLIDE_TOOLS.line.label)} title={t(SLIDE_TOOLS.line.label)} aria-disabled={!c.canEdit || limit}
        onClick={event => { if (!c.canEdit || limit) event.preventDefault(); }}>
        <SLIDE_TOOLS.line.Icon size={16}/><span className="slide-toolbar-overflow-label">{t(SLIDE_TOOLS.line.label)}</span><ChevronDown size={12}/>
      </summary>
      <div className="slide-tool-menu-panel">
        {(['Linha contínua', 'Linha com seta', 'Linha pontilhada'] as const).map((label, index) => (
          <button key={label} type="button" disabled={!c.canEdit || limit} onClick={event => {
            insertShape('line', { lineStyle: index === 2 ? 'dotted' : 'solid', arrow: index === 1 });
            event.currentTarget.closest('details')?.removeAttribute('open');
          }}>{t(label)}</button>
        ))}
      </div>
    </details>,
    image: tool('image', () => { imageIntent.current = undefined; imageInput.current?.click(); }, !c.canEdit || limit || loading),
    connect: tool('connect', () => changeMode('connect'), !c.canEdit || limit, mode === 'connect'),
    table: tool('table', () => insert({ id: 'user-' + crypto.randomUUID(), type: 'table', x: 120, y: 100, w: 320, h: 120,
      rows: [[t('Coluna {0}', [1]), t('Coluna {0}', [2])], ['', ''], ['', '']], size: 14 }), !c.canEdit || limit),
    fontColor: canSetFont && selected ? (
      <div className="slide-toolbar-color"><SLIDE_TOOLS.fontColor.Icon size={16}/>
        <ColorField label={t(SLIDE_TOOLS.fontColor.label)} value={selected.color || '#172554'} onChange={color => c.change({ color })}/>
      </div>
    ) : tool('fontColor', () => {}, true),
    activityColor: <details className="slide-tool-menu">
      <summary title={t(SLIDE_TOOLS.activityColor.label)} aria-label={t(SLIDE_TOOLS.activityColor.label)} aria-disabled={!canSetFill}
        onClick={event => { if (!canSetFill) event.preventDefault(); }}>
        <SLIDE_TOOLS.activityColor.Icon size={16}/><span className="slide-toolbar-overflow-label">{t(SLIDE_TOOLS.activityColor.label)}</span>
      </summary>
      <div className="slide-tool-menu-panel">
        {legendItems.map(item => <button key={item.key} type="button" disabled={!canSetFill} onClick={event => {
          applyFill(item.fill); event.currentTarget.closest('details')?.removeAttribute('open');
        }}><i className="slide-legend-swatch" style={{ background: item.fill, borderColor: item.stroke }}/>{t(item.label)}</button>)}
        <button type="button" disabled={!canSetFill} onClick={event => {
          c.change({ fill: undefined }); event.currentTarget.closest('details')?.removeAttribute('open');
        }}><Eraser size={14}/>{t('Sem preenchimento')}</button>
      </div>
    </details>,
    legend: <details className="slide-tool-menu">
      <summary aria-label={t('Legenda')}><SLIDE_TOOLS.legend.Icon size={16}/>{t('Legenda')}</summary>
      <ul className="slide-tool-menu-panel slide-toolbar-legend">{legendItems.map(item => <li key={item.key}>
        <i className="slide-legend-swatch" style={{ background: item.fill, borderColor: item.stroke }}/>{t(item.label)}
      </li>)}</ul>
    </details>,
    dimensions: tool('dimensions', () => {
      if (!timeline) return;
      changeMode('select'); c.select(timeline.id); setShowProperties(true);
    }, !c.canEdit || !timeline, undefined, true),
    roundedRect: tool('roundedRect', () => insertShape('roundRect'), !c.canEdit || limit),
    box: tool('box', insertBox, !c.canEdit || limit),
    replaceImage: tool('replaceImage', () => { imageIntent.current = selected?.id; imageInput.current?.click(); }, !c.canEdit || loading || selected?.type !== 'image'),
    duplicate: tool('duplicate', c.duplicate, !c.canDuplicate),
    remove: tool('remove', c.remove, !c.canEdit || !c.selectedIds.length),
    fitTimeline: tool('fitTimeline', () => {
      if (!originalTimeline) return;
      const { x, y, w, h } = originalTimeline;
      c.change({ x, y, w, h });
    }, !c.canEdit || !originalTimeline),
    reset: tool('reset', () => { c.finishText(true); c.generation.current++; c.resetPending.current = true; props.onReset(); }, !c.canEdit),
    properties: tool('properties', () => setShowProperties(value => !value), false, showProperties),
  };
  const overflow = SLIDE_TOOL_IDS.filter(id => !toolbarItems.includes(id));
  return <section className="slide-editor" aria-label={t('Editor visual de slides')} onKeyDown={organizing ? undefined : c.keyboard}>
    <div className="slide-editor-toolbar" role="toolbar" aria-label={t('Ferramentas do slide')} {...reorder.zone('bar')}>
      {toolbarItems.map(id => <div key={id} className="slide-toolbar-item" data-slide-tool={id} {...reorder.item(id)}>{tools[id]}</div>)}
      {reorder.fromMore && !toolbarItems.length && <span className="toolbar-drop-slot">{t('Solte na barra')}</span>}
      <details ref={moreDetails} className="slide-tool-menu slide-toolbar-more" onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}>
        <summary {...reorder.zone('more')}>{t('Mais')}<ChevronDown size={13}/></summary>
        <div className="slide-tool-menu-panel slide-toolbar-more-panel" {...reorder.zone('more')}>
          <div className="slide-toolbar-more-items" onClick={event => {
            if (!(event.target instanceof Element) || !event.target.closest('button:not(:disabled)')) return;
            const more = event.currentTarget.closest<HTMLDetailsElement>('.slide-toolbar-more');
            if (more) { more.open = false; more.querySelector('summary')?.focus(); }
          }}>
            {overflow.map(id => <div key={id} className="slide-toolbar-item" data-slide-tool={id} {...reorder.item(id, false)}>{tools[id]}</div>)}
          </div>
          <button type="button" className="slide-toolbar-organize" onClick={() => setOrganizing(true)}>{t('Organizar barra')}</button>
        </div>
      </details>
      {props.toolbarEnd}
      <input ref={imageInput} type="file" hidden aria-label={t('Inserir imagem local PNG ou JPEG')} accept="image/png,image/jpeg"
        onChange={event => {
          const file = event.target.files?.[0];
          const replaceId = imageIntent.current;
          event.target.value = '';
          void upload(file, replaceId);
        }}/>
    </div>
    {props.tools && <div className="slide-report-controls">{props.tools}</div>}
    {organizing && createPortal(<Modal title={t('Organizar barra')} className="slide-toolbar-layout-dialog" onClose={() => setOrganizing(false)}>
      <ToolbarLayout items={toolbarItems} toolIds={SLIDE_TOOL_IDS} definition={id => SLIDE_TOOLS[id]} onChange={updateToolbar}/>
      <footer className="dialog-actions">
        <button type="button" className="secondary-button" onClick={() => updateToolbar([...DEFAULT_SLIDE_TOOLS])}>{t('Restaurar padrão')}</button>
        <button type="button" className="primary-button" onClick={() => setOrganizing(false)}>{t('Concluir')}</button>
      </footer>
    </Modal>, document.body)}
    {!c.canEdit && <p className="slide-editor-readonly">{t("Modo leitura. Reserve o plano em Editar para personalizar o slide.")}</p>}
    {error && <p className="slide-editor-error" role="alert">{t(error)}</p>}
    {loading && <p className="slide-editor-note" role="status">{t("Validando imagem local…")}</p>}
    <div className={`slide-editor-workspace${showProperties ? '' : ' slide-editor-workspace-wide'}`} style={{ '--slide-properties-width': propertiesWidth + 'px' } as CSSProperties}><CanvasSurface plan={props.plan} controller={c} zoom={zoom} fit={fit} mode={mode}
      onConnect={(from, to) => insertShape('line', { lineStyle: 'solid', arrow: true, connection: { from, to } })}/>
      {showProperties ? <SlideSidePanel controller={c} id={propertiesId} width={propertiesWidth} onResize={setPropertiesWidth} onHide={() => setPanelVisible(false)}
        boxes={props.boxes} onRemoveBox={props.onRemoveBox}/> : (
        <button id={propertiesId + '-show'} type="button" className="slide-inspector-reopen" aria-label={t('Mostrar painel lateral')}
          title={t('Mostrar painel lateral')} onClick={() => setPanelVisible(true)}><PanelRightOpen size={16}/></button>
      )}
    </div>
    <footer className="slide-editor-footer"><span>{c.canEdit ? t("Clique no texto ou RISK para editar · arraste para mover · duplo clique para texto direto") : t("Prévia da apresentação")}</span><span>{t("960 × 540 · ")}{c.selected ? t(labels[c.selected.type]) : t("Nenhum objeto selecionado")}</span></footer>
  </section>;
}
