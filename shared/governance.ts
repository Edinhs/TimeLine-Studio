import type { Baseline, Deliverable, Dependency, Plan, PlanDocument } from './types.js';
import type { BaselineVariance, CpmAnalysis, CpmNode, GovernanceIndicators, PlanGovernance } from './governance-types.js';
import { isIsoDate, resolveAnchor } from './time.js';

const day = (date: string) => +new Date(`${date}T00:00:00Z`) / 86400000;
type DatedItem = { id: string; title: string; kind: 'activity' | 'event'; start?: number; end?: number };
function datedItems(document: PlanDocument, sopDate: string): DatedItem[] {
  return [
    ...document.activities.map(a => ({ id: a.id, title: a.name, kind: 'activity' as const, startAnchor: a.start, endAnchor: a.end })),
    ...document.events.map(e => ({ id: e.id, title: e.label, kind: 'event' as const, startAnchor: e.when, endAnchor: e.when })),
  ].map(({ startAnchor, endAnchor, ...item }) => {
    try {
      const start = resolveAnchor(startAnchor, document, sopDate), end = resolveAnchor(endAnchor, document, sopDate);
      if (!isIsoDate(start) || !isIsoDate(end) || day(end) < day(start)) return item;
      return { ...item, start: day(start), end: day(end) };
    } catch { return item; }
  });
}

/** Resolve both snapshots independently: a shifted SOP can change an unchanged anchor. */
export function baselineVariances(plan: Plan, baseline: Baseline): BaselineVariance[] {
  const old = new Map(datedItems(baseline.document, baseline.sopDate).map(i => [JSON.stringify([i.kind, i.id]), i]));
  const result: BaselineVariance[] = [];
  for (const item of datedItems(plan.document, plan.sopDate)) {
    const key = JSON.stringify([item.kind, item.id]), previous = old.get(key);
    old.delete(key);
    const base = { itemId: item.id, title: item.title, kind: item.kind };
    if (!previous) result.push({ ...base, status: 'added' });
    else if (item.start === undefined || previous.start === undefined || item.end === undefined || previous.end === undefined) result.push({ ...base, status: 'unresolved' });
    else {
      const startDeltaDays = item.start - previous.start, endDeltaDays = item.end - previous.end;
      result.push({ ...base, status: startDeltaDays || endDeltaDays ? 'changed' : 'unchanged', startDeltaDays, endDeltaDays });
    }
  }
  for (const item of old.values()) result.push({ itemId: item.id, title: item.title, kind: item.kind, status: 'removed' });
  return result;
}

export function governanceIndicators(governance: PlanGovernance, deliverables: Deliverable[]): GovernanceIndicators {
  const parents = new Set(governance.workPackages.map(p => p.parentId).filter(Boolean));
  const leaves = governance.workPackages.filter(p => !parents.has(p.id));
  const deliveries = new Map(deliverables.filter(d => d.planId === governance.planId).map(d => [d.id, d]));
  const warnings: string[] = [];
  let totalWeight = 0, acceptedWeight = 0, acceptedPackages = 0;
  let invalidWeights = false;
  for (const p of leaves) {
    if (!Number.isFinite(p.weight) || p.weight <= 0) invalidWeights = true;
    totalWeight += p.weight;
    const delivery = p.deliverableId ? deliveries.get(p.deliverableId) : undefined;
    if (!delivery) warnings.push(`Pacote ${p.title}: sem vínculo com entregável; aceite desconhecido.`);
    else if (!delivery.evidence.trim()) warnings.push(`Pacote ${p.title}: entregável sem evidência de aceite.`);
    if (delivery?.status === 'done' && delivery.evidence.trim()) { acceptedPackages++; acceptedWeight += p.weight; }
  }
  if (!Number.isFinite(totalWeight) || !Number.isFinite(acceptedWeight)) invalidWeights = true;
  if (invalidWeights) warnings.push('Pesos inválidos ou soma fora do limite numérico; avanço indisponível.');
  return { weightedProgress: !invalidWeights && leaves.length && totalWeight > 0 ? acceptedWeight / totalWeight * 100 : null, acceptedPackages, totalLeafPackages: leaves.length, warnings };
}

export const cpmKey = (planId: string, itemId: string): string => JSON.stringify([planId, itemId]);

/** FS network in elapsed UTC days; supplied dates determine durations only. */
export function analyzeCpm(plans: Plan[], governance: PlanGovernance[], dependencies: Dependency[], incompleteCoverage = false): CpmAnalysis {
  const warnings: string[] = [];
  if (incompleteCoverage) warnings.push('Cobertura incompleta: existem planos fora do escopo autorizado.');
  const nodes: CpmNode[] = [], index = new Map<string, number>();
  let invalid = false;
  for (const plan of plans) for (const item of datedItems(plan.document, plan.sopDate)) {
    const key = cpmKey(plan.id, item.id);
    if (index.has(key)) { warnings.push(`Identificador de item duplicado no plano ${plan.name}.`); invalid = true; continue; }
    if (item.start === undefined || item.end === undefined) { warnings.push(`Datas ou duração inválidas: ${item.title}.`); invalid = true; }
    index.set(key, nodes.length);
    nodes.push({ key, planId: plan.id, itemId: item.id, title: item.title, durationDays: item.start === undefined || item.end === undefined ? 0 : item.end - item.start, earliestStart: 0, earliestFinish: 0, latestStart: 0, latestFinish: 0, floatDays: 0, critical: false });
  }
  const outgoing: { to: number; lag: number }[][] = nodes.map(() => []), incoming = nodes.map(() => 0);
  const neighbours: number[][] = nodes.map(() => []);
  let edges = 0;
  function link(fromKey: string, toKey: string, lag: number) {
    const from = index.get(fromKey), to = index.get(toKey);
    if (from === undefined || to === undefined || !Number.isSafeInteger(lag) || Math.abs(lag) > 3650) { warnings.push('Vínculo inválido: item ausente ou defasagem fora do intervalo inteiro de -3650 a 3650 dias.'); invalid = true; return; }
    outgoing[from].push({ to, lag }); incoming[to]++; neighbours[from].push(to); neighbours[to].push(from); edges++;
  }
  const planIds = new Set(plans.map(p => p.id));
  for (const g of governance) if (planIds.has(g.planId)) for (const l of g.scheduleLinks) link(cpmKey(g.planId, l.fromItemId), cpmKey(g.planId, l.toItemId), l.lagDays);
  for (const d of dependencies) link(cpmKey(d.fromPlanId, d.fromItemId), cpmKey(d.toPlanId, d.toItemId), d.lagDays);
  const fail = (): CpmAnalysis => ({ status: 'invalid', nodes: [], durationDays: 0, warnings });
  if (invalid) return fail();
  if (!nodes.length) return { status: 'empty', nodes: [], durationDays: 0, warnings };
  if (!edges) warnings.push('Rede parcial: nenhum vínculo de precedência cadastrado.');
  const visited = new Set<number>(); let components = 0;
  for (let i = 0; i < nodes.length; i++) if (!visited.has(i)) {
    components++; const stack = [i]; visited.add(i);
    while (stack.length) for (const neighbour of neighbours[stack.pop()!]) if (!visited.has(neighbour)) { visited.add(neighbour); stack.push(neighbour); }
  }
  if (components > 1) warnings.push(`Rede parcial: ${components} componentes desconectados; confirme a cobertura dos vínculos.`);
  const queue = incoming.flatMap((count, i) => count === 0 ? [i] : []), order: number[] = [];
  let durationDays = 0;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const i = queue[cursor], node = nodes[i]; order.push(i);
    node.earliestFinish = node.earliestStart + node.durationDays;
    if (!Number.isSafeInteger(node.earliestFinish)) { warnings.push('Duração da rede fora do limite numérico; cálculo CPM indisponível.'); return fail(); }
    durationDays = Math.max(durationDays, node.earliestFinish);
    for (const edge of outgoing[i]) { nodes[edge.to].earliestStart = Math.max(nodes[edge.to].earliestStart, node.earliestFinish + edge.lag); if (--incoming[edge.to] === 0) queue.push(edge.to); }
  }
  if (order.length !== nodes.length) { warnings.push('Ciclo na rede de precedências; cálculo CPM indisponível.'); return fail(); }
  for (let cursor = order.length - 1; cursor >= 0; cursor--) {
    const i = order[cursor], node = nodes[i]; node.latestFinish = durationDays;
    for (const edge of outgoing[i]) node.latestFinish = Math.min(node.latestFinish, nodes[edge.to].latestStart - edge.lag);
    node.latestStart = node.latestFinish - node.durationDays;
    node.floatDays = node.latestStart - node.earliestStart; node.critical = Math.abs(node.floatDays) < 1e-9;
  }
  return { status: 'valid', nodes, durationDays, warnings };
}
