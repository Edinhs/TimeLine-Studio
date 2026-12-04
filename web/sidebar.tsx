import { t } from './i18n';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 380;
export const SIDEBAR_DEFAULT = 268;
export const sidebarWidth = (width: number) => Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, Math.round(width)));

export function SidebarResizeHandle({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;
    document.body.classList.add('argus-sidebar-resizing');
    return () => document.body.classList.remove('argus-sidebar-resizing');
  }, [dragging]);

  const finish = () => {
    const pointerId = drag.current?.pointerId;
    drag.current = null;
    setDragging(false);
    if (pointerId !== undefined && handle.current?.hasPointerCapture(pointerId)) handle.current.releasePointerCapture(pointerId);
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || matchMedia('(max-width:900px)').matches) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, width };
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current && current.pointerId === event.pointerId) onResize(sidebarWidth(current.width + event.clientX - current.x));
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && drag.current) {
      onResize(drag.current.width);
      finish();
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      onResize(event.key === 'Home' ? SIDEBAR_MIN : event.key === 'End' ? SIDEBAR_MAX : sidebarWidth(width + (event.key === 'ArrowRight' ? 8 : -8)));
    }
  };

  return <div ref={handle} className={`sidebar-resize-handle ${dragging ? 'is-dragging' : ''}`} role="separator" aria-orientation="vertical" aria-label={t("Ajustar largura do menu")} aria-controls="main-sidebar" aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} aria-valuenow={width} aria-valuetext={t('{0} pixels',[width])} tabIndex={0} title={t("Arraste para ajustar a largura do menu")} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={keyDown}/>;
}
