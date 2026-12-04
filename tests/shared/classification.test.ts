import { describe, expect, it } from 'vitest';
import { CLASSIFICATIONS, canContainClassification, classificationLabel, isClassification, maxClassification } from '../../shared/classification';

describe('classificações de confidencialidade', () => {
  it('reconhece somente os quatro códigos e preserva os nomes solicitados', () => {
    expect(CLASSIFICATIONS.map(classificationLabel)).toEqual(['C1 - Public', 'C2 - Internal', 'C3 - Confidential', 'C4 - Secret']);
    for (const level of CLASSIFICATIONS) expect(isClassification(level)).toBe(true);
    for (const value of ['C0', 'C5', 'c4', '', null, undefined, 4]) expect(isClassification(value)).toBe(false);
  });
  it('impede classificação menor no programa em todas as combinações', () => {
    CLASSIFICATIONS.forEach((program, programIndex) => CLASSIFICATIONS.forEach((plan, planIndex) => {
      expect(canContainClassification(program, plan), `${program} / ${plan}`).toBe(programIndex >= planIndex);
    }));
  });
  it('a visão consolidada conserva o maior nível sem promover C1 para C2', () => {
    expect(maxClassification(['C1', 'C1'])).toBe('C1');
    expect(maxClassification(['C1', 'C3', 'C2', 'C4'])).toBe('C4');
    expect(maxClassification(['C2', 'C3'])).toBe('C3');
    expect(maxClassification([])).toBe('C2');
  });
});
