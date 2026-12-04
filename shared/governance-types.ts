import type { Access, Baseline, Dependency, Deliverable, Plan, Risk } from './types.js';

export interface Raci { responsibleId: string; accountableId: string; consultedIds: string[]; informedIds: string[] }
export interface WorkPackage { id: string; parentId?: string; title: string; acceptanceCriteria: string; weight: number; activityId?: string; deliverableId?: string; raci: Raci }
export interface RaidEntry { id: string; kind: 'assumption' | 'issue'; title: string; description: string; ownerId: string; dueDate: string; status: 'open' | 'closed'; response: string; evidence: string }
export interface GateCriterion { id: string; title: string; required: boolean; met: boolean; evidence: string }
export interface ManagementGate { id: string; title: string; eventId: string; approverId: string; criteria: GateCriterion[] }
export interface ScheduleLink { id: string; fromItemId: string; toItemId: string; lagDays: number }
export interface GovernanceConfig { workPackages: WorkPackage[]; raid: RaidEntry[]; gates: ManagementGate[]; scheduleLinks: ScheduleLink[] }
export interface GateDecision { id: string; gateId: string; status: 'go' | 'hold' | 'no_go'; reason: string; actorId: string; at: string; planVersion: number; configRevision: number; gateSnapshot: ManagementGate; invalidatedAt?: string }
export interface BaselineApproval { id: string; baselineId: string; actorId: string; at: string; reason: string; planVersion: number }
export interface ReviewAction { id: string; description: string; ownerId: string; dueDate: string; evidence: string; status: 'pending' | 'done' }
export interface ManagementReview { id: string; at: string; actorId: string; planVersion: number; summary: string; actions: ReviewAction[] }
export interface ChangeDecision { id: string; proposalId: string; baseVersion: number; status: 'approved' | 'rejected'; reason: string; impacts: { scope: string; schedule: string; resources: string }; actorId: string; at: string }
export interface PlanGovernance extends GovernanceConfig { id: string; planId: string; revision: number; decisions: GateDecision[]; baselineApprovals: BaselineApproval[]; reviews: ManagementReview[]; changeDecisions: ChangeDecision[] }
export interface GovernancePlan { plan: Plan; access: Access; baselines: Baseline[]; governance: PlanGovernance; deliverables: Deliverable[]; risks: Risk[] }
export interface GovernanceWorkspace { plans: GovernancePlan[]; dependencies: Dependency[]; incompleteCoverage: boolean }
export interface BaselineVariance { itemId: string; title: string; kind: 'activity' | 'event'; status: 'changed' | 'unchanged' | 'added' | 'removed' | 'unresolved'; startDeltaDays?: number; endDeltaDays?: number }
export interface CpmNode { key: string; planId: string; itemId: string; title: string; durationDays: number; earliestStart: number; earliestFinish: number; latestStart: number; latestFinish: number; floatDays: number; critical: boolean }
export interface CpmAnalysis { status: 'valid' | 'invalid' | 'empty'; nodes: CpmNode[]; durationDays: number; warnings: string[] }
export interface GovernanceIndicators { weightedProgress: number | null; acceptedPackages: number; totalLeafPackages: number; warnings: string[] }
export const emptyGovernance = (planId: string): PlanGovernance => ({ id: planId, planId, revision: 0, workPackages: [], raid: [], gates: [], scheduleLinks: [], decisions: [], baselineApprovals: [], reviews: [], changeDecisions: [] });
