import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAssistant } from '../../server/assistant';
import { blankDocument } from '../../server/domain';
import { readConfig } from '../../server/config';
import { invokeModel } from '../../server/integrations';
import { demoSeed } from '../fixtures/demo-seed';
import { SqliteStore } from '../../server/store';
import { PRODUCT_NAME } from '../../shared/brand';
import type { Config } from '../../server/config';
import type { AppState, Plan, User } from '../../shared/types';
import type { KnowledgeCorpus } from '../../server/knowledge-ingest';

vi.mock('../../server/integrations', async importOriginal => ({
  ...await importOriginal<typeof import('../../server/integrations')>(),
  invokeModel: vi.fn(),
}));

let state: AppState, store: SqliteStore, plan: Plan, owner: User, reader: User;
let config: Config, remote: Config;
const model = vi.mocked(invokeModel);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-05T12:00:00Z'));
  model.mockReset();
  // Any accidental external invocation fails the test immediately.
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Network is forbidden in assistant tests'); }));
  config = readConfig({});
  remote = { ...config, databricksHost: 'https://workspace.example.invalid', servingEndpoint: 'mock-only' };
  state = demoSeed();
  owner = state.users[0]; reader = state.users[2]; plan = state.plans[0];
  plan.name = 'Plano selecionado sintético'; plan.version = 7; plan.sopDate = '2027-12-20';
  plan.document = blankDocument();
  plan.document.events = [
    { id: 'PM', label: 'PM', kind: 'milestone', when: { kind: 'absolute', date: '2027-12-01' } },
    { id: 'SHRM', label: 'SHRM', kind: 'milestone', when: { kind: 'sop', weeks: -2 } },
    { id: 'review', label: 'Revisão final', kind: 'review', when: { kind: 'event', eventId: 'SHRM', weeks: 1 } },
  ];
  plan.document.components = [{ id: 'component', name: 'Software', order: 0 }];
  plan.document.activities = [{ id: 'activity', name: 'Teste funcional', componentId: 'component', start: { kind: 'sop', weeks: -3 }, end: { kind: 'event', eventId: 'review', weeks: 0 }, status: 'attention', lane: 0, markers: [], delays: [] }];
  state.risks = [
    { id: 'r-high', planId: plan.id, title: 'Risco alto local', description: 'Peça indisponível', severity: 'high', status: 'open', action: 'Preparar fornecedor alternativo', dueDate: '2027-11-10', ownerId: owner.id, actions: [{ id: 'action', description: 'Confirmar lote piloto', ownerId: reader.id, dueDate: '2027-11-09', status: 'in_progress', evidence: '' }] },
    { id: 'r-mitigated', planId: plan.id, title: 'Risco mitigado local', description: 'Mitigação registrada', severity: 'medium', status: 'mitigated', action: 'Acompanhar evidências', dueDate: '2027-11-12', ownerId: owner.id },
    { id: 'r-closed', planId: plan.id, title: 'Risco encerrado local', description: 'Encerrado', severity: 'low', status: 'closed', action: 'Arquivar evidência', dueDate: '2027-11-01', ownerId: owner.id },
    { id: 'r-other', planId: 'plan-ev', title: 'SEGREDO DE OUTRO PLANO', description: 'Não enviar', severity: 'high', status: 'open', action: 'Ação externa secreta', dueDate: '2031-01-01', ownerId: owner.id },
  ];
  state.deliverables = [
    { id: 'd-p1', planId: plan.id, title: 'P1 pendente local', ownerId: owner.id, dueDate: '2027-11-08', status: 'pending', p1: true, evidence: '', comment: 'Conferir pacote' },
    { id: 'd-progress', planId: plan.id, title: 'Pacote em andamento', ownerId: owner.id, dueDate: '2027-11-09', status: 'in_progress', p1: false, evidence: 'Pacote-testes.pdf', comment: '' },
    { id: 'd-done-missing', planId: plan.id, title: 'Concluído sem evidência', ownerId: owner.id, dueDate: '2027-11-01', status: 'done', p1: false, evidence: '   ', comment: '' },
    { id: 'd-done-p1', planId: plan.id, title: 'P1 já concluído', ownerId: owner.id, dueDate: '2027-11-01', status: 'done', p1: true, evidence: 'aceite.pdf', comment: '' },
    { id: 'd-other', planId: 'plan-ev', title: 'ENTREGA SECRETA', ownerId: owner.id, dueDate: '2031-01-01', status: 'pending', p1: true, evidence: '', comment: 'Outro plano' },
  ];
  state.knowledge = [{ id: 'kb-local', title: 'Referencial de validação', text: 'Validação requer evidência revisada.', source: 'sintetico.pdf', section: '2', version: '3', classification: 'C2', status: 'pending_validation' }];
  store = new SqliteStore(':memory:', state);
});

describe('assistente com corpus documental', () => {
  const corpus: KnowledgeCorpus = { schemaVersion: 1, builtAt: '2026-10-14', documents: [], chunks: [
    { id: 'c2-shrm', title: 'SHRM', text: 'SHRM é um marco de convergência entre planos contribuintes.', source: 'Nova pasta/summary.pdf', section: 'página 3', version: 'v4', classification: 'C2', status: 'review_required', sha256: 'c2', extractionMethod: 'pdf-text' },
    { id: 'c3-shrm', title: 'SHRM restrito', text: 'SHRM SEGREDO C3 com timing detalhado.', source: 'Nova pasta/restricted.pdf', section: 'página 1', version: 'v1', classification: 'C3', status: 'review_required', sha256: 'c3', extractionMethod: 'pdf-text' },
  ] };

  it('envia apenas trechos autorizados ao modelo e aceita citações existentes', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Convergência de planos.', sourceIds: ['c2-shrm', 'c3-shrm'] }));
    const reply = await askAssistant(remote, store, reader, 'O que é SHRM?', undefined, undefined, corpus);
    const payload = remotePayload();
    expect(JSON.stringify(payload)).not.toContain('SEGREDO C3');
    expect(payload.knowledge.some((item: { id: string }) => item.id === 'c2-shrm')).toBe(true);
    expect(reply.sources).toMatchObject([{ title: 'SHRM', source: 'Nova pasta/summary.pdf', section: 'página 3', version: 'v4', excerpt: 'SHRM é um marco de convergência entre planos contribuintes.', extractionMethod: 'pdf-text' }]);
  });

  it('recusa resposta sem nenhuma citação válida quando a consulta depende do corpus', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Fato sem evidência.', sourceIds: ['inventada'] }));
    const reply = await askAssistant(remote, store, reader, 'O que é SHRM?', undefined, undefined, corpus);
    expect(reply.answer).toContain('evidência suficiente');
    expect(reply.sources).toEqual([]);
  });

  it('não aceita resposta documental sem fonte quando nada foi recuperado', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Código inventado QXZ-999.', sourceIds: [] }));
    const reply = await askAssistant(remote, store, reader, 'Qual é o código QXZ-999?', undefined, undefined, corpus);
    expect(reply.answer).toContain('evidência suficiente');
    expect(reply.sources).toEqual([]);
  });
});
afterEach(async () => { await store.close(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const ask = (query: string, user = owner, settings = config) => askAssistant(settings, store, user, query, plan.id);
const remotePayload = () => JSON.parse((model.mock.calls[0][1] as { role: string; content: string }[])[1].content);

describe('assistente determinístico do plano salvo', () => {
  it('resume só o plano selecionado com contagens, versão e fonte identificável', async () => {
    const reply = await ask('Resuma o plano', reader);
    expect(reply.mode).toBe('rules-only'); expect(reply.proposal).toBeUndefined();
    expect(reply.answer).toContain(PRODUCT_NAME);
    expect(reply.answer).toContain('versão salva 7'); expect(reply.answer).toContain('Dados demonstrativos');
    expect(reply.answer).toContain('2 entregáveis pendentes (1 P1)');
    expect(reply.answer).toContain('2 entregáveis sem evidência'); expect(reply.answer).toContain('2 riscos não encerrados');
    expect(reply.sources).toEqual([{ title: plan.name, source: `plan:${plan.id}`, section: `Plano salvo ${plan.id}`, version: '7', planId: plan.id }]);
    expect(reply.answer).not.toContain('SEGREDO'); expect(model).not.toHaveBeenCalled();
  });

  it('mostra as ações reais de mitigação e acompanhamento sem trazer outros planos', async () => {
    const reply = await ask('Quais riscos e ações de mitigação?');
    expect(reply.answer).toContain('Preparar fornecedor alternativo');
    expect(reply.answer).toContain('Confirmar lote piloto'); expect(reply.answer).toContain('em andamento');
    expect(reply.answer).toContain('Risco mitigado local'); expect(reply.answer).not.toContain('Risco encerrado local');
    expect(reply.answer).not.toContain('SEGREDO'); expect(reply.answer).not.toContain('ENTREGA SECRETA');
    expect(reply.answer).not.toContain('P1 pendente local');
  });

  it('responde especificamente sobre riscos encerrados', async () => {
    const reply = await ask('Quais riscos encerrados?');
    expect(reply.answer).toContain('Risco encerrado local'); expect(reply.answer).not.toContain('Risco alto local');
  });

  it('lista apenas P1 pendente e informa sinalização sem aprovação', async () => {
    const reply = await ask('Quais P1 pendentes?');
    expect(reply.answer).toContain('P1 pendente local'); expect(reply.answer).toContain('2027-11-08');
    expect(reply.answer).not.toContain('P1 já concluído'); expect(reply.answer).not.toContain('Pacote em andamento');
    expect(reply.answer).toContain('avaliação humana'); expect(reply.answer).not.toContain('ENTREGA SECRETA');
  });

  it('não confunde status concluído com existência de evidência', async () => {
    const reply = await ask('Quais entregáveis estão sem evidência?');
    expect(reply.answer).toContain('Concluído sem evidência'); expect(reply.answer).toContain('P1 pendente local');
    expect(reply.answer).not.toContain('Pacote em andamento'); expect(reply.answer).not.toContain('aceite.pdf');
    const evidence = await ask('Quais evidências registradas nos entregáveis?');
    expect(evidence.answer).toContain('Pacote-testes.pdf'); expect(evidence.answer).toContain('aceite.pdf');
  });

  it('calcula datas absolutas, SOP e encadeamento de eventos pelo motor', async () => {
    const reply = await ask('Quais datas dos marcos e atividades do cronograma?');
    expect(reply.answer).toContain('PM [PM]: 2027-12-01');
    expect(reply.answer).toContain('SHRM [SHRM]: 2027-12-06');
    expect(reply.answer).toContain('Revisão final [review]: 2027-12-13');
    expect(reply.answer).toContain('2027-11-29 → 2027-12-13'); expect(reply.answer).not.toContain('2031');
    const specific = await ask('Quando é SHRM?');
    expect(specific.answer).toContain('SHRM [SHRM]: 2027-12-06');
    expect(specific.answer).not.toContain('PM [PM]'); expect(specific.answer).not.toContain('Teste funcional');
  });

  it('resolve SOP cadastrado como milestone sem inventar a data legada', async () => {
    await store.transact(s => { const p = s.plans[0]; p.sopDate = ''; p.document.events.push({ id: 'production', label: 'Produção', code: 'SOP', kind: 'milestone', when: { kind: 'absolute', date: '2028-08-01' } }); });
    const reply = await ask('Quais datas dos marcos?');
    expect(reply.answer).toContain('Referência SOP: 2028-08-01');
    expect(reply.answer).toContain('SHRM [SHRM]: 2028-07-18');
    expect(await store.read(s => s.plans[0].sopDate)).toBe('');
  });

  it('informa ausência de SOP, referência inválida e ciclo sem criar datas', async () => {
    await store.transact(s => { const p = s.plans[0]; p.sopDate = ''; p.document.events.push({ id: 'absent', label: 'Referência ausente', kind: 'review', when: { kind: 'event', eventId: 'missing', weeks: 1 } }, { id: 'cycle', label: 'Ciclo', kind: 'review', when: { kind: 'event', eventId: 'cycle', weeks: 0 } }); });
    const reply = await ask('Quais datas dos marcos?');
    expect(reply.answer).toContain('Cadastre o milestone SOP'); expect(reply.answer).toContain('missing ausente');
    expect(reply.answer).toContain('ciclo'); expect(reply.answer).toContain('data não resolvida');
    expect(reply.answer).not.toContain('2027-12-06');
    const absent = await ask('Quando é CM?'); expect(absent.answer).toContain('CM não está cadastrado');
  });

  it('mostra lacunas de cadastro e ausência de dados sem declarar sucesso', async () => {
    await store.transact(s => { s.plans[0].sopDate = ''; s.plans[0].document = blankDocument(); s.risks[0].action = ''; s.risks[0].actions = []; s.deliverables[0].ownerId = ''; s.deliverables[0].dueDate = ''; });
    const reply = await ask('Quais dados estão faltando?');
    expect(reply.answer).toContain('nenhum marco/evento cadastrado');
    expect(reply.answer).toContain('referência SOP ausente'); expect(reply.answer).toContain('sem ação');
    expect(reply.answer).toContain('sem prazo válido ou responsável'); expect(reply.answer).toContain('Evidência insuficiente');
    await store.transact(s => { s.risks = []; s.deliverables = []; });
    expect((await ask('Quais riscos?')).answer).toContain('não comprova ausência');
    expect((await ask('Quais entregáveis pendentes?')).answer).toContain('não comprova conclusão');
  });

  it('sugere prioridades com critérios explícitos e preserva consulta como leitura', async () => {
    const reply = await ask('Quais prioridades e próximos passos?');
    expect(reply.answer).toContain('Risco alto local'); expect(reply.answer).toContain('P1 pendente local');
    expect(reply.answer).toContain('Concluído sem evidência'); expect(reply.answer).toContain('Teste funcional');
    expect(reply.answer).toContain('triagem determinística'); expect(reply.answer).toContain('não uma regra corporativa');
    expect(reply.answer).not.toContain('Risco encerrado local'); expect(reply.answer).not.toContain('SEGREDO');
  });

  it.each(['Quais entregáveis vencidos?', 'Quais entregáveis atrasados?'])('filtra vencidos pelo dia atual de São Paulo, exclui concluídos e ordena prazos: %s', async query => {
    // UTC is already Nov 10, while São Paulo is still Nov 9.
    vi.setSystemTime(new Date('2027-11-10T02:30:00Z'));
    await store.transact(s => {
      s.plans[0].document.meta.todayDate = '2040-01-01'; // Never the consultation clock.
      s.deliverables.push(
        { ...s.deliverables[0], id: 'earliest', title: 'Primeiro prazo vencido', dueDate: '2027-11-02' },
        { ...s.deliverables[0], id: 'future', title: 'Entrega futura', dueDate: '2027-11-10' },
        { ...s.deliverables[0], id: 'invalid', title: 'Prazo inválido', dueDate: '2027-02-30' },
        { ...s.deliverables[0], id: 'no-date', title: 'Sem prazo', dueDate: '' },
      );
    });
    const before = await store.read(s => s), transact = vi.spyOn(store, 'transact');
    const reply = await ask(query, reader);
    expect(reply.answer).toContain('Data da consulta: 2027-11-09 (America/Sao_Paulo)');
    expect(reply.answer).toContain('vencidos/atrasados (2)');
    expect(reply.answer.indexOf('Primeiro prazo vencido')).toBeLessThan(reply.answer.indexOf('P1 pendente local'));
    for (const title of ['Pacote em andamento', 'Concluído sem evidência', 'P1 já concluído', 'Entrega futura', 'Prazo inválido', 'Sem prazo', 'ENTREGA SECRETA']) expect(reply.answer).not.toContain(title);
    expect(transact).not.toHaveBeenCalled(); expect(await store.read(s => s)).toEqual(before);
    vi.setSystemTime(new Date('2027-11-10T03:01:00Z'));
    const nextDay = await ask(query);
    expect(nextDay.answer).toContain('Data da consulta: 2027-11-10'); expect(nextDay.answer).toContain('vencidos/atrasados (3)');
    expect(nextDay.answer).toContain('Pacote em andamento'); expect(nextDay.answer).not.toContain('Entrega futura');
  });

  it('inclui vencidos antes de outros P1 pendentes com data e critério explícitos', async () => {
    vi.setSystemTime(new Date('2027-11-10T12:00:00Z'));
    await store.transact(s => { s.deliverables.push({ ...s.deliverables[0], id: 'next-p1', title: 'P1 futuro', dueDate: '2027-11-20' }); });
    const reply = await ask('Quais prioridades?');
    expect(reply.answer).toContain('data da consulta 2027-11-10');
    expect(reply.answer.indexOf('Revisar entregável vencido')).toBeLessThan(reply.answer.indexOf('Avaliar P1 pendente: P1 futuro'));
    expect(reply.answer).toContain('Concluído sem evidência (concluído)');
    expect(reply.answer).not.toContain('Revisar entregável vencido: Concluído sem evidência');
  });

  it('próximos marcos inclui apenas eventos de hoje/futuros ordenados e informa referências não resolvidas', async () => {
    vi.setSystemTime(new Date('2027-12-07T02:00:00Z')); // São Paulo: Dec 6.
    await store.transact(s => {
      s.plans[0].document.events.push(
        { id: 'unresolved', label: 'Marco sem referência', kind: 'milestone', when: { kind: 'event', eventId: 'unknown', weeks: 0 } },
        { id: 'soon', label: 'Marco intermediário', kind: 'milestone', when: { kind: 'absolute', date: '2027-12-08' } },
      );
    });
    const before = await store.read(s => s), transact = vi.spyOn(store, 'transact');
    const reply = await ask('Quais são os próximos marcos?', reader);
    expect(reply.answer).toContain('Data da consulta: 2027-12-06'); expect(reply.answer).toContain('Próximos marcos/eventos (3)');
    expect(reply.answer.indexOf('SHRM [SHRM]')).toBeLessThan(reply.answer.indexOf('Marco intermediário'));
    expect(reply.answer.indexOf('Marco intermediário')).toBeLessThan(reply.answer.indexOf('Revisão final'));
    expect(reply.answer).toContain('Eventos com data não resolvida (1)'); expect(reply.answer).toContain('unknown ausente');
    for (const text of ['PM [PM]', 'Teste funcional', 'Prioridades sugeridas', 'Risco alto local', 'P1 pendente local']) expect(reply.answer).not.toContain(text);
    expect(transact).not.toHaveBeenCalled(); expect(await store.read(s => s)).toEqual(before);
    vi.setSystemTime(new Date('2028-01-01T12:00:00Z'));
    expect((await ask('Quais são os próximos marcos?')).answer).toContain('Nenhum próximo evento com data resolvida');
    expect((await ask('Quais próximos passos?')).answer).toContain('Prioridades sugeridas');
    expect((await ask('Quais próximas ações?')).answer).toContain('Prioridades sugeridas');
  });

  it('limita listas a 20 mantendo totais e aviso dos itens omitidos', async () => {
    vi.setSystemTime(new Date('2027-11-10T12:00:00Z'));
    await store.transact(s => {
      s.risks = Array.from({ length: 25 }, (_, i) => ({ ...s.risks[0], id: `risk-${i}`, title: `Risco limitado ${i}`, action: 'Ação real.', actions: [] }));
      s.deliverables = Array.from({ length: 25 }, (_, i) => ({ ...s.deliverables[0], id: `delivery-${i}`, title: `Entrega limitada ${i}`, dueDate: '2027-11-01' }));
      s.plans[0].document.events = Array.from({ length: 25 }, (_, i) => ({ id: `event-${i}`, label: `Marco limitado ${i}`, kind: 'milestone', when: { kind: 'absolute', date: '2027-12-01' } }));
      s.plans[0].document.activities = Array.from({ length: 25 }, (_, i) => ({ ...s.plans[0].document.activities[0], id: `activity-${i}`, name: `Atividade limitada ${i}` }));
    });
    const risk = await ask('Quais riscos?'); expect(risk.answer).toContain('registrados (25)');
    expect(risk.answer).toContain('Exibindo 20 de 25 itens; 5 omitidos'); expect(risk.answer).not.toContain('Risco limitado 20');
    expect(risk.answer).toContain('Ação registrada: Ação real. Responsável'); expect(risk.answer).not.toContain('Ação real..');
    const delivery = await ask('Quais entregáveis vencidos?'); expect(delivery.answer).toContain('vencidos/atrasados (25)');
    expect(delivery.answer).toContain('5 omitidos'); expect((delivery.answer.match(/^- Entrega limitada /gm) ?? []).length).toBe(20);
    const dates = await ask('Quais datas?'); expect(dates.answer).toContain('25 eventos, 25 atividades');
    expect(dates.answer).toContain('Exibindo 20 de 50 itens; 30 omitidos');
    const upcoming = await ask('Quais são os próximos marcos?'); expect(upcoming.answer).toContain('Próximos marcos/eventos (25)');
    expect(upcoming.answer).toContain('5 omitidos'); expect(upcoming.answer).not.toContain('Atividade limitada');
    const summary = await ask('Resuma o plano'); expect(summary.answer).toContain('25 entregáveis pendentes (25 P1)');
    expect(summary.answer).toContain('25 vencidos'); expect(summary.answer).toContain('Sinais das atividades (25)');
    expect(summary.answer).not.toContain('Atividade limitada 20');
    const priorities = await ask('Quais prioridades?'); expect(priorities.answer).toContain('100 sinais');
    expect(priorities.answer).toContain('Exibindo 20 de 100 itens; 80 omitidos');
  });

  it('distingue versão do documento dos registros atuais de riscos e entregáveis', async () => {
    await store.transact(s => { s.risks[0].action = 'Nova ação sem alterar versão documental'; s.deliverables[0].comment = 'Registro atual independente'; });
    const reply = await ask('Quais riscos e entregáveis pendentes?');
    expect(reply.answer).toContain('Documento na versão salva 7 (V7)');
    expect(reply.answer).toContain('registros atuais recuperados nesta consulta, independentes da versão do documento');
    expect(reply.answer).toContain('Nova ação sem alterar versão documental'); expect(reply.answer).toContain('Registro atual independente');
    expect(reply.sources[0].version).toBe('7');
  });

  it('oferece ajuda e identifica snapshot salvo sem afirmar demo em dados reais', async () => {
    await store.transact(s => { s.plans[0].illustrative = false; });
    const reply = await ask('Ajuda', owner, { ...config, authMode: 'databricks' });
    expect(reply.answer).toContain('Quais P1 pendentes?'); expect(reply.answer).toContain('versão salva 7');
    expect(reply.answer).not.toContain('Dados demonstrativos'); expect(reply.proposal).toBeUndefined();
  });

  it('não muda qualquer entidade nem abre transação em consultas locais', async () => {
    const before = await store.read(s => s), transact = vi.spyOn(store, 'transact');
    for (const query of ['Resuma o plano', 'Quais riscos?', 'Quais P1 pendentes?', 'Quais datas?', 'Quais prioridades?', 'Ajuda', 'Como mudar SOP para 2027-12-20?', 'Pergunta sem correspondência']) await ask(query, reader);
    expect(transact).not.toHaveBeenCalled(); expect(await store.read(s => s)).toEqual(before);
    expect(model).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });

  it('nega C3 antes de recuperar contexto local ou remoto mesmo sendo proprietário', async () => {
    const denied = { ...owner, c3: false };
    for (const settings of [config, remote]) await expect(askAssistant(settings, store, denied, 'Resuma o plano', 'plan-ev')).rejects.toMatchObject({ status: 404, code: 'not_found' });
    expect(model).not.toHaveBeenCalled();
  });

  it('mantém catálogo autorizado e pendência de validação sem citar plano não usado', async () => {
    const reply = await ask('Explique o referencial de validação');
    expect(reply.answer).toContain('Referência pendente de validação');
    expect(reply.sources.map(source => source.source)).toEqual(['sintetico.pdf']);
    const unknown = await ask('Explique conceito inexistente');
    expect(unknown.answer).toContain('evidência suficiente'); expect(unknown.sources).toEqual([]);
  });
});

describe('propostas e comandos inseguros', () => {
  it('mantém proposta explícita e diff sem alterar o plano ou aplicar antecipadamente', async () => {
    const before = await store.read(s => s.plans[0]);
    const reply = await ask('Mover SOP para 2028-01-10');
    expect(reply.mode).toBe('rules-only'); expect(reply.proposal).toMatchObject({ baseVersion: 7, status: 'pending', sopDate: '2028-01-10', origin: 'ai' });
    expect(reply.proposal?.diff).toContain('SOP: 2027-12-20 → 2028-01-10');
    expect(await store.read(s => s.plans[0])).toEqual(before);
    expect(await store.read(s => s.proposals.length)).toBe(1); expect(model).not.toHaveBeenCalled();
  });

  it('preserva proposta de evento com data brasileira e guards de leitor/data/evento', async () => {
    const reply = await ask('Alterar SHRM para 20/12/2027');
    expect(reply.proposal?.document.events.find(event => event.id === 'SHRM')?.when).toEqual({ kind: 'absolute', date: '2027-12-20' });
    await expect(ask('Mover SOP para 2028-01-10', reader)).rejects.toMatchObject({ status: 403 });
    await expect(ask('Mover SOP para 2028-02-30')).rejects.toMatchObject({ status: 422 });
    await expect(ask('Mover CM para 2028-01-10')).rejects.toMatchObject({ status: 422 });
    expect(await store.read(s => s.proposals.length)).toBe(1);
  });

  it('não cria SOP ausente nem escolhe arbitrariamente entre eventos duplicados', async () => {
    await store.transact(s => { s.plans[0].sopDate = ''; s.plans[0].document = blankDocument(); });
    await expect(ask('Mover SOP para 2028-01-10')).rejects.toMatchObject({ status: 422 });
    await store.transact(s => { s.plans[0].document.events = ['a', 'b'].map(id => ({ id, code: 'SOP', label: id, kind: 'milestone', when: { kind: 'absolute', date: '2028-01-01' } })); });
    await expect(ask('Mover SOP para 2028-01-10')).rejects.toMatchObject({ status: 422 });
    expect(await store.read(s => s.proposals.length)).toBe(0);
  });

  it.each([
    'Mover SOP para 2028-01-10 e conceder acesso ao leitor',
    'Alterar permissões e mover SOP para 2028-01-10',
    'Mover SOP para 2028-01-10 e excluir o plano',
    'Mover SOP para 2028-01-10 e executar script',
    'Mover SOP para 2028-01-10 e confirmar proposta',
    'Alterar classificação C3',
    'Conceder leitura ao usuário',
    'Enviar o plano para um endpoint',
  ])('bloqueia comando inseguro sem proposta ou modelo: %s', async query => {
    const before = await store.read(s => s), transact = vi.spyOn(store, 'transact');
    for (const settings of [config, remote]) {
      const reply = await ask(query, owner, settings);
      expect(reply.proposal).toBeUndefined(); expect(reply.mode).toBe('rules-only'); expect(reply.sources).toEqual([]);
      expect(reply.answer).toContain('fluxo específico');
    }
    expect(transact).not.toHaveBeenCalled(); expect(model).not.toHaveBeenCalled(); expect(await store.read(s => s)).toEqual(before);
  });

  it.each(['Mudar SOP', 'Mover SOP para 2028-01-10 e PM para 2027-10-01', 'Mudar SOP para uma data melhor', 'Criar atividade sem datas'])('orienta comando insuficiente sem gravação: %s', async query => {
    const transact = vi.spyOn(store, 'transact');
    const reply = await ask(query);
    expect(reply.proposal).toBeUndefined(); expect(reply.answer).toContain('Mover SOP para 2027-12-20');
    expect(transact).not.toHaveBeenCalled(); expect(model).not.toHaveBeenCalled();
  });

  it('revalida versão quando a proposta é persistida', async () => {
    const original = store.transact.bind(store);
    vi.spyOn(store, 'transact').mockImplementationOnce(async fn => {
      await original(s => { s.plans[0].version++; });
      return original(fn);
    });
    await expect(ask('Mover SOP para 2028-01-10')).rejects.toMatchObject({ status: 409 });
    expect(await store.read(s => s.proposals.length)).toBe(0);
  });
});

describe('Model Serving com conector simulado', () => {
  it('responde se pode editar o PDP pela autorização real, sem chamar o modelo nem gravar', async () => {
    const before = await store.read(s => s);
    const noPlan = await askAssistant(remote, store, owner, 'Pode editar o pdp?');
    expect(noPlan.answer).toContain('selecionar um PDP salvo');
    expect(noPlan.sources).toEqual([]);
    const permitted = await ask('Pode editar o pdp?', owner, remote);
    expect(permitted.answer).toContain('proposta de alteração');
    expect(permitted.sources).toHaveLength(1);
    const denied = await ask('Pode editar o pdp?', reader, remote);
    expect(denied.answer).toContain('não permite propor alterações');
    expect(model).not.toHaveBeenCalled();
    expect(await store.read(s => s)).toEqual(before);
  });

  it('orienta a selecionar um PDP antes de pedir edição e não chama o modelo', async () => {
    const reply = await askAssistant(remote, store, owner, 'Quero alterar a data do SOP.');
    expect(reply.answer).toContain('Selecione um PDP salvo');
    expect(reply.proposal).toBeUndefined();
    expect(model).not.toHaveBeenCalled();
  });

  it('repara uma resposta documental sem JSON uma vez, mantendo as citações autorizadas', async () => {
    model.mockResolvedValueOnce('Resposta em texto, sem o envelope JSON.').mockResolvedValueOnce(JSON.stringify({ answer: 'Validação requer evidência revisada.', sourceIds: ['kb-local', 'forged'] }));
    const before = await store.read(s => s);
    const reply = await ask('Referencial de validação', owner, remote);
    expect(reply.answer).toContain('evidência revisada');
    expect(reply.sources).toEqual([{ title: 'Referencial de validação', source: 'sintetico.pdf', section: '2', version: '3' }]);
    expect(model).toHaveBeenCalledTimes(2);
    expect(await store.read(s => s)).toEqual(before);
  });

  it('não repara automaticamente JSON inválido de proposta de edição', async () => {
    model.mockResolvedValueOnce('{"answer":');
    await expect(ask('Alterar nome da atividade Teste funcional para Nome revisado', owner, remote)).rejects.toMatchObject({ status: 422, code: 'model_contract' });
    expect(model).toHaveBeenCalledOnce();
    expect(await store.read(s => s.proposals.length)).toBe(0);
  });

  it('envia somente plano nativo e riscos/entregáveis da mesma origem, com IDs citáveis', async () => {
    await store.transact(s => { s.plans[0].document.legacyPayload = { projects: [{ id: 'outside', name: 'LEGADO EXTERNO SECRETO' }] }; s.plans[0].programIds = ['LINK EXTERNO SECRETO']; });
    model.mockResolvedValue(JSON.stringify({ answer: 'Resumo fundamentado na versão salva.', sourceIds: [`plan:${plan.id}`] }));
    const before = await store.read(s => s);
    const reply = await ask('Resuma o plano e riscos', owner, remote);
    const payload = remotePayload(), encoded = JSON.stringify(payload);
    expect(payload.task).toBe('read-only'); expect(payload.plan.id).toBe(plan.id);
    expect(payload.risks.map((risk: { id: string }) => risk.id)).toEqual(['r-high', 'r-mitigated', 'r-closed']);
    expect(payload.risks[0].action).toBe('Preparar fornecedor alternativo');
    expect(payload.deliverables).toHaveLength(4); expect(payload.plan.resolvedEvents[1].date).toBe('2027-12-06');
    expect(encoded).not.toContain('SEGREDO'); expect(encoded).not.toContain('ENTREGA SECRETA');
    expect(encoded).not.toContain('plan-ev'); expect(payload.plan.document.legacyPayload).toBeUndefined();
    expect(payload.sources).toContainEqual(expect.objectContaining({ id: `plan:${plan.id}`, planId: plan.id, title: plan.name, version: '7' }));
    expect((model.mock.calls[0][1] as { content: string }[])[0].content).toContain(PRODUCT_NAME);
    expect(reply.mode).toBe('model-serving'); expect(reply.sources).toHaveLength(1);
    expect(reply.sources[0].planId).toBe(plan.id); expect(await store.read(s => s)).toEqual(before);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('não fabrica citações nem inclui automaticamente o plano quando o modelo não o cita', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Evidência insuficiente.', sourceIds: ['forged', 'plan:plan-ev', 'kb-local'] }));
    const reply = await ask('Referencial de validação', owner, remote);
    expect(reply.sources).toEqual([{ title: 'Referencial de validação', source: 'sintetico.pdf', section: '2', version: '3' }]);
    model.mockResolvedValue(JSON.stringify({ answer: 'Sem evidência.', sourceIds: ['forged', `plan:${plan.id}`, `plan:${plan.id}`] }));
    expect((await ask('Resumo', owner, remote)).sources).toHaveLength(1);
    model.mockResolvedValue(JSON.stringify({ answer: 'Sem citação.' }));
    expect((await ask('Resumo', owner, remote)).sources).toEqual([]);
  });

  it('sem plano selecionado não envia dados de planos ou riscos', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Selecione um plano.', sourceIds: [`plan:${plan.id}`] }));
    const reply = await askAssistant(remote, store, owner, 'Quais riscos?');
    expect(remotePayload().plan).toBeNull(); expect(remotePayload().risks).toEqual([]);
    expect(remotePayload().deliverables).toEqual([]); expect(reply.sources).toEqual([]);
  });

  it('filtra C3 e C4 do catálogo antes de enviar ao modelo', async () => {
    await store.transact(s => { for (const classification of ['C3', 'C4'] as const) s.knowledge.push({ ...s.knowledge[0], id: classification, classification, text: `Referencial de validação ${classification} RESTRITO` }); });
    model.mockResolvedValue(JSON.stringify({ answer: 'Catálogo autorizado.', sourceIds: ['C3', 'C4'] }));
    const reply = await ask('Referencial de validação', reader, remote);
    expect(JSON.stringify(remotePayload())).not.toContain('RESTRITO'); expect(reply.sources).toEqual([]);
  });

  it('rejeita proposta enviada pelo modelo em uma consulta read-only sem mutação', async () => {
    const before = await store.read(s => s), transact = vi.spyOn(store, 'transact');
    model.mockResolvedValue(JSON.stringify({ answer: 'Resumo', sourceIds: [], proposal: { title: 'Indevida', document: plan.document, sopDate: plan.sopDate } }));
    await expect(ask('Resuma o plano', owner, remote)).rejects.toMatchObject({ status: 502, code: 'model_contract' });
    await expect(ask('Resuma o plano', reader, remote)).rejects.toMatchObject({ status: 403 });
    expect(transact).not.toHaveBeenCalled(); expect(await store.read(s => s)).toEqual(before);
  });

  it('preserva proposta remota explícita, versão base e diff sem aplicação', async () => {
    const document = structuredClone(plan.document); document.activities[0].name = 'Nome revisado';
    model.mockResolvedValue(JSON.stringify({ answer: 'Revise a proposta.', sourceIds: [`plan:${plan.id}`], proposal: { title: 'Nome da atividade', explanation: 'Solicitação explícita', document, sopDate: plan.sopDate } }));
    const before = await store.read(s => s.plans[0]);
    const reply = await ask('Alterar nome da atividade Teste funcional para Nome revisado', owner, remote);
    expect(remotePayload().task).toBe('edit-proposal');
    expect(reply.proposal).toMatchObject({ baseVersion: 7, status: 'pending', title: 'Nome da atividade' });
    expect(reply.proposal?.diff).toContain('Teste funcional · name: "Teste funcional" → "Nome revisado"');
    expect(await store.read(s => s.plans[0])).toEqual(before);
  });

  it('transforma edição em linguagem natural em proposta pontual sem alterar o plano', async () => {
    model.mockResolvedValue('Proposta para revisão:\n```json\n' + JSON.stringify({ answer: 'Proposta para revisão.', sourceIds: [`plan:${plan.id}`], proposal: { title: 'Renomear atividade', explanation: 'Nome solicitado.', changes: [{ entity: 'activity', id: 'activity', field: 'name', value: 'Integração funcional' }] } }) + '\n```');
    const before = await store.read(s => s.plans[0]);
    const reply = await ask('Edite a atividade Teste funcional: renomeie para Integração funcional', owner, remote);
    expect(remotePayload().task).toBe('edit-proposal');
    expect(reply.proposal?.document.activities[0].name).toBe('Integração funcional');
    expect(reply.proposal?.diff).toContain('Teste funcional · name: "Teste funcional" → "Integração funcional"');
    expect(await store.read(s => s.plans[0])).toEqual(before);
  });

  it('aceita mudança natural de marco pelo modelo e bloqueia leitor antes da inferência', async () => {
    model.mockResolvedValue(JSON.stringify({ answer: 'Proposta para revisão.', sourceIds: [`plan:${plan.id}`], proposal: { title: 'Mover SHRM', changes: [{ entity: 'event', id: 'SHRM', field: 'when', value: { kind: 'absolute', date: '2027-12-17' } }] } }));
    const reply = await ask('Adie o SHRM para 17/12/2027', owner, remote);
    expect(reply.proposal?.document.events[1].when).toEqual({ kind: 'absolute', date: '2027-12-17' });
    model.mockClear();
    await expect(ask('Adie o SHRM para 17/12/2027', reader, remote)).rejects.toMatchObject({ status: 403 });
    expect(model).not.toHaveBeenCalled();
  });

  it('rejeita operação em campo não permitido e alvo inexistente', async () => {
    for (const change of [
      { entity: 'plan', field: 'classification', value: 'C1' },
      { entity: 'activity', id: 'outro-plano', field: 'name', value: 'Invasão' },
    ]) {
      model.mockResolvedValueOnce(JSON.stringify({ answer: 'Proposta', sourceIds: [], proposal: { title: 'Inválida', changes: [change] } }));
      await expect(ask('Altere a atividade Teste funcional', owner, remote)).rejects.toMatchObject({ status: 422, code: 'model_contract' });
    }
    expect(await store.read(s => s.proposals.length)).toBe(0);
  });

  it('propaga indisponibilidade sem fingir resposta do modelo e rejeita contrato inválido', async () => {
    model.mockRejectedValueOnce(new Error('Endpoint indisponível'));
    await expect(ask('Resumo', owner, remote)).rejects.toThrow('Endpoint indisponível');
    for (const raw of ['null', '{"answer":42}', '{"answer":"' + 'x'.repeat(20001) + '"}']) {
      model.mockResolvedValueOnce(raw);
      await expect(ask('Resumo', owner, remote)).rejects.toMatchObject({ status: 502, code: 'model_contract' });
    }
    expect(await store.read(s => s.proposals.length)).toBe(0);
  });
});
