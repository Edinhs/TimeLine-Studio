import type { Classification } from './types.js';

export const CLASSIFICATIONS = ['C1', 'C2', 'C3', 'C4'] as const;
export const CLASSIFICATION_NAMES: Record<Classification, string> = {
  C1: 'Public', C2: 'Internal', C3: 'Confidential', C4: 'Secret',
};
export function isClassification(value: unknown): value is Classification {
  return typeof value === 'string' && CLASSIFICATIONS.some(level => level === value);
}
export const classificationLabel = (value: Classification) => `${value} - ${CLASSIFICATION_NAMES[value]}`;
export const classificationRank = (value: Classification) => CLASSIFICATIONS.indexOf(value);
export function maxClassification(levels: Classification[]): Classification {
  return levels.reduce((max, level) => classificationRank(level) > classificationRank(max) ? level : max, levels[0] ?? 'C2');
}
export const canContainClassification = (container: Classification, content: Classification) => classificationRank(content) <= classificationRank(container);
