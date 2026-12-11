import { useRef, useState, type DragEvent } from 'react';

export function moveToolbarItem<T>(items: readonly T[], item: T, index: number): T[] {
  const next = items.filter(value => value !== item);
  next.splice(index, 0, item);
  return next;
}

export function useToolbarReorder<T extends string>(items: readonly T[], onChange: (items: T[]) => void) {
  const source = useRef<T | null>(null);
  const [dragging, setDragging] = useState<T | null>(null);
  const [target, setTarget] = useState<{ kind: 'item'; id: T; side: 'before' | 'after' } | { kind: 'bar' | 'more' } | null>(null);
  const finish = () => { source.current = null; setDragging(null); setTarget(null); };
  const fromMore = dragging !== null && !items.includes(dragging);

  const accept = (event: DragEvent<HTMLElement>) => {
    if (source.current === null) return false;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    return true;
  };
  const sideOf = (event: DragEvent<HTMLElement>, from: T, to: T) => {
    if (items.includes(from)) return items.indexOf(from) < items.indexOf(to) ? 'after' : 'before';
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return event.clientX < left + width / 2 ? 'before' : 'after';
  };
  const leftTarget = (event: DragEvent<HTMLElement>) =>
    !(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget);

  const item = (id: T, pinned = true) => ({
    draggable: true,
    'data-toolbar-draggable': '',
    'data-toolbar-dragging': dragging === id ? '' : undefined,
    'data-toolbar-drop': target?.kind === 'item' && target.id === id ? target.side : undefined,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) return;
      source.current = id;
      event.dataTransfer.setData('application/x-timeline-toolbar-item', id);
      event.dataTransfer.effectAllowed = 'move';
      setDragging(id);
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      const from = source.current;
      if (!pinned || from === null || !accept(event)) return;
      if (from === id) { setTarget(null); return; }
      const side = sideOf(event, from, id);
      setTarget(current => current?.kind === 'item' && current.id === id && current.side === side
        ? current : { kind: 'item', id, side });
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (pinned && leftTarget(event)) {
        setTarget(current => current?.kind === 'item' && current.id === id ? null : current);
      }
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const from = source.current;
      if (!pinned || from === null || !accept(event)) return;
      if (from !== id) {
        const insertAfter = !items.includes(from) && sideOf(event, from, id) === 'after';
        onChange(moveToolbarItem(items, from, items.indexOf(id) + Number(insertAfter)));
      }
      finish();
    },
    onDragEnd: finish,
  });

  const zone = (kind: 'bar' | 'more') => ({
    'data-toolbar-zone': kind,
    'data-toolbar-zone-active': target?.kind === kind ? '' : undefined,
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!accept(event)) return;
      setTarget(current => current?.kind === kind ? current : { kind });
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (leftTarget(event)) setTarget(current => current?.kind === kind ? null : current);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const from = source.current;
      if (from === null || !accept(event)) return;
      if (kind === 'bar') onChange(moveToolbarItem(items, from, items.length));
      else if (items.includes(from)) onChange(items.filter(id => id !== from));
      finish();
    },
  });

  return { item, zone, fromMore };
}
