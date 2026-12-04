import type { CreatePlanInput, Health, Classification } from './types.js';

/** Draft generation never writes a plan. Confirmation uses the ordinary create route. */
export interface AssistantDraftRequest {
  brief: string;
  name: string;
  type: string;
  region: string;
  classification: Classification;
  programIds: string[];
  chartStart: string;
  chartEnd: string;
  sourcePlanId?: string;
  useModel?: boolean;
}
export interface AssistantDraftReply {
  input: CreatePlanInput;
  mode: 'rules-only' | 'model-serving';
  warnings: string[];
  summary: string[];
  questions: string[];
  sourcePlanId?: string;
  sourceVersion?: number;
}
export interface AssistantCreationMetadata {
  assistedDraft: true;
  assistantSourcePlanId?: string;
  expectedSourceVersion?: number;
}
export interface AssistantPlanMatch {
  id: string; name: string; type: string; region: string;
  classification: Classification; status: Health; version: number;
}
export interface AssistantWorkflowCapabilities {
  modelConfigured: boolean;
  canDraft: boolean;
  supportedImports: string[];
  visualRequiresModel: boolean;
}
