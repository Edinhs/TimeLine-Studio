import type { Anchor, Plan, PlanDocument, TimelineEvent } from './types.js';
import { isIsoDate, resolveAnchor } from './time.js';

export const LIGHT_RESKIN_MILESTONES = [
  { code: 'SOPM', label: 'SOPM', weeks: 0, aliases: ['SOP', 'SOPM'] },
  { code: 'X3', label: 'X3', weeks: 8, aliases: ['X3'] },
  { code: 'LRM', label: 'LRM', weeks: 8, aliases: ['LRM'] },
  { code: 'X2', label: 'X2', weeks: 12, aliases: ['X2'] },
  { code: 'MPRM', label: 'MPRM', weeks: 23, aliases: ['MPRM'] },
  { code: 'X1', label: 'X1', weeks: 23, aliases: ['X1'] },
  { code: 'X0', label: 'X0', weeks: 35, aliases: ['X0', 'X0 Review'] },
  { code: 'SHRM', label: 'SHRM', weeks: 70, aliases: ['SHRM'] },
  { code: 'SFM', label: 'SFM', weeks: 96, aliases: ['SFM'] },
  { code: 'CM', label: 'CM (Restart Review)', weeks: 104, aliases: ['CM', 'CM (Restart Review)'] },
  { code: 'PM', label: 'CAD Advanced (PM)', weeks: 116, aliases: ['PM', 'CAD Advanced (PM)'] },
] as const;

export const isSopMilestone = (event: TimelineEvent) => event.kind === 'milestone' &&
  [event.code, event.label, event.id].some(value => value && /^SOPM?$/i.test(value.trim()));
const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toUpperCase();
export function presetCandidates(document: PlanDocument, code: string): TimelineEvent[] {
  const definition = LIGHT_RESKIN_MILESTONES.find(item => item.code === code);
  if (!definition) return [];
  if (code === 'SOPM') return document.events.filter(isSopMilestone);
  const byCode = document.events.filter(event => normalize(event.code || '') === code);
  return byCode.length ? byCode : document.events.filter(event => definition.aliases.some(alias => normalize(event.label) === normalize(alias)));
}

/** Called only for an explicit SOP change, never when loading a document. */
export function synchronizePlanSop<T extends { document: PlanDocument; sopDate: string }>(input: T, date: string): T {
  if (!isIsoDate(date)) throw new Error('Informe uma data válida para o SOP.');
  const next = structuredClone(input), roots = next.document.events.filter(isSopMilestone);
  if (roots.length > 1) throw new Error('Há mais de um milestone SOP. Revise os marcos SOP/SOPM antes de continuar.');
  next.sopDate = date;
  if (roots[0]) roots[0].when = { kind: 'absolute', date };
  expandMilestoneWindow(next);
  return next;
}

export function expandMilestoneWindow(input: { document: PlanDocument; sopDate: string }): void {
  const dates = input.document.events.flatMap(event => {
    try { return [resolveAnchor(event.when, input.document, input.sopDate)]; } catch { return []; }
  });
  const meta = input.document.meta;
  for (const date of dates) {
    if (isIsoDate(date) && date < meta.chartStart) meta.chartStart = date;
    if (isIsoDate(date) && date > meta.chartEnd) meta.chartEnd = date;
  }
}

export function editPlanMilestone(plan: Plan, id: string, patch: Partial<TimelineEvent>): Plan {
  const next = structuredClone(plan), event = next.document.events.find(item => item.id === id);
  if (!event) return next;
  const wasSop = isSopMilestone(event);
  Object.assign(event, patch);
  if (wasSop && isSopMilestone(event) && patch.when?.kind === 'absolute' && isIsoDate(patch.when.date))
    return synchronizePlanSop(next, patch.when.date);
  expandMilestoneWindow(next);
  return next;
}

export interface MilestonePresetRow {
  code: string;
  label: string;
  weeks: number;
  apply: boolean;
  targetId: string;
  newId: string;
  dateMode?: 'sop' | 'manual';
  manualDate?: string;
  kind?: TimelineEvent['kind'];
  lineColor?: string;
  deleted?: boolean;
  isCustom?: boolean;
}
export function milestonePresetRows(plan: Plan, makeId: () => string): MilestonePresetRow[] {
  return LIGHT_RESKIN_MILESTONES.map(item => {
    const matches = presetCandidates(plan.document, item.code);
    return { code: item.code, label: matches.length === 1 ? matches[0].label : item.label, weeks: item.weeks,
      apply: item.code === 'SOPM' || matches.length === 0, targetId: matches.length === 1 ? matches[0].id : '', newId: makeId() };
  });
}
export function editableMilestoneRows(plan: Plan, makeId: () => string): MilestonePresetRow[] {
  const matchedIds = new Set<string>();
  const rows: MilestonePresetRow[] = LIGHT_RESKIN_MILESTONES.map(item => {
    const matches = presetCandidates(plan.document, item.code);
    for (const m of matches) matchedIds.add(m.id);
    const existing = matches.length === 1 ? matches[0] : undefined;
    let resolved = '';
    if (existing) {
      try { resolved = resolveAnchor(existing.when, plan.document, plan.sopDate); } catch { resolved = ''; }
    }
    const isManual = !!existing && existing.when.kind === 'absolute' && item.code !== 'SOPM';
    const isSopAnchor = !!existing && existing.when.kind === 'sop' && existing.when.weeks <= 0;
    return {
      code: item.code,
      label: existing ? existing.label : item.label,
      weeks: isSopAnchor ? Math.abs(existing!.when.kind === 'sop' ? existing!.when.weeks : 0) : item.weeks,
      apply: item.code === 'SOPM' || matches.length === 0 || !!existing,
      targetId: existing ? existing.id : '',
      newId: existing ? existing.id : makeId(),
      dateMode: isManual ? 'manual' : 'sop',
      manualDate: resolved || undefined,
      kind: existing?.kind || 'milestone',
      lineColor: existing?.lineColor,
    };
  });
  for (const ev of plan.document.events) {
    if (matchedIds.has(ev.id) || isSopMilestone(ev)) continue;
    let resolved = '';
    try { resolved = resolveAnchor(ev.when, plan.document, plan.sopDate); } catch { resolved = ''; }
    const isSopAnchor = ev.when.kind === 'sop' && ev.when.weeks <= 0;
    rows.push({
      code: ev.code || `CUSTOM-${ev.id}`,
      label: ev.label,
      weeks: isSopAnchor && ev.when.kind === 'sop' ? Math.abs(ev.when.weeks) : 0,
      apply: true,
      targetId: ev.id,
      newId: ev.id,
      dateMode: isSopAnchor ? 'sop' : 'manual',
      manualDate: resolved || undefined,
      kind: ev.kind,
      lineColor: ev.lineColor,
      isCustom: true,
    });
  }
  return rows;
}

export interface MilestoneDateChange { kind: 'event' | 'activity-start' | 'activity-end' | 'marker' | 'icon'; id: string; label: string; before: string; after: string }
function datedItems(plan: Plan) {
  const items: { kind: MilestoneDateChange['kind']; id: string; label: string; anchor: import('./types.js').Anchor }[] = [];
  for (const event of plan.document.events) items.push({ kind: 'event', id: event.id, label: event.label, anchor: event.when });
  for (const activity of plan.document.activities) {
    items.push({ kind: 'activity-start', id: activity.id, label: activity.name, anchor: activity.start },
      { kind: 'activity-end', id: activity.id, label: activity.name, anchor: activity.end });
    for (const marker of activity.markers) if (marker.when) items.push({ kind: 'marker', id: `${activity.id}:${marker.id}`, label: `${activity.name} · ${marker.label}`, anchor: marker.when });
    for (const icon of activity.icons || []) items.push({ kind: 'icon', id: `${activity.id}:${icon.id}`, label: `${activity.name} · ${icon.label || icon.kind}`, anchor: icon.when });
  }
  return items.map(item => { let date = ''; try { date = resolveAnchor(item.anchor, plan.document, plan.sopDate); } catch { /* Invalid drafts are validated before applying. */ } return { ...item, date }; });
}
export function milestoneDateChanges(before: Plan, after: Plan): MilestoneDateChange[] {
  const original = new Map(datedItems(before).map(item => [`${item.kind}:${item.id}`, item.date]));
  return datedItems(after).filter(item => original.has(`${item.kind}:${item.id}`) && original.get(`${item.kind}:${item.id}`) !== item.date)
    .map(item => ({ kind: item.kind, id: item.id, label: item.label, before: original.get(`${item.kind}:${item.id}`)!, after: item.date }));
}

/** Atomic copy: the caller decides when the reviewed result enters the draft. */
export function applyMilestonePreset(plan: Plan, sopDate: string, rows: MilestonePresetRow[]): Plan {
  if (!isIsoDate(sopDate)) throw new Error('Informe uma data válida para o SOP.');
  if (rows.length !== LIGHT_RESKIN_MILESTONES.length || new Set(rows.map(row => row.code)).size !== rows.length)
    throw new Error('Revise a seleção de milestones padrão.');
  let next = structuredClone(plan);
  if (next.document.events.filter(isSopMilestone).length > 1)
    throw new Error('Há mais de um milestone SOP. Revise os marcos SOP/SOPM antes de continuar.');
  const used = new Set<string>();
  for (const definition of LIGHT_RESKIN_MILESTONES) {
    const row = rows.find(item => item.code === definition.code);
    if (!row || definition.code === 'SOPM' && (!row.apply || row.weeks !== 0)) throw new Error('Revise a seleção de milestones padrão.');
    const candidates = presetCandidates(plan.document, definition.code);
    if (candidates.length > 1 && !candidates.some(event => event.id === row.targetId))
      throw new Error('Selecione qual marco existente corresponde ao padrão.');
    if (!row.apply) continue;
    if (!row.label.trim() || row.label.length > 300 || !Number.isInteger(row.weeks) || row.weeks < 0 || row.weeks > 1000)
      throw new Error('Informe nomes válidos e semanas inteiras entre 0 e 1000.');
    if (row.targetId && !candidates.some(event => event.id === row.targetId) || candidates.length && !row.targetId)
      throw new Error('Selecione qual marco existente corresponde ao padrão.');
    const existing = next.document.events.find(event => event.id === row.targetId);
    const id = existing?.id || row.newId;
    if (!id || used.has(id) || !existing && next.document.events.some(event => event.id === id)) throw new Error('Revise a seleção de milestones padrão.');
    used.add(id);
    const event: TimelineEvent = { ...(existing || { id, kind: 'milestone', showLine: true, source: { kind: 'manual' } }),
      code: definition.code === 'SOPM' && /^SOPM?$/i.test(existing?.code || '') ? existing!.code : definition.code,
      label: row.label.trim(), kind: 'milestone', when: definition.code === 'SOPM' ? { kind: 'absolute', date: sopDate } : { kind: 'sop', weeks: -row.weeks } };
    if (existing) Object.assign(existing, event); else next.document.events.push(event);
  }
  next = synchronizePlanSop(next, sopDate);
  if (next.document.events.length > 500) throw new Error('O plano excede o limite de 500 marcos.');
  return next;
}

function hasEventDependents(doc: PlanDocument, eventId: string): boolean {
  if (doc.events.some(e => e.id !== eventId && e.when.kind === 'event' && e.when.eventId === eventId)) return true;
  for (const act of doc.activities) {
    if (act.start.kind === 'event' && act.start.eventId === eventId) return true;
    if (act.end.kind === 'event' && act.end.eventId === eventId) return true;
    if (act.markers.some(m => m.when?.kind === 'event' && m.when.eventId === eventId)) return true;
    if ((act.icons || []).some(ic => ic.when.kind === 'event' && ic.when.eventId === eventId)) return true;
  }
  return false;
}

export function applyEditableMilestonePreset(plan: Plan, sopDate: string, rows: MilestonePresetRow[]): Plan {
  if (!isIsoDate(sopDate)) throw new Error('Informe uma data válida para o SOP.');
  if (!rows.length || new Set(rows.map(r => r.code)).size !== rows.length) {
    throw new Error('Revise a seleção de milestones padrão.');
  }
  let next = structuredClone(plan);
  if (next.document.events.filter(isSopMilestone).length > 1) {
    throw new Error('Há mais de um milestone SOP. Revise os marcos SOP/SOPM antes de continuar.');
  }

  const deletedIds = new Set(
    rows
      .filter(r => r.deleted && r.targetId && r.code !== 'SOPM')
      .map(r => r.targetId),
  );
  if (deletedIds.size) {
    next.document.events = next.document.events.filter(e => !deletedIds.has(e.id));
    for (const delId of deletedIds) {
      if (hasEventDependents(next.document, delId)) {
        throw new Error('Este marco possui referências vinculadas. Revise antes de excluir.');
      }
    }
  }

  const usedIds = new Set<string>();
  for (const row of rows) {
    if (row.deleted || !row.apply) continue;
    const isSopRow = row.code === 'SOPM';
    if (!row.label.trim() || row.label.length > 300) {
      throw new Error('Informe nomes válidos para todos os marcos selecionados.');
    }
    let when: Anchor;
    if (isSopRow) {
      when = { kind: 'absolute', date: sopDate };
    } else if (row.dateMode === 'manual') {
      if (!isIsoDate(row.manualDate || '')) throw new Error('Informe uma data válida para o marco.');
      when = { kind: 'absolute', date: row.manualDate! };
    } else {
      if (!Number.isInteger(row.weeks) || row.weeks < 0 || row.weeks > 1000) {
        throw new Error('Informe nomes válidos e semanas inteiras entre 0 e 1000.');
      }
      when = { kind: 'sop', weeks: -row.weeks };
    }

    const candidates = row.isCustom ? [] : presetCandidates(plan.document, row.code);
    if (!row.isCustom && candidates.length > 1 && !candidates.some(e => e.id === row.targetId)) {
      throw new Error('Selecione qual marco existente corresponde ao padrão.');
    }

    const existing = row.targetId ? next.document.events.find(e => e.id === row.targetId) : undefined;
    const id = existing?.id || row.newId;
    if (!id || usedIds.has(id) || (!existing && next.document.events.some(e => e.id === id))) {
      throw new Error('Revise a seleção de milestones padrão.');
    }
    usedIds.add(id);

    const lineColor = row.lineColor && /^#[0-9A-Fa-f]{6}$/.test(row.lineColor) ? row.lineColor : existing?.lineColor;
    const event: TimelineEvent = {
      ...(existing || { id, kind: 'milestone', showLine: true, source: { kind: 'manual' } }),
      ...(row.isCustom ? {} : { code: isSopRow && /^SOPM?$/i.test(existing?.code || '') ? existing!.code : row.code }),
      label: row.label.trim(),
      kind: row.kind || existing?.kind || 'milestone',
      when,
      ...(lineColor ? { lineColor } : {}),
    };
    if (existing) Object.assign(existing, event);
    else next.document.events.push(event);
  }

  next = synchronizePlanSop(next, sopDate);
  if (next.document.events.length > 500) throw new Error('O plano excede o limite de 500 marcos.');
  return next;
}
