import type { Activity, Anchor, Component, Plan, TimelineEvent } from './types';
import { activityPresentation, milestoneLineColor } from './presentation';
import { isIsoDate, resolveAnchor } from './time';

const DAY = 86400000;
const timestamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
// JSON tuples avoid collisions even when a legacy ID contains punctuation.
const key = (...ids: string[]) => JSON.stringify(ids);
export interface GanttActivity {
  key: string; planId: string; planName: string; componentName: string; activity: Activity;
  start: string | null; end: string | null; valid: boolean;
  look: ReturnType<typeof activityPresentation>;
  markers: { id: string; label: string; date: string | null; color: string }[];
  delays: { start: string; end: string }[];
}
export interface GanttEvent { key: string; planId: string; planName: string; event: TimelineEvent; date: string | null; color: string }
export interface GanttComponent { key: string; component: Component; activities: GanttActivity[]; start: string | null; end: string | null }
export interface GanttPlan { plan: Plan; components: GanttComponent[] }
export interface GanttOptions { query?: string; status?: Activity['status'] | ''; planId?: string }
function safeDate(anchor: Anchor | undefined, plan: Plan): string | null {
  if (!anchor) return null;
  try { const date = resolveAnchor(anchor, plan.document, plan.sopDate); return isIsoDate(date) ? date : null; } catch { return null; }
}
const extent = (dates: (string | null)[]) => dates.filter((date): date is string => !!date && isIsoDate(date)).sort();

/** Read-only projection of already authorized plans. Never fetches or copies hidden origins. */
export function buildProgramGantt(plans: Plan[], options: GanttOptions = {}) {
  const dates: (string | null)[] = [], query = searchText(options.query || '');
  const allPlans: GanttPlan[] = plans.map(plan => {
    dates.push(isIsoDate(plan.document.meta.chartStart) ? plan.document.meta.chartStart : null, isIsoDate(plan.document.meta.chartEnd) ? plan.document.meta.chartEnd : null);
    const componentIds = new Set(plan.document.components.map(component => component.id));
    const sources = [...plan.document.components].sort((a, b) => a.order - b.order).map(component => ({ component, rows: plan.document.activities.filter(activity => activity.componentId === component.id), key: key(plan.id, component.id) }));
    const orphans = plan.document.activities.filter(activity => !componentIds.has(activity.componentId));
    if (orphans.length) sources.push({ component: { id: '', name: 'Sem componente', order: 0 }, rows: orphans, key: key(plan.id, 'unassigned', 'orphan') });
    const components = sources.map(source => {
      const component = source.component;
      const activities: GanttActivity[] = [...source.rows].sort((a, b) => a.lane - b.lane).map(activity => {
        const start = safeDate(activity.start, plan), end = safeDate(activity.end, plan), valid = !!start && !!end && start <= end;
        const markers = activity.markers.map(marker => ({ id: marker.id, label: marker.label, date: safeDate(marker.when, plan), color: milestoneLineColor(marker.color || '#243782') }));
        const delays = activity.delays.filter(delay => isIsoDate(delay.start) && isIsoDate(delay.end) && delay.start <= delay.end).map(delay => ({ ...delay }));
        if (valid) dates.push(start, end);
        dates.push(...markers.map(marker => marker.date), ...delays.flatMap(delay => [delay.start, delay.end]));
        return { key: key(plan.id, activity.id), planId: plan.id, planName: plan.name, componentName: component.name, activity, start, end, valid, look: activityPresentation(plan.document.meta, activity.status), markers, delays };
      });
      const starts = extent(activities.filter(a => a.valid).map(a => a.start)), ends = extent(activities.filter(a => a.valid).map(a => a.end));
      return { key: source.key, component, activities, start: starts[0] || null, end: ends.at(-1) || null };
    });
    return { plan, components };
  });
  const allEvents: GanttEvent[] = plans.flatMap(plan => plan.document.events.map(event => {
    const date = safeDate(event.when, plan); dates.push(date);
    return { key: key(plan.id, event.id), planId: plan.id, planName: plan.name, event, date, color: milestoneLineColor(event.lineColor) };
  }));
  const match = (value: string) => !query || searchText(value).includes(query);
  const filteredPlans = allPlans.filter(group => !options.planId || group.plan.id === options.planId).map(group => ({ ...group, components: group.components.map(component => {
    const activities = component.activities.filter(row => (!options.status || (options.status === 'ongoing' ? ['ongoing', 'attention'].includes(row.activity.status) : row.activity.status === options.status)) && match([row.planName, row.componentName, row.activity.name, row.activity.owner, row.activity.description, row.look.label, ...row.markers.map(marker => marker.label)].filter(Boolean).join(' ')));
    // Component totals represent the filtered rows, not invisible activities.
    const starts = extent(activities.filter(a => a.valid).map(a => a.start)), ends = extent(activities.filter(a => a.valid).map(a => a.end));
    return { ...component, activities, start: starts[0] || null, end: ends.at(-1) || null };
  }).filter(component => component.activities.length || (!query && !options.status)) })).filter(group => group.components.length);
  const events = allEvents.filter(row => (!options.planId || row.planId === options.planId) && match(`${row.planName} ${row.event.label} ${row.event.code || ''}`));
  const sorted = extent(dates);
  // No invented dates when all origins are undated. A one-day axis keeps point activities visible.
  let start = sorted[0] || null; const last = sorted.at(-1) || null;
  let end = last;
  if (start && last === start) {
    if (start === '9999-12-31') start = '9999-12-30';
    else end = new Date(timestamp(start) + DAY).toISOString().slice(0, 10);
  }
  const activities = filteredPlans.flatMap(group => group.components.flatMap(component => component.activities));
  const sourceActivities = allPlans.flatMap(group => group.components.flatMap(component => component.activities));
  const missingComponent = (row: GanttActivity) => !plans.find(plan => plan.id === row.planId)?.document.components.some(component => component.id === row.activity.componentId);
  return { plans: filteredPlans, events, start, end, totalActivities: sourceActivities.length, totalEvents: allEvents.length, visibleActivities: activities.length, unresolvedCount: activities.filter(row => !row.valid || missingComponent(row)).length + events.filter(row => !row.date).length };
}

export function ganttPosition(date: string, start: string, end: string): number {
  if (![date, start, end].every(isIsoDate) || end <= start) return 0;
  return Math.max(0, Math.min(100, (timestamp(date) - timestamp(start)) / (timestamp(end) - timestamp(start)) * 100));
}
export function ganttDuration(start: string | null, end: string | null): string {
  if (!start || !end || !isIsoDate(start) || !isIsoDate(end) || end < start) return 'Datas pendentes';
  const days = Math.round((timestamp(end) - timestamp(start)) / DAY), weeks = Math.floor(days / 7), rest = days % 7;
  return `${weeks} sem${rest ? ` · ${rest} dia${rest === 1 ? '' : 's'}` : ''}`;
}
export function ganttQuarters(start: string | null, end: string | null) {
  const quarters: { start: string; end: string; year: number; label: string }[] = [];
  if (!start || !end || !isIsoDate(start) || !isIsoDate(end) || end <= start) return quarters;
  const d = new Date(timestamp(start));
  // setUTCFullYear supports ISO years below 100, unlike Date.UTC's special 1900 offset.
  d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3, 1);
  while (d.getTime() < timestamp(end)) {
    const from = d.toISOString().slice(0, 10), year = d.getUTCFullYear(), label = `Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
    d.setUTCMonth(d.getUTCMonth() + 3);
    quarters.push({ start: from < start ? start : from, end: d.getTime() >= timestamp(end) ? end : d.toISOString().slice(0, 10), year, label });
  }
  return quarters;
}

/** Bound drawing complexity without truncating the period or altering its dates. */
export function ganttAxisTicks(start: string | null, end: string | null, maxTicks = 48) {
  const quarters = ganttQuarters(start, end), limit = Math.max(1, Math.floor(maxTicks) || 48);
  const stride = Math.max(1, Math.ceil(quarters.length / limit));
  const ticks: { start: string; end: string; year: number; yearLabel: string; label: string }[] = [];
  for (let index = 0; index < quarters.length; index += stride) {
    const first = quarters[index], last = quarters[Math.min(index + stride - 1, quarters.length - 1)];
    ticks.push({ start: first.start, end: last.end, year: first.year, yearLabel: first.year === last.year ? String(first.year) : `${first.year}–${last.year}`, label: stride === 1 ? first.label : first.year === last.year ? `${first.label}–${last.label}` : 'Período' });
  }
  return ticks;
}
