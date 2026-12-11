import { placeMilestones } from '../shared/milestone-layout';
import type {
  Anchor,
  Plan,
  StudioDependency,
  StudioLayerKey,
  StudioShape,
  StudioTable,
  TimelineAnnotation,
  TimelineEvent,
} from '../shared/types';
import { PRODUCT_NAME } from '../shared/brand';
import { isoWeek, quarterTicks } from '../shared/calendar';
import { buildStudioRows } from '../shared/studio-rows';
import { resolveAnchor } from '../shared/time';
import { ICON_OPTIONS, ICON_PATHS } from '../shared/activity-icons';
import {
  activityPresentation,
  dimension,
  legendSettings,
  shadeColor,
} from '../shared/presentation';
import { getLayers, getStudioData, isLayerVisible } from '../shared/studio-editor';
import { arrowHeadPoints, isLineShape, lineDashArray, lineEndpoints } from '../shared/studio-line';
import type { Locale } from '../shared/locale';
import { presentationText as copy, PRESENTATION_MONTHS } from '../shared/presentation-language';

export interface StudioPrimitive {
  k: 'rect' | 'line' | 'text' | 'poly' | 'img';
  [key: string]: any;
}

export interface StudioDisplayList {
  width: number;
  height: number;
  prims: StudioPrimitive[];
}

const DAY = 86400000;
const parseMid = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);

export function safeHex(value: string | undefined | null, fallback = '#152D83'): string {
  const v = typeof value === 'string' ? value.trim() : '';
  return /^#[0-9A-Fa-f]{6}$/.test(v) ? v.toUpperCase() : fallback;
}

export function studioContrastText(hex: string): string {
  const clean = safeHex(hex, '#FFFFFF');
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.56 ? '#FFFFFF' : '#28364A';
}

function safeResolve(anchor: Anchor, plan: Plan): string | null {
  try {
    const iso = resolveAnchor(anchor, plan.document, plan.sopDate);
    return Number.isFinite(parseMid(iso)) ? iso : null;
  } catch {
    return null;
  }
}

function todayIsoSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function pushDashedRect(
  prims: StudioPrimitive[],
  x: number,
  y: number,
  w: number,
  h: number,
  stroke: string,
  sw = 1.6,
  dash = '6 4',
) {
  const col = safeHex(stroke, '#DC2626');
  prims.push(
    { k: 'line', x1: x, y1: y, x2: x + w, y2: y, stroke: col, w: sw, dash },
    { k: 'line', x1: x + w, y1: y, x2: x + w, y2: y + h, stroke: col, w: sw, dash },
    { k: 'line', x1: x + w, y1: y + h, x2: x, y2: y + h, stroke: col, w: sw, dash },
    { k: 'line', x1: x, y1: y + h, x2: x, y2: y, stroke: col, w: sw, dash },
  );
}

function circlePts(cx: number, cy: number, r: number, sides = 14): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i * 2 * Math.PI) / sides;
    pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
  }
  return pts;
}

function ellipsePts(cx: number, cy: number, rx: number, ry: number, sides = 18): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const ang = (i * 2 * Math.PI) / sides;
    pts.push([cx + rx * Math.cos(ang), cy + ry * Math.sin(ang)]);
  }
  return pts;
}

function starPts(cx: number, cy: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r * 1.1 : r * 0.45;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]);
  }
  return pts;
}

function iconContoursScaled(path: string, ox: number, oy: number, scale: number): [number, number][][] {
  return path
    .split(/Z/i)
    .filter(Boolean)
    .map(contour => {
      const nums = contour.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        pts.push([ox + nums[i] * scale, oy + nums[i + 1] * scale]);
      }
      return pts;
    })
    .filter(pts => pts.length >= 3);
}

function milestonePolygon(shape: TimelineEvent['shape'], cx: number, cy: number, size: number): [number, number][] {
  const r = size / 2;
  if (shape === 'circle') return circlePts(cx, cy, r);
  if (shape === 'triangle') {
    return [
      [cx, cy - r],
      [cx + r, cy + r],
      [cx - r, cy + r],
    ];
  }
  if (shape === 'flag') {
    return [
      [cx, cy - r],
      [cx + size * 0.75, cy - r * 0.35],
      [cx, cy + r * 0.3],
    ];
  }
  if (shape === 'star') return starPts(cx, cy, r);
  return [
    [cx, cy - r],
    [cx + r, cy],
    [cx, cy + r],
    [cx - r, cy],
  ];
}

export function buildStudioDisplayList(plan: Plan, locale?: Locale, componentId?: string): StudioDisplayList {
  const doc = plan.document;
  const componentReport = componentId !== undefined;
  const studio = getStudioData(doc);
  const bg = studio.background;
  const layers = getLayers(doc);

  const todayIso = doc.meta.todayDate || todayIsoSaoPaulo();
  const chartStart = Number.isFinite(parseMid(doc.meta.chartStart)) ? parseMid(doc.meta.chartStart) : parseMid(todayIso);
  const chartEnd = Number.isFinite(parseMid(doc.meta.chartEnd))
    ? Math.max(chartStart + DAY, parseMid(doc.meta.chartEnd))
    : chartStart + 365 * DAY;
  const showToday = doc.meta.showTodayLine && parseMid(todayIso) >= chartStart && parseMid(todayIso) <= chartEnd;

  const rawLayout = doc.meta.layout;
  const studioPanelW =
    rawLayout?.panel_w != null
      ? Math.max(80, Math.min(420, dimension(doc.meta, 'panel_w')))
      : Math.max(180, Math.min(380, dimension(doc.meta, 'panel_w')));
  const panelW = componentReport ? 16 : studioPanelW;
  const chartW =
    doc.meta.axisMode === 'week'
      ? rawLayout?.week_w != null
        ? Math.max(360, Math.min(4800, Math.ceil((chartEnd - chartStart) / (7 * DAY)) * dimension(doc.meta, 'week_w')))
        : Math.max(
            960,
            Math.min(4800, Math.ceil((chartEnd - chartStart) / (7 * DAY)) * Math.max(28, dimension(doc.meta, 'week_w'))),
          )
      : rawLayout?.month_w != null
        ? Math.max(360, Math.min(4800, Math.ceil((chartEnd - chartStart) / (30.44 * DAY)) * dimension(doc.meta, 'month_w')))
        : Math.max(960, Math.ceil((chartEnd - chartStart) / (30.44 * DAY)) * Math.max(54, dimension(doc.meta, 'month_w')));
  const svgW = panelW + chartW + (componentReport ? 16 : 0);

  const headerH = componentReport ? 0 : 56;
  const yearH = componentReport ? 18 : 26;
  const monthH = componentReport ? 18 : 24;
  const axisBottom = headerH + yearH + monthH;
  const milestoneBandH =
    componentReport ? 24 : rawLayout?.band_h != null
      ? Math.max(56, Math.min(360, Math.round(dimension(doc.meta, 'band_h') * 0.45)))
      : 82;
  const milestoneLineY =
    componentReport ? axisBottom + 19 : rawLayout?.band_h != null
      ? axisBottom + Math.max(36, Math.round(milestoneBandH * 0.66))
      : axisBottom + 54;
  const rowH =
    componentReport ? Math.max(19, Math.min(24, dimension(doc.meta, 'row_h'))) : rawLayout?.row_h != null
      ? Math.max(10, dimension(doc.meta, 'row_h'))
      : Math.max(32, dimension(doc.meta, 'row_h'));
  const fontScale = dimension(doc.meta, 'font_scale');
  const fs = (base: number) => Math.round(base * fontScale * 10) / 10;

  const legend = legendSettings(doc.meta);
  const storedLegend = doc.meta.legend || {};
  const storedStatuses =
    storedLegend.statuses && typeof storedLegend.statuses === 'object'
      ? (storedLegend.statuses as Record<string, Record<string, unknown>>)
      : {};
  const legendTitle =
    typeof storedLegend.title === 'string' && storedLegend.title.trim() ? legend.title : copy('legend', locale);
  const legendItems = legend.statuses
    .filter(item => !item.hidden)
    .map(item => ({
      ...item,
      label:
        typeof storedStatuses[item.key]?.label === 'string' && String(storedStatuses[item.key].label).trim()
          ? item.label
          : copy(item.key as any, locale),
    }));

  const showCanvasLegend = !componentReport && !legend.hidden && legendItems.length > 0;
  const rawLegendBox =
    storedLegend.box && typeof storedLegend.box === 'object'
      ? (storedLegend.box as { x?: unknown; y?: unknown; w?: unknown; fontScale?: unknown })
      : undefined;
  const hasCustomLegendBox =
    typeof rawLegendBox?.x === 'number' &&
    Number.isFinite(rawLegendBox.x) &&
    typeof rawLegendBox?.y === 'number' &&
    Number.isFinite(rawLegendBox.y);
  const legendScale =
    typeof rawLegendBox?.fontScale === 'number' && Number.isFinite(rawLegendBox.fontScale)
      ? Math.max(0.8, Math.min(1.25, rawLegendBox.fontScale))
      : 1;
  const legendRowH = Math.round(16 * legendScale);
  const legendHeaderH = Math.round(20 * legendScale);
  const legendPadBottom = Math.round(6 * legendScale);
  const legendBoxH = showCanvasLegend ? legendHeaderH + legendItems.length * legendRowH + legendPadBottom : 0;
  const minLegendX = 6;
  const maxLegendW = Math.max(68, panelW - 12);
  const defaultLegendW = Math.max(68, panelW - 24);
  const legendW =
    typeof rawLegendBox?.w === 'number' && Number.isFinite(rawLegendBox.w)
      ? Math.max(Math.min(120, maxLegendW), Math.min(maxLegendW, rawLegendBox.w))
      : defaultLegendW;
  const maxLegendX = Math.max(minLegendX, panelW - legendW - 6);
  const minLegendY = axisBottom + 4;
  const maxLegendY = axisBottom + 48;
  const defaultLegendX = Math.min(maxLegendX, 12);
  const defaultLegendY = minLegendY;
  const legendX = hasCustomLegendBox
    ? Math.max(minLegendX, Math.min(maxLegendX, Number(rawLegendBox!.x)))
    : defaultLegendX;
  const legendY = hasCustomLegendBox
    ? Math.max(minLegendY, Math.min(maxLegendY, Number(rawLegendBox!.y)))
    : defaultLegendY;
  const xPos = (iso: string) => {
    const ms = parseMid(iso);
    return panelW + Math.max(0, Math.min(chartW, ((ms - chartStart) / (chartEnd - chartStart)) * chartW));
  };
  const milestones = placeMilestones(isLayerVisible(doc, 'milestones') ? doc.events.flatMap(event => {
    const date = safeResolve(event.when, plan);
    if (!date || parseMid(date) < chartStart || parseMid(date) > chartEnd) return [];
    return [{ event, date, x: xPos(date) }];
  }) : [], panelW, svgW, axisBottom + (componentReport ? (showToday ? 15 : 4) : 22), milestoneLineY, fs, componentReport);
  const bodyTop = Math.max(
    milestones.bottom,
    axisBottom + milestoneBandH,
    showCanvasLegend ? legendY + legendBoxH + 12 : axisBottom + milestoneBandH,
  );

  const fitText = (text: string, fontSize: number, maxWidth: number) => {
    const maxChars = Math.max(4, Math.floor(maxWidth / (fontSize * 0.56)));
    return text.length > maxChars ? `${text.slice(0, Math.max(2, maxChars - 1))}…` : text;
  };

  const { rows, bottom } = buildStudioRows(doc, bodyTop, rowH, componentId);
  const svgH = componentReport ? bottom + 9
    : Math.max(bottom + 36, bodyTop + 260, showCanvasLegend ? legendY + legendBoxH + 16 : 0);


  // Build time ticks with localized month names
  const monthNames = PRESENTATION_MONTHS[locale || 'pt-BR'];
  const ticks: { date: number; next: number; label: string; group: string }[] = [];
  if (doc.meta.axisMode === 'quarter') {
    ticks.push(...quarterTicks(chartStart, chartEnd).map(tick => ({ ...tick, group: tick.year })));
  } else if (doc.meta.axisMode === 'week') {
    const start = new Date(chartStart);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    for (let dt = start.getTime(), count = 0; dt < chartEnd && count < 520; dt += 7 * DAY, count++) {
      const d = new Date(dt);
      const thursday = new Date(dt);
      thursday.setUTCDate(d.getUTCDate() + 3);
      const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4, 12));
      jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7));
      const week = 1 + Math.round((dt - jan4.getTime()) / (7 * DAY));
      const mIdx = thursday.getUTCMonth();
      ticks.push({
        date: Math.max(chartStart, dt),
        next: Math.min(chartEnd, dt + 7 * DAY),
        label: `${copy('week', locale)}${String(week).padStart(2, '0')}`,
        group: `${monthNames[mIdx]}/${thursday.getUTCFullYear()}`,
      });
    }
  } else {
    const startMonth = new Date(chartStart);
    startMonth.setUTCDate(1);
    for (let dt = startMonth.getTime(), count = 0; dt < chartEnd && count < 120; count++) {
      const d = new Date(dt);
      const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12);
      ticks.push({
        date: Math.max(chartStart, dt),
        next: Math.min(chartEnd, next),
        label: monthNames[d.getUTCMonth()],
        group: String(d.getUTCFullYear()),
      });
      dt = next;
    }
  }

  const groupHeaders: { label: string; left: number; right: number }[] = [];
  for (const tick of ticks) {
    const left = panelW + ((tick.date - chartStart) / (chartEnd - chartStart)) * chartW;
    const right = panelW + ((tick.next - chartStart) / (chartEnd - chartStart)) * chartW;
    const prev = groupHeaders.at(-1);
    if (prev && prev.label === tick.group) {
      prev.right = right;
    } else {
      groupHeaders.push({ label: tick.group, left, right });
    }
  }

  const itemBoxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const { event, x, y, size } of milestones.items) {
    itemBoxes.set(event.id, { x: x - size / 2, y: y - size / 2, w: size, h: size });
  }
  for (const row of rows) {
    if (row.kind !== 'activity') continue;
    const s = safeResolve(row.activity.start, plan);
    const e = safeResolve(row.activity.end, plan);
    if (!s || !e) continue;
    const x1 = xPos(s);
    const x2 = xPos(e);
    itemBoxes.set(row.activity.id, { x: x1, y: row.barY, w: Math.max(10, x2 - x1), h: row.barH });
  }
  if (!componentReport) {
    for (const sh of studio.shapes) itemBoxes.set(sh.id, { x: sh.x, y: sh.y, w: sh.w, h: sh.h });
    for (const img of studio.images) itemBoxes.set(img.id, { x: img.x, y: img.y, w: img.w, h: img.h });
    for (const tbl of studio.tables) itemBoxes.set(tbl.id, { x: tbl.x, y: tbl.y, w: tbl.w, h: tbl.h });
  }

  const prims: StudioPrimitive[] = [];
  const bgVisible = isLayerVisible(doc, 'background');
  const pageFill = bgVisible ? safeHex(bg.color, '#FFFFFF') : '#FFFFFF';
  const headerColor = safeHex(bg.headerColor, '#152D83');
  const gridColor = safeHex(bg.gridColor, '#E2E8F0');

  // 1. Canvas background
  prims.push({ k: 'rect', x: 0, y: 0, w: svgW, h: svgH, fill: pageFill });

  // 2. Top-left white brand block (enlarged Stellantis logo + Responsável + Update, NO "Marco / Atividade")
  if (!componentReport) {
    const logoW = Math.max(60, Math.min(panelW - 16, 224));
    const logoH = Math.min(52, Math.round(logoW / 3.6));
    const logoX = Math.round((panelW - logoW) / 2);
    const logoY = 6;
    prims.push({ k: 'rect', x: 0, y: 0, w: panelW, h: axisBottom, fill: '#FFFFFF' });
    prims.push({ k: 'line', x1: 0, y1: axisBottom, x2: panelW, y2: axisBottom, stroke: '#E2E8F0', w: 1 });
    prims.push({ k: 'img', x: logoX, y: logoY, w: logoW, h: logoH });

    const responsibleStr = `${copy('responsible', locale)}: ${doc.meta.responsible || plan.ownerId || '—'}`;
    const updateStr = `${copy('update', locale)}: ${doc.meta.lastUpdate || plan.updatedAt.slice(0, 10) || '—'}`;
    prims.push({
      k: 'text',
      x: 12,
      y: logoY + logoH + 17,
      s: fitText(responsibleStr, fs(10.5), panelW - 24),
      size: fs(10.5),
      weight: 600,
      fill: '#152D83',
      anchor: 'start',
    });
    prims.push({
      k: 'text',
      x: 12,
      y: logoY + logoH + 32,
      s: fitText(updateStr, fs(10.5), panelW - 24),
      size: fs(10.5),
      weight: 600,
      fill: '#334155',
      anchor: 'start',
    });

    // 3. Top-right Stellantis blue banner
    prims.push({ k: 'rect', x: panelW, y: 0, w: chartW, h: headerH, fill: headerColor });
    const stripeFill = shadeColor(headerColor, 0.24);
    prims.push({
      k: 'poly',
      pts: [
        [svgW - 58, 0],
        [svgW - 44, 0],
        [svgW - 62, headerH],
        [svgW - 76, headerH],
      ],
      fill: stripeFill,
      stroke: stripeFill,
    });
    prims.push({
      k: 'poly',
      pts: [
        [svgW - 32, 0],
        [svgW - 18, 0],
        [svgW - 36, headerH],
        [svgW - 50, headerH],
      ],
      fill: stripeFill,
      stroke: stripeFill,
    });
    prims.push({
      k: 'text',
      x: panelW + chartW / 2,
      y: headerH / 2 + 5.5,
      s: plan.name,
      size: fs(17),
      weight: 700,
      fill: '#FFFFFF',
      anchor: 'middle',
    });
  }

  // 4. Year/Month group headers & tick columns
  for (const grp of groupHeaders) {
    const gw = Math.max(1, grp.right - grp.left);
    prims.push({ k: 'rect', x: grp.left, y: headerH, w: gw, h: yearH, fill: '#EEF2F8', stroke: '#CBD5E1', sw: 0.8 });
    if (!componentReport || gw >= grp.label.length * fs(12) * 0.58) prims.push({
      k: 'text',
      x: (grp.left + grp.right) / 2,
      y: headerH + yearH / 2 + 4,
      s: grp.label,
      size: fs(12),
      weight: 700,
      fill: '#152D83',
      anchor: 'middle',
    });
  }

  ticks.forEach((tick, idx) => {
    const left = panelW + ((tick.date - chartStart) / (chartEnd - chartStart)) * chartW;
    const right = panelW + ((tick.next - chartStart) / (chartEnd - chartStart)) * chartW;
    const colW = Math.max(1, right - left);
    if (bgVisible && bg.stripedMonths !== false && idx % 2 === 1) {
      prims.push({ k: 'rect', x: left, y: axisBottom, w: colW, h: svgH - axisBottom, fill: '#F8FAFC' });
    }
    prims.push({ k: 'rect', x: left, y: headerH + yearH, w: colW, h: monthH, fill: '#FFFFFF', stroke: '#E2E8F0', sw: 0.7 });
    if (bgVisible && bg.showGrid !== false) {
      prims.push({ k: 'line', x1: left, y1: axisBottom, x2: left, y2: svgH, stroke: gridColor, w: 0.7 });
    }
    if (!componentReport || colW >= tick.label.length * fs(11) * 0.58) prims.push({
      k: 'text',
      x: (left + right) / 2,
      y: headerH + yearH + monthH / 2 + 4,
      s: tick.label,
      size: fs(11),
      weight: 600,
      fill: '#475569',
      anchor: 'middle',
    });
  });

  // 5. Milestone band
  prims.push({ k: 'rect', x: panelW, y: axisBottom, w: chartW, h: bodyTop - axisBottom, fill: '#F8FAFC' });
  prims.push({ k: 'line', x1: 0, y1: bodyTop, x2: svgW, y2: bodyTop, stroke: '#E2E8F0', w: 1 });
  if (!componentReport) prims.push({ k: 'line', x1: panelW, y1: milestoneLineY, x2: svgW, y2: milestoneLineY, stroke: '#CBD5E1', w: 1 });

  // 6. Today reference indicator
  if (showToday) {
    const todayX = xPos(todayIso);
    const labelX = Math.max(24, Math.min(svgW - 24, todayX));
    const y = axisBottom + (componentReport ? 1 : 3);
    prims.push({ k: 'line', x1: todayX, y1: componentReport ? axisBottom : axisBottom + 18, x2: todayX, y2: svgH - 8, stroke: '#EF4444', w: 1.6, dash: '5 4' });
    prims.push({ k: 'rect', x: (componentReport ? labelX : todayX) - 24, y, w: 48, h: componentReport ? 14 : 18, rx: componentReport ? 7 : 9, fill: '#EF4444' });
    prims.push({
      k: 'text',
      x: componentReport ? labelX : todayX,
      y: y + (componentReport ? 10.5 : 12.5),
      s: 'Today',
      size: 10,
      weight: 700,
      fill: '#FFFFFF',
      anchor: 'middle',
    });
  }

  // 7. Group blocks and activity row guides
  for (const row of rows) {
    if (row.kind === 'activity') {
      prims.push({ k: 'line', x1: panelW, y1: row.y + row.h, x2: panelW + chartW, y2: row.y + row.h, stroke: '#F1F5F9', w: 0.8 });
      continue;
    }
    if (componentReport) continue;
    const fill = safeHex(row.component.color, '#1B3584');
    prims.push({ k: 'rect', x: 12, y: row.y + 3, w: panelW - 24, h: row.h - 6, rx: 3, fill });
    prims.push({ k: 'text', x: panelW / 2, y: row.labelY + 4, s: fitText(row.component.name, fs(12), panelW - 36),
      size: fs(12), weight: 700, fill: studioContrastText(fill), anchor: 'middle' });
  }

  // Left-panel divider
  if (!componentReport) prims.push({ k: 'line', x1: panelW, y1: axisBottom, x2: panelW, y2: svgH, stroke: '#CBD5E1', w: 1.2 });

  const milestoneGuides = () => {
    for (const { event, x, y, size } of milestones.items) {
      if (event.showLine !== false) {
        prims.push({
          k: 'line',
          x1: x,
          y1: y + size / 2 + 2,
          x2: x,
          y2: svgH - 8,
          stroke: safeHex(event.lineColor, '#152D83'),
          w: 1.3,
          ...(event.lineStyle === 'solid' ? {} : { dash: '4 4' }),
          ...(event.opacity != null && event.opacity < 1 ? { opacity: event.opacity } : {}),
        });
      }
    }
  };
  if (componentReport) milestoneGuides();

  // 8. User-ordered Studio layers
  const emitLayer = (key: StudioLayerKey) => {
    if (!isLayerVisible(doc, key)) return;
    if (componentReport && key !== 'milestones' && key !== 'activities' && key !== 'dependencies') return;

    if (key === 'milestones') {
      if (!componentReport) milestoneGuides();
      for (const { event, x, y, size, font, label, labelY, labelX, anchor } of milestones.items) {
        const fill = safeHex(event.lineColor, '#152D83');
        prims.push({ k: 'poly', pts: milestonePolygon(event.shape, x, y, size), fill, stroke: event.showBorder !== false ? safeHex(event.borderColor, fill) : fill });
        prims.push({ k: 'text', x: labelX, y: labelY, s: label, size: font, weight: 700, fill, anchor });
      }
      return;
    }

    if (key === 'activities') {
      for (const row of rows) {
        if (row.kind !== 'activity') continue;
        const act = row.activity;
        const s = safeResolve(act.start, plan);
        const e = safeResolve(act.end, plan);
        if (!s || !e) continue;
        const x1 = xPos(s);
        const x2 = xPos(e);
        const barW = Math.max(10, x2 - x1);
        const look = activityPresentation(doc.meta, act.status);
        const fill = safeHex(act.fillColor || look.fill, '#C5D2F2');
        const stroke = safeHex(act.borderColor || look.stroke, '#5D76B8');
        const rx = act.cornerRadius ?? 6;
        const progress = Math.max(0, Math.min(100, act.progress ?? 0));
        const fontSize = fs(act.fontSize || 11);
        const textFill = safeHex(act.textColor, studioContrastText(fill));

        prims.push({
          k: 'rect',
          id: act.id,
          x: x1,
          y: row.barY,
          w: barW,
          h: row.barH,
          rx,
          fill,
          stroke,
          sw: act.borderWidth ?? 1.2,
        });

        if (progress > 0) {
          const pw = Math.max(0, ((barW - 2) * progress) / 100);
          if (pw > 0) {
            prims.push({
              k: 'rect',
              x: x1 + 1,
              y: row.barY + row.barH - 5,
              w: pw,
              h: 4,
              rx: 2,
              fill: shadeColor(stroke, -0.15),
            });
          }
        }

        if (barW > 36) {
          const tx = act.textAlign === 'left' ? x1 + 8 : act.textAlign === 'right' ? x1 + barW - 8 : x1 + barW / 2;
          const anchor = act.textAlign === 'left' ? 'start' : act.textAlign === 'right' ? 'end' : 'middle';
          const chars = Math.max(3, Math.floor(barW / Math.max(4, 7 * fontScale)));
          prims.push({
            k: 'text',
            x: tx,
            y: row.barY + row.barH / 2 + fontSize * 0.35,
            s: act.name.slice(0, chars),
            size: fontSize,
            weight: 700,
            fill: textFill,
            anchor,
          });
        }

        for (const delay of act.delays) {
          const ds = parseMid(delay.start);
          const de = parseMid(delay.end);
          if (!Number.isFinite(ds) || !Number.isFinite(de) || de < ds) continue;
          const dx = xPos(delay.start);
          const dw = Math.max(6, xPos(delay.end) - dx);
          pushDashedRect(prims, dx, row.barY, dw, row.barH, '#D83D48', 2, '6 4');
          const delayDays = Math.max(1, Math.round((de - ds) / DAY));
          if (dw >= 28) {
            prims.push({
              k: 'text',
              x: dx + dw / 2,
              y: row.barY + row.barH / 2 + 3.5,
              s: `+${delayDays}d`,
              size: fs(9.5),
              weight: 700,
              fill: '#D83D48',
              anchor: 'middle',
            });
          }
        }

        for (const marker of act.markers) {
          const mDate = marker.when ? safeResolve(marker.when, plan) : null;
          if (!mDate) continue;
          const mMs = parseMid(mDate);
          if (mMs < chartStart || mMs > chartEnd) continue;
          const mx = xPos(mDate);
          const mCol = safeHex(marker.color, '#243782');
          const md = new Date(mMs);
          const dateLabel = `${String(md.getUTCDate()).padStart(2, '0')}/${monthNames[md.getUTCMonth()]}/${md.getUTCFullYear()}`;
          prims.push({
            k: 'poly',
            pts: [
              [mx - 5, row.barY - 9],
              [mx + 5, row.barY - 9],
              [mx, row.barY - 1],
            ],
            fill: mCol,
            stroke: mCol,
          });
          prims.push({
            k: 'text',
            x: mx,
            y: row.barY - 21,
            s: marker.label,
            size: 9,
            weight: 700,
            fill: mCol,
            anchor: 'middle',
          });
          prims.push({
            k: 'text',
            x: mx,
            y: row.barY - 11,
            s: dateLabel,
            size: 8.5,
            weight: 500,
            fill: mCol,
            anchor: 'middle',
          });
        }

        for (const icon of act.icons || []) {
          const iDate = safeResolve(icon.when, plan);
          if (!iDate) continue;
          const iMs = parseMid(iDate);
          if (iMs < chartStart || iMs > chartEnd) continue;
          const ix = xPos(iDate);
          const iy = row.barY + (icon.offsetY ?? -18);
          const opt = ICON_OPTIONS.find(o => o.kind === icon.kind);
          const iCol = safeHex(icon.color || opt?.color, '#243782');
          const pathStr = ICON_PATHS[icon.kind];
          if (pathStr) {
            for (const pts of iconContoursScaled(pathStr, ix - 10, iy - 10, 0.83)) {
              prims.push({ k: 'poly', role: 'activity-icon', iconId: icon.id, iconKind: icon.kind, pts, fill: iCol, stroke: iCol });
            }
          }
          if (icon.kind === 'pin' || icon.label) {
            const wk = isoWeek(iDate);
            const iconText =
              icon.kind === 'pin'
                ? wk
                  ? `${locale === 'pt-BR' ? 'Sem' : locale === 'it' ? 'Sett' : 'Wk'} ${wk.week}`
                  : ''
                : icon.label || '';
            if (iconText) {
              prims.push({
                k: 'text',
                role: 'activity-icon-label',
                x: ix,
                y: iy - 12,
                s: iconText,
                size: 9,
                weight: 700,
                fill: iCol,
                anchor: 'middle',
              });
            }
          }
        }
      }
      return;
    }

    if (key === 'dependencies') {
      for (const dep of studio.dependencies as StudioDependency[]) {
        const from = itemBoxes.get(dep.fromId);
        const to = itemBoxes.get(dep.toId);
        if (!from || !to) continue;
        const x1 = dep.type.startsWith('F') ? from.x + from.w : from.x;
        const y1 = from.y + from.h / 2;
        const x2 = dep.type.endsWith('S') ? to.x : to.x + to.w;
        const y2 = to.y + to.h / 2;
        const midX = x1 + (x2 >= x1 ? 14 : -14);
        const col = safeHex(dep.color, '#64748B');
        const sw = dep.strokeWidth ?? 1.5;
        const dash = dep.dashed ? '5 4' : undefined;
        prims.push(
          { k: 'line', x1, y1, x2: midX, y2: y1, stroke: col, w: sw, dash },
          { k: 'line', x1: midX, y1, x2: midX, y2, stroke: col, w: sw, dash },
          { k: 'line', x1: midX, y1: y2, x2, y2, stroke: col, w: sw, dash },
        );
        const dir = x2 >= midX ? 1 : -1;
        prims.push({
          k: 'poly',
          pts: [
            [x2, y2],
            [x2 - 6 * dir, y2 - 3.5],
            [x2 - 6 * dir, y2 + 3.5],
          ],
          fill: col,
          stroke: col,
        });
        if (dep.label) {
          prims.push({
            k: 'text',
            x: (x1 + x2) / 2,
            y: (y1 + y2) / 2 - 4,
            s: dep.label,
            size: 9,
            weight: 600,
            fill: col,
            anchor: 'middle',
          });
        }
      }
      return;
    }

    if (key === 'shapes') {
      for (const sh of studio.shapes as StudioShape[]) {
        const fill = safeHex(sh.fill, '#EFF6FF');
        const stroke = safeHex(sh.stroke, '#2563EB');
        const sw = sh.strokeWidth ?? 1.5;
        const cx = sh.x + sh.w / 2;
        const cy = sh.y + sh.h / 2;
        if (isLineShape(sh)) {
          const { p1, p2 } = lineEndpoints(sh);
          const width = Math.max(2, sw);
          const lineStyle = sh.lineStyle ?? 'solid';
          prims.push({ k: 'line', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke, w: width, dash: lineDashArray(lineStyle, width), lineStyle });
          if (sh.kind === 'arrow') {
            prims.push({ k: 'poly', pts: arrowHeadPoints(p1, p2, width).map(p => [p.x, p.y]), fill: stroke, stroke });
          }
          if (sh.arrowStart) {
            prims.push({ k: 'poly', pts: arrowHeadPoints(p2, p1, width).map(p => [p.x, p.y]), fill: stroke, stroke });
          }
        } else if (sh.kind === 'ellipse') {
          prims.push({ k: 'poly', pts: ellipsePts(cx, cy, sh.w / 2, sh.h / 2), fill, stroke });
        } else if (sh.kind === 'diamond') {
          prims.push({
            k: 'poly',
            pts: [
              [cx, sh.y],
              [sh.x + sh.w, cy],
              [cx, sh.y + sh.h],
              [sh.x, cy],
            ],
            fill,
            stroke,
          });
        } else {
          prims.push({ k: 'rect', x: sh.x, y: sh.y, w: sh.w, h: sh.h, rx: sh.kind === 'roundRect' ? 8 : 0, fill, stroke, sw });
        }
        if (sh.label) {
          const fs = sh.fontSize || 12;
          prims.push({
            k: 'text',
            x: cx,
            y: cy + fs * 0.35,
            s: sh.label,
            size: fs,
            weight: 600,
            fill: safeHex(sh.textColor, '#1E293B'),
            anchor: 'middle',
          });
        }
      }
      return;
    }

    if (key === 'texts') {
      for (const note of (doc.annotations ?? []) as TimelineAnnotation[]) {
        if (!note.date || !Number.isFinite(parseMid(note.date))) continue;
        const x = xPos(note.date);
        const y = bodyTop + Math.max(0, Math.min(1, note.y)) * Math.max(100, svgH - bodyTop - 28);
        const fs = note.fontSize || 12;
        const col = safeHex(note.color, '#1E293B');
        if (note.backgroundColor && /^#[0-9A-Fa-f]{6}$/.test(note.backgroundColor.trim())) {
          const boxW = Math.max(88, note.text.length * fs * 0.58 + 16);
          const boxH = Math.max(22, fs * 1.75);
          prims.push({
            k: 'rect',
            x: x - 8,
            y: y - boxH / 2,
            w: boxW,
            h: boxH,
            rx: 5,
            fill: safeHex(note.backgroundColor, '#FFFFFF'),
            stroke: safeHex(note.borderColor, '#CBD5E1'),
            sw: note.borderWidth ?? 1,
          });
        }
        note.text.split('\n').forEach((line, idx) => {
          prims.push({
            k: 'text',
            x,
            y: y + fs * 0.35 + idx * (fs * 1.25),
            s: line,
            size: fs,
            weight: note.fontWeight === 'bold' ? 700 : 500,
            fill: col,
            anchor: note.align === 'center' ? 'middle' : note.align === 'right' ? 'end' : 'start',
          });
        });
      }
      return;
    }

    if (key === 'tables') {
      for (const tbl of studio.tables as StudioTable[]) {
        const rowsCount = Math.max(1, tbl.rows.length + 1);
        const colsCount = Math.max(1, tbl.headers.length);
        const rowHeight = tbl.h / rowsCount;
        const colW = tbl.w / colsCount;
        const fs = tbl.fontSize || 11;
        const headerBg = safeHex(tbl.headerBg, '#152D83');
        const borderCol = safeHex(tbl.borderColor, '#CBD5E1');
        prims.push({ k: 'rect', x: tbl.x, y: tbl.y, w: tbl.w, h: tbl.h, rx: 6, fill: '#FFFFFF', stroke: borderCol, sw: 1 });
        prims.push({ k: 'rect', x: tbl.x, y: tbl.y, w: tbl.w, h: rowHeight, fill: headerBg });
        tbl.headers.forEach((h, ci) => {
          prims.push({
            k: 'text',
            x: tbl.x + ci * colW + 8,
            y: tbl.y + rowHeight / 2 + fs * 0.35,
            s: h,
            size: fs,
            weight: 700,
            fill: '#FFFFFF',
            anchor: 'start',
          });
        });
        tbl.rows.forEach((rowCells, ri) => {
          const ry = tbl.y + (ri + 1) * rowHeight;
          prims.push({ k: 'rect', x: tbl.x, y: ry, w: tbl.w, h: rowHeight, fill: ri % 2 === 1 ? '#F8FAFC' : '#FFFFFF', stroke: borderCol, sw: 0.6 });
          rowCells.forEach((cell, ci) => {
            prims.push({
              k: 'text',
              x: tbl.x + ci * colW + 8,
              y: ry + rowHeight / 2 + fs * 0.35,
              s: cell,
              size: fs,
              weight: 500,
              fill: '#1E293B',
              anchor: 'start',
            });
          });
        });
        for (let ci = 1; ci < colsCount; ci++) {
          prims.push({ k: 'line', x1: tbl.x + ci * colW, y1: tbl.y, x2: tbl.x + ci * colW, y2: tbl.y + tbl.h, stroke: borderCol, w: 0.8 });
        }
      }
    }
  };

  [...layers].reverse().forEach(layer => emitLayer(layer.key));

  // 9. Top-left Legend card (under Update:, or custom mouse position from meta.legend.box)
  if (showCanvasLegend) {
    const lx = legendX;
    const ly = legendY;
    const lw = legendW;
    const headerBandH = Math.round(18 * legendScale);
    const lFont = Math.round(9.8 * legendScale * 10) / 10;
    const swW = Math.round(12 * legendScale);
    const swH = Math.round(9 * legendScale);
    prims.push({ k: 'rect', x: lx, y: ly, w: lw, h: legendBoxH, rx: 6, fill: '#FFFFFF', stroke: '#CBD5E1', sw: 1 });
    prims.push({ k: 'rect', x: lx + 1, y: ly + 1, w: lw - 2, h: headerBandH - 1, rx: 4, fill: '#EEF2F8' });
    prims.push({ k: 'line', x1: lx, y1: ly + headerBandH, x2: lx + lw, y2: ly + headerBandH, stroke: '#CBD5E1', w: 0.8 });
    prims.push({
      k: 'text',
      x: lx + lw / 2,
      y: ly + headerBandH / 2 + lFont * 0.35,
      s: fitText(legendTitle, lFont, lw - 20),
      size: lFont,
      weight: 700,
      fill: '#152D83',
      anchor: 'middle',
    });
    legendItems.forEach((item, idx) => {
      const rowY = ly + legendHeaderH + idx * legendRowH;
      prims.push({
        k: 'rect',
        x: lx + 8,
        y: rowY + Math.max(1, (legendRowH - swH) / 2),
        w: swW,
        h: swH,
        rx: 2,
        fill: safeHex(item.fill, '#C5D2F2'),
        stroke: safeHex(item.stroke, '#5D76B8'),
        sw: 1.1,
      });
      prims.push({
        k: 'text',
        x: lx + 14 + swW,
        y: rowY + legendRowH / 2 + lFont * 0.35,
        s: fitText(item.label, lFont, lw - 20 - swW),
        size: lFont,
        weight: 600,
        fill: '#1E293B',
        anchor: 'start',
      });
    });
  }

  // 10. Subtle product signature at bottom-right
  prims.push({
    k: 'text',
    x: svgW - 10,
    y: svgH - 6,
    s: `${plan.classification} · ${PRODUCT_NAME}`,
    size: 8,
    fill: '#64748B',
    anchor: 'end',
  });

  return { width: svgW, height: svgH, prims };
}

export function injectStudioSvgImages(svg: string, plan: Plan): string {
  const doc = plan.document;
  if (!isLayerVisible(doc, 'images')) return svg;
  const images = getStudioData(doc).images.filter(img => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(img.data));
  if (!images.length) return svg;
  const tags = images
    .map(
      img =>
        `<image x="${img.x.toFixed(2)}" y="${img.y.toFixed(2)}" width="${img.w.toFixed(2)}" height="${img.h.toFixed(2)}" preserveAspectRatio="xMidYMid meet" href="${img.data}" xlink:href="${img.data}" opacity="${img.opacity ?? 1}"/>`,
    )
    .join('');
  return svg.replace('</svg>', `${tags}</svg>`);
}
