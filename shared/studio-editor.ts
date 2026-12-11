import type {
  Activity,
  Plan,
  PlanDocument,
  StudioBackgroundConfig,
  StudioDependency,
  StudioDependencyType,
  StudioImage,
  StudioLayerConfig,
  StudioLayerKey,
  StudioShape,
  StudioTable,
  TimelineAnnotation,
  TimelineEvent,
  TimelineStudioData,
} from './types.js';
import { addDays, isIsoDate, resolveAnchor } from './time.js';
import { editPlanMilestone } from './milestone-presets.js';

export interface StudioLayerDefinition {
  key: StudioLayerKey;
  label: string;
}

export const DEFAULT_STUDIO_LAYERS: readonly StudioLayerDefinition[] = [
  { key: 'milestones', label: 'Marcos' },
  { key: 'activities', label: 'Atividades' },
  { key: 'dependencies', label: 'Dependências' },
  { key: 'shapes', label: 'Elementos gráficos' },
  { key: 'texts', label: 'Textos' },
  { key: 'images', label: 'Imagens' },
  { key: 'tables', label: 'Tabelas' },
  { key: 'background', label: 'Plano de fundo' },
] as const;

export const STUDIO_FONT_FAMILIES = ['Segoe UI', 'Arial', 'Inter', 'Roboto', 'Georgia', 'Consolas'] as const;

export const STUDIO_COLOR_PALETTE = [
  '#152D83',
  '#243782',
  '#2563EB',
  '#60A5FA',
  '#22C55E',
  '#4E985B',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#0EA5E9',
  '#475569',
  '#1E293B',
] as const;

export interface StudioStylePreset {
  id: string;
  label: string;
  fill: string;
  stroke: string;
  textColor: string;
  borderWidth: number;
  cornerRadius: number;
}

export const STUDIO_STYLE_PRESETS: readonly StudioStylePreset[] = [
  { id: 'stellantis-azul', label: 'Stellantis Azul', fill: '#2563EB', stroke: '#152D83', textColor: '#FFFFFF', borderWidth: 1.5, cornerRadius: 6 },
  { id: 'executivo-navy', label: 'Executivo Navy', fill: '#152D83', stroke: '#0B1E59', textColor: '#FFFFFF', borderWidth: 1.5, cornerRadius: 4 },
  { id: 'sucesso-verde', label: 'Sucesso Verde', fill: '#4E985B', stroke: '#2F6F3B', textColor: '#FFFFFF', borderWidth: 1.5, cornerRadius: 6 },
  { id: 'alerta-ambar', label: 'Alerta Âmbar', fill: '#F59E0B', stroke: '#B45309', textColor: '#1E293B', borderWidth: 1.5, cornerRadius: 6 },
  { id: 'critico-vermelho', label: 'Crítico Vermelho', fill: '#EF4444', stroke: '#991B1B', textColor: '#FFFFFF', borderWidth: 1.5, cornerRadius: 6 },
  { id: 'inovacao-roxo', label: 'Inovação Roxo', fill: '#8B5CF6', stroke: '#5B21B6', textColor: '#FFFFFF', borderWidth: 1.5, cornerRadius: 6 },
  { id: 'minimalista-claro', label: 'Minimalista Claro', fill: '#EFF6FF', stroke: '#93C5FD', textColor: '#1E3A8A', borderWidth: 1, cornerRadius: 6 },
  { id: 'destaque-escuro', label: 'Destaque Escuro', fill: '#1E293B', stroke: '#0F172A', textColor: '#F8FAFC', borderWidth: 1.5, cornerRadius: 6 },
] as const;

const ensureStudio = (doc: PlanDocument): TimelineStudioData => {
  if (!doc.studio) doc.studio = {};
  return doc.studio;
};

const mutatePlan = (plan: Plan, fn: (next: Plan, studio: TimelineStudioData) => void): Plan => {
  const next = structuredClone(plan);
  fn(next, ensureStudio(next.document));
  return next;
};

/** Returns normalized studio data without mutating the document. */
export function getStudioData(doc: PlanDocument): Required<TimelineStudioData> {
  const studio = doc.studio ?? {};
  return {
    dependencies: studio.dependencies ?? [],
    shapes: studio.shapes ?? [],
    images: studio.images ?? [],
    tables: studio.tables ?? [],
    layers: getLayers(doc),
    background: studio.background ?? { color: '#FFFFFF', showGrid: true, gridColor: '#E2E8F0', stripedMonths: true, headerColor: '#1B3584' },
  };
}

/** Returns all 8 layers in configured order, filling any missing defaults. */
export function getLayers(doc: PlanDocument): StudioLayerConfig[] {
  const saved = doc.studio?.layers ?? [];
  const validKeys = new Set<StudioLayerKey>(DEFAULT_STUDIO_LAYERS.map(d => d.key));
  const result: StudioLayerConfig[] = [];
  const seen = new Set<StudioLayerKey>();
  for (const item of saved) {
    if (validKeys.has(item.key) && !seen.has(item.key)) {
      seen.add(item.key);
      result.push({ key: item.key, visible: item.visible !== false, locked: item.locked === true, opacity: item.opacity });
    }
  }
  for (const def of DEFAULT_STUDIO_LAYERS) {
    if (!seen.has(def.key)) result.push({ key: def.key, visible: true, locked: false });
  }
  return result;
}

export function isLayerVisible(doc: PlanDocument, key: StudioLayerKey): boolean {
  return getLayers(doc).find(layer => layer.key === key)?.visible !== false;
}

export function isLayerLocked(doc: PlanDocument, key: StudioLayerKey): boolean {
  return getLayers(doc).find(layer => layer.key === key)?.locked === true;
}

export function toggleLayerVisibility(plan: Plan, key: StudioLayerKey): Plan {
  return mutatePlan(plan, (next, studio) => {
    studio.layers = getLayers(next.document).map(layer => (layer.key === key ? { ...layer, visible: !layer.visible } : layer));
  });
}

export function toggleLayerLock(plan: Plan, key: StudioLayerKey): Plan {
  return mutatePlan(plan, (next, studio) => {
    studio.layers = getLayers(next.document).map(layer => (layer.key === key ? { ...layer, locked: !layer.locked } : layer));
  });
}

export function reorderLayers(plan: Plan, fromIndex: number, toIndex: number): Plan {
  return mutatePlan(plan, (next, studio) => {
    const layers = getLayers(next.document);
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= layers.length || toIndex >= layers.length || fromIndex === toIndex) return;
    const [moved] = layers.splice(fromIndex, 1);
    layers.splice(toIndex, 0, moved);
    studio.layers = layers;
  });
}

export function updateStudioBackground(plan: Plan, patch: Partial<StudioBackgroundConfig>): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.background = { ...(studio.background ?? {}), ...patch };
  });
}

/** Moves a milestone date while preserving SOP synchronization rules. */
export function moveEventDate(plan: Plan, eventId: string, date: string): Plan {
  if (!isIsoDate(date)) return plan;
  return editPlanMilestone(plan, eventId, { when: { kind: 'absolute', date } });
}

export function duplicateEvent(plan: Plan, eventId: string, newId: string): Plan {
  const source = plan.document.events.find(e => e.id === eventId);
  if (!source || !newId) return plan;
  return mutatePlan(plan, next => {
    if (next.document.events.some(e => e.id === newId) || next.document.activities.some(a => a.id === newId)) return;
    const clone: TimelineEvent = { ...structuredClone(source), id: newId, code: undefined, label: `${source.label} (cópia)` };
    next.document.events.push(clone);
  });
}

export function duplicateActivity(plan: Plan, activityId: string, newId: string): Plan {
  const source = plan.document.activities.find(a => a.id === activityId);
  if (!source || !newId) return plan;
  return mutatePlan(plan, next => {
    if (next.document.activities.some(a => a.id === newId) || next.document.events.some(e => e.id === newId)) return;
    const siblingMaxLane = Math.max(-1, ...next.document.activities.filter(a => a.componentId === source.componentId).map(a => a.lane));
    const clone: Activity = {
      ...structuredClone(source),
      id: newId,
      name: `${source.name} (cópia)`,
      lane: Math.min(100, siblingMaxLane + 1),
      markers: source.markers.map((m, idx) => ({ ...structuredClone(m), id: `${newId}-m-${idx}` })),
      icons: (source.icons ?? []).map((ic, idx) => ({ ...structuredClone(ic), id: `${newId}-i-${idx}` })),
    };
    next.document.activities.push(clone);
  });
}

/** Creates a subordinate activity in the same component linked via parentId. */
export function addSubordinateActivity(plan: Plan, parentId: string, newId: string): Plan {
  const parent = plan.document.activities.find(a => a.id === parentId);
  if (!parent || !newId) return plan;
  return mutatePlan(plan, next => {
    if (next.document.activities.some(a => a.id === newId) || next.document.events.some(e => e.id === newId)) return;
    let startDate = next.document.meta.chartStart;
    let endDate = addDays(startDate, 14);
    try {
      startDate = resolveAnchor(parent.start, next.document, next.sopDate);
      const parentEnd = resolveAnchor(parent.end, next.document, next.sopDate);
      const duration = Math.max(1, Math.round((Date.parse(`${parentEnd}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000));
      endDate = addDays(startDate, Math.max(1, Math.round(duration / 2)));
    } catch { /* Fall back to chart window start */ }

    const siblings = next.document.activities.filter(a => a.componentId === parent.componentId).sort((a, b) => a.lane - b.lane);
    const parentIdx = siblings.findIndex(a => a.id === parentId);
    let insertLane = parent.lane + 1;
    for (let i = parentIdx + 1; i < siblings.length; i++) {
      if (siblings[i].parentId === parentId) insertLane = siblings[i].lane + 1;
      else break;
    }
    for (const item of siblings) {
      if (item.lane >= insertLane && item.lane < 100) item.lane += 1;
    }
    const sub: Activity = {
      id: newId,
      componentId: parent.componentId,
      parentId,
      name: `Subatividade de ${parent.name}`.slice(0, 120),
      start: { kind: 'absolute', date: startDate },
      end: { kind: 'absolute', date: endDate },
      status: parent.status,
      lane: Math.min(100, insertLane),
      owner: parent.owner,
      category: parent.category,
      progress: 0,
      markers: [],
      delays: [],
    };
    next.document.activities.push(sub);
  });
}

/** Recalculates activity end date from its resolved start date plus a non-negative day duration. */
export function setActivityDurationDays(plan: Plan, activityId: string, days: number): Plan {
  if (!Number.isFinite(days) || days < 0) return plan;
  return mutatePlan(plan, next => {
    const activity = next.document.activities.find(a => a.id === activityId);
    if (!activity) return;
    try {
      const start = resolveAnchor(activity.start, next.document, next.sopDate);
      if (!isIsoDate(start)) return;
      const clampedDays = Math.min(3650, Math.max(0, Math.round(days)));
      activity.end = { kind: 'absolute', date: addDays(start, clampedDays) };
    } catch {
      /* Unresolved start anchor cannot compute duration yet. */
    }
  });
}

export function addStudioDependency(
  plan: Plan,
  fromId: string,
  toId: string,
  type: StudioDependencyType = 'FS',
  id: string,
): Plan {
  if (!fromId || !toId || fromId === toId || !id) return plan;
  return mutatePlan(plan, (_next, studio) => {
    const list = studio.dependencies ?? [];
    if (list.some(dep => dep.id === id || (dep.fromId === fromId && dep.toId === toId))) return;
    studio.dependencies = [...list, { id, fromId, toId, type, color: '#64748B', strokeWidth: 1.5, dashed: false }];
  });
}

export function updateStudioDependency(plan: Plan, id: string, patch: Partial<StudioDependency>): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.dependencies = (studio.dependencies ?? []).map(dep => (dep.id === id ? { ...dep, ...patch, id: dep.id } : dep));
  });
}

export function removeStudioDependency(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.dependencies = (studio.dependencies ?? []).filter(dep => dep.id !== id);
  });
}

export function addStudioShape(plan: Plan, shape: StudioShape): Plan {
  return mutatePlan(plan, (_next, studio) => {
    const list = studio.shapes ?? [];
    if (list.some(item => item.id === shape.id)) return;
    studio.shapes = [...list, shape];
  });
}

export function updateStudioShape(plan: Plan, id: string, patch: Partial<StudioShape>): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.shapes = (studio.shapes ?? []).map(item => (item.id === id ? { ...item, ...patch, id: item.id } : item));
  });
}

export function removeStudioShape(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.shapes = (studio.shapes ?? []).filter(item => item.id !== id);
  });
}

export function duplicateStudioShape(plan: Plan, id: string, newId: string): Plan {
  const source = plan.document.studio?.shapes?.find(item => item.id === id);
  if (!source || !newId) return plan;
  return addStudioShape(plan, { ...structuredClone(source), id: newId, x: source.x + 20, y: source.y + 20 });
}

export function addStudioImage(plan: Plan, image: StudioImage): Plan {
  return mutatePlan(plan, (_next, studio) => {
    const list = studio.images ?? [];
    if (list.some(item => item.id === image.id)) return;
    studio.images = [...list, image];
  });
}

export function updateStudioImage(plan: Plan, id: string, patch: Partial<StudioImage>): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.images = (studio.images ?? []).map(item => (item.id === id ? { ...item, ...patch, id: item.id } : item));
  });
}

export function removeStudioImage(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.images = (studio.images ?? []).filter(item => item.id !== id);
  });
}

export function addStudioTable(plan: Plan, table: StudioTable): Plan {
  return mutatePlan(plan, (_next, studio) => {
    const list = studio.tables ?? [];
    if (list.some(item => item.id === table.id)) return;
    studio.tables = [...list, table];
  });
}

export function updateStudioTable(plan: Plan, id: string, patch: Partial<StudioTable>): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.tables = (studio.tables ?? []).map(item => (item.id === id ? { ...item, ...patch, id: item.id } : item));
  });
}

export function removeStudioTable(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.tables = (studio.tables ?? []).filter(item => item.id !== id);
  });
}

export function updateStudioTableCell(plan: Plan, id: string, row: number, col: number, value: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.tables = (studio.tables ?? []).map(table => {
      if (table.id !== id) return table;
      if (row === -1 && col >= 0 && col < table.headers.length) {
        return { ...table, headers: table.headers.map((h, i) => (i === col ? value : h)) };
      }
      if (row >= 0 && row < table.rows.length && col >= 0 && col < table.rows[row].length) {
        return { ...table, rows: table.rows.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? value : c)) : r)) };
      }
      return table;
    });
  });
}

export function addStudioTableRow(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.tables = (studio.tables ?? []).map(table =>
      table.id === id && table.rows.length < 30
        ? { ...table, rows: [...table.rows, table.headers.map(() => '—')], h: table.h + 28 }
        : table,
    );
  });
}

export function addStudioTableCol(plan: Plan, id: string): Plan {
  return mutatePlan(plan, (_next, studio) => {
    studio.tables = (studio.tables ?? []).map(table =>
      table.id === id && table.headers.length < 12
        ? {
            ...table,
            headers: [...table.headers, `Col ${table.headers.length + 1}`],
            rows: table.rows.map(r => [...r, '—']),
            w: table.w + 80,
          }
        : table,
    );
  });
}

export function addStudioAnnotation(plan: Plan, note: TimelineAnnotation): Plan {
  return mutatePlan(plan, next => {
    const list = next.document.annotations ?? [];
    if (list.some(item => item.id === note.id)) return;
    next.document.annotations = [...list, note];
  });
}

export function updateStudioAnnotation(plan: Plan, id: string, patch: Partial<TimelineAnnotation>): Plan {
  return mutatePlan(plan, next => {
    next.document.annotations = (next.document.annotations ?? []).map(item => (item.id === id ? { ...item, ...patch, id: item.id } : item));
  });
}

export function removeStudioAnnotation(plan: Plan, id: string): Plan {
  return mutatePlan(plan, next => {
    next.document.annotations = (next.document.annotations ?? []).filter(item => item.id !== id);
  });
}

export type MultiSelectionRef =
  | { kind: 'event'; id: string }
  | { kind: 'activity'; id: string }
  | { kind: 'shape'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'table'; id: string };

/** Moves multiple selected items simultaneously by deltaDays (for dated items) and deltaX/deltaY (for canvas objects). */
export function moveMultiSelection(plan: Plan, items: readonly MultiSelectionRef[], deltaDays: number, deltaX: number, deltaY: number): Plan {
  let next = structuredClone(plan);
  const roundedDays = Math.round(deltaDays);
  for (const item of items) {
    if (item.kind === 'event' && roundedDays !== 0) {
      const ev = next.document.events.find(e => e.id === item.id);
      if (ev) {
        try {
          const resolved = resolveAnchor(ev.when, next.document, next.sopDate);
          next = moveEventDate(next, ev.id, addDays(resolved, roundedDays));
        } catch { /* Skip unresolved event */ }
      }
    } else if (item.kind === 'activity' && roundedDays !== 0) {
      const act = next.document.activities.find(a => a.id === item.id);
      if (act) {
        try {
          const start = resolveAnchor(act.start, next.document, next.sopDate);
          const end = resolveAnchor(act.end, next.document, next.sopDate);
          act.start = { kind: 'absolute', date: addDays(start, roundedDays) };
          act.end = { kind: 'absolute', date: addDays(end, roundedDays) };
        } catch { /* Skip unresolved activity */ }
      }
    } else if (item.kind === 'text') {
      const note = next.document.annotations?.find(n => n.id === item.id);
      if (note) {
        if (roundedDays !== 0 && isIsoDate(note.date)) note.date = addDays(note.date, roundedDays);
        if (deltaY !== 0) note.y = Math.max(0, Math.min(1, note.y + deltaY / 500));
      }
    } else if (item.kind === 'shape') {
      const shape = next.document.studio?.shapes?.find(s => s.id === item.id);
      if (shape) {
        shape.x = Math.max(0, Math.round(shape.x + deltaX));
        shape.y = Math.max(0, Math.round(shape.y + deltaY));
      }
    } else if (item.kind === 'image') {
      const img = next.document.studio?.images?.find(i => i.id === item.id);
      if (img) {
        img.x = Math.max(0, Math.round(img.x + deltaX));
        img.y = Math.max(0, Math.round(img.y + deltaY));
      }
    } else if (item.kind === 'table') {
      const tbl = next.document.studio?.tables?.find(t => t.id === item.id);
      if (tbl) {
        tbl.x = Math.max(0, Math.round(tbl.x + deltaX));
        tbl.y = Math.max(0, Math.round(tbl.y + deltaY));
      }
    }
  }
  return next;
}

export interface StudioHistoryEntry {
  id: string;
  label: string;
  at: string;
  snapshot: Plan;
}

export interface StudioHistoryState {
  past: StudioHistoryEntry[];
  present: StudioHistoryEntry;
  future: StudioHistoryEntry[];
}

const HISTORY_LIMIT = 50;

export function createStudioHistory(initial: Plan, label = 'Estado inicial'): StudioHistoryState {
  return {
    past: [],
    present: { id: 'hist-0', label, at: new Date().toISOString(), snapshot: structuredClone(initial) },
    future: [],
  };
}

export function pushStudioHistory(state: StudioHistoryState, nextPlan: Plan, label: string, id: string, at = new Date().toISOString()): StudioHistoryState {
  if (JSON.stringify(state.present.snapshot) === JSON.stringify(nextPlan)) return state;
  const entry: StudioHistoryEntry = { id, label, at, snapshot: structuredClone(nextPlan) };
  return {
    past: [...state.past, state.present].slice(-(HISTORY_LIMIT - 1)),
    present: entry,
    future: [],
  };
}

export function undoStudioHistory(state: StudioHistoryState): StudioHistoryState {
  if (!state.past.length) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
  };
}

export function redoStudioHistory(state: StudioHistoryState): StudioHistoryState {
  if (!state.future.length) return state;
  const [next, ...rest] = state.future;
  return {
    past: [...state.past, state.present].slice(-(HISTORY_LIMIT - 1)),
    present: next,
    future: rest,
  };
}

export function jumpStudioHistory(state: StudioHistoryState, entryId: string): StudioHistoryState {
  if (state.present.id === entryId) return state;
  const pastIdx = state.past.findIndex(e => e.id === entryId);
  if (pastIdx >= 0) {
    const target = state.past[pastIdx];
    const movedToFuture = [...state.past.slice(pastIdx + 1), state.present, ...state.future].slice(0, HISTORY_LIMIT);
    return { past: state.past.slice(0, pastIdx), present: target, future: movedToFuture };
  }
  const futureIdx = state.future.findIndex(e => e.id === entryId);
  if (futureIdx >= 0) {
    const target = state.future[futureIdx];
    const movedToPast = [...state.past, state.present, ...state.future.slice(0, futureIdx)].slice(-(HISTORY_LIMIT - 1));
    return { past: movedToPast, present: target, future: state.future.slice(futureIdx + 1) };
  }
  return state;
}
