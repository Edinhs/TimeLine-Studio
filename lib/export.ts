import type { OprCard, Plan } from '../shared/types';
import { PRODUCT_NAME } from '../shared/brand';
import { resolveAnchor } from '../shared/time';
import { LEGEND_STATUSES, legendSettings, milestoneLineColor } from '../shared/presentation';
import { ICON_OPTIONS, ICON_PATHS } from '../shared/activity-icons';
import { presentationPages, formatReportDate, slideBoxLayer, reportBoxStatusScale } from '../shared/opr';
import type { PresentationSources } from '../shared/opr-types';
import { defaultSlideScene, isSlideElementVisible, presentationSlideScene } from '../shared/slide-scene';
import { slideConnection } from '../shared/slide-connection';
import type { Locale } from '../shared/locale';
import { presentationText as copy, presentationClassification, presentationFooter, PRESENTATION_MONTHS } from '../shared/presentation-language';
import type { SlideElement } from '../shared/slide-types';
import { PRESENTATION_STYLE, coverTitleFontSize, fitPresentationGraphic, presentationNextSteps, presentationResponsible, presentationSettings, presentationStepRows } from '../shared/presentation-layout';
import presentationTemplate from './presentation-template.json';
import * as Legacy from './legacy-engine.mjs';
import { buildStudioDisplayList, injectStudioSvgImages } from './studio-export';
export { buildStudioDisplayList } from './studio-export';

// The legacy engine has a stable JSON API, independently from the new storage model.
const engine = Legacy as unknown as Record<string, (...args: any[]) => any>;
export type ExportFormat = 'json' | 'csv' | 'svg' | 'png' | 'pdf' | 'xlsx' | 'pptx';
interface Primitive { k: string; [key: string]: any }
interface DisplayList { width: number; height: number; prims: Primitive[] }
const anchorDate = (anchor: Parameters<typeof resolveAnchor>[0], plan: Plan) => resolveAnchor(anchor, plan.document, plan.sopDate);

// Only the built-in M/L/Z paths are translated, never document-supplied SVG.
function iconContours(path:string):number[][][] {
  return path.split(/Z/i).filter(Boolean).map(contour => {
    const numbers=contour.match(/-?\d+(?:\.\d+)?/g)?.map(Number)||[];
    return Array.from({length:numbers.length/2},(_,i)=>[numbers[i*2],numbers[i*2+1]]);
  });
}

export function toLegacyPlan(plan: Plan, locale?: Locale): any {
  const d = plan.document;
  const previous = d.legacyPayload && typeof d.legacyPayload === 'object' ? structuredClone(d.legacyPayload) as any : {};
  const status: Record<string, string> = { planned: 'ontime', ongoing: 'attention', attention: 'attention', delayed: 'delayed', concluded: 'concluded', concluded_delay: 'concluded_delay' };
  const legend = legendSettings(d.meta);
  const oldStatuses = d.meta.legend?.statuses as Record<string, unknown> | undefined;
  return {
    ...previous, schema_version: '1.13',
    project: {
      ...previous.project, name: plan.name, classification: plan.classification, owner: d.meta.responsible || plan.ownerId,
      ...(locale ? { presentation_locale: locale } : {}),
      last_update: d.meta.lastUpdate || plan.updatedAt.slice(0, 10),
      chart_start: d.meta.chartStart, chart_end: d.meta.chartEnd,
      axis_mode: d.meta.axisMode, show_today_line: d.meta.showTodayLine,
      today: d.meta.todayDate || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), duration_unit: 'W',
      sop_date: plan.sopDate || undefined,
      legend: { ...d.meta.legend, title: legend.title, hidden: legend.hidden,
        statuses: Object.fromEntries(legend.statuses.map(s => [s.key, {
          ...(oldStatuses?.[s.key] && typeof oldStatuses[s.key] === 'object' ? oldStatuses[s.key] as object : {}),
          label: s.label, hidden: s.hidden,
        }])),
        // Standard samples color activities by their status; explicit valid
        // legacy overrides still retain their original presentation.
        samples: Object.fromEntries(LEGEND_STATUSES.map(s => [s.key, { fill: s.fill, stroke: s.stroke }])),
      }, layout: d.meta.layout || previous.project?.layout
    },
    milestones: d.events.map(e => {
      const old = Array.isArray(previous.milestones) ? previous.milestones.find((m: any) => m.id === e.id) : undefined;
      return { id: e.id, label: e.label, code: e.code, date: anchorDate(e.when, plan),
        style: e.kind === 'milestone' ? 'gate' : 'xgate', show_line: e.showLine !== false, show_marker: true,
        color_override: /^#[0-9A-Fa-f]{6}$/.test(old?.color_override || '') ? old.color_override : undefined,
        line_color: milestoneLineColor(e.lineColor), label_color: e.lineColor ? milestoneLineColor(e.lineColor) : undefined };
    }),
    groups: d.groups,
    annotations: (d.annotations || []).map(note => ({ ...note,
      color:/^#[0-9A-Fa-f]{6}$/.test(note.color || '') ? note.color : '#28364A' })),
    components: d.components.map(c => ({ ...c, group_id: c.groupId })),
    activities: d.activities.map(a => ({ ...a, component_id: a.componentId,
      start: anchorDate(a.start, plan), end: anchorDate(a.end, plan), status: status[a.status] || 'ontime',
      markers: a.markers.filter(m => m.when).map(m => ({ label: m.label, date: anchorDate(m.when!, plan), color: /^#[0-9A-Fa-f]{6}$/.test(m.color || '') ? m.color : undefined })),
      icons: (a.icons || []).filter(icon=>Object.hasOwn(ICON_PATHS,icon.kind)).map(icon=>({ id:icon.id, kind:icon.kind,
        date:anchorDate(icon.when,plan), label:icon.label,
        color:/^#[0-9A-Fa-f]{6}$/.test(icon.color || '') ? icon.color : ICON_OPTIONS.find(option=>option.kind===icon.kind)!.color,
        offsetY:icon.offsetY ?? -18, contours:iconContours(ICON_PATHS[icon.kind]) })),
      delays: a.delays
    })),
    argus: { name: PRODUCT_NAME, planId: plan.id, version: plan.version, sopDate: plan.sopDate, classification: plan.classification, document: d }
  };
}

/** Translate generated drawing slots, never arbitrary matching user strings.
 * Layout is calculated once by the original engine; all geometry stays intact. */
export function timelineDisplayList(p: any, compact = false, componentId?: string): DisplayList {
  const dl = (compact ? engine.buildCompactDisplayList(p, componentId) : engine.buildDisplayList(p)) as DisplayList;
  const locale = p.project.presentation_locale as Locale | undefined;
  if (!locale) return dl;
  const t = engine.resolveTokens(p), months = PRESENTATION_MONTHS[locale], pt = PRESENTATION_MONTHS['pt-BR'];
  const yMonth = compact ? 19 : t.TITLE_H + t.YEAR_H + 11;
  const yYear = compact ? 8 : t.TITLE_H + 13;
  const monthSlots = dl.prims.filter(q => q.k === 'text' && q.y === yMonth && !String(q.s).startsWith('Week'));
  const calendar = engine.monthList(p.project.chart_start, p.project.chart_end);
  if (p.project.axis_mode !== 'week' && p.project.axis_mode !== 'quarter') monthSlots.forEach((q, index) => { if (calendar[index]) q.s = compact ? months[calendar[index].m][0].toUpperCase() : months[calendar[index].m]; });
  const legendY = t.TITLE_H + t.YEAR_H + t.MONTH_H + 8;
  const legendBox = compact ? undefined : dl.prims.find(q => q.k === 'rect' && q.x === t.PAD + 4 && q.y === legendY && q.rx === 2);
  const legend = p.project.legend;
  for (let i = 0; i < dl.prims.length; i++) {
    const q = dl.prims[i]; if (q.k !== 'text' || q.role) continue;
    const value = String(q.s);
    if (q.y === yMonth && /^Week\d+$/.test(value)) q.s = copy('week', locale) + value.slice(4);
    if (q.y === yYear && value.includes('/')) {
      if (compact) {
        const periods = engine.weekList(p.project.chart_start, p.project.chart_end);
        const groups = periods.filter((w: any, index: number) => !index || w.m !== periods[index-1].m || w.y !== periods[index-1].y);
        const slots = dl.prims.filter(slot => slot.k === 'text' && slot.y === yYear && String(slot.s).includes('/'));
        const group = groups[slots.indexOf(q)];
        if (group) q.s = `${months[group.m][0].toUpperCase()}/${String(group.y).slice(-2)}`;
      } else q.s = value.replace(/^([A-Za-z]+)\//, (match, month: string) => { const index = pt.indexOf(month as any); return index < 0 ? match : months[index] + '/'; });
    }
    const todayY = compact ? 22 + 8 * t.FONT_SCALE : t.TITLE_H + t.YEAR_H + t.MONTH_H + 10 * t.FONT_SCALE;
    if (value === 'Today' && q.fill === t.TODAY && q.y === todayY) q.s = copy('today', locale);
    if (!compact && q.x === t.PAD && q.y === 8 && value === `Update: ${p.project.last_update}`) q.s = `${copy('update', locale)}: ${p.project.last_update}`;
    if (!compact && q.x === t.PAD && (q.y === 8 || q.y === 15.5) && value === `Responsável: ${p.project.owner}`) q.s = `${copy('responsible', locale)}: ${p.project.owner}`;
    if (legendBox && q.y > legendBox.y && q.y < legendBox.y + legendBox.h) {
      if (q.x === legendBox.x + legendBox.w / 2 && value === 'Components' && legend.title === 'Components') q.s = copy('legend', locale);
      if (q.x === legendBox.x + 23) {
        const status = LEGEND_STATUSES.find(s => s.label === value && legend.statuses[s.key]?.label === s.label);
        if (status) q.s = copy(status.key, locale);
      }
    }
    // Compact flag dates follow their own milestone label at the same x.
    const previous = dl.prims[i-1];
    if (compact && previous?.k === 'text' && previous.x === q.x && Math.abs(q.y - previous.y - 5 * t.FONT_SCALE) < 1e-6 && /^\d{2}\/[A-Za-z]+\/\d{4}$/.test(value)) {
      q.s = value.replace(/\/([A-Za-z]+)\//, (match, month: string) => { const index = pt.indexOf(month as any); return index < 0 ? match : '/' + months[index] + '/'; });
    }
  }
  return dl;
}
export function timelineSVG(plan: Plan, compact = false, componentId?: string, locale?: Locale): string {
  if (!compact) return studioSVG(plan, locale);
  const legacy = toLegacyPlan(plan, locale);
  return engine.toSVG(timelineDisplayList(legacy, true, componentId));
}
function studioSVG(plan: Plan, locale?: Locale): string {
  return injectStudioSvgImages(engine.toSVG(buildStudioDisplayList(plan, locale)), plan);
}

export function reportTimelineDisplayList(plan: Plan, componentId: string, locale?: Locale): DisplayList {
  return buildStudioDisplayList(plan, locale, componentId);
}

export function reportTimelineSVG(plan: Plan, componentId: string, locale?: Locale): string {
  return engine.toSVG(reportTimelineDisplayList(plan, componentId, locale));
}

function filename(plan: Plan) { return plan.name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 90) || 'argus-plano'; }
function bytesBlob(value: Uint8Array, type: string) { return new Blob([new Uint8Array(value)], { type }); }
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function raster(dl: DisplayList, svgOverride?: string): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svgOverride || engine.toSVG(dl)], { type: 'image/svg+xml' }));
  try {
    const image = new Image(); image.src = url; await image.decode();
    const canvas = document.createElement('canvas'); const scale = Math.min(2, 12000 / dl.width, 8000 / dl.height);
    canvas.width = Math.ceil(dl.width * scale); canvas.height = Math.ceil(dl.height * scale);
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas indisponível.');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(v => v ? resolve(v) : reject(new Error('Falha ao exportar imagem.')), 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
function dlElements(dl: DisplayList, box = { x: 30, y: 75, w: 900, h: 425 }, centered = false, report = false): any[] {
  const scale = Math.min(box.w / dl.width, box.h / dl.height);
  // Match SVG's xMidYMid meet for live presentation previews; legacy callers keep their origin.
  const left = box.x + (centered ? (box.w - dl.width * scale) / 2 : 0);
  const top = box.y + (centered ? (box.h - dl.height * scale) / 2 : 0);
  const x = (v: number) => left + v * scale, y = (v: number) => top + v * scale;
  return dl.prims.map((p, i) => {
    const base = { id: 'p' + i + '-' + box.x + '-' + box.y, z: i };
    if (p.k === 'text') {
      const w = Math.max(10, String(p.s).length * p.size * 0.7 * scale + 6), h = p.size * scale * 1.8;
      return { ...base, type: 'text', timelineText: report, x: x(p.x) - (p.anchor === 'middle' ? w / 2 : p.anchor === 'end' ? w : 0), y: y(p.y) - p.size * scale * 1.1,
        w, h, text: String(p.s), size: p.size * scale, bold: !!p.weight, color: p.fill, align: p.anchor === 'middle' ? 'ctr' : p.anchor === 'end' ? 'r' : 'l' };
    }
    if (p.k === 'rect') return { ...base, type: 'shape', shape: p.rx ? 'roundRect' : 'rect', x: x(p.x), y: y(p.y), w: p.w * scale, h: p.h * scale, fill: p.fill, stroke: p.stroke };
    if (p.k === 'line') return { ...base, type: 'shape', shape: 'line', x: x(Math.min(p.x1, p.x2)), y: y(Math.min(p.y1, p.y2)), w: Math.max(centered ? 0 : .1, Math.abs(p.x2 - p.x1) * scale), h: Math.max(centered ? 0 : .1, Math.abs(p.y2 - p.y1) * scale), stroke: p.stroke, dash: p.dash,
      lineStyle: p.lineStyle, flipV: Boolean(p.lineStyle && (p.x2 - p.x1) * (p.y2 - p.y1) < 0) };
    if (p.k === 'poly') {
      const xs = p.pts.map((q: number[]) => q[0]), ys = p.pts.map((q: number[]) => q[1]);
      const left = Math.min(...xs), top = Math.min(...ys);
      return { ...base, type: 'shape', shape: 'poly', x: x(left), y: y(top), w: (Math.max(...xs) - left) * scale, h: (Math.max(...ys) - top) * scale,
        points: p.pts.map((q: number[]) => [(q[0] - left) * scale, (q[1] - top) * scale]), fill: p.fill, stroke: p.stroke };
    }
    if (p.k === 'img') return { ...base, type: 'image', x: x(p.x), y: y(p.y), w: p.w * scale, h: p.h * scale };
    return null;
  }).filter(Boolean);
}
function csvCell(v: unknown) { const value = String(v ?? ''); return '"' + (/^[=+@-]/.test(value) ? "'" : '') + value.replace(/"/g, '""') + '"'; }
function presentationBytes(p: any, suppliedMedia = new Map<string, Uint8Array>()): Uint8Array {
  const logo = Uint8Array.from(atob((Legacy as any).LOGO_URI.split(',')[1]), c => c.charCodeAt(0));
  const media = new Map<string, Uint8Array>();
  const collect = (elements: any[]) => {
    for (const el of elements) {
      if (el.type === 'image') media.set(el.id, suppliedMedia.get(el.id) || logo);
      if (el.type === 'group') collect(el.elements);
    }
  };
  for (const slide of p.project.deck.slides) collect(slide.elements);
  return engine.buildPPTX(p, media);
}

/** Regenerate only the read-only audit. Input sheets retain their import contract. */
function localizedXlsx(p: any, png: Uint8Array | null, width: number, height: number): Uint8Array {
  const bytes = engine.buildXlsx(p, png, width, height) as Uint8Array;
  const locale = p.project.presentation_locale as Locale | undefined;
  if (!locale) return bytes;
  const audit = engine.auditProgram(p), text = (key: Parameters<typeof copy>[0], params: readonly unknown[] = []) => copy(key, locale, params);
  const date = (value: string) => formatReportDate(value, locale);
  const state = (value: string) => text(value === 'done' ? 'fulfilled' : value as 'past' | 'future' | 'soon' | 'overdue');
  const rows: any[] = [{ cells: [text('auditTitle') + ' — ' + p.project.name], style: 4, h: 22 },
    { cells: [text('responsible'), audit.meta.owner || '—', text('update'), audit.meta.lastUpdate || '—', text('today'), audit.meta.today], style: 2 },
    { cells: [] }, { cells: [text('programMilestones')], style: 4 },
    { cells: ['milestone','type','date','weekCount','situation','crossing','atRisk'].map(key => text(key as Parameters<typeof copy>[0])), style: 1 }];
  audit.gates.forEach((gate: any) => rows.push({ cells: [gate.label, text(gate.style === 'xgate' ? 'milestone' : 'mainMilestone'), gate.date, gate.weeks, state(gate.state), gate.crossing, gate.atRisk.length], style: 2 }));
  rows.push({ cells: [] }, { cells: [text('componentMilestones')], style: 4 },
    { cells: ['component','supplier','activity','milestone','date','weekCount','situation'].map(key => text(key as Parameters<typeof copy>[0])), style: 1 });
  audit.markers.forEach((marker: any) => rows.push({ cells: [marker.component, marker.supplier, marker.activity, marker.label, marker.date, marker.weeks, state(marker.state)], style: 2 }));
  rows.push({ cells: [] }, { cells: [text('suppliers')], style: 4 },
    { cells: ['supplier','legend','activities','late','nextMilestone','date'].map(key => text(key as Parameters<typeof copy>[0])), style: 1 });
  audit.suppliers.forEach((supplier: any) => rows.push({ cells: [supplier.name || text('unknown'), supplier.components, supplier.activities, supplier.late, supplier.nextLabel, supplier.nextDate || ''], style: 2 }));
  rows.push({ cells: [] }, { cells: [text('findings')], style: 4 }, { cells: [text('code'), text('level'), text('description')], style: 1 });
  const findings: any[] = [], finding = (code: string, warning: boolean, message: string) => findings.push({ cells: [code, text(warning ? 'warning' : 'information'), message], style: 2 });
  p.components.filter((component: any) => !component.supplier).forEach((component: any) => finding('A201', false, text('missingSupplier', [component.name])));
  audit.markers.filter((marker: any) => marker.state === 'overdue').forEach((marker: any) => finding('A202', true, text('overdueMarker', [marker.label, date(marker.date), marker.activity])));
  audit.gates.filter((gate: any) => gate.state !== 'past' && gate.atRisk.length).forEach((gate: any) => finding('A203', true, text('crossingRisk', [gate.atRisk.length, gate.label, date(gate.date)])));
  const lastGate = audit.gates.at(-1);
  if (lastGate) p.activities.filter((activity: any) => activity.end > lastGate.date).forEach((activity: any) => finding('A204', true, text('afterLastGate', [activity.name, date(activity.end), lastGate.label])));
  audit.suppliers.filter((supplier: any) => supplier.name && supplier.late >= 2).forEach((supplier: any) => finding('A205', true, text('supplierDelays', [supplier.name, supplier.late])));
  rows.push(...(findings.length ? findings : [{ cells: ['—', '', text('noFindings')], style: 2 }]));
  const auditXml = engine.sheetXml(rows, [24,20,26,20,12,10,14], {});
  // buildXlsx uses our engine's STORE archive, so no asynchronous decompression
  // or dependency is needed to replace generated worksheet XML and rebuild CRCs.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), decoder = new TextDecoder(), encoder = new TextEncoder();
  const files: { name: string; data: Uint8Array }[] = [];
  for (let offset = 0; offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50;) {
    const size = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true), extra = view.getUint16(offset + 28, true);
    const start = offset + 30 + nameLength + extra, name = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    let data = bytes.subarray(start, start + size);
    if (name === 'xl/worksheets/sheet4.xml') data = encoder.encode(auditXml);
    if (name === 'xl/worksheets/sheet3.xml' && !png) data = encoder.encode(engine.sheetXml([{ cells: [text('missingChart')] }], null, { grid: false, drawing: false }));
    if (name === 'xl/workbook.xml') data = encoder.encode(decoder.decode(data).replace('name="Auditoria"', `name="${text('audit')}"`));
    files.push({ name, data }); offset = start + size;
  }
  return engine.zipStore(files);
}
export function createExportBytes(plan: Plan, format: Exclude<ExportFormat, 'png'>, locale?: Locale): Uint8Array {
  const p = toLegacyPlan(plan, format === 'json' ? undefined : locale);
  const dl = buildStudioDisplayList(plan, locale);
  if (format === 'json') return new TextEncoder().encode(JSON.stringify(p, null, 2));
  if (format === 'csv') {
    const rows = [[copy('component', locale), copy('activity', locale), copy('start', locale), copy('end', locale), copy('status', locale)], ...p.activities.map((a: any) => [p.components.find((c: any) => c.id === a.component_id)?.name, a.name, a.start, a.end, a.status])];
    return new TextEncoder().encode('\uFEFF' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'));
  }
  if (format === 'svg') return new TextEncoder().encode(studioSVG(plan, locale));
  if (format === 'pdf') return engine.buildPDF(p, dl, 'a3l');
  if (format === 'xlsx') return localizedXlsx(p, null, 0, 0);
  p.project.deck = { slides: [{ id: 'pdp', elements: [
    { id: 'title', type: 'text', x: 30, y: 15, w: 900, h: 45, text: plan.name + ' · PDP · ' + plan.classification, size: 22, bold: true, color: '#243782' }, ...dlElements(dl)
  ] }] };
  return presentationBytes(p);
}

export async function exportPlan(plan: Plan, format: ExportFormat, locale?: Locale): Promise<void> {
  const mime: Record<ExportFormat, string> = { json: 'application/json', csv: 'text/csv;charset=utf-8', svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const p = toLegacyPlan(plan, locale), dl = buildStudioDisplayList(plan, locale);
  const value = format === 'png'
    ? await raster(dl, studioSVG(plan, locale))
    : format === 'xlsx'
      ? localizedXlsx(p, await raster(dl, studioSVG(plan, locale)), dl.width * 2, dl.height * 2)
      : createExportBytes(plan, format, locale);
  download(bytesBlob(value, mime[format]), filename(plan) + '.' + format);
}

export function createOPRBytes(plan: Plan, cards = plan.document.oprCards, locale?: Locale): Uint8Array {
  if (cards.length < 1 || cards.length > 8) throw new Error('A OPR permite de um a oito cards.');
  const p = toLegacyPlan(plan, locale); const elements: any[] = [
    { id: 'band', type: 'shape', shape: 'rect', x: 0, y: 35, w: 762, h: 27, fill: '#243782' },
    { id: 'title', type: 'text', x: 42, y: 35, w: 670, h: 27, text: plan.name, size: 15, bold: true, color: '#FFFFFF' },
    { id: 'brand', type: 'image', x: 780, y: 31, w: 161, h: 34 },
    { id: 'classification', type: 'text', x: 760, y: 8, w: 200, h: 14, text: presentationClassification(plan, locale), size: 8, color: '#C00000', align: 'r' }
  ];
  const rows = Math.max(1, Math.ceil((cards.length - 1) / 2)); const h = (312 - (rows - 1) * 7.5) / rows;
  cards.forEach((card: OprCard, i: number) => {
    const box = i === 0 ? { x: 8, y: 62, w: 934, h: 156 } : { x: (i - 1) % 2 === 0 ? 8 : 482, y: 222 + Math.floor((i - 1) / 2) * (h + 7.5), w: 462, h };
    elements.push({ id: 'box' + i, type: 'shape', shape: 'roundRect', ...box, fill: '#FFFFFF', stroke: '#D5DDEC' },
      { id: 'header' + i, type: 'text', x: box.x + 12, y: box.y + 5, w: box.w - 140, h: 24, text: card.title, size: 16, bold: true, color: '#243782' },
      { id: 'risk' + i, type: 'status', x: box.x + box.w - 101, y: box.y + (i === 0 ? 54 : 6), w: 91, h: 28, label: copy('risk', locale), slots: 3, level: card.status === 'none' ? -1 : card.status === 'green' ? 0 : card.status === 'orange' ? 1 : 2 },
      { id: 'text' + i, type: 'text', x: box.x + 12, y: box.y + 30, w: box.w - 24, h: i === 0 ? 36 : box.h - 36, text: card.text, size: 9.5, color: '#243782' });
    if (i === 0) elements.push(...dlElements(timelineDisplayList(p, true, card.componentId), { x: box.x + 214, y: box.y + 60, w: 528, h: 92 }));
  });
  p.project.deck = { slides: [{ id: 'opr', layout: 'opr', elements }] };
  return presentationBytes(p);
}
export async function exportOPR(plan: Plan, cards?: OprCard[], locale?: Locale): Promise<void> {
  download(bytesBlob(createOPRBytes(plan, cards, locale), 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), filename(plan) + '-OPR.pptx');
}

/** Raster illustrations stay local; report text, cards, lights and timeline remain editable. */
function reportImage(uri: string): { bytes: Uint8Array; ratio: number } {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri);
  if (!match) throw new Error('A imagem da apresentação deve ser PNG ou JPEG local.');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0)); }
  catch { throw new Error('Imagem da apresentação inválida.'); }
  if (engine.imageExtension(bytes) !== match[1]) throw new Error('O conteúdo da imagem não corresponde ao formato informado.');
  let width = 1, height = 1;
  if (match[1] === 'png' && bytes.length >= 24) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16); height = view.getUint32(20);
  } else if (match[1] === 'jpeg') {
    let offset = 2;
    while (offset + 8 < bytes.length) {
      if (bytes[offset] !== 0xFF) break;
      const marker = bytes[offset + 1], length = bytes[offset + 2] * 256 + bytes[offset + 3];
      if (marker === 0xD9 || marker === 0xDA || length < 2) break;
      if ([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF].includes(marker)) {
        height = bytes[offset + 5] * 256 + bytes[offset + 6]; width = bytes[offset + 7] * 256 + bytes[offset + 8]; break;
      }
      offset += length + 2;
    }
  }
  return { bytes, ratio: width > 0 && height > 0 ? width / height : 1 };
}

/** Shared scene geometry for component reports and customised slides. */
function visualSlide(plan: Plan, slideId: string, sources: PresentationSources, media: Map<string, Uint8Array>): any {
  const generated = defaultSlideScene(plan, slideId, sources);
  const scene = presentationSlideScene(plan, slideId, sources);
  const provenance = new Set(generated.elements.filter(element => element.locked).map(element => element.id));
  // A user-created `locked` flag must not place a new layer above plan provenance.
  const visible = scene.elements.filter(isSlideElementVisible);
  const ordered = [...visible.filter(element => !provenance.has(element.id)),
    ...visible.filter(element => provenance.has(element.id))];
  const componentId = slideId.startsWith('component:') ? slideId.slice(10) : undefined;
  const editedIds = new Set(plan.document.presentation?.slideEdits?.find(edit => edit.slideId === slideId)?.elements.map(element => element.id));
  const objects = new Map(visible.map(element => [element.id, element]));
  const elements = ordered.map(element => slideConnection(element, objects)).filter(element => element !== undefined).map((element: SlideElement, index) => {
    if (['timeline', 'table', 'status'].includes(element.type) && element.rotation)
      throw new Error('Cronogramas, tabelas e semáforos não permitem rotação.');
    // Media IDs are deck-wide in the legacy engine; scene IDs are only slide-wide.
    const id = `visual-${slideId}-${index}`, base = { ...element, id, z: index, visual: true,
      levelLine: element.shape === 'line' && Boolean(element.lineStyle || element.arrow),
      autoFit: element.type === 'text' && element.id.endsWith('-content') && !editedIds.has(element.id),
      font: element.font || 'Arial', color: element.color || '#172554' };
    if (element.type === 'image') {
      const uri = element.src || (element.asset === 'cover-background' ? presentationTemplate.background
        : element.asset === 'wordmark' ? presentationTemplate.wordmark : element.asset === 'brand' ? (Legacy as any).LOGO_URI : undefined);
      if (!uri) throw new Error('Imagem da apresentação sem mídia local.');
      const image = reportImage(uri);
      media.set(id, image.bytes);
      // Match the preview's object-fit: contain, rotating around the box centre.
      const h = Math.min(element.h, element.w / image.ratio), w = h * image.ratio;
      return { ...base, x: element.x + (element.w - w) / 2, y: element.y + (element.h - h) / 2, w, h };
    }
    if (element.type === 'timeline') {
      // A component report must never resolve a foreign or unscoped timeline,
      // even when this public synchronous API is called without server validation.
      if (componentId !== undefined && element.componentId !== componentId)
        throw new Error('O cronograma deve pertencer ao componente deste slide.');
      if (componentId === undefined && (slideId !== 'overview' || element.componentId !== undefined))
        throw new Error('Cronograma geral permitido somente no overview.');
      const dl = componentId === undefined ? buildStudioDisplayList(plan, sources.locale) : reportTimelineDisplayList(plan, componentId, sources.locale);
      const bounds = componentId === undefined ? element : fitPresentationGraphic(element, dl);
      return { ...base, ...bounds, type: 'group', elements: dlElements(dl, bounds, true, componentId !== undefined)
        .map((child, i) => ({ ...child, id: `${id}-primitive-${i}`, z: i })) };
    }
    if (element.type === 'table') {
      const rows = element.rows || [], columns = Math.max(0, ...rows.map(row => row.length));
      const children: any[] = [{ ...base, id: `${id}-cells`, rotation: 0, z: 0, header: true, visual: true }];
      // Native lines supplement native cells and move with their table.
      if (rows.length && columns) {
        for (let row = 0; row <= rows.length; row++) children.push({ id: `${id}-row-${row}`, type: 'shape', shape: 'line',
          x: element.x, y: element.y + element.h * row / rows.length, w: element.w, h: 0, stroke: element.stroke || '#BFC9DD' });
        for (let column = 0; column <= columns; column++) children.push({ id: `${id}-column-${column}`, type: 'shape', shape: 'line',
          x: element.x + element.w * column / columns, y: element.y, w: 0, h: element.h, stroke: element.stroke || '#BFC9DD' });
      }
      return { ...base, type: 'group', elements: children };
    }
    if (element.type === 'status') return { ...base, type: 'group', elements: [{
      ...base, id: `${id}-lights`, rotation: 0, slots: 3,
      lightScale: slideBoxLayer(element.id)?.part === 'status' ? reportBoxStatusScale(element) : 1,
    }] };
    return base;
  });
  return { id: slideId, bg: scene.background, elements };
}

/** Reference cover and overview, then one editable slide per actual component. */
export function createPresentationBytes(plan: Plan, componentId?: string, sources: PresentationSources = {}): Uint8Array {
  const pages = presentationPages(plan, sources).filter(page => componentId === undefined || page.componentId === componentId);
  if (!pages.length) throw new Error(componentId === undefined ? 'Adicione um componente para criar a apresentação.' : 'Componente não encontrado na apresentação.');
  const locale = sources.locale;
  const p = toLegacyPlan(plan, locale), options = plan.document.presentation, settings = presentationSettings(plan, locale);
  const style = PRESENTATION_STYLE, { accentColor: accent, fontScale } = settings;
  const media = new Map<string, Uint8Array>();
  const footer = presentationFooter(plan, locale);
  const classification = presentationClassification(plan, locale);
  const slides: any[] = [];
  if (componentId === undefined && settings.includeCover) {
    media.set('cover-background', reportImage(presentationTemplate.background).bytes);
    const wordmark = reportImage(presentationTemplate.wordmark).bytes;
    media.set('cover-brand', wordmark); media.set('cover-signature', wordmark);
    slides.push({ id: 'presentation-cover', bg: style.coverBackground, elements: [
      { id: 'cover-background', type: 'image', x: 0, y: 0, w: style.width, h: style.height },
      { id: 'cover-brand', type: 'image', ...style.cover.brand },
      { id: 'cover-signature', type: 'image', ...style.cover.signature },
      { id: 'cover-title', type: 'text', ...style.cover.title, text: settings.title, size: coverTitleFontSize(plan, locale), bold: true, color: '#FFFFFF' },
      { id: 'cover-subtitle', type: 'text', ...style.cover.subtitle, text: presentationResponsible(plan, locale, sources.responsibleName), size: 16 * fontScale, color: '#FFFFFF' },
      { id: 'cover-footer', type: 'text', ...style.cover.footer,
        text: `${classification} · ${footer}`,
        size: 8 * fontScale, color: '#FFFFFF' },
    ] });
  }
  if (componentId === undefined && settings.includeOverview) {
    const table = style.overview.table, excess = Math.max(0, presentationNextSteps(plan).length - 4);
    const elements: any[] = [
      { id: 'overview-title', type: 'text', ...style.overview.title, text: copy('overview', locale), size: 26 * fontScale, bold: true, color: accent },
      ...dlElements(buildStudioDisplayList(plan, locale), style.overview.timeline, true).map(element => ({ ...element, id: `overview-${element.id}`, z: 0 })),
      { id: 'overview-next-steps', type: 'table', ...table, rows: presentationStepRows(plan, locale), header: true },
      { id: 'overview-footer', type: 'text', x: table.x, y: 510, w: table.w, h: 27,
        text: `${footer} · ${classification}${excess ? `\n+ ${excess} ${copy('excess', locale)}` : ''}`,
        size: 7 * fontScale, color: '#64748B' },
    ];
    // The native table supplies editable cells; native lines preserve the reference grid.
    for (let row = 0; row <= 5; row++) elements.push({ id: `overview-table-row-${row}`, type: 'shape', shape: 'line',
      x: table.x, y: table.y + table.h * row / 5, w: table.w, h: 0, stroke: '#000000' });
    for (let column = 0; column <= 4; column++) elements.push({ id: `overview-table-column-${column}`, type: 'shape', shape: 'line',
      x: table.x + table.w * column / 4, y: table.y, w: 0, h: table.h, stroke: '#000000' });
    slides.push({ id: 'presentation-overview', elements });
  }
  for (const page of pages) slides.push(visualSlide(plan, `component:${page.componentId}`, sources, media));
  const sceneIds = [
    ...(componentId === undefined && settings.includeCover ? ['cover'] : []),
    ...(componentId === undefined && settings.includeOverview ? ['overview'] : []),
    ...pages.map(page => `component:${page.componentId}`),
  ];
  p.project.deck = { theme: { accent, font: style.font }, slides: slides.map((slide, index) =>
    !sceneIds[index].startsWith('component:') && options?.slideEdits?.some(edit => edit.slideId === sceneIds[index])
      ? visualSlide(plan, sceneIds[index], sources, media) : slide) };
  return presentationBytes(p, media);
}

export async function exportPresentation(plan: Plan, componentId?: string, sources: PresentationSources = {}): Promise<void> {
  const component = componentId === undefined ? undefined : plan.document.components.find(item => item.id === componentId);
  const suffix = component ? '-' + component.name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 70) : '';
  download(bytesBlob(createPresentationBytes(plan, componentId, sources), 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), filename(plan) + '-Apresentacao' + suffix + '.pptx');
}
