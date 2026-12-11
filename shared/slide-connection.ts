import type { SlideElement } from './slide-types';

export function slideConnection(element: SlideElement, objects: ReadonlyMap<string, SlideElement>): SlideElement | undefined {
  if (!element.connection) return element;
  const from = objects.get(element.connection.from), to = objects.get(element.connection.to);
  if (!from || !to || from.connection || to.connection) return undefined;
  const point = (object: SlideElement) => ({ x: object.x + object.w / 2, y: object.y + object.h / 2 });
  const start = point(from), end = point(to);
  const dx = end.x - start.x, dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return undefined;
  // Intersect the rotated object borders so the arrow stays visible outside the destination.
  const extent = (object: SlideElement) => {
    const angle = (object.rotation || 0) * Math.PI / 180;
    const x = dx * Math.cos(angle) + dy * Math.sin(angle);
    const y = -dx * Math.sin(angle) + dy * Math.cos(angle);
    return distance / Math.max(2 * Math.abs(x) / object.w, 2 * Math.abs(y) / object.h);
  };
  const a = extent(from), b = extent(to);
  if (a + b >= distance) return undefined;
  const middle = (distance + a - b) / (2 * distance);
  const w = distance - a - b;
  return { ...element, x: start.x + dx * middle - w / 2, y: start.y + dy * middle - element.h / 2, w, rotation: Math.atan2(dy, dx) * 180 / Math.PI };
}
