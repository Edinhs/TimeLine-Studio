import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { emptyGovernance, type GovernancePlan } from '../../shared/governance-types';
import { GovernanceEditor, GovernanceSummary, gateDecisionIsCurrent, governanceAgenda } from '../../web/governance';

function fixture(): GovernancePlan {
  const plan = structuredClone(demoSeed().plans[0]);
  return { plan, access: { canRead: true, canEdit: false, isOwner: false }, baselines: [], governance: emptyGovernance(plan.id), deliverables: [], risks: [] };
}
describe('técnicas de gestão — consulta e decisões', () => {
  it('mantém Hold e No-go na pauta até recuperação, retirando apenas Go vigente', () => {
    const entry = fixture(), gate = { id: 'g', title: 'Validação', eventId: entry.plan.document.events[0].id, approverId: entry.plan.ownerId, criteria: [{ id: 'c', title: 'Laudo', required: true, met: true, evidence: 'Relatório' }] };
    entry.governance.gates = [gate];
    entry.governance.decisions = [{ id: 'decision', gateId: gate.id, status: 'hold', reason: 'Aguardar ensaio', actorId: gate.approverId, at: '2026-10-02T12:00:00Z', planVersion: entry.plan.version, configRevision: 0, gateSnapshot: structuredClone(gate) }];
    const render = () => renderToStaticMarkup(createElement(GovernanceSummary, { entry, date: '2026-10-02' }));
    expect(render()).toContain('Gate em espera');
    entry.governance.decisions[0].status = 'no_go'; expect(render()).toContain('Gate com No-go');
    entry.governance.decisions[0].status = 'go'; expect(render()).not.toContain('Gate em espera'); expect(render()).toContain('Nenhuma exceção');
  });
  it('mantém consulta sem controles de mutação e separa gates locais da homologação corporativa', () => {
    const entry = fixture();
    const html = renderToStaticMarkup(createElement(GovernanceEditor, { entry, userId: 'reader', users: [], proposals: [], leaseSeconds: 120, onChange: () => {}, onBaseline: () => {} }));
    expect(html).toContain('Consulta'); expect(html).toContain('EAP e matriz RACI'); expect(html).toContain('Histórico imutável');
    expect(html).not.toContain('Reservar para editar'); expect(html).not.toContain('Salvar configuração'); expect(html).not.toContain('Registrar revisão');
  });
  it('oferece reserva explícita ao editor, antes de exibir formulários de edição', () => {
    const entry = fixture(); entry.access.canEdit = true;
    const html = renderToStaticMarkup(createElement(GovernanceEditor, { entry, userId: entry.plan.ownerId, users: [], proposals: [], leaseSeconds: 120, onChange: () => {}, onBaseline: () => {} }));
    expect(html).toContain('Reservar para editar'); expect(html).not.toContain('Salvar configuração'); expect(html).not.toContain('Editar pacotes');
  });
  it('a pauta respeita janela de 30 dias e não repete entregas concluídas nem riscos fechados', () => {
    const entry = fixture();
    const delivery = { id: 'overdue', planId: entry.plan.id, title: 'Entrega vencida', ownerId: entry.plan.ownerId, dueDate: '2026-10-01', status: 'pending' as const, p1: false, evidence: '', comment: '' };
    entry.deliverables = [delivery, { ...delivery, id: 'edge', dueDate: '2026-11-01' }, { ...delivery, id: 'later', dueDate: '2026-11-02' }, { ...delivery, id: 'done', status: 'done' }];
    entry.risks = [{ id: 'risk', planId: entry.plan.id, title: 'Avaliação pendente', description: '', ownerId: entry.plan.ownerId, severity: 'low', status: 'open', dueDate: '', action: '' }, { id: 'closed', planId: entry.plan.id, title: 'Fechado', description: '', ownerId: entry.plan.ownerId, severity: 'high', status: 'closed', dueDate: '', action: '' }];
    const agenda = governanceAgenda(entry, '2026-10-02');
    expect(agenda.deliveries.map(row => row.id)).toEqual(['overdue', 'edge']); expect(agenda.risks.map(row => row.id)).toEqual(['risk']);
    const html = renderToStaticMarkup(createElement(GovernanceSummary, { entry, date: '2026-10-02' }));
    expect(html).toContain('Desconhecido'); expect(html).toContain('Entrega vencida'); expect(html).toContain('não representa esforço ou valor agregado');
  });
  it('exibe avanço percentual sem multiplicar novamente e exige evidência de aceite', () => {
    const entry = fixture();
    const raci = { responsibleId: entry.plan.ownerId, accountableId: entry.plan.ownerId, consultedIds: [], informedIds: [] };
    entry.governance.workPackages = [{ id: 'a', title: 'Aceita', weight: 1, acceptanceCriteria: 'Evidência', deliverableId: 'd', raci }, { id: 'b', title: 'Sem vínculo', weight: 1, acceptanceCriteria: 'Futuro', raci }];
    entry.deliverables = [{ id: 'd', planId: entry.plan.id, title: 'Entrega', ownerId: entry.plan.ownerId, dueDate: '', status: 'done', p1: false, evidence: 'Relatório aprovado', comment: '' }];
    const render = () => renderToStaticMarkup(createElement(GovernanceSummary, { entry, date: '2026-10-02' }));
    expect(render()).toContain('50%'); entry.deliverables[0].evidence = ''; expect(render()).toContain('0%');
  });
  it('decisão permanece vigente após revisão, mas não após mudança de versão, critério ou invalidação permanente', () => {
    const entry = fixture(); const gate = { id: 'g', title: 'Gate', eventId: entry.plan.document.events[0].id, approverId: entry.plan.ownerId, criteria: [{ id: 'c', title: 'Teste aceito', required: true, met: true, evidence: 'Laudo' }] };
    entry.governance.gates = [gate]; entry.governance.revision = 9;
    entry.governance.decisions = [{ id: 'decision', gateId: gate.id, status: 'go', reason: 'Verificado', actorId: entry.plan.ownerId, at: '2026-10-02T12:00:00Z', planVersion: entry.plan.version, configRevision: 1, gateSnapshot: structuredClone(gate) }];
    expect(gateDecisionIsCurrent(entry, gate.id)).toBe(true);
    gate.criteria[0].evidence = 'Outro laudo'; expect(gateDecisionIsCurrent(entry, gate.id)).toBe(false);
    gate.criteria[0].evidence = 'Laudo'; entry.plan.version++; expect(gateDecisionIsCurrent(entry, gate.id)).toBe(false);
    entry.plan.version--; entry.governance.decisions[0].invalidatedAt = '2026-10-02T13:00:00Z'; expect(gateDecisionIsCurrent(entry, gate.id)).toBe(false);
  });
});
