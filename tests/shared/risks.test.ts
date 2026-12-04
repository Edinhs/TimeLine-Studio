import { describe, expect, it } from 'vitest';
import type { Risk, RiskHistory } from '../../shared/types';
import { riskEvolution, riskLevel, riskScore, topRisks } from '../../shared/risks';

const risk = (id: string, changes: Partial<Risk> = {}): Risk => ({ id, planId: 'plan', title: id, description: '', ownerId: 'owner', severity: 'medium', status: 'open', dueDate: '2026-10-15', action: '', ...changes });
const event = (riskId: string, at: string, changes: Partial<RiskHistory> = {}): RiskHistory => ({ id: `${riskId}-${at}`, riskId, planId: 'plan', at, status: 'open', revision: 1, ...changes });

describe('avaliação de riscos', () => {
  const expected = [
    ['low', 'low', 'low', 'low', 'low'],
    ['low', 'low', 'medium', 'medium', 'medium'],
    ['low', 'medium', 'medium', 'high', 'high'],
    ['low', 'medium', 'high', 'high', 'critical'],
    ['low', 'medium', 'high', 'critical', 'critical'],
  ];
  for (let probability = 1; probability <= 5; probability++) for (let impact = 1; impact <= 5; impact++) {
    it(`probabilidade ${probability} e impacto ${impact} resultam na faixa esperada`, () => {
      const score = riskScore(probability, impact);
      expect(score).toBe(probability * impact);
      expect(riskLevel(score)).toBe(expected[probability - 1][impact - 1]);
    });
  }
  it('não inventa pontuação para registros incompletos, ausentes ou inválidos', () => {
    for (const [probability, impact] of [[undefined, undefined], [3, undefined], [undefined, 2], [0, 4], [6, 1], [2.5, 3], [2, NaN], [Infinity, 4]]) {
      expect(riskScore(probability, impact)).toBeNull();
      expect(riskLevel(riskScore(probability, impact))).toBe('unassessed');
    }
  });
  it('preserva os limites das faixas, inclusive valores não produzidos pela matriz', () => {
    expect([1, 5, 6, 10, 11, 17, 18, 25].map(riskLevel)).toEqual(['low', 'low', 'medium', 'medium', 'high', 'high', 'critical', 'critical']);
  });
});

describe('priorização', () => {
  it('ordena por RPN, prazo e identificador; inclui mitigados e exclui fechados ou não avaliados', () => {
    const values = [
      risk('closed', { probability: 5, impact: 5, status: 'closed' }),
      risk('legacy', { severity: 'high' }),
      risk('partial', { probability: 5 }),
      risk('later', { probability: 4, impact: 5, dueDate: '2026-10-20' }),
      risk('z', { probability: 4, impact: 5, status: 'mitigated' }),
      risk('a', { probability: 4, impact: 5 }),
      risk('earlier', { probability: 4, impact: 5, dueDate: '2026-10-01' }),
      risk('critical', { probability: 5, impact: 5, dueDate: '2026-11-01' }),
      risk('low', { probability: 1, impact: 1 }),
    ];
    const before = values.map(value => value.id);
    expect(topRisks(values).map(value => value.id)).toEqual(['critical', 'earlier', 'a', 'z', 'later']);
    expect(values.map(value => value.id)).toEqual(before);
  });
});

describe('histórico mensal', () => {
  it('atribui eventos próximos da meia-noite UTC ao mês civil de São Paulo', () => {
    const result = riskEvolution([event('boundary', '2026-10-01T01:30:00Z', { probability: 4, impact: 5 })], '2026-10');
    expect(result.map(row => row.month)).toEqual(['2026-09', '2026-10']);
    expect(result[0]).toMatchObject({ critical: 1, total: 1 });
  });
  it('não cria meses sem eventos e não retrocede antes do primeiro registro', () => {
    expect(riskEvolution([], '2026-10')).toEqual([]);
    const result = riskEvolution([event('new', '2026-10-01T10:00:00Z', { probability: 5, impact: 5 })], '2026-10');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ month: '2026-10', total: 1, critical: 1 });
  });
  it('usa a última revisão, conserva meses intermediários e acompanha fechamento/reabertura', () => {
    const history = [
      event('risk-a', '2026-12-20T10:00:00Z', { probability: 2, impact: 2, status: 'closed', revision: 3 }),
      event('risk-a', '2026-10-10T10:00:00Z', { probability: 5, impact: 5 }),
      event('risk-a', '2026-12-20T10:00:00Z', { probability: 2, impact: 2, status: 'mitigated', revision: 2 }),
      event('risk-b', '2026-12-02T10:00:00Z'),
      event('risk-a', '2027-01-02T10:00:00Z', { probability: 3, impact: 4, status: 'open', revision: 4 }),
    ];
    const result = riskEvolution(history, '2027-01');
    expect(result.map(row => row.month)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    expect(result[0]).toMatchObject({ total: 1, critical: 1, closed: 0 });
    expect(result[1]).toMatchObject({ total: 1, critical: 1, closed: 0 });
    expect(result[2]).toMatchObject({ total: 1, unassessed: 1, low: 0, mitigated: 0, closed: 1 });
    expect(result[3]).toMatchObject({ total: 2, high: 1, unassessed: 1, closed: 0 });
    expect(history[0].revision).toBe(3);
  });
  it('contabiliza mitigados como ativos e omite eventos futuros ao corte solicitado', () => {
    const result = riskEvolution([
      event('risk', '2026-09-05T10:00:00Z', { probability: 2, impact: 4, status: 'mitigated' }),
      event('risk', '2026-11-05T10:00:00Z', { status: 'closed', revision: 2 }),
    ], '2026-10');
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({ medium: 1, total: 1, mitigated: 1, closed: 0 });
  });
});
