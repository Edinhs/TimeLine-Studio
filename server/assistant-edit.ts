import type { Plan, PlanDocument } from '../shared/types.js';
import { AppError } from './domain.js';

const editable = {
  event: ['label', 'when'],
  activity: ['name', 'start', 'end', 'status', 'owner', 'description', 'componentId'],
  component: ['name', 'supplier', 'groupId'],
  group: ['label'],
  oprCard: ['title', 'text', 'status'],
  meta: ['chartStart', 'chartEnd', 'axisMode', 'showTodayLine', 'todayDate', 'responsible', 'lastUpdate'],
  plan: ['sopDate'],
} as const;

export function applyAssistantChanges(plan: Plan, input: unknown): { document: PlanDocument; sopDate: string } {
  if (!Array.isArray(input) || !input.length || input.length > 8) throw new AppError(422, 'model_contract', 'A proposta deve conter de uma a oito mudanças pontuais.');
  const document = structuredClone(plan.document);
  let sopDate = plan.sopDate;
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError(422, 'model_contract', 'Mudança inválida.');
    const change = raw as Record<string, unknown>;
    if (Object.keys(change).some(key => !['entity', 'id', 'field', 'value'].includes(key))) throw new AppError(422, 'model_contract', 'Mudança com campos não permitidos.');
    const entity = change.entity;
    if (typeof entity !== 'string' || !(entity in editable)) throw new AppError(422, 'model_contract', 'Entidade não editável.');
    const fields = editable[entity as keyof typeof editable] as readonly string[];
    if (typeof change.field !== 'string' || !fields.includes(change.field) || !('value' in change)) throw new AppError(422, 'model_contract', 'Campo não editável.');
    const id = change.id;
    if (entity !== 'meta' && entity !== 'plan' && (typeof id !== 'string' || !id)) throw new AppError(422, 'model_contract', 'Identificador de item ausente.');
    if ((entity === 'meta' || entity === 'plan') && id !== undefined) throw new AppError(422, 'model_contract', 'Identificador inesperado.');
    const key = `${entity}:${id ?? ''}:${change.field}`;
    if (seen.has(key)) throw new AppError(422, 'model_contract', 'Campo repetido na proposta.');
    seen.add(key);
    if (entity === 'plan') {
      if (typeof change.value !== 'string') throw new AppError(422, 'model_contract', 'Data SOP inválida.');
      sopDate = change.value;
      continue;
    }
    const list = entity === 'event' ? document.events : entity === 'activity' ? document.activities : entity === 'component' ? document.components : entity === 'group' ? document.groups : entity === 'oprCard' ? document.oprCards : undefined;
    const item = entity === 'meta' ? document.meta : list?.find(entry => entry.id === id);
    if (!item) throw new AppError(422, 'model_contract', 'Item não identificado no plano salvo.');
    (item as Record<string, unknown>)[change.field] = change.value;
  }
  if (sopDate === plan.sopDate && JSON.stringify(document) === JSON.stringify(plan.document)) throw new AppError(422, 'model_contract', 'A proposta não altera o plano.');
  return { document, sopDate };
}
