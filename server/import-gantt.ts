import type { Activity, Component, ImportItem } from '../shared/types.js';
import { blankDocument, uid } from './domain.js';
import type { ParsedScheduleResult } from './import-parser.js';
import type { VisualLabel } from './import-ocr.js';

const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const localMonths = { fev: 'feb', abr: 'apr', mai: 'may', ago: 'aug', set: 'sep', out: 'oct', dez: 'dec' };
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const midX = (label: VisualLabel) => label.x + label.w / 2;
const midY = (label: VisualLabel) => label.y + label.h / 2;
const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const monthIndex = (text: string) => {
  const key = normalize(text).slice(0, 3);
  return months.indexOf(localMonths[key as keyof typeof localMonths] ?? key);
};

export function extractGantt(
  { width, height, data }: { width: number; height: number; data: Uint8ClampedArray },
  labels: VisualLabel[], page: number, ref: string, extractedText: string,
): ParsedScheduleResult | undefined {
  const rows: VisualLabel[][] = [];
  for (const label of [...labels].sort((a, b) => midY(a) - midY(b))) {
    const row = rows.at(-1);
    if (row && Math.abs(midY(row[0]) - midY(label)) <= Math.max(4, row[0].h * 0.45)) row.push(label);
    else rows.push([label]);
  }
  const monthRows = rows.map(row => row.filter(l => monthIndex(l.text) >= 0 && /^[\p{L}.]+$/u.test(l.text)));
  const grid = monthRows.reduce<VisualLabel[]>((best, row) => row.length > best.length ? row : best, []);
  if (grid.length < 6) return;
  grid.sort((a, b) => midX(a) - midX(b));
  const gaps = grid.slice(1).flatMap((label, i) => {
    const distance = (monthIndex(label.text) - monthIndex(grid[i].text) + 12) % 12;
    return distance > 0 && distance <= 2 ? [(midX(label) - midX(grid[i])) / distance] : [];
  });
  if (gaps.length < 4) return;
  const step = median(gaps);
  if (step < 12 || gaps.filter(gap => Math.abs(gap - step) < step * 0.22).length < 4) return;
  const origin = median(grid.map(label => midX(label) - Math.round((midX(label) - midX(grid[0])) / step) * step));
  const column = (x: number) => Math.round((x - origin) / step);
  const axisY = median(grid.map(midY));
  const yearLabels = labels.filter(l => /^(19|20|21)\d{2}$/.test(l.text.trim()) && midY(l) < axisY && axisY - midY(l) < step * 2);
  const bases = yearLabels.flatMap(label => {
    const nearest = grid.reduce((a, b) => Math.abs(midX(a) - midX(label)) < Math.abs(midX(b) - midX(label)) ? a : b);
    if (Math.abs(midX(nearest) - midX(label)) > step * 1.2) return [];
    return [Number(label.text) * 12 + monthIndex(nearest.text) - column(midX(nearest))];
  });
  if (!bases.length) return;
  const base = bases.find(candidate => bases.filter(value => value === candidate).length > bases.length / 2);
  if (base === undefined) return;
  const endColumn = column(midX(grid.at(-1)!));
  const left = origin - step / 2;
  const right = origin + (endColumn + 0.5) * step;
  const dateAt = (x: number) => {
    const offset = Math.max(0, Math.min(endColumn + 0.9999, (x - left) / step));
    const n = Math.floor(offset), absolute = base + n;
    const year = Math.floor(absolute / 12), month = absolute % 12;
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, 1 + Math.floor((offset - n) * days))).toISOString().slice(0, 10);
  };

  const colorAt = (x: number, y: number) => {
    const i = 4 * (Math.round(y) * width + Math.round(x));
    return [data[i], data[i + 1], data[i + 2]];
  };
  const colored = (rgb: number[], dark: boolean) => {
    const low = Math.min(...rgb), high = Math.max(...rgb);
    return high - low >= 24 && (dark ? low < 112 && high < 225 : low >= 132 && low < 244);
  };
  const spanAt = (x: number, y: number, dark: boolean) => {
    const color = colorAt(x, y);
    if (!colored(color, dark)) return;
    const matches = (pixel: number) => colorAt(pixel, y).every((v, i) => Math.abs(v - color[i]) <= 12);
    let start = Math.round(x), end = start;
    while (start > 0 && matches(start - 1)) start--;
    while (end < width - 1 && matches(end + 1)) end++;
    return { start, end, color };
  };
  const phrases = rows.flatMap(row => {
    const joined: VisualLabel[] = [];
    for (const label of row.sort((a, b) => a.x - b.x)) {
      const prev = joined.at(-1);
      if (prev && label.x - prev.x - prev.w < Math.min(label.h, prev.h) * 0.85) {
        prev.w = label.x + label.w - prev.x;
        prev.text += ' ' + label.text;
      } else joined.push({ ...label });
    }
    return joined;
  });
  const schedule = blankDocument();
  const items: ImportItem[] = [];
  const lanes: { component: Component; top: number; bottom: number }[] = [];
  const notes = ['As datas do gráfico foram estimadas pela posição no eixo de meses. Confira os dias antes de salvar.'];
  const source = (item: string, confidence: number) => ({ kind: 'import' as const, ref, page, item, confidence });
  const addItem = (id: string, kind: ImportItem['kind'], label: string, provenance: ImportItem['source'], issues: string[] = []) => {
    items.push({ id, kind, label, source: provenance, accepted: issues.length === 0, issues });
  };
  const body = phrases.filter(label => midY(label) > axisY + label.h && midY(label) < height - label.h && /\p{L}/u.test(label.text));
  for (const label of body.filter(label => midX(label) < left - step * 0.25)) {
    const span = spanAt(label.x - label.h * 0.6, midY(label), true);
    if (!span || span.end - span.start < step * 1.2 || span.end > left + step * 0.2) continue;
    const component = { id: uid('component'), name: label.text.slice(0, 300), order: lanes.length };
    const sampleX = span.start + (span.end - span.start) * 0.15;
    const matches = (y: number) => colorAt(sampleX, y).every((v, i) => Math.abs(v - span.color[i]) <= 12);
    let top = Math.round(midY(label)), bottom = top;
    while (top > 0 && matches(top - 1)) top--;
    while (bottom < height - 1 && matches(bottom + 1)) bottom++;
    lanes.push({ component, top, bottom });
    schedule.components.push(component);
    addItem(component.id, 'component', component.name, source('Raia do gráfico', 0.8));
  }
  let firstBarY = Infinity;
  for (const label of body.filter(label => midX(label) >= left && midX(label) <= right)) {
    const candidates = [-0.65, -0.48, 0.48, 0.65].flatMap(offset => {
      const span = spanAt(midX(label), midY(label) + label.h * offset, false);
      return span && span.end - span.start >= Math.max(label.w * 0.86, step * 0.28) &&
        span.end - span.start < (right - left) * 0.8 && span.start >= left - step * 0.12 &&
        span.end < right + step * 0.22 ? [span] : [];
    });
    if (!candidates.length) continue;
    const bar = candidates.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    firstBarY = Math.min(firstBarY, midY(label));
    const lane = lanes.find(l => midY(label) >= l.top && midY(label) <= l.bottom);
    const component = lane?.component ?? schedule.components.find(c => c.name === 'Importado') ??
      { id: uid('component'), name: 'Importado', order: schedule.components.length };
    if (!schedule.components.includes(component)) {
      schedule.components.push(component);
      addItem(component.id, 'component', component.name, source('Raia do gráfico', 0.8));
    }
    const [r, g, b] = bar.color;
    const status: Activity['status'] = r > g + 22 && r > b + 22 ? 'delayed'
      : g > r + 20 ? 'concluded'
      : r > b + 35 && g > b + 25 ? (r > g + 28 ? 'concluded_delay' : 'ongoing') : 'planned';
    const provenance = source('Barra do gráfico · datas estimadas', 0.7);
    const start = dateAt(bar.start), end = dateAt(bar.end);
    const overlap = schedule.activities.filter(a => a.componentId === component.id && a.start.kind === 'absolute' &&
      a.end.kind === 'absolute' && a.start.date <= end && start <= a.end.date);
    let activityLane = 0;
    while (overlap.some(a => a.lane === activityLane)) activityLane++;
    const activity: Activity = {
      id: uid('activity'), componentId: component.id, name: label.text.slice(0, 300),
      start: { kind: 'absolute', date: start }, end: { kind: 'absolute', date: end },
      status, lane: activityLane, markers: [], delays: [], source: provenance,
    };
    schedule.activities.push(activity);
    addItem(activity.id, 'activity', activity.name, provenance);
  }
  const markerSamples: { x: number; y: number; w: number }[] = [];
  const addMilestone = (label: string, x: number, color: number[], issues: string[] = []) => {
    const provenance = source('Marco do gráfico · data estimada', issues.length ? 0.5 : 0.7);
    const id = uid('event');
    const code = /^(sop|sopm)$/.test(normalize(label)) ? normalize(label).toUpperCase() : undefined;
    const lineColor = '#' + color.map(channel => channel.toString(16).padStart(2, '0')).join('');
    schedule.events.push({ id, label: label.slice(0, 300), code, kind: 'milestone', when: { kind: 'absolute', date: dateAt(x) },
      showLine: true, lineStyle: 'dashed', lineColor, shape: 'diamond', source: provenance });
    addItem(id, 'event', label, provenance, issues);
  };
  for (const label of body.filter(l => midX(l) >= left && midX(l) <= right && midY(l) < firstBarY)) {
    if (/^(today|hoje)$/.test(normalize(label.text))) continue;
    const x = midX(label);
    const marks = [0.9, 1.15, 1.4, 1.65, 1.9, 2.15].flatMap(offset => {
      const y = midY(label) + label.h * offset;
      const span = spanAt(x, y, true);
      return span && span.end - span.start >= label.h * 0.35 && span.end - span.start <= label.h * 2.5 ? [{ ...span, y }] : [];
    });
    if (!marks.length) continue;
    const mark = marks.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    const center = (mark.start + mark.end) / 2;
    markerSamples.push({ x: center, y: mark.y, w: mark.end - mark.start });
    addMilestone(label.text, center, mark.color);
  }
  if (markerSamples.length >= 3) {
    const y = median(markerSamples.map(mark => mark.y));
    const w = median(markerSamples.map(mark => mark.w));
    for (let x = Math.max(0, Math.round(left)); x < Math.min(right, width); x++) {
      const mark = spanAt(x, y, true);
      if (!mark) continue;
      x = mark.end;
      const center = (mark.start + mark.end) / 2;
      const markWidth = mark.end - mark.start;
      if (markWidth < w * 0.65 || markWidth > w * 1.4 || markerSamples.some(sample => Math.abs(sample.x - center) < w)) continue;
      const tip = spanAt(center, y - w * 0.25, true);
      if (tip && tip.end - tip.start < markWidth * 0.85) {
        addMilestone('Marco sem rótulo', center, mark.color, ['Símbolo de marco identificado. Confira e informe o nome visível no original.']);
      }
    }
  }
  if (!schedule.activities.length && schedule.events.length < 2) return;
  schedule.meta.chartStart = dateAt(left);
  schedule.meta.chartEnd = dateAt(right);
  const title = phrases.filter(l => midY(l) < axisY - grid[0].h && midX(l) >= left && /\p{L}/u.test(l.text))
    .sort((a, b) => b.h - a.h || b.w - a.w)[0];
  const sop = schedule.events.find(e => e.code && e.when.kind === 'absolute');
  return { document: schedule, items, warnings: notes, sopDate: sop?.when.kind === 'absolute' ? sop.when.date : '',
    suggestedName: title?.text.slice(0, 160), extractedText, requiresModel: false };
}
