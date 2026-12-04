import { t } from './i18n';
import { useEffect, useId, useRef, useState, type ReactNode, type PointerEvent, type KeyboardEvent } from 'react';
import { Icon } from './ui';
import './floating-editor.css';

export interface EditorPosition { x: number; y: number }
export interface EditorSize { width: number; height: number }

/** Keep the complete editor, including its close button, inside the visible viewport. */
export function clampEditorPosition(position: EditorPosition, size: EditorSize, viewport: EditorSize, margin = 12): EditorPosition {
  const limit = (value: number, panel: number, available: number) => {
    const inset = Math.min(Math.max(0, margin), Math.max(0, (available - panel) / 2));
    return Math.min(Math.max(inset, Number.isFinite(value) ? value : inset), Math.max(inset, available - panel - inset));
  };
  return { x: limit(position.x, size.width, viewport.width), y: limit(position.y, size.height, viewport.height) };
}

export function FloatingEditor({ title, subtitle, children, onClose }: {
  title: string; subtitle?: string; children: ReactNode; onClose: () => void;
}) {
  const titleId = useId(), helpId = useId(),bodyId=useId();
  const [minimized,setMinimized]=useState(false);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : document.activeElement as HTMLElement);
  const close = useRef(onClose); close.current = onClose;
  const drag = useRef<{ id: number; startX: number; startY: number; origin: EditorPosition } | null>(null);
  const [position, setPosition] = useState<EditorPosition>(() => ({ x: typeof window === 'undefined' ? 12 : Math.max(12, window.innerWidth - 516), y: 80 }));
  const [dragging, setDragging] = useState(false);
  const clamp = (next: EditorPosition) => {
    const rect = root.current?.getBoundingClientRect();
    return clampEditorPosition(next, { width: rect?.width ?? 500, height: rect?.height ?? 600 }, { width: window.innerWidth, height: window.innerHeight });
  };
  useEffect(() => {
    const previous = opener.current;
    const editor = root.current;
    setPosition(old => clamp(old));
    const focusedField = editor?.contains(document.activeElement) && document.activeElement?.matches('input,select,textarea');
    if (!focusedField) {
      const visible=[...editor?.querySelectorAll<HTMLElement>('input:not(:disabled):not([type=hidden]),textarea:not(:disabled),select:not(:disabled),summary,button:not(:disabled)')||[]].filter(node=>node.getClientRects().length>0&&(node.matches('summary')||!node.closest('details:not([open])')));
      (visible.find(node=>node.matches('input,textarea,select'))||visible.find(node=>node.matches('summary'))||visible[0])?.focus({preventScroll:true});
    }
    const resize = () => setPosition(old => clamp(old));
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (editor) observer?.observe(editor);
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const editors = document.querySelectorAll('.floating-editor');
      if (editors[editors.length - 1] !== editor) return;
      event.preventDefault(); close.current();
    };
    window.addEventListener('resize', resize);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', resize);
      observer?.disconnect();
      document.removeEventListener('keydown', escape);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  const beginDrag = (event: PointerEvent<HTMLElement>) => {
    if (window.innerWidth <= 640 || event.button !== 0 || (event.target as HTMLElement).closest('button,a,input,select,textarea')) return;
    const rect = root.current?.getBoundingClientRect(); if (!rect) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, origin: { x: rect.left, y: rect.top } };
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current; if (!active || active.id !== event.pointerId) return;
    setPosition(clamp({ x: active.origin.x + event.clientX - active.startX, y: active.origin.y + event.clientY - active.startY }));
  };
  const end = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null; setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const keyboardMove = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || window.innerWidth <= 640) return;
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 40 : 10;
    setPosition(old => clamp({ x: old.x + direction[0] * step, y: old.y + direction[1] * step }));
  };
  return <div ref={root} className={`floating-editor${dragging ? ' floating-editor-dragging' : ''}`} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={helpId} style={{ left: position.x, top: position.y }}>
    <header className="floating-editor-header" tabIndex={0} aria-label={t("Mover painel: {0}", [title])} onPointerDown={beginDrag} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={keyboardMove}>
      <div className="floating-editor-heading"><h2><button className="floating-editor-title-toggle" type="button" aria-expanded={!minimized} aria-controls={bodyId} aria-label={t("{0} painel: {1}", [minimized ? t('Expandir') : t('Minimizar'), title])} onClick={()=>setMinimized(old=>!old)}><span id={titleId}>{title}</span><Icon name="chevron" size={14}/></button></h2>{subtitle && <p>{subtitle}</p>}<small id={helpId} className="floating-editor-drag-help">{t("Arraste pelo cabeçalho ou use as setas para mover.")}</small></div>
      <button type="button" className="icon-button floating-editor-close" onClick={onClose} aria-label={t("Fechar {0}", [title])}><Icon name="close" size={18}/></button>
    </header>
    <div id={bodyId} className="floating-editor-body" hidden={minimized}>{children}</div>
  </div>;
}
