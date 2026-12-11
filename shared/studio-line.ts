import type { StudioShape, StudioLineStyle } from './types';

export interface LinePoint {
  x: number;
  y: number;
}

export interface LineEndpoints {
  p1: LinePoint;
  p2: LinePoint;
}

export const MIN_LINE_LENGTH = 8;

export function isLineShape(shape: Pick<StudioShape, 'kind'> | null | undefined): boolean {
  return shape?.kind === 'line' || shape?.kind === 'arrow';
}

/**
 * Endpoints of a line/arrow shape. The base segment goes from the bottom-left
 * corner (x, y+h) to the top-right corner (x+w, y) of the shape box and is
 * then rotated around the box centre — this keeps older documents intact.
 */
export function lineEndpoints(shape: Pick<StudioShape, 'x' | 'y' | 'w' | 'h' | 'rotation'>): LineEndpoints {
  const cx = shape.x + shape.w / 2;
  const cy = shape.y + shape.h / 2;
  const rad = ((shape.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rot = (x: number, y: number): LinePoint => {
    const dx = x - cx;
    const dy = y - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  };
  return { p1: rot(shape.x, shape.y + shape.h), p2: rot(shape.x + shape.w, shape.y) };
}

function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return Math.round(a * 100) / 100;
}

/** Geometry patch (x, y, w, h, rotation) that places a line exactly between p1 and p2. */
export function lineGeometryFromEndpoints(p1: LinePoint, p2: LinePoint): Pick<StudioShape, 'x' | 'y' | 'w' | 'h' | 'rotation'> {
  let dx = p2.x - p1.x;
  let dy = p2.y - p1.y;
  let len = Math.hypot(dx, dy);
  if (len < MIN_LINE_LENGTH) {
    const ang = len > 0.001 ? Math.atan2(dy, dx) : 0;
    dx = Math.cos(ang) * MIN_LINE_LENGTH;
    dy = Math.sin(ang) * MIN_LINE_LENGTH;
    len = MIN_LINE_LENGTH;
  }
  const h = 1;
  const w = Math.sqrt(Math.max(1, len * len - h * h));
  const theta = Math.atan2(dy, dx);
  const base = Math.atan2(-h, w);
  const rotation = normalizeAngle(((theta - base) * 180) / Math.PI);
  const cx = p1.x + dx / 2;
  const cy = p1.y + dy / 2;
  return {
    x: Math.round((cx - w / 2) * 100) / 100,
    y: Math.round((cy - h / 2) * 100) / 100,
    w: Math.round(w * 100) / 100,
    h,
    rotation,
  };
}

/** Visual angle (degrees, -180..180, 0 = pointing right) and length of the line. */
export function lineMetrics(shape: Pick<StudioShape, 'x' | 'y' | 'w' | 'h' | 'rotation'>): { length: number; angle: number } {
  const { p1, p2 } = lineEndpoints(shape);
  return {
    length: Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y)),
    angle: normalizeAngle((Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI),
  };
}

/** Rebuild the line keeping its centre while changing length and/or visual angle. */
export function lineGeometryFromMetrics(
  shape: Pick<StudioShape, 'x' | 'y' | 'w' | 'h' | 'rotation'>,
  patch: { length?: number; angle?: number },
): Pick<StudioShape, 'x' | 'y' | 'w' | 'h' | 'rotation'> {
  const { p1, p2 } = lineEndpoints(shape);
  const current = lineMetrics(shape);
  const length = Math.max(MIN_LINE_LENGTH, patch.length ?? current.length);
  const angle = ((patch.angle ?? current.angle) * Math.PI) / 180;
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;
  const hx = (Math.cos(angle) * length) / 2;
  const hy = (Math.sin(angle) * length) / 2;
  return lineGeometryFromEndpoints({ x: cx - hx, y: cy - hy }, { x: cx + hx, y: cy + hy });
}

/** Snap an endpoint so the segment from `anchor` keeps a multiple of `stepDeg`. */
export function snapLinePoint(anchor: LinePoint, point: LinePoint, stepDeg = 15): LinePoint {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const len = Math.hypot(dx, dy);
  const step = (stepDeg * Math.PI) / 180;
  const ang = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: anchor.x + Math.cos(ang) * len, y: anchor.y + Math.sin(ang) * len };
}

/** Triangle (tip, left, right) for an arrow head pointing from `from` to `tip`. */
export function arrowHeadPoints(from: LinePoint, tip: LinePoint, strokeWidth: number): [LinePoint, LinePoint, LinePoint] {
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
  const size = Math.max(9, strokeWidth * 4);
  const spread = Math.PI / 7;
  return [
    tip,
    { x: tip.x - size * Math.cos(ang - spread), y: tip.y - size * Math.sin(ang - spread) },
    { x: tip.x - size * Math.cos(ang + spread), y: tip.y - size * Math.sin(ang + spread) },
  ];
}

/** SVG dash pattern for a line style, proportional to the stroke width. */
export function lineDashArray(style: StudioLineStyle | undefined, strokeWidth: number): string | undefined {
  const sw = Math.max(1, strokeWidth);
  if (style === 'dotted') return `${Math.max(1, Math.round(sw * 10) / 10)} ${Math.round(sw * 2.4 * 10) / 10}`;
  if (style === 'dashed') return `${Math.round(sw * 5 * 10) / 10} ${Math.round(sw * 3 * 10) / 10}`;
  return undefined;
}
