import { dimension } from './presentation';
import type { Activity, Component, PlanDocument } from './types';

export type StudioTimelineRow =
  | { kind: 'component'; component: Component; y: number; h: number; labelY: number }
  | { kind: 'activity'; component: Component; activity: Activity; y: number; h: number; barY: number; barH: number };

export function buildStudioRows(doc: PlanDocument, top: number, rowHeight: number, componentId?: string) {
  const rows: StudioTimelineRow[] = [];
  const activitiesByComponent = new Map<string, Activity[]>();
  for (const activity of doc.activities) {
    if (activity.hidden) continue;
    const activities = activitiesByComponent.get(activity.componentId) ?? [];
    activities.push(activity);
    activitiesByComponent.set(activity.componentId, activities);
  }
  const layout = doc.meta.layout;
  const barHeight = componentId !== undefined
    ? Math.max(5, Math.min(dimension(doc.meta, 'bar_h'), rowHeight - 4))
    : layout?.bar_h != null || layout?.row_h != null
    ? Math.max(5, Math.min(dimension(doc.meta, 'bar_h'), Math.max(5, rowHeight - 4)))
    : Math.min(dimension(doc.meta, 'bar_h'), rowHeight - 8);
  let bottom = top;
  const visibleComponents = doc.components
    .filter(item => !item.hidden && (componentId === undefined || item.id === componentId))
    .sort((a, b) => a.order - b.order);
  for (const component of visibleComponents) {
    const activities = activitiesByComponent.get(component.id) ?? [];
    activities.sort((a, b) => a.lane - b.lane);
    const groupTop = bottom;
    const activityRows: StudioTimelineRow[] = [];
    for (const activity of activities) {
      const extraTop = activity.markers.length || activity.icons?.length ? componentId === undefined ? 20 : 25 : 0;
      const h = rowHeight + extraTop;
      const labelY = bottom + extraTop + rowHeight / 2;
      activityRows.push({ kind: 'activity', component, activity, y: bottom, h, barY: labelY - barHeight / 2, barH: barHeight });
      bottom += h;
    }
    if (!activityRows.length) bottom += componentId === undefined ? 34 : rowHeight;
    const height = bottom - groupTop;
    rows.push({ kind: 'component', component, y: groupTop, h: height, labelY: groupTop + height / 2 }, ...activityRows);
  }
  return { rows, bottom };
}
