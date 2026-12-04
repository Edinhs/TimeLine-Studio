import type { Express, Request } from 'express';
import type { AccessRequest, AccessRequestView, AppState, AuditPageResult, CommunityEntry, ManagementData, Plan, PlanDetail, Risk, RiskAction, RiskWorkspaceData, User } from '../shared/types.js';
import type { Store } from './store.js';
import { isClassification } from '../shared/classification.js';
import { identity } from './auth.js';
import { access, AppError, audit, eligibleClassification, impacts, now, requireDate, requireLease, requirePlan, requireProgram, text, uid } from './domain.js';
import { auditPlanId } from './audit.js';

const optionalText = (value: unknown, label: string, max = 5000): string => value === undefined || value === null || value === '' ? '' : text(value, label, max);
const query = (req: Request, name: string) => typeof req.query[name] === 'string' ? req.query[name] as string : undefined;
const notFound = () => new AppError(404, 'not_found', 'Registro não encontrado ou acesso indisponível.');

export function planDetail(state: AppState, user: User, plan: Plan): PlanDetail {
  return { plan, access: access(state, user, plan), lock: state.locks.find(l => l.planId === plan.id && l.expiresAt > now()) ?? null,
    versions: state.versions.filter(v => v.planId === plan.id), baselines: state.baselines.filter(b => b.planId === plan.id),
    scenarios: state.scenarios.filter(c => c.planId === plan.id), grants: state.grants.filter(g => g.planId === plan.id) };
}

function selectedPlans(state: AppState, user: User, req: Request) {
  const programId = query(req, 'programId'), planId = query(req, 'planId');
  if (programId) requireProgram(state, user, programId);
  if (planId) { const plan = requirePlan(state, user, planId); if (programId && !plan.programIds.includes(programId)) throw notFound(); }
  return state.plans.filter(p => access(state, user, p).canRead && (!programId || p.programIds.includes(programId)) && (!planId || p.id === planId));
}

function requestView(state: AppState, user: User, request: AccessRequest): AccessRequestView {
  const plan = state.plans.find(p => p.id === request.planId)!;
  return { ...request, publicTitle: plan.classification !== 'C4' ? plan.publication?.title ?? 'Publicação retirada' : 'Publicação indisponível', requesterName: state.users.find(u => u.id === request.requesterId)?.name ?? 'Usuário', canDecide: plan.classification !== 'C4' && access(state, user, plan).isOwner && request.status === 'pending' && !!plan.publication };
}
function accessNotice(state: AppState, userId: string, request: AccessRequest, title: string, message: string) {
  state.notifications.push({ id: uid('notice'), userId, title, message, accessRequestId: request.id, read: false, createdAt: now() });
}
function recordRisk(state: AppState, user: User, risk: Risk, action: 'create' | 'update') {
  state.riskHistory.push({ id: uid('risk-history'), planId: risk.planId, riskId: risk.id, at: risk.updatedAt!, status: risk.status, probability: risk.probability, impact: risk.impact, revision: risk.revision! });
  audit(state, user, `risks.${action}`, risk.planId, action === 'create' ? 'Risco criado' : 'Risco atualizado');
  state.audit.at(-1)!.resourceId = risk.id;
}

function scorePair(probability: unknown, impact: unknown, label: string) {
  const empty = (value: unknown) => value === undefined || value === null || value === '';
  if (empty(probability) && empty(impact)) return { probability: undefined, impact: undefined };
  if (typeof probability !== 'number' || typeof impact !== 'number' || !Number.isInteger(probability) || !Number.isInteger(impact) || probability < 1 || probability > 5 || impact < 1 || impact > 5) throw new AppError(422, 'validation', `${label}: informe probabilidade e impacto inteiros entre 1 e 5, ou deixe ambos vazios.`);
  return { probability, impact };
}

function buildAction(state: AppState, value: Record<string, unknown>, user: User): RiskAction {
  const ownerId = typeof value.ownerId === 'string' ? value.ownerId : user.id;
  if (!state.users.some(u => u.id === ownerId)) throw new AppError(422, 'validation', 'Responsável pela ação inexistente.');
  const status = value.status ?? 'pending';
  if (!['pending', 'in_progress', 'done'].includes(String(status))) throw new AppError(422, 'validation', 'Estado da ação inválido.');
  return { id: typeof value.id === 'string' && value.id ? text(value.id, 'Identificador', 200) : uid('risk-action'), description: text(value.description, 'Descrição da ação', 5000), ownerId, dueDate: requireDate(value.dueDate), status: status as RiskAction['status'], evidence: optionalText(value.evidence, 'Evidência da ação') };
}

export function buildRisk(state: AppState, user: User, plan: Plan, input: Record<string, unknown>, previous?: Risk): Risk {
  const ownerId = typeof input.ownerId === 'string' ? input.ownerId : user.id;
  if (!state.users.some(u => u.id === ownerId)) throw new AppError(422, 'validation', 'Responsável inexistente.');
  const severity = input.severity ?? 'medium', status = input.status ?? 'open';
  if (!['low', 'medium', 'high'].includes(String(severity)) || !['open', 'mitigated', 'closed'].includes(String(status))) throw new AppError(422, 'validation', 'Prioridade ou estado do risco inválido.');
  const initial = scorePair(input.probability, input.impact, 'Avaliação inicial');
  const residual = scorePair(input.residualProbability, input.residualImpact, 'Avaliação residual');
  const eventId = optionalText(input.eventId, 'Milestone', 200) || undefined, oprCardId = optionalText(input.oprCardId, 'Card OPR', 200) || undefined;
  if (eventId && !plan.document.events.some(e => e.id === eventId) || oprCardId && !plan.document.oprCards.some(c => c.id === oprCardId)) throw new AppError(422, 'validation', 'Milestone ou card OPR inexistente neste plano.');
  if (input.actions !== undefined && (!Array.isArray(input.actions) || input.actions.length > 100 || input.actions.some(a => !a || typeof a !== 'object' || Array.isArray(a)))) throw new AppError(422, 'validation', 'Informe até 100 ações válidas.');
  const actions = ((input.actions ?? []) as Record<string, unknown>[]).map(value => buildAction(state, value, user));
  const legacyAction = optionalText(input.action, 'Contramedida');
  if (!previous && input.actions === undefined && legacyAction) actions.push(buildAction(state, { description: legacyAction, ownerId, dueDate: input.dueDate }, user));
  if (new Set(actions.map(a => a.id)).size !== actions.length) throw new AppError(422, 'validation', 'Identificadores de ações duplicados.');
  const justification = optionalText(input.justification, 'Justificativa'), evidence = optionalText(input.evidence, 'Evidência');
  // Legacy mitigated/closed risks remain readable; any new transition must meet these rules.
  const transition = !previous || previous.status !== status;
  const residualChanged = previous?.residualProbability !== residual.probability || previous?.residualImpact !== residual.impact;
  const actionsChanged = JSON.stringify(previous?.actions ?? []) !== JSON.stringify(actions);
  if ((transition || residualChanged || !!previous?.justification && !justification) && status === 'mitigated' && (residual.probability === undefined || !justification)) throw new AppError(422, 'validation', 'Mitigar exige avaliação residual e justificativa.');
  if (status === 'closed' && (transition || actionsChanged || !!previous?.evidence && !evidence || !!previous?.justification && !justification) && (!justification || !evidence || actions.some(a => a.status !== 'done'))) throw new AppError(422, 'validation', 'Fechar exige justificativa, evidência e conclusão de todas as ações.');
  if (previous && previous.status !== 'open' && status === 'open' && !justification) throw new AppError(422, 'validation', 'Reabrir exige justificativa.');
  const timestamp = now();
  return { id: previous?.id ?? uid('risk'), planId: plan.id, title: text(input.title, 'Título'), description: optionalText(input.description, 'Descrição'), ownerId, severity: severity as Risk['severity'], status: status as Risk['status'], dueDate: requireDate(input.dueDate), action: legacyAction, oprCardId, eventId,
    area: optionalText(input.area, 'Área', 200), cause: optionalText(input.cause, 'Causa'), effect: optionalText(input.effect, 'Efeito'), probability: initial.probability, impact: initial.impact, residualProbability: residual.probability, residualImpact: residual.impact, justification, evidence, actions, revision: (previous?.revision ?? 0) + 1, createdAt: previous?.createdAt ?? timestamp, updatedAt: timestamp };
}

function editableRisk(state: AppState, user: User, id: string, expected: unknown) {
  const risk = state.risks.find(r => r.id === id); if (!risk) throw notFound();
  const plan = requirePlan(state, user, risk.planId, 'edit'); requireLease(state, user, plan.id);
  if (!Number.isInteger(expected) || expected !== risk.revision) throw new AppError(409, 'conflict', 'O risco foi atualizado. Reabra a revisão atual; seu rascunho deve ser preservado.', { currentRevision: risk.revision });
  return { risk, plan };
}

export function registerEvolution(app: Express, store: Store) {
  app.get('/api/community', async (req, res) => { const { user } = identity(req); res.json(await store.read(state => {
    const search = (query(req, 'q') ?? '').toLocaleLowerCase('pt-BR'), classification = query(req, 'classification');
    if (classification && !isClassification(classification)) throw new AppError(422, 'validation', 'Filtro de classificação inválido.');
    return state.plans.filter(p => isClassification(p.classification) && p.classification !== 'C4' && p.publication && (!classification || p.classification === classification) && `${p.publication.title} ${p.publication.summary}`.toLocaleLowerCase('pt-BR').includes(search)).map((plan): CommunityEntry => ({ planId: plan.id, title: plan.publication!.title, summary: plan.publication!.summary, classification: plan.classification, canRead: access(state, user, plan).canRead, eligible: eligibleClassification(user, plan.classification), requestStatus: [...state.accessRequests].reverse().find(r => r.planId === plan.id && r.requesterId === user.id)?.status }));
  })); });
  app.put('/api/plans/:id/publication', async (req, res) => { const { user } = identity(req); res.json(await store.transact(state => {
    const plan = requirePlan(state, user, String(req.params.id), 'owner');
    if (plan.classification === 'C4') throw new AppError(403, 'forbidden', 'Planos C4 não podem ser publicados na Comunidade.');
    plan.publication = { title: text(req.body.title, 'Título público', 200), summary: text(req.body.summary, 'Resumo público', 2000), publishedAt: plan.publication?.publishedAt ?? now() };
    audit(state, user, 'publication.publish', plan.id, 'Publicação na Comunidade atualizada'); return plan.publication;
  })); });
  app.delete('/api/plans/:id/publication', async (req, res) => { const { user } = identity(req); await store.transact(state => {
    const plan = requirePlan(state, user, String(req.params.id), 'owner'); delete plan.publication;
    audit(state, user, 'publication.withdraw', plan.id, 'Publicação retirada da Comunidade');
  }); res.status(204).end(); });
  app.get('/api/access-requests', async (req, res) => { const { user } = identity(req); res.json(await store.read(state => state.accessRequests.filter(r => {
    const plan = state.plans.find(p => p.id === r.planId); return plan && isClassification(plan.classification) && plan.classification !== 'C4' && (r.requesterId === user.id || access(state, user, plan).isOwner);
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(r => requestView(state, user, r)))); });
  app.post('/api/plans/:id/access-requests', async (req, res) => { const { user } = identity(req); res.status(201).json(await store.transact(state => {
    const plan = state.plans.find(p => p.id === req.params.id && p.publication && isClassification(p.classification) && p.classification !== 'C4'); if (!plan) throw notFound();
    if (plan.classification === 'C3' && !user.c3) throw new AppError(403, 'forbidden', 'Seu perfil não possui elegibilidade corporativa C3.');
    if (access(state, user, plan).canRead) throw new AppError(409, 'conflict', 'Você já tem acesso de leitura a este plano.');
    if (state.accessRequests.some(r => r.planId === plan.id && r.requesterId === user.id && r.status === 'pending')) throw new AppError(409, 'conflict', 'Já existe uma solicitação pendente.');
    const request: AccessRequest = { id: uid('access-request'), planId: plan.id, requesterId: user.id, justification: text(req.body.justification, 'Justificativa', 3000), status: 'pending', createdAt: now() };
    state.accessRequests.push(request); audit(state, user, 'access.request', plan.id, 'Solicitação de acesso criada');
    accessNotice(state, plan.ownerId, request, 'Solicitação de acesso', `Uma pessoa solicitou acesso a “${plan.publication!.title}”.`); return requestView(state, user, request);
  })); });
  app.post('/api/access-requests/:id/decision', async (req, res) => { const { user } = identity(req); res.json(await store.transact(state => {
    const request = state.accessRequests.find(r => r.id === req.params.id); if (!request) throw notFound();
    const plan = requirePlan(state, user, request.planId, 'owner');
    if (plan.classification === 'C4') throw new AppError(403, 'forbidden', 'Planos C4 exigem autorização individual pelo responsável, sem solicitação pela Comunidade.');
    if (request.status !== 'pending') throw new AppError(409, 'conflict', 'Esta solicitação já foi decidida.');
    if (!['approved', 'rejected'].includes(req.body.status)) throw new AppError(422, 'validation', 'Decisão inválida.');
    if (req.body.status === 'approved') {
      if (!plan.publication) throw new AppError(409, 'conflict', 'A publicação foi retirada.');
      const requester = state.users.find(u => u.id === request.requesterId);
      if (!requester || plan.classification === 'C3' && !requester.c3) throw new AppError(403, 'forbidden', 'O solicitante não possui elegibilidade atual para este plano.');
      if (!state.grants.some(g => g.planId === plan.id && g.subjectType === 'user' && g.subjectId === request.requesterId)) {
        state.grants.push({ id: uid('grant'), planId: plan.id, subjectType: 'user', subjectId: request.requesterId, role: 'reader', grantedBy: user.id, createdAt: now() });
        audit(state, user, 'grant.create', plan.id, 'Permissão de leitura concedida por solicitação');
      }
    }
    request.status = req.body.status; request.decisionReason = optionalText(req.body.decisionReason, 'Motivo da decisão', 3000); request.decidedAt = now(); request.decidedBy = user.id;
    audit(state, user, 'access.decision', plan.id, request.status === 'approved' ? 'Solicitação aprovada' : 'Solicitação recusada');
    accessNotice(state, request.requesterId, request, request.status === 'approved' ? 'Acesso aprovado' : 'Acesso recusado', `Sua solicitação de acesso foi ${request.status === 'approved' ? 'aprovada' : 'recusada'}.`);
    return requestView(state, user, request);
  })); });
  app.get('/api/risks', async (req, res) => { const { user } = identity(req); res.json(await store.read(state => {
    const plans = selectedPlans(state, user, req), ids = new Set(plans.map(p => p.id));
    const result: RiskWorkspaceData = { risks: state.risks.filter(r => ids.has(r.planId)), history: state.riskHistory.filter(h => ids.has(h.planId)), access: Object.fromEntries(plans.map(p => [p.id, access(state, user, p)])) }; return result;
  })); });
  app.post('/api/risks', async (req, res) => { const { user } = identity(req); res.status(201).json(await store.transact(state => {
    const plan = requirePlan(state, user, text(req.body.planId), 'edit'); requireLease(state, user, plan.id);
    const risk = buildRisk(state, user, plan, req.body); state.risks.push(risk); recordRisk(state, user, risk, 'create'); return risk;
  })); });
  app.patch('/api/risks/:id', async (req, res) => { const { user } = identity(req); res.json(await store.transact(state => {
    const { risk, plan } = editableRisk(state, user, String(req.params.id), req.body.expectedRevision);
    if (req.body.status !== undefined && req.body.status !== risk.status) text(req.body.justification, 'Justificativa da mudança de estado', 5000);
    const updated = buildRisk(state, user, plan, { ...risk, ...req.body }, risk); state.risks[state.risks.indexOf(risk)] = updated; recordRisk(state, user, updated, 'update'); return updated;
  })); });
  app.post('/api/risks/:id/actions', async (req, res) => { const { user } = identity(req); res.status(201).json(await store.transact(state => {
    const { risk, plan } = editableRisk(state, user, String(req.params.id), req.body.expectedRevision);
    const updated = buildRisk(state, user, plan, { ...risk, actions: [...(risk.actions ?? []), { ...req.body, id: uid('risk-action') }] }, risk);
    state.risks[state.risks.indexOf(risk)] = updated; recordRisk(state, user, updated, 'update'); return updated;
  })); });
  app.patch('/api/risks/:id/actions/:actionId', async (req, res) => { const { user } = identity(req); res.json(await store.transact(state => {
    const { risk, plan } = editableRisk(state, user, String(req.params.id), req.body.expectedRevision); if (!risk.actions?.some(a => a.id === req.params.actionId)) throw notFound();
    const updated = buildRisk(state, user, plan, { ...risk, actions: risk.actions.map(a => a.id === req.params.actionId ? { ...a, ...req.body, id: a.id } : a) }, risk);
    state.risks[state.risks.indexOf(risk)] = updated; recordRisk(state, user, updated, 'update'); return updated;
  })); });
  app.delete('/api/risks/:id/actions/:actionId', async (req, res) => { const { user } = identity(req); res.json(await store.transact(state => {
    const { risk, plan } = editableRisk(state, user, String(req.params.id), req.body.expectedRevision); if (!risk.actions?.some(a => a.id === req.params.actionId)) throw notFound();
    const updated = buildRisk(state, user, plan, { ...risk, actions: risk.actions.filter(a => a.id !== req.params.actionId) }, risk);
    state.risks[state.risks.indexOf(risk)] = updated; recordRisk(state, user, updated, 'update'); return updated;
  })); });
  app.get('/api/management', async (req, res) => { const { user } = identity(req); res.json(await store.read(state => {
    const program = requireProgram(state, user, text(query(req, 'programId'), 'Programa')), plans = selectedPlans(state, user, req), ids = new Set(plans.map(p => p.id));
    const readable = new Set(state.plans.filter(p => access(state, user, p).canRead).map(p => p.id));
    const dependencies = state.dependencies.filter(d => readable.has(d.fromPlanId) && readable.has(d.toPlanId) && (ids.has(d.fromPlanId) || ids.has(d.toPlanId)));
    const dependencyIds = new Set(dependencies.map(d => d.id));
    const result: ManagementData = { program, plans: plans.map(p => planDetail(state, user, p)), risks: state.risks.filter(r => ids.has(r.planId)), riskHistory: state.riskHistory.filter(h => ids.has(h.planId)), deliverables: state.deliverables.filter(d => ids.has(d.planId)), dependencies, impacts: impacts(state, user).filter(i => dependencyIds.has(i.dependencyId)), proposals: state.proposals.filter(p => ids.has(p.planId)), incompleteCoverage: state.plans.some(p => p.programIds.includes(program.id) && !readable.has(p.id)) }; return result;
  })); });
  app.get('/api/audit', async (req, res) => { const { user } = identity(req); res.json(await store.read(state => auditPage(state, user, req))); });
}

export function auditPage(state: AppState, user: User, req: Request): AuditPageResult {
  const selected = new Set(selectedPlans(state, user, req).map(p => p.id)), readable = new Set(state.plans.filter(p => access(state, user, p).canRead).map(p => p.id));
  const programId = query(req, 'programId'), planId = query(req, 'planId'), actorId = query(req, 'actorId'), action = query(req, 'action'), origin = query(req, 'origin');
  // Civil dates use the application's stated America/Sao_Paulo zone (UTC-03 in this period).
  const from = query(req, 'from'), to = query(req, 'to');
  const lower = from ? `${requireDate(from)}T03:00:00.000Z` : undefined;
  const upper = to ? new Date(new Date(`${requireDate(to)}T03:00:00.000Z`).getTime() + 86400000).toISOString() : undefined;
  if (lower && upper && lower >= upper) throw new AppError(422, 'validation', 'Período inválido.');
  const integer = (key: string, fallback: number, max: number) => { const value = query(req, key); if (!value) return fallback; const n = Number(value); if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new AppError(422, 'validation', 'Paginação inválida.'); return n; };
  const page = integer('page', 1, 1000000), pageSize = integer('pageSize', 25, 100);
  const programs = new Set(state.programs.filter(p => p.memberIds.includes(user.id) && eligibleClassification(user, p.classification)).map(p => p.id));
  const events = state.audit.filter(event => {
    const eventPlan = auditPlanId(state, event);
    if (eventPlan ? !selected.has(eventPlan) : planId || programId ? event.targetId !== programId : !programs.has(event.targetId) && !state.imports.some(i => i.id === event.targetId && i.ownerId === user.id && eligibleClassification(user, i.classification))) return false;
    if (actorId && event.actorId !== actorId || action && event.action !== action || origin && event.origin !== origin || lower && event.at < lower || upper && event.at >= upper) return false;
    // A dependency contains information from both plans, even after it is removed.
    if (event.action.startsWith('dependency.')) {
      const refs = event.changes?.filter(c => /\.(fromPlanId|toPlanId)$/.test(c.field)).flatMap(c => [c.before, c.after]).filter((v): v is string => typeof v === 'string') ?? [];
      if (refs.length && refs.some(id => !readable.has(id))) return false;
      if (!refs.length && state.dependencies.some(d => d.toPlanId === eventPlan && (!readable.has(d.fromPlanId) || !readable.has(d.toPlanId)))) return false;
    }
    return true;
  }).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  return { events: events.slice((page - 1) * pageSize, page * pageSize), total: events.length, page, pageSize };
}
