import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { ASSISTANT_NAME, PRODUCT_NAME } from '../../shared/brand';
import type { AssistantReply, Bootstrap } from '../../shared/types';
import type { AppContextValue } from '../../web/context';
import { post } from '../../web/api';
import { AssistantPanel, ProposalView } from '../../web/operations';
import { AssistantContent } from '../../web/assistant-content';
import { ErrorBox } from '../../web/ui';
import { setLocale, t } from '../../web/i18n';

// Invoke the real panel and its handlers with persistent hook slots, following
// the existing web suite. The DOM surface only models focus/overflow/listeners;
// answer escaping is additionally verified by React's actual HTML renderer.
const harness = vi.hoisted(() => ({
  states: [] as any[], refs: [] as any[], stateIndex: 0, refIndex: 0, writes: 0, context: null as any,
  effects: [] as { effect: () => void | (() => void); deps?: readonly unknown[] }[],
}));
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: any) => {
    const index = harness.stateIndex++;
    if (!(index in harness.states)) harness.states[index] = typeof initial === 'function' ? initial() : initial;
    return [harness.states[index], (value: any) => {
      harness.writes++;
      harness.states[index] = typeof value === 'function' ? value(harness.states[index]) : value;
    }];
  },
  useRef: (initial: any) => harness.refs[harness.refIndex++] ||= { current: initial },
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => { harness.effects.push({ effect, deps }); },
  useContext: () => harness.context,
}));
vi.mock('../../web/api', async importOriginal => ({ ...await importOriginal<typeof import('../../web/api')>(), post: vi.fn() }));
vi.mock('../../web/workspace', () => ({ AnchorInput: () => null }));

type Element = ReactElement<any>;
type Effect = { deps?: readonly unknown[]; cleanup?: () => void };
let context: AppContextValue, onClose: () => void, effects: Effect[];
let initialPlanId: string | undefined;
let listener: ((e: any) => void) | undefined;
let fakeDocument: any, fakePanel: any, textarea: any, first: any, last: any, opener: any, scroll: any, latestEntry: any;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  return isValidElement(node) && typeof node.type !== 'function' ? text((node as Element).props.children) : '';
}
function render() {
  harness.stateIndex = 0; harness.refIndex = 0; harness.effects = [];
  const tree = AssistantPanel({ planId: initialPlanId, onClose });
  const nodes = elements(tree);
  nodes.find(node => node.props.role === 'dialog')!.props.ref.current = fakePanel;
  nodes.find(node => node.props.role === 'log')!.props.ref.current = scroll;
  const latest = nodes.find(node => node.props.className === 'conversation-entry' && node.props.ref);
  if (latest) latest.props.ref.current = latestEntry;
  harness.effects.forEach(({ effect, deps }, index) => {
    const previous = effects[index];
    if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps?.[i]))) {
      previous?.cleanup?.();
      effects[index] = { deps, cleanup: effect() || undefined };
    }
  });
  return nodes;
}
function unmount() { effects.forEach(effect => effect.cleanup?.()); effects = []; }
function input(nodes = render()) { return nodes.find(node => node.type === 'textarea')!; }
function button(label: string, nodes = render()) {
  const found = nodes.find(node => node.type === 'button' && (text(node.props.children) === label || node.props['aria-label'] === label));
  expect(found, `botão ${label}`).toBeDefined();
  return found!;
}
function draft(value: string) { input().props.onChange({ target: { value } }); return render(); }
function select(value: string) { render().find(node => node.type === 'select')!.props.onChange({ target: { value } }); return render(); }
function submit(nodes = render()) { return nodes.find(node => node.type === 'form')!.props.onSubmit({ preventDefault: vi.fn() }) as Promise<void>; }
function reply(answer = 'Resumo salvo', extra: Partial<AssistantReply> = {}): AssistantReply { return { answer, mode: 'rules-only', sources: [], ...extra }; }
function answers(nodes = render()) { return nodes.filter(node => node.type === AssistantContent).map(node => node.props.answer); }
function error(nodes = render()) { return nodes.find(node => node.type === ErrorBox)?.props.error; }
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (value: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function keyEvent(key: string, extra = {}) { return { key, shiftKey: false, nativeEvent: { isComposing: false }, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...extra }; }

beforeEach(() => {
  setLocale('pt-BR');
  vi.resetAllMocks();
  const seed = demoSeed();
  const data: Bootstrap = { ...seed, user: seed.users[0], capabilities: {
    demo: true, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false,
    leaseSeconds: 120, maxUploadBytes: 1000000, warnings: [],
  }, incompleteCoverage: false };
  data.knowledge = [{ id: 'knowledge-one', title: 'Marco SHRM', source: 'Catálogo sintético', section: 'Eventos', version: '1', classification: 'C1', status: 'validated', text: 'Referência sintética de teste.' }];
  context = { data, refresh: vi.fn(async () => {}), navigate: vi.fn(() => true), notify: vi.fn(),
    createPlan: vi.fn(), importFile: vi.fn(), ask: vi.fn() };
  harness.states = []; harness.refs = []; harness.writes = 0; harness.context = context;
  effects = []; onClose = vi.fn(); initialPlanId = undefined; listener = undefined;
  fakeDocument = { activeElement: null, body: { style: { overflow: 'scroll' }, dataset: {} },
    addEventListener: vi.fn((type: string, fn: any) => { if (type === 'keydown') listener = fn; }),
    removeEventListener: vi.fn(),
  };
  const focusable = () => { const control: any = { offsetParent: {}, focus: vi.fn(() => { fakeDocument.activeElement = control; }) }; return control; };
  textarea = focusable(); first = focusable(); last = focusable(); opener = focusable();
  fakeDocument.activeElement = opener;
  fakePanel = { querySelector: vi.fn(() => textarea), querySelectorAll: vi.fn(() => [first, textarea, last]),
    contains: (target: any) => [first, textarea, last].includes(target) };
  scroll = { scrollTop: 0, scrollHeight: 600, getBoundingClientRect: () => ({ top: 100 }) };
  latestEntry = { getBoundingClientRect: () => ({ top: 240 }) };
  vi.stubGlobal('document', fakeDocument);
  vi.stubGlobal('window', { confirm: vi.fn(() => false) });
  vi.mocked(post).mockResolvedValue(reply());
});
afterEach(() => { unmount(); setLocale('pt-BR'); vi.unstubAllGlobals(); });

describe('AssistantPanel real: identidade, disponibilidade e contexto', () => {
  it.each(['en', 'it'] as const)('exibe sugestões em %s sem alterar consulta canônica nem resposta', async locale => {
    initialPlanId = context.data.plans[0].id;
    setLocale(locale);
    const translated = t('Resuma o plano salvo.');
    button(translated).props.onClick();
    expect(input().props.value).toBe(translated);
    await submit();
    expect(post).toHaveBeenCalledWith('/assistant', { query: 'Resuma o plano salvo.', planId: initialPlanId });
    expect(answers()).toEqual(['Resumo salvo']);
    expect(render().filter(node => node.props.className === 'user-message').map(node => text(node.props.children))).toEqual([translated]);
  });
  it('não substitui texto livre em italiano pelo comando de uma sugestão', async () => {
    initialPlanId = context.data.plans[0].id;
    setLocale('it'); button(t('Resuma o plano salvo.')).props.onClick();
    draft('Il mio testo libero — non modificare'); await submit();
    expect(post).toHaveBeenCalledWith('/assistant', { query: 'Il mio testo libero — non modificare', planId: initialPlanId });
  });
  it('usa a marca compartilhada nos rótulos e informa consulta independente', () => {
    const nodes = render(), copy = text(nodes[0]);
    expect(nodes.find(node => node.props.role === 'dialog')!.props['aria-label']).toBe(`Assistente ${ASSISTANT_NAME}`);
    expect(input(nodes).props['aria-label']).toBe(`Pergunta ao assistente ${ASSISTANT_NAME}`);
    expect(copy).toContain('Assistente TimeLine');
    expect(copy).not.toContain(`Assistente ${PRODUCT_NAME}`);
    expect(copy).not.toContain('Assistente Argus');
    expect(copy).toContain('Consulta local · sem modelo corporativo');
    expect(copy).toContain('Consultas independentes, sem envio do histórico');
    expect(copy).toContain('Sessão por escopo até fechar o painel');
    expect(nodes.find(node => node.props.className === 'assistant-heading')!.props.children.map((child: Element) => child.type)).toEqual(['h2', 'small']);
  });
  it.each([false, true])('oferece sugestões do plano salvo com IA enabled=%s', enabled => {
    initialPlanId = context.data.plans[0].id; context.data.capabilities.ai.enabled = enabled;
    const nodes = render();
    ['Resuma o plano salvo.', 'Quais são os riscos do plano?', 'Liste os entregáveis pendentes.', 'Quais são os próximos marcos?'].forEach(label => expect(button(label, nodes).props.disabled).toBe(false));
    expect(text(nodes[0])).toContain('alterações não salvas no editor não entram na resposta.');
    expect(text(nodes[0])).not.toContain('Análises de planos e propostas por IA dependem');
    expect(text(nodes[0])).toContain(enabled ? 'IA corporativa habilitada' : 'Consulta local');
  });
  it('não envia um plano que deixou de estar disponível nem muda para catálogo silenciosamente', async () => {
    initialPlanId = 'plano-inexistente'; draft('Resumo');
    expect(button('Enviar pergunta').props.disabled).toBe(true);
    await submit();
    expect(post).not.toHaveBeenCalled(); expect(error()).toContain('não está disponível');
    expect(input().props.value).toBe('Resumo');
  });
  it('sugestão preenche sem enviar; substituição de pergunta exige confirmação', () => {
    button('O que é SHRM?').props.onClick(); expect(input().props.value).toBe('O que é SHRM?');
    draft('Minha pergunta'); button('Qual a diferença entre milestone e review?').props.onClick();
    expect(input().props.value).toBe('Minha pergunta'); expect(post).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValue(true);
    button('Qual a diferença entre milestone e review?').props.onClick();
    expect(input().props.value).toBe('Qual a diferença entre milestone e review?');
  });
});

describe('escopos, perguntas pendentes e nova conversa', () => {
  it('isola respostas, fontes e perguntas por plano e catálogo; voltar recupera cada escopo', async () => {
    const [one, two] = context.data.plans;
    select(one.id); draft('Resumo A');
    vi.mocked(post).mockResolvedValueOnce(reply('Resposta A', { sources: [{ planId: one.id, title: 'Fonte A', source: 'Plano salvo', section: 'Resumo', version: '1' }] }));
    await submit(); draft('Pergunta A não enviada');
    select(two.id);
    expect(answers()).toEqual([]); expect(input().props.value).toBe('');
    expect(render().some(node => node.props.className === 'operations-source-button')).toBe(false);
    draft('Resumo B'); vi.mocked(post).mockResolvedValueOnce(reply('Resposta B')); await submit();
    draft('Pergunta B não enviada'); select(''); draft('Dúvida do catálogo');
    expect(answers()).toEqual([]);
    select(one.id); expect(answers()).toEqual(['Resposta A']); expect(input().props.value).toBe('Pergunta A não enviada');
    expect(button(`Abrir plano salvo: ${one.name}`)).toBeDefined();
    select(two.id); expect(answers()).toEqual(['Resposta B']); expect(input().props.value).toBe('Pergunta B não enviada');
    select(''); expect(input().props.value).toBe('Dúvida do catálogo');
    expect(window.confirm).not.toHaveBeenCalled();
    expect(post).toHaveBeenNthCalledWith(1, '/assistant', { query: 'Resumo A', planId: one.id });
    expect(post).toHaveBeenNthCalledWith(2, '/assistant', { query: 'Resumo B', planId: two.id });
  });
  it('cancelar nova conversa preserva texto e histórico; confirmar limpa somente o escopo atual', async () => {
    const plan = context.data.plans[0];
    draft('SHRM'); await submit(); draft('Pergunta do catálogo');
    select(plan.id); draft('Resumo'); await submit(); draft('Pergunta do plano');
    button('Nova conversa').props.onClick(); expect(answers()).toHaveLength(1); expect(input().props.value).toBe('Pergunta do plano');
    vi.mocked(window.confirm).mockReturnValue(true); button('Nova conversa').props.onClick();
    expect(answers()).toEqual([]); expect(input().props.value).toBe('');
    select(''); expect(answers()).toHaveLength(1); expect(input().props.value).toBe('Pergunta do catálogo');
    expect(post).toHaveBeenCalledTimes(2); // No remote history/reset call.
  });
  it('nova conversa sem pergunta pendente limpa o histórico sem confirmação nem API', async () => {
    draft('SHRM'); await submit(); button('Nova conversa').props.onClick();
    expect(answers()).toEqual([]); expect(window.confirm).not.toHaveBeenCalled(); expect(post).toHaveBeenCalledTimes(1);
  });
  it('fechar verifica também perguntas ocultas de outros escopos', () => {
    draft('Dúvida não enviada'); select(context.data.plans[0].id);
    button(`Fechar assistente ${ASSISTANT_NAME}`).props.onClick(); expect(onClose).not.toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('todos os escopos'));
    select(''); expect(input().props.value).toBe('Dúvida não enviada');
    vi.mocked(window.confirm).mockReturnValue(true); button(`Fechar assistente ${ASSISTANT_NAME}`).props.onClick(); expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('requisições, erro e teclado', () => {
  it('impede envio duplicado e mudança/reset/sugestão durante consulta, inclusive antes de renderizar', async () => {
    const pending = deferred<AssistantReply>(); vi.mocked(post).mockReturnValueOnce(pending.promise);
    initialPlanId = context.data.plans[0].id;
    const nodes = draft('  Resumo salvo  '), waiting = submit(nodes);
    await submit(nodes);
    nodes.find(node => node.type === 'select')!.props.onChange({ target: { value: context.data.plans[1].id } });
    button('Nova conversa', nodes).props.onClick(); button('Quais são os riscos do plano?', nodes).props.onClick();
    expect(post).toHaveBeenCalledOnce(); expect(input().props.value).toBe('  Resumo salvo  ');
    expect(render().find(node => node.type === 'select')!.props.value).toBe(initialPlanId);
    expect(input().props.disabled).toBe(true); expect(button('Nova conversa').props.disabled).toBe(true);
    pending.resolve(reply('Resposta do plano A')); await waiting;
    expect(answers()).toEqual(['Resposta do plano A']); expect(input().props.value).toBe('');
    expect(render().find(node => node.props['aria-label'] === 'Próximas perguntas')!.props.className).toContain('assistant-followups');
    expect(scroll.scrollTop).toBe(124); // Start of answer, not scrollHeight below followups.
  });
  it('preserva pergunta após erro e permite reenviar sem duplicar entrada nem enviar histórico', async () => {
    const nodes = draft('  Qual é o marco?  ');
    vi.mocked(post).mockRejectedValueOnce(new Error('Falha temporária'));
    await submit(nodes); expect(error()).toBe('Falha temporária');
    expect(input().props.value).toBe('  Qual é o marco?  '); expect(answers()).toEqual([]);
    expect(button('Tentar enviar pergunta novamente').props.disabled).toBe(false);
    await submit(); expect(error()).toBeUndefined(); expect(answers()).toHaveLength(1);
    expect(post).toHaveBeenNthCalledWith(2, '/assistant', { query: 'Qual é o marco?', planId: undefined });
    expect(render().find(node => node.props['aria-label'] === 'Próximas perguntas')).toBeDefined();
    expect(context.refresh).not.toHaveBeenCalled();
  });
  it('resposta após desmontagem não escreve estado nem atualiza contexto', async () => {
    const pending = deferred<AssistantReply>(); vi.mocked(post).mockReturnValueOnce(pending.promise);
    draft('Resumo'); const waiting = submit(); unmount(); const writes = harness.writes;
    pending.resolve(reply()); await waiting;
    expect(harness.writes).toBe(writes); expect(context.refresh).not.toHaveBeenCalled();
  });
  it.each(['Failed to fetch', 'NetworkError when attempting to fetch resource', 'Load failed'])('explica falha de conexão em português e preserva a pergunta: %s', async cause => {
    draft('Resuma o plano salvo.');
    vi.mocked(post).mockRejectedValueOnce(new TypeError(cause));
    await submit();
    expect(error()).toBe('Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.');
    expect(input().props.value).toBe('Resuma o plano salvo.');
    expect(answers()).toEqual([]);
    expect(button('Tentar enviar pergunta novamente').props.disabled).toBe(false);
  });
  it('falha de atualização após proposta não oferece reenviar uma proposta já recebida', async () => {
    const plan = context.data.plans[0];
    const proposal = { id: 'proposal-one', planId: plan.id, baseVersion: plan.version, title: 'Proposta', explanation: 'Revisar', diff: ['SOP'], status: 'pending' } as any;
    vi.mocked(post).mockResolvedValueOnce(reply('Confira a proposta', { proposal }));
    vi.mocked(context.refresh).mockRejectedValueOnce(new Error('Falha no bootstrap'));
    draft('Mover SOP'); await submit();
    expect(render().find(node => node.type === ProposalView)!.props.proposal).toBe(proposal);
    expect(error()).toBeUndefined(); expect(input().props.value).toBe('');
    expect(context.notify).toHaveBeenCalledWith(expect.stringContaining('Proposta recebida'), 'error');
    expect(post).toHaveBeenCalledOnce();
  });
  it('Enter envia, Shift+Enter e composição IME não enviam', async () => {
    draft('SHRM');
    const shift = keyEvent('Enter', { shiftKey: true }); input().props.onKeyDown(shift);
    const composing = keyEvent('Enter', { nativeEvent: { isComposing: true } }); input().props.onKeyDown(composing);
    const legacyIme = keyEvent('Enter', { nativeEvent: { keyCode: 229, isComposing: false } }); input().props.onKeyDown(legacyIme);
    input().props.onCompositionStart(); input().props.onKeyDown(keyEvent('Enter')); await submit();
    expect(post).not.toHaveBeenCalled(); expect(shift.preventDefault).not.toHaveBeenCalled();
    input().props.onCompositionEnd(); const enter = keyEvent('Enter'); input().props.onKeyDown(enter);
    await vi.waitFor(() => expect(input().props.value).toBe(''));
    expect(post).toHaveBeenCalledOnce(); expect(enter.preventDefault).toHaveBeenCalled();
  });
  it('identifica cada resposta pelo modo efetivamente retornado', async () => {
    context.data.capabilities.ai.enabled = true;
    draft('SHRM'); await submit();
    expect(text(render()[0])).toContain('Consulta local · sem execução de modelo');
    vi.mocked(post).mockResolvedValueOnce(reply('Análise', { mode: 'model-serving' }));
    draft('Analise'); await submit(); expect(text(render()[0])).toContain('Resposta da IA corporativa');
  });
});

describe('fontes navegáveis com guards', () => {
  async function withSources() {
    const plan = context.data.plans[0], knowledge = context.data.knowledge[0];
    // Same title/source/version is insufficient: section must also match.
    context.data.knowledge.unshift({ ...knowledge, id: 'wrong-section', section: 'Outra seção' });
    vi.mocked(post).mockResolvedValueOnce(reply('Fontes', { sources: [
      { title: 'Plano consultado', source: 'Plano salvo', section: 'Resumo', version: '7', planId: plan.id },
      { title: knowledge.title, source: knowledge.source, section: knowledge.section, version: knowledge.version },
      { title: '<script>Fonte externa</script>', source: 'https://unsafe.invalid', section: 'Sem referência', version: '1', planId: 'javascript:alert(1)' },
    ] }));
    draft('Resumo'); await submit(); return { plan, knowledge };
  }
  it.each(['plan', 'knowledge'] as const)('fonte %s respeita cancelamento do texto pendente e resultado de navigate', async kind => {
    const { plan, knowledge } = await withSources();
    const label = kind === 'plan' ? `Abrir plano salvo: ${plan.name}` : `Abrir referência: ${knowledge.title}`;
    draft('Pergunta pendente'); button(label).props.onClick();
    expect(context.navigate).not.toHaveBeenCalled(); expect(onClose).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValue(true); vi.mocked(context.navigate).mockReturnValue(false);
    button(label).props.onClick();
    expect(context.navigate).toHaveBeenCalledWith({ page: kind, id: kind === 'plan' ? plan.id : knowledge.id });
    expect(onClose).not.toHaveBeenCalled(); expect(input().props.value).toBe('Pergunta pendente');
    expect(answers()).toEqual(['Fontes']);
    vi.mocked(context.navigate).mockReturnValue(true); button(label).props.onClick(); expect(onClose).toHaveBeenCalledOnce();
  });
  it('exibe metadados, não cria URLs de conteúdo não confiável e não abre fonte indisponível', async () => {
    await withSources(); const nodes = render();
    expect(nodes.filter(node => node.props.className === 'operations-source-button')).toHaveLength(2);
    expect(nodes.filter(node => node.type === 'a')).toHaveLength(0);
    expect(nodes.some(node => node.props.dangerouslySetInnerHTML)).toBe(false);
    expect(text(nodes[0])).toContain('Abrir plano salvo · fonte: 7');
    expect(text(nodes[0])).toContain('<script>Fonte externa</script>');
    expect(text(nodes[0])).toContain('Fonte indisponível para navegação');
    expect(context.navigate).not.toHaveBeenCalled();
  });
  it('perda de acesso torna a fonte do plano não navegável', async () => {
    const { plan } = await withSources(); context.data.plans = context.data.plans.filter(item => item.id !== plan.id);
    expect(render().some(node => node.props['aria-label'] === `Abrir plano salvo: ${plan.name}`)).toBe(false);
  });
});

describe('foco, Escape e rolagem', () => {
  it('prende Tab nas extremidades, recupera foco externo e restaura overflow/foco anteriores', () => {
    render(); expect(fakeDocument.body.style.overflow).toBe('hidden'); expect(textarea.focus).toHaveBeenCalled();
    fakeDocument.activeElement = last; const forward = keyEvent('Tab'); listener!(forward);
    expect(forward.preventDefault).toHaveBeenCalled(); expect(fakeDocument.activeElement).toBe(first);
    const backward = keyEvent('Tab', { shiftKey: true }); listener!(backward); expect(fakeDocument.activeElement).toBe(last);
    fakeDocument.activeElement = opener; listener!(keyEvent('Tab')); expect(fakeDocument.activeElement).toBe(first);
    unmount(); expect(fakeDocument.body.style.overflow).toBe('scroll'); expect(opener.focus).toHaveBeenCalled();
    expect(fakeDocument.removeEventListener).toHaveBeenCalledWith('keydown', listener);
  });
  it('Escape confirma texto não enviado, respeita composição e fecha quando confirmado', () => {
    draft('Não enviada'); const escape = keyEvent('Escape'); listener!(escape);
    expect(onClose).not.toHaveBeenCalled(); expect(input().props.value).toBe('Não enviada');
    expect(escape.preventDefault).toHaveBeenCalled(); expect(escape.stopPropagation).toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValue(true);
    listener!(keyEvent('Escape', { isComposing: true })); expect(onClose).not.toHaveBeenCalled();
    listener!(keyEvent('Escape')); expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('resposta textual acessível e escapada', () => {
  it('renderiza títulos, listas e quebras de linha sem interpretar HTML ou links markdown', () => {
    const answer = '# Resumo\r\nPrimeira linha\r\nSegunda linha\r\n\r\n## Riscos\n- <img src=x onerror=alert(1)>\n* **texto literal**\n• [abrir](javascript:alert(1))\n\n3. Primeiro passo\n4. Segundo passo\n\n<script>alert(1)</script>';
    const html = renderToStaticMarkup(createElement(AssistantContent, { answer }));
    expect(html).toContain('<h3>Resumo</h3>'); expect(html).toContain('<h4>Riscos</h4>');
    expect(html).toContain('Primeira linha\nSegunda linha'); expect(html).toContain('<ul><li>');
    expect(html).toContain('<ol start="3"><li>Primeiro passo</li>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('**texto literal**'); expect(html).toContain('[abrir](javascript:alert(1))');
    expect(html).not.toMatch(/<(script|img|a|strong)\b/);
  });
  it('usa o formatador na resposta real e limita os níveis de título', async () => {
    vi.mocked(post).mockResolvedValueOnce(reply('###### Detalhe\n- Evidência\nTexto final'));
    draft('Resumo'); await submit();
    const content = render().find(node => node.type === AssistantContent)!;
    expect(renderToStaticMarkup(content)).toContain('<h6>Detalhe</h6><ul><li>Evidência</li></ul><p>Texto final</p>');
    expect(renderToStaticMarkup(createElement(AssistantContent, { answer: '' }))).toBe('<div class="assistant-answer"></div>');
  });
});
