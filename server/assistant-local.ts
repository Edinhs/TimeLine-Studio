import { PRODUCT_NAME } from '../shared/brand.js';
import type { Locale } from '../shared/locale.js';
import { anchorError, assistantText, readIntent } from './assistant-language.js';
import { isIsoDate, resolveAnchor, sopDateFor } from '../shared/time.js';
import type { Anchor, AssistantReply, Deliverable, Plan, Risk } from '../shared/types.js';

export const normalizeQuery = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
// Foreign edit verbs are guards only: they never enable a new proposal shortcut.
export const isForeignEditQuery = (query: string) => /\b(move|change|edit|reschedule|postpone|set|adjust|create|add|remove|delete|update|save|apply|confirm|approve|grant|share|revoke|transfer|execute|publish|send|sposta|spostare|modifica|modificare|riprogramma|posticipa|imposta|crea|creare|aggiungi|rimuovi|elimina|aggiorna|salva|applica|conferma|approva|concedi|condividi|revoca|trasferisci|esegui|pubblica|invia)\b/.test(normalizeQuery(query));
export const isEditQuery = (query: string) => isForeignEditQuery(query) || /\b(mover|mova|mude|mudar|alterar|altere|editar|edite|modificar|modifique|trocar|troque|renomear|renomeie|reprogramar|reprograme|adiar|adie|definir|defina|ajustar|ajuste|criar|crie|adicionar|adicione|remover|remova|excluir|exclua|apagar|apague|atualizar|atualize|salvar|salve|aplicar|aplique|confirmar|confirme|aprovar|aprove|conceder|conceda|compartilhar|compartilhe|revogar|revogue|transferir|transfira|executar|execute|publicar|publique|enviar|envie)\b/.test(normalizeQuery(query));
export const isUnsafeRequest = (query: string) => isEditQuery(query) && /\b(permiss\w*|autoriz\w*|acesso|compartilh\w*|conced\w*|revog\w*|transfer\w*|responsabilidade|proprietario|classificacao|c[1-4]|auditoria|credencia\w*|token|secret\w*|ferrament\w*|comando\w*|script\w*|sql|shell|endpoint|publique|publicar|enviar|envie|executar|execute|aplicar|aplique|confirmar|confirme|aprovar|aprove|authorization|access|sharing|grant|share|revoke|owner\w*|classification|audit|credential\w*|tools?|commands?|publish|send|execute|apply|confirm|approve|permessi|accesso|condividi|condivisione|concedi|revoca|proprietario|classificazione|esegui|pubblica|invia|applica|conferma|approva)\b|\b(exclu\w*|apagar|apague|remov\w*|delete|elimina|rimuovi)\b.*\b(plano|pdp|plan|piano)\b/.test(normalizeQuery(query));

export function planSource(plan: Plan, locale: Locale = 'pt-BR'): AssistantReply['sources'][number] {
  return { title: plan.name, source: `plan:${plan.id}`, section: assistantText(locale, 'saved', plan.id), version: String(plan.version), planId: plan.id };
}

export function snapshotCaveat(plan: Plan, demo: boolean, locale: Locale = 'pt-BR') {
  return (demo || plan.illustrative ? assistantText(locale, 'demo') : '') + assistantText(locale, 'snapshot', plan.version, plan.name, plan.id, plan.updatedAt);
}

export function consultationDay(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(value => value.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

const LIST_LIMIT = 20;
function limitedList<T>(items: T[], render: (item: T, index: number) => string, empty: string, locale: Locale): string {
  if (!items.length) return empty;
  return items.slice(0, LIST_LIMIT).map(render).join('\n') + (items.length > LIST_LIMIT ? '\n' + assistantText(locale, 'limit', LIST_LIMIT, items.length, items.length - LIST_LIMIT) : '');
}

export function resolvedDate(plan: Plan, anchor: Anchor, locale: Locale = 'pt-BR'): string {
  try { return resolveAnchor(anchor, plan.document, plan.sopDate); }
  catch (error) { return assistantText(locale, 'unresolved', anchorError(error, locale)); }
}

const storedDate = (date: string, locale: Locale) => isIsoDate(date) ? date : assistantText(locale, 'invalidDate');
const missing = (value: string | undefined) => !value?.trim();
const sentence = (value: string) => /[.!?]$/.test(value.trim()) ? value.trim() : `${value.trim()}.`;
function riskLine(risk: Risk, locale: Locale) {
  const t = (key: Parameters<typeof assistantText>[1], ...values: (string | number)[]) => assistantText(locale, key, ...values);
  const actions = risk.actions ?? [];
  return t('riskLine', risk.title, risk.id, t(risk.status), t(risk.severity), risk.description, sentence(missing(risk.action) ? t('noAction') : risk.action), risk.ownerId || t('notProvided'), storedDate(risk.dueDate, locale)) + (actions.length ? `\n  ${t('actions', actions.length)}\n${limitedList(actions, action => t('actionLine', action.description, t(action.status), action.ownerId || t('notProvided'), storedDate(action.dueDate, locale), missing(action.evidence) ? t('noEvidence') : t('evidence', action.evidence)), '', locale)}` : '');
}

function deliveryLine(item: Deliverable, locale: Locale) {
  const t = (key: Parameters<typeof assistantText>[1], ...values: (string | number)[]) => assistantText(locale, key, ...values);
  return t('deliveryLine', item.title, item.id, t(item.status), item.p1 ? ', P1' : '', storedDate(item.dueDate, locale), item.ownerId || t('notProvided'), missing(item.evidence) ? t('noRecordedEvidence') : t('evidence', item.evidence), item.comment ? t('comment', item.comment) : '');
}

/** Reads the authorized saved document and current same-plan registers without changing state. */
export function localPlanAnswer(query: string, plan: Plan, risks: Risk[], deliverables: Deliverable[], demo: boolean, locale: Locale = 'pt-BR'): AssistantReply | undefined {
  const q = normalizeQuery(query);
  const intent = readIntent(q);
  const t = (key: Parameters<typeof assistantText>[1], ...values: (string | number)[]) => assistantText(locale, key, ...values);
  const list = <T>(items: T[], render: (item: T, index: number) => string, empty: string) => limitedList(items, render, empty, locale);
  // Read aliases cannot authorize a proposal, even for direct helper callers.
  if (isEditQuery(query)) return undefined;
  // Defense in depth for direct callers, in addition to the store-side filter.
  risks = risks.filter(risk => risk.planId === plan.id);
  deliverables = deliverables.filter(item => item.planId === plan.id);
  const pending = deliverables.filter(item => item.status !== 'done');
  const today = consultationDay();
  const overdue = pending.filter(item => isIsoDate(item.dueDate) && item.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  const activeRisks = risks.filter(risk => risk.status !== 'closed');
  const signals = plan.document.activities.filter(item => item.status === 'delayed' || item.status === 'attention');
  const reply = (answer: string): AssistantReply => ({ answer: `${answer}\n\n${t('context', PRODUCT_NAME, today)}\n${snapshotCaveat(plan, demo, locale)}`, sources: [planSource(plan, locale)], mode: 'rules-only' });
  const sections: string[] = [];
  if (intent.summary || /\b(resum\w*|visao geral|situacao|status do plano|como esta|panorama)\b/.test(q)) {
    sections.push(t('summary', t(plan.status), plan.document.components.length, plan.document.activities.length, plan.document.events.length, pending.length, pending.filter(item => item.p1).length, overdue.length, deliverables.filter(item => missing(item.evidence)).length, activeRisks.length, signals.length, list(signals, item => `- ${item.name}: ${t(item.status)}`, t('noSignals'))));
  }
  if (intent.risks || /\b(risco\w*|mitig\w*)\b/.test(q)) {
    const selected = intent.all || /\b(todos)\b/.test(q) ? risks : intent.closed || /\b(encerrad\w*|fechad\w*)\b/.test(q) ? risks.filter(risk => risk.status === 'closed') : intent.mitigated || /\b(mitigados)\b/.test(q) ? risks.filter(risk => risk.status === 'mitigated') : activeRisks;
    sections.push(t('risks', selected.length, list(selected, risk => riskLine(risk, locale), t('noRisks'))));
  }
  if (intent.deliveries || /\b(entreg\w*|pendenc\w*|pendente\w*|p1|evidenc\w*|falt\w*|dados ausentes)\b/.test(q)) {
    const missingEvidence = intent.missingEvidence || /\b(sem evidenc\w*|evidenc\w* ausent\w*|falt\w*|dados ausentes)\b/.test(q);
    const wantsOverdue = intent.overdue || /\b(vencid\w*|atrasad\w*)\b/.test(q);
    let selected = missingEvidence ? deliverables.filter(item => missing(item.evidence)) : intent.completed || /\b(concluid\w*)\b/.test(q) ? deliverables.filter(item => item.status === 'done') : intent.all || intent.evidence || /\b(todos|evidenc\w*)\b/.test(q) ? deliverables : pending;
    if (intent.pending || /\b(pendent\w*|pendenc\w*)\b/.test(q)) selected = selected.filter(item => item.status !== 'done');
    if (/\bp1\b/.test(q)) selected = selected.filter(item => item.p1);
    if (wantsOverdue) selected = selected.filter(item => item.status !== 'done' && isIsoDate(item.dueDate) && item.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
    sections.push(t('deliveries', wantsOverdue ? t('overdue') : '', missingEvidence ? t('withoutEvidence') : '', selected.length, list(selected, item => deliveryLine(item, locale), t('noDeliveries')), wantsOverdue ? '\n' + t('overdueCriterion', today) : ''));
    if (intent.gaps || /\b(falt\w*|dados ausentes)\b/.test(q)) {
      const gaps = [!plan.document.events.length ? t('noEvents') : '', ...risks.filter(risk => missing(risk.action) && !(risk.actions?.length)).map(risk => t('riskGap', risk.title)), ...deliverables.filter(item => !isIsoDate(item.dueDate) || missing(item.ownerId)).map(item => t('deliveryGap', item.title)) ].filter(Boolean);
      try { sopDateFor(plan.document, plan.sopDate); } catch { gaps.push(t('sopGap')); }
      sections.push(t('gaps', gaps.length, list(gaps, gap => `- ${gap}`, t('noGaps'))));
    }
  }
  if (intent.dates || intent.upcoming || /\b(data\w*|prazo\w*|quando|marcos|eventos|milestone\w*|cronograma|sopm?)\b/.test(q)) {
    const upcoming = intent.upcoming || /\bproxim\w*\s+(?:marcos|eventos|milestone\w*|datas)\b/.test(q);
    const matchesName = (values: (string | undefined)[]) => values.some(value => value && new RegExp(`\\b${normalizeQuery(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(q));
    const namedEvents = plan.document.events.filter(event => matchesName([event.id, event.code, event.label]));
    const namedActivities = plan.document.activities.filter(item => matchesName([item.id, item.name]));
    const requestedCode = q.match(/\b(sopm?|shrm|pm|cm|sfm|x0r?)\b/)?.[1];
    const specific = namedEvents.length > 0 || namedActivities.length > 0 || !!requestedCode;
    const events = specific ? namedEvents : plan.document.events;
    const activities = upcoming ? [] : specific ? namedActivities : plan.document.activities;
    let sop: string;
    try { sop = sopDateFor(plan.document, plan.sopDate); }
    catch (error) { sop = t('unresolvedSop', anchorError(error, locale)); }
    if (upcoming) {
      const resolved = events.map(event => ({ event, date: resolvedDate(plan, event.when, locale) }));
      const future = resolved.filter(entry => isIsoDate(entry.date) && entry.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.event.id.localeCompare(b.event.id));
      const unresolved = resolved.filter(entry => !isIsoDate(entry.date));
      sections.push(t('upcoming', future.length, today, list(future, entry => `- ${entry.event.label} [${entry.event.id}]: ${entry.date}.`, t('noUpcoming')), unresolved.length, list(unresolved, entry => `- ${entry.event.label} [${entry.event.id}]: ${entry.date}.`, t('none'))));
    } else {
      const dates = [...events.map(event => ({ kind: 'event' as const, event })), ...activities.map(item => ({ kind: 'activity' as const, item }))];
      sections.push(t('dates', events.length, activities.length, sop, list(dates, entry => entry.kind === 'event' ? `- ${entry.event.label} [${entry.event.id}]: ${resolvedDate(plan, entry.event.when, locale)}.` : `- ${entry.item.name} [${entry.item.id}]: ${resolvedDate(plan, entry.item.start, locale)} → ${resolvedDate(plan, entry.item.end, locale)} (${t(entry.item.status)}).`, requestedCode ? t('missingEvent', requestedCode.toUpperCase()) : t('noDates'))));
    }
  }
  if (intent.priorities || /\b(prioridad\w*|prioriz\w*|proxim\w*\s+(?:passos|acoes)|por onde|o que fazer|recomend\w*)\b/.test(q)) {
    const priorities = [
      ...activeRisks.filter(risk => risk.status === 'open' && risk.severity === 'high').map(risk => t('priorityRisk', risk.title, sentence(risk.action || t('noAction')))),
      ...overdue.map(item => t('priorityOverdue', item.p1 ? ' P1' : '', item.title, item.dueDate, today)),
      ...pending.filter(item => item.p1 && !overdue.some(due => due.id === item.id)).map(item => t('priorityP1', item.title, storedDate(item.dueDate, locale))),
      ...deliverables.filter(item => missing(item.evidence)).map(item => t('priorityEvidence', item.title, t(item.status))),
      ...signals.map(item => t('priorityActivity', t(item.status), item.name)),
    ];
    sections.push(t('priorities', priorities.length, list(priorities, (line, index) => `${index + 1}. ${line}`, t('noPriorities')), today));
  }
  if (sections.length) return reply(sections.join('\n\n'));
  if (intent.help || /\b(ajuda|help|o que voce|como usar|pode fazer)\b/.test(q)) return reply(t('help'));
  return undefined;
}
