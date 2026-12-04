import type { PlanGovernance } from './governance-types.js';
import type { PlanPresentation } from './opr-types.js';
import type { PlanCoverImage } from './vehicle-images.js';
export type Classification = 'C1' | 'C2' | 'C3' | 'C4';
export type Health = 'on_track' | 'attention' | 'risk';
export type Rag = 'green' | 'orange' | 'red' | 'none';
export type Anchor = { kind: 'absolute'; date: string } | { kind: 'sop'; weeks: number } | { kind: 'event'; eventId: string; weeks: number };
export interface Provenance { kind: 'manual' | 'import' | 'ai' | 'legacy'; ref?: string; page?: number; item?: string; confidence?: number; ambiguous?: boolean }
export interface TimelineEvent { id: string; label: string; code?: string; kind: 'milestone' | 'review' | 'focus' | 'style_event' | 'custom'; when: Anchor; showLine?: boolean; lineColor?: string; source?: Provenance }
export interface Component { id: string; name: string; groupId?: string; order: number; supplier?: string }
export type ActivityIconKind = 'snowflake' | 'star' | 'plane' | 'ship' | 'upload' | 'pin';
export interface ActivityIcon { id: string; kind: ActivityIconKind; when: Anchor; color?: string; offsetY?: number; label?: string }
export interface TimelineAnnotation { id: string; text: string; date: string; y: number; color?: string; fontSize?: number }
export interface Activity { id: string; componentId: string; name: string; start: Anchor; end: Anchor; status: 'planned' | 'ongoing' | 'delayed' | 'concluded' | 'concluded_delay' | 'attention'; lane: number; owner?: string; description?: string; markers: { id: string; label: string; when?: Anchor; color?: string }[]; icons?: ActivityIcon[]; delays: { start: string; end: string }[]; source?: Provenance }
export interface OprCard { id: string; title: string; text: string; status: Rag; componentId?: string }
export interface PlanDocument { schemaVersion: 'argus-1'; meta: { chartStart: string; chartEnd: string; axisMode: 'month' | 'week'; showTodayLine: boolean; todayDate?: string; responsible?: string; lastUpdate?: string; coverImage?: PlanCoverImage; legend?: Record<string, unknown>; layout?: Record<string, unknown> }; events: TimelineEvent[]; groups: { id: string; label: string; order: number }[]; components: Component[]; activities: Activity[]; annotations?: TimelineAnnotation[]; oprCards: OprCard[]; presentation?: PlanPresentation; legacyPayload?: unknown }
export interface CreateProgramInput { name: string; description?: string; classification: Classification; coverImage?: PlanCoverImage }
export interface TimelineWindowInput { chartStart: string; chartEnd: string; axisMode: PlanDocument['meta']['axisMode']; todayDate?: string }
export interface CreatePlanInput { name: string; type: string; region: string; classification: Classification; programIds?: string[]; newProgram?: CreateProgramInput; timeline?: TimelineWindowInput; sopDate?: string; document?: PlanDocument; coverImage?: PlanCoverImage }
export interface User { id: string; name: string; email: string; department: string; groups: string[]; c3: boolean; admin: boolean; preferences?: import('./locale.js').UserPreferences }
export interface Program { id: string; name: string; description: string; classification: Classification; phase: string; status: Health; nextMilestone: string; nextMilestoneDate: string; vehicle: 'csuv' | 'bhat' | 'ev' | 'pickup'; memberIds: string[]; adminIds: string[]; createdAt: string; coverImage?: PlanCoverImage }
export interface Folder { id: string; programId: string; name: string; order: number }
export interface Plan { id: string; name: string; type: string; region: string; ownerId: string; classification: Classification; status: Health; sopDate: string; version: number; programIds: string[]; folderIds: string[]; document: PlanDocument; createdAt: string; updatedAt: string; illustrative: boolean; importId?: string; publication?: Publication }
export interface Access { canRead: boolean; canEdit: boolean; isOwner: boolean; reason?: string }
export interface Grant { id: string; planId: string; subjectType: 'user' | 'group'; subjectId: string; role: 'reader' | 'editor'; grantedBy: string; createdAt: string }
export interface EditLock { planId: string; userId: string; acquiredAt: string; expiresAt: string }
export interface PlanVersion { id: string; planId: string; version: number; name: string; sopDate: string; document: PlanDocument; authorId: string; message: string; origin: 'manual' | 'ai' | 'import' | 'restore'; createdAt: string }
export interface Baseline { id: string; planId: string; name: string; version: number; sopDate: string; document: PlanDocument; authorId: string; createdAt: string }
export interface Scenario { id: string; planId: string; name: string; baseVersion: number; sopDate: string; document: PlanDocument; authorId: string; createdAt: string }
export interface Dependency { id: string; fromPlanId: string; fromItemId: string; toPlanId: string; toItemId: string; lagDays: number; description: string }
export interface Impact { dependencyId: string; fromPlanId: string; toPlanId: string; fromItemId: string; toItemId: string; availableDate: string; requiredDate: string; delayDays: number; status: 'compatible' | 'at_risk' }
export interface Deliverable { id: string; planId: string; title: string; ownerId: string; dueDate: string; status: 'pending' | 'in_progress' | 'done'; p1: boolean; eventId?: string; activityId?: string; evidence: string; comment: string }
export interface Risk { id: string; planId: string; title: string; description: string; ownerId: string; severity: 'low' | 'medium' | 'high'; status: 'open' | 'mitigated' | 'closed'; dueDate: string; action: string; oprCardId?: string; area?: string; cause?: string; effect?: string; eventId?: string; probability?: number; impact?: number; residualProbability?: number; residualImpact?: number; justification?: string; evidence?: string; actions?: RiskAction[]; revision?: number; createdAt?: string; updatedAt?: string }
export interface KnowledgeItem { id: string; title: string; text: string; source: string; section: string; version: string; classification: Classification; status: 'validated' | 'pending_validation' }
export interface Notification { id: string; userId: string; title: string; message: string; planId?: string; read: boolean; createdAt: string; accessRequestId?: string }
export interface AuditEvent { id: string; actorId: string; action: string; targetId: string; origin: string; at: string; summary: string; version?: number; planId?: string; resourceId?: string; changes?: AuditChange[] }
export interface ImportItem { id: string; kind: 'activity' | 'event' | 'component'; label: string; source: Provenance; accepted: boolean; issues: string[]; reviewedBy?: string; reviewedAt?: string; manuallyCorrected?: boolean }
export interface ImportJob { id: string; ownerId: string; filename: string; mimeType: string; classification: Classification; status: 'processing' | 'needs_review' | 'requires_model' | 'failed' | 'committed' | 'discarded'; stage: string; document: PlanDocument; sopDate: string; items: ImportItem[]; warnings: string[]; error?: string; extractedText?: string; createdAt: string; updatedAt: string; committedPlanId?: string; reimportOf?: string; conflicts?: { itemId: string; reason: string; resolved: boolean }[]; storageKey?: string; jobRunId?: number }
export interface Proposal { id: string; authorId: string; planId: string; baseVersion: number; title: string; explanation: string; document: PlanDocument; sopDate: string; diff: string[]; status: 'pending' | 'applied' | 'discarded'; createdAt: string; origin?: 'manual' | 'ai' }
export interface Capabilities { demo: boolean; storage: 'sqlite' | 'postgres'; ai: { enabled: boolean; mode: 'model-serving' | 'rules-only' }; visualImport: boolean; leaseSeconds: number; maxUploadBytes: number; warnings: string[] }
export interface Bootstrap { user: User; users: User[]; programs: Program[]; folders: Folder[]; plans: Plan[]; dependencies: Dependency[]; deliverables: Deliverable[]; risks: Risk[]; imports: ImportJob[]; proposals: Proposal[]; notifications: Notification[]; knowledge: KnowledgeItem[]; capabilities: Capabilities; incompleteCoverage: boolean }
export interface PlanDetail { plan: Plan; access: Access; lock: EditLock | null; versions: PlanVersion[]; baselines: Baseline[]; scenarios: Scenario[]; grants: Grant[] }
export interface AssistantReply { answer: string; sources: (Pick<KnowledgeItem, 'title' | 'source' | 'section' | 'version'> & { planId?: string; excerpt?: string; extractionMethod?: string; ocrConfidence?: number })[]; mode: 'rules-only' | 'model-serving'; proposal?: Proposal }
export interface AppState { users: User[]; programs: Program[]; folders: Folder[]; plans: Plan[]; grants: Grant[]; locks: EditLock[]; versions: PlanVersion[]; baselines: Baseline[]; scenarios: Scenario[]; dependencies: Dependency[]; deliverables: Deliverable[]; risks: Risk[]; imports: ImportJob[]; proposals: Proposal[]; notifications: Notification[]; knowledge: KnowledgeItem[]; audit: AuditEvent[]; accessRequests: AccessRequest[]; riskHistory: RiskHistory[]; governance: PlanGovernance[] }

export interface Publication { title: string; summary: string; publishedAt: string }
export interface CommunityEntry { planId: string; title: string; summary: string; classification: Classification; canRead: boolean; eligible: boolean; requestStatus?: AccessRequest['status'] }
export type CommunityPersonProject = Pick<Plan, 'id' | 'name' | 'type' | 'classification' | 'status' | 'updatedAt' | 'version'>;
export type CommunityPersonIdentity = Pick<User, 'id' | 'name' | 'department'>;
export interface CommunityPerson extends CommunityPersonIdentity { projectCount: number; projects: CommunityPersonProject[] }
export interface CommunityPeoplePage { people: CommunityPerson[]; departments: string[]; total: number; page: number; pageSize: number }
export interface CommunityPersonProjectsPage { person: CommunityPersonIdentity; projects: CommunityPersonProject[]; total: number; page: number; pageSize: number }
export interface AccessRequest { id: string; planId: string; requesterId: string; justification: string; status: 'pending' | 'approved' | 'rejected'; createdAt: string; decidedAt?: string; decidedBy?: string; decisionReason?: string }
export interface AccessRequestView extends AccessRequest { publicTitle: string; requesterName: string; canDecide: boolean }
export interface RiskAction { id: string; description: string; ownerId: string; dueDate: string; status: 'pending' | 'in_progress' | 'done'; evidence: string }
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical' | 'unassessed';
export interface RiskHistory { id: string; riskId: string; planId: string; at: string; status: Risk['status']; probability?: number; impact?: number; revision: number }
export interface RiskWorkspaceData { risks: Risk[]; history: RiskHistory[]; access: Record<string, Access> }
export interface AuditChange { field: string; before: unknown; after: unknown }
export interface AuditPageResult { events: AuditEvent[]; total: number; page: number; pageSize: number }
export interface ManagementData { program: Program; plans: PlanDetail[]; risks: Risk[]; riskHistory: RiskHistory[]; deliverables: Deliverable[]; dependencies: Dependency[]; impacts: Impact[]; proposals: Proposal[]; incompleteCoverage: boolean }
