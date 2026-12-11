import type { Activity, Plan, PlanDocument, Rag } from './types.js';
import type { ComponentReport, PlanPresentation, PresentationSources, ReportSection, ReportTopic } from './opr-types.js';
import { REPORT_MAX_SECTIONS } from './opr-types.js';
import { resolveAnchor } from './time.js';
import { activityPresentation } from './presentation.js';
import { presentationText as copy } from './presentation-language.js';
import type { Locale } from './locale.js';

export const REPORT_TOPICS: { topic: ReportTopic; title: string }[] = [
  { topic: 'schedule', title: 'Development Schedule' },
  { topic: 'sourcing', title: 'Sourcing status' },
  { topic: 'mechanical', title: 'Mechanical Development' },
  { topic: 'software', title: 'Software Development' },
  { topic: 'hardware', title: 'Hardware Design' },
  { topic: 'validation', title: 'EHE Validation' },
  { topic: 'requirements', title: 'Functional requirements' },
];
export interface ResolvedReportSection extends ReportSection {
  content: string;
  automaticContent: string;
  resolvedStatus: Rag;
  activityCount: number;
}
export interface ResolvedReportPage {
  componentId: string;
  title: string;
  subtitle: string;
  sections: ResolvedReportSection[];
  warnings: string[];
}
export function defaultReport(componentId: string): ComponentReport {
  return { componentId, showTimeline: true, sections: REPORT_TOPICS.map(({ topic, title }) => ({
    id: topic, topic, title, mode: 'automatic', text: '', status: 'auto', visible: true,
  })) };
}
export function reportFor(plan: Plan, componentId: string): ComponentReport {
  if (!plan.document.components.some(c => c.id === componentId)) throw new Error('Componente da apresentação não encontrado.');
  return structuredClone(plan.document.presentation?.reports.find(r => r.componentId === componentId) ?? defaultReport(componentId));
}

export function newReportBox(id: string): ReportSection {
  return { id, topic: 'custom', title: 'Informações adicionais', mode: 'manual', text: '', status: 'none', visible: true };
}

export function setReportBoxCount(report: ComponentReport, count: number, makeId: () => string): ComponentReport {
  const target = Math.max(0, Math.min(REPORT_MAX_SECTIONS, Math.round(count)));
  let remaining = target;
  const sections = report.sections.map(section => {
    const visible = section.visible && remaining > 0;
    if (visible) remaining--;
    return { ...section, visible };
  });
  for (const section of sections) {
    if (!section.visible && remaining > 0) {
      section.visible = true;
      remaining--;
    }
  }
  while (remaining-- > 0 && sections.length < REPORT_MAX_SECTIONS) sections.push(newReportBox(makeId()));
  return { ...report, sections };
}
/** Persist only editorial configuration. Generated facts remain live, never stale snapshots. */
export function saveComponentReport(document: PlanDocument, report: ComponentReport): PlanPresentation {
  if (!document.components.some(c => c.id === report.componentId)) throw new Error('Componente da apresentação não encontrado.');
  const presentation = structuredClone(document.presentation ?? { reports: [] });
  presentation.reports = [...presentation.reports.filter(r => r.componentId !== report.componentId), structuredClone(report)];
  return presentation;
}

export function reportBoxLayer(elementId: string) {
  const match = /^section-(.+)-(box|rail|title|status|image|content)$/.exec(elementId);
  if (!match) return undefined;
  return { id: match[1], part: match[2] as 'box' | 'rail' | 'title' | 'status' | 'image' | 'content' };
}

export function slideBoxLayer(elementId: string) {
  if (!elementId.startsWith('user-group-')) return reportBoxLayer(elementId);
  const layer = reportBoxLayer('section-' + elementId.slice('user-group-'.length));
  return layer && { ...layer, id: 'user-group-' + layer.id };
}

export function reportBoxStatusScale(element: { w: number; h: number }) {
  return Math.min(element.w / 38, element.h / 20);
}

export function removeReportBox(document: PlanDocument, report: ComponentReport, boxId: string): PlanPresentation | undefined {
  const index = report.sections.findIndex(section => section.id === boxId);
  if (index < 0) return undefined;
  // The schema requires a schedule section. Its information box can be hidden independently of the timeline.
  const sections = index === 0
    ? report.sections.map((section, position) => position === 0 ? { ...section, visible: false } : section)
    : report.sections.filter(section => section.id !== boxId);
  const presentation = saveComponentReport(document, { ...report, sections });
  const slideEdit = presentation.slideEdits?.find(edit => edit.slideId === `component:${report.componentId}`);
  if (!slideEdit || index === 0) return presentation;
  const belongsToBox = (id: string) => reportBoxLayer(id)?.id === boxId;
  const removed = new Set(slideEdit.elements.filter(element => element.connection &&
    (belongsToBox(element.connection.from) || belongsToBox(element.connection.to))).map(element => element.id));
  const keep = (id: string) => !belongsToBox(id) && !removed.has(id);
  slideEdit.elements = slideEdit.elements.filter(element => keep(element.id));
  slideEdit.removedIds = slideEdit.removedIds.filter(keep);
  slideEdit.order = slideEdit.order.filter(keep);
  if (slideEdit.hiddenIds) slideEdit.hiddenIds = slideEdit.hiddenIds.filter(keep);
  return presentation;
}
/** Removing an activity also unlinks its editorial selections; notes and manual text survive. */
export function removeReportActivityReferences(document: PlanDocument, activityId: string): void {
  for (const report of document.presentation?.reports ?? []) for (const section of report.sections) {
    if (section.activityIds !== undefined) section.activityIds = section.activityIds.filter(id => id !== activityId);
  }
}
export function formatReportDate(date: string, locale?: Locale): string { return /^\d{4}-\d{2}-\d{2}$/.test(date) ? (locale === 'en' ? `${date.slice(5, 7)}/${date.slice(8)}/${date.slice(0, 4)}` : date.split('-').reverse().join('/')) : copy('noDate', locale); }
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const topicPatterns: Partial<Record<ReportTopic, RegExp>> = {
  sourcing: /\b(sourcing|nomination|nominacao|supplier|fornecedor|compras|cotacao|contratacao|odm)\b/,
  mechanical: /\b(mech|mechanical|mecanico|mecanica|tooling|ferramental|bracket|class a|class b|tko)\b/,
  software: /\b(sw|software|firmware|hmi|uxd|bug|release)\b/,
  hardware: /\b(hw|hardware|connector|conector|pinout|pcb|placa|dv|pv)\b/,
  validation: /\b(ehe|validation|validacao|teste|testes|bench|bancada|certification|certificacao)\b/,
  requirements: /\b(requirements|requisitos|spec|especificacao|rar|change request|cr\d*|funcional)\b/,
};
export function sectionActivities(plan: Plan, componentId: string, section: ReportSection): Activity[] {
  const activities = plan.document.activities.filter(a => a.componentId === componentId).sort((a, b) => a.lane - b.lane);
  if (section.activityIds !== undefined) return activities.filter(a => section.activityIds!.includes(a.id));
  if (section.topic === 'schedule') return activities;
  const pattern = topicPatterns[section.topic];
  return pattern ? activities.filter(a => pattern.test(normalize(a.name))) : [];
}
function activityText(plan: Plan, activity: Activity, locale?: Locale): string {
  const start = resolveAnchor(activity.start, plan.document, plan.sopDate), end = resolveAnchor(activity.end, plan.document, plan.sopDate);
  const days = Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000);
  const weeks = Math.floor(days / 7), remaining = days % 7;
  const duration = `${weeks} ${copy('weeks', locale)}${remaining ? ` + ${remaining} ${copy(remaining === 1 ? 'day' : 'days', locale)}` : ''}`;
  const status = activityPresentation(plan.document.meta, activity.status);
  const label = status.label === copy(status.key) ? copy(status.key, locale) : status.label;
  return `${activity.name}: ${formatReportDate(start, locale)} → ${formatReportDate(end, locale)} (${duration}) · ${label}${activity.owner ? ` · ${activity.owner}` : ''}${activity.description ? `\n${activity.description}` : ''}${activity.delays.length ? `\n${copy('delays', locale)}: ${activity.delays.map(d => `${formatReportDate(d.start, locale)} → ${formatReportDate(d.end, locale)}`).join('; ')}` : ''}`;
}
function summaryList(lines: string[], limit: number, noun: string, locale?: Locale): string {
  return [...lines.slice(0, limit), ...(lines.length > limit ? [`+ ${lines.length - limit} ${noun}; ${copy('fullPlan', locale)}`] : [])].join('\n');
}
function automaticSection(plan: Plan, componentId: string, section: ReportSection, sources: PresentationSources) {
  const locale = sources.locale, date = (value: string) => formatReportDate(value, locale);
  const component = plan.document.components.find(c => c.id === componentId)!;
  const activities = sectionActivities(plan, componentId, section);
  // Explicit references never grant access. These sources have already been authorized server-side;
  // planId filtering is also applied here to prevent accidental cross-plan aggregation.
  const risks = (sources.risks ?? []).filter(r => r.planId === plan.id && section.riskIds?.includes(r.id));
  const deliverables = (sources.deliverables ?? []).filter(d => d.planId === plan.id && section.deliverableIds?.includes(d.id));
  const parts: string[] = [];
  if (section.topic === 'schedule') {
    const events = plan.document.events.map(e => ({ label: e.label, date: resolveAnchor(e.when, plan.document, plan.sopDate) })).sort((a, b) => a.date.localeCompare(b.date));
    if (events.length) parts.push(copy('milestones', locale) + ': ' + events.slice(0, 8).map(e => `${e.label}: ${date(e.date)}`).join(' · ') + (events.length > 8 ? ` · + ${events.length - 8} ${copy('moreMilestones', locale)}` : ''));
    parts.push(`${activities.length} ${copy('activitiesCount', locale)}`);
    if (activities.length) {
      const starts = activities.map(a => resolveAnchor(a.start, plan.document, plan.sopDate)).sort();
      const ends = activities.map(a => resolveAnchor(a.end, plan.document, plan.sopDate)).sort();
      parts.push(`${copy('period', locale)}: ${date(starts[0])} → ${date(ends.at(-1)!)}.`);
    }
  } else {
    if (section.topic === 'sourcing') parts.push(`${copy('supplier', locale)}: ${component.supplier || copy('unknown', locale)}.`);
    if (activities.length) parts.push(summaryList(activities.map(a => activityText(plan, a, locale)), 4, copy('activities', locale), locale));
  }
  if (risks.length) parts.push(summaryList(risks.map(r => `${r.title} · ${copy(r.status, locale)} · ${copy(r.severity, locale)}\n${r.description}${r.action ? `\n${copy('recovery', locale)}: ${r.action}` : ''}${r.dueDate ? ` · ${date(r.dueDate)}` : ''}`), 3, copy('risks', locale), locale));
  if (deliverables.length) parts.push(summaryList(deliverables.map(d => `${d.title}: ${date(d.dueDate)} · ${copy(d.status, locale)}${d.comment ? `\n${d.comment}` : ''}`), 3, copy('deliverables', locale), locale));
  const red = activities.some(a => a.status === 'delayed') || risks.some(r => r.status !== 'closed' && r.severity === 'high');
  const orange = activities.some(a => a.status === 'attention' || a.status === 'concluded_delay' || a.delays.length) || risks.some(r => r.status !== 'closed');
  const allDone = activities.length > 0 && activities.every(a => a.status === 'concluded');
  return { activities, content: parts.join('\n\n') || copy('noData', locale), status: (red ? 'red' : orange ? 'orange' : allDone ? 'green' : 'none') as Rag };
}
export function presentationPages(plan: Plan, sources: PresentationSources = {}): ResolvedReportPage[] {
  return plan.document.components.slice().sort((a, b) => a.order - b.order).map(component => {
    const report = reportFor(plan, component.id), warnings: string[] = [];
    const rows = Math.max(1, Math.ceil((report.sections.filter(s => s.visible).length - 1) / 3));
    const sections = report.sections.map(section => {
      const title = section.title === REPORT_TOPICS.find(item => item.topic === section.topic)?.title && section.topic !== 'custom' ? copy(section.topic, sources.locale) : section.title;
      const auto = automaticSection(plan, component.id, section, sources);
      const content = [section.mode === 'manual' ? section.text : auto.content, section.notes].filter(Boolean).join('\n\n');
      const main = section.id === report.sections.find(item => item.visible)?.id;
      const max = main ? 900 : Math.floor((section.image ? 170 : 320) * Math.min(1, 2 / rows));
      if (section.visible && (content.length > max || content.split('\n').length > (main ? 9 : 6))) warnings.push(`${title}: ${copy('dense', sources.locale)}`);
      if (section.activityIds?.some(id => !plan.document.activities.some(a => a.id === id && a.componentId === component.id))) warnings.push(`${title}: ${copy('unavailable', sources.locale)}`);
      return { ...section, title, content, automaticContent: auto.content, resolvedStatus: section.status === 'auto' ? auto.status : section.status, activityCount: auto.activities.length };
    });
    return { componentId: component.id, title: report.title || `${component.name}${component.supplier ? ` [${component.supplier}]` : ''} – ${copy('projectManagement', sources.locale)}`, subtitle: report.subtitle ?? plan.name, sections, warnings };
  });
}
