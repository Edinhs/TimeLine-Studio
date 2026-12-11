import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { AppState, AuditChange, AuditEvent } from '../shared/types.js';

// Store only changed leaves. Never snapshot an entire plan/import or opaque payload.
const omitted = /^(legacyPayload|storageKey|extractedText|token|accessToken|password|secret|credentials|authorization)$/i;
function differences(before: unknown, after: unknown, field: string, result: AuditChange[]) {
  if (isDeepStrictEqual(before, after)) return;
  if ((before !== null && typeof before === 'object') || (after !== null && typeof after === 'object')) {
    if (Array.isArray(before) || Array.isArray(after)) {
      const left = Array.isArray(before) ? before : [], right = Array.isArray(after) ? after : [];
      const identified = [...left, ...right].every(v => v && typeof v === 'object' && typeof v.id === 'string');
      if (identified) {
        const beforeOrder = left.map(v => v.id as string), afterOrder = right.map(v => v.id as string);
        if (JSON.stringify(beforeOrder) !== JSON.stringify(afterOrder)) result.push({ field: `${field}.order`, before: beforeOrder, after: afterOrder });
        const older = new Map(left.map(v => [v.id as string, v])), current = new Map(right.map(v => [v.id as string, v]));
        for (const id of new Set([...beforeOrder, ...afterOrder])) differences(older.get(id), current.get(id), `${field}.${id}`, result);
      } else {
        for (let i = 0; i < Math.max(left.length, right.length); i++) differences(left[i], right[i], `${field}.${i}`, result);
      }
      return;
    }
    const left = before && typeof before === 'object' ? before as Record<string, unknown> : {};
    const right = after && typeof after === 'object' ? after as Record<string, unknown> : {};
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) if (!omitted.test(key)) differences(left[key], right[key], field ? `${field}.${key}` : key, result);
    return;
  }
  const safeValue = (value: unknown) => typeof value === 'string' && /^data:/i.test(value)
    ? { sha256: createHash('sha256').update(value).digest('hex') }
    : value ?? null;
  result.push({ field, before: safeValue(before), after: safeValue(after) });
}

const kindFor: Record<string, keyof AppState> = {
  plan: 'plans', owner: 'plans', publication: 'plans', grant: 'grants', dependency: 'dependencies',
  deliverables: 'deliverables', risks: 'risks', access: 'accessRequests', baseline: 'baselines',
  scenario: 'scenarios', program: 'programs', folder: 'folders', proposal: 'proposals', import: 'imports', governance: 'governance',
};

export function auditPlanId(state: AppState, event: AuditEvent): string | undefined {
  if (event.planId) return event.planId;
  if (state.plans.some(p => p.id === event.targetId)) return event.targetId;
  return state.proposals.find(p => p.id === event.targetId)?.planId ?? state.imports.find(i => i.id === event.targetId)?.committedPlanId;
}

/** Called before COMMIT in both stores: audit deltas and the write share rollback. */
export function enrichAudit(before: AppState, state: AppState) {
  const oldIds = new Set(before.audit.map(e => e.id));
  for (const event of state.audit.filter(e => !oldIds.has(e.id))) {
    event.planId ??= auditPlanId(state, event) ?? auditPlanId(before, event);
    const kind = kindFor[event.action.split('.')[0]];
    if (!kind || event.changes) continue;
    const entries = (value: AppState) => new Map((value[kind] as unknown as Record<string, unknown>[]).map(entry => [String(entry.id), entry]));
    const left = entries(before), right = entries(state);
    const ids = new Set([...left.keys(), ...right.keys()]);
    const changes: AuditChange[] = [];
    let resource: string | undefined;
    for (const id of ids) {
      const old = left.get(id), current = right.get(id), value = current ?? old!;
      const belongs = id === event.targetId || value.planId === event.targetId || value.programId === event.targetId || value.toPlanId === event.targetId;
      if (!belongs || isDeepStrictEqual(old, current)) continue;
      resource ??= id;
      // Imported documents contain unreviewed source material, so only audit workflow metadata.
      const safe = (v: Record<string, unknown> | undefined) => {
        if (!v) return v;
        const omitDocument = !old || kind === 'imports' || kind === 'baselines' || kind === 'scenarios' || kind === 'proposals';
        const entries = Object.entries(v).filter(([k]) => !(omitDocument && k === 'document') && !(kind === 'imports' && k === 'items'));
        if (omitDocument && v.document) {
          const document = v.document as Record<string, unknown[]>;
          entries.push(['documentCounts', Object.fromEntries(['events', 'activities', 'components', 'oprCards'].map(key => [key, document[key]?.length ?? 0]))]);
        }
        return Object.fromEntries(entries);
      };
      differences(safe(old), safe(current), kind === 'plans' ? '' : `${kind}.${id}`, changes);
    }
    event.resourceId ??= resource ?? event.targetId;
    event.changes = changes;
  }
}
