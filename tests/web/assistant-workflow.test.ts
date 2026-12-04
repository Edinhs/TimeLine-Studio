import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { AssistantDraftReply } from '../../shared/assistant-workflow-types';
import type { AppContextValue } from '../../web/context';
import { api, post } from '../../web/api';
import { AssistantDraftPreview, AssistantWorkflow, draftIsCurrent, newAssistantBrief } from '../../web/assistant-workflow';
import { ErrorBox } from '../../web/ui';
import { setLocale } from '../../web/i18n';

// Exercise actual UI handlers with persistent hook slots, matching the existing
// assistant-panel suite. Real React rendering separately checks safe preview text.
const h = vi.hoisted(() => ({ states: [] as any[], refs: [] as any[], si: 0, ri: 0, context: null as any, effects: [] as { run: () => void | (() => void); deps?: readonly unknown[] }[] }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useContext: () => h.context,
  useState: (initial: any) => { const id = h.si++; if (!(id in h.states)) h.states[id] = typeof initial === 'function' ? initial() : initial; return [h.states[id], (value: any) => { h.states[id] = typeof value === 'function' ? value(h.states[id]) : value; }]; },
  useRef: (initial: any) => h.refs[h.ri++] ||= { current: initial },
  useEffect: (run: any, deps: readonly unknown[]) => h.effects.push({ run, deps }),
}));
vi.mock('../../web/api', async original => ({ ...await original<typeof import('../../web/api')>(), api: vi.fn(), post: vi.fn() }));

type Element = ReactElement<any>;
let context: AppContextValue, props: Parameters<typeof AssistantWorkflow>[0], effects: { deps?: readonly unknown[]; cleanup?: () => void }[];
function nodes(node: ReactNode): Element[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!isValidElement(node)) return []; return [node as Element, ...nodes((node as Element).props.children)]; }
function text(node: ReactNode): string { if (typeof node === 'string' || typeof node === 'number') return String(node); if (Array.isArray(node)) return node.map(text).join(''); return isValidElement(node) ? text((node as Element).props.children) : ''; }
function render() {
  h.si = 0; h.ri = 0; h.effects = [];
  const tree = nodes(AssistantWorkflow(props));
  h.effects.forEach(({ run, deps }, index) => { const previous = effects[index]; if (!previous || !deps || deps.some((item, i) => !Object.is(item, previous.deps?.[i]))) { previous?.cleanup?.(); effects[index] = { deps, cleanup: run() || undefined }; } });
  return tree;
}
function button(label: string, tree = render()) { const found = tree.find(node => node.type === 'button' && text(node.props.children) === label); expect(found, label).toBeDefined(); return found!; }
function briefing() { return render().find(node => node.type === 'textarea')!; }
function setBrief(value: string) { briefing().props.onChange({ target: { value } }); }
function generate(tree = render()) { return tree.find(node => node.type === 'form' && node.props.className !== 'assistant-plan-search')!.props.onSubmit({ preventDefault: vi.fn() }) as Promise<void>; }
function currentError() { return render().filter(node => node.type === ErrorBox).at(-1)?.props.error; }
function reply(extra: Partial<AssistantDraftReply> = {}): AssistantDraftReply { const plan = context.data.plans[0]; return { input: { name: 'Rascunho revisado', type: plan.type, region: plan.region, classification: plan.classification, document: structuredClone(plan.document), sopDate: plan.sopDate }, mode: 'rules-only', summary: ['Síntese revisável'], warnings: ['Confira evidência'], questions: ['Qual responsável?'], ...extra }; }
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
const tick = async () => { await Promise.resolve(); await Promise.resolve(); render(); };

beforeEach(() => {
  vi.resetAllMocks(); setLocale('pt-BR'); const seed = demoSeed();
  context = { data: { ...seed, user: seed.users[0], capabilities: { demo: true, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false, leaseSeconds: 120, maxUploadBytes: 10000, warnings: [] }, incompleteCoverage: false }, refresh: vi.fn(async () => {}), navigate: vi.fn(() => true), notify: vi.fn(), createPlan: vi.fn(), importFile: vi.fn(), ask: vi.fn() };
  props = { tab: 'draft', onDirty: vi.fn(), onBusy: vi.fn(), onSelectPlan: vi.fn(), onUseReference: vi.fn(), onOpenPlan: vi.fn() };
  h.context = context; h.states = []; h.refs = []; effects = [];
  vi.mocked(api).mockImplementation(async path => path === '/assistant/capabilities' ? { canDraft: true, modelConfigured: false, supportedImports: ['JSON', 'CSV'], visualRequiresModel: true } : { plans: context.data.plans });
  vi.mocked(post).mockResolvedValue(reply());
});
afterEach(() => { effects.forEach(effect => effect.cleanup?.()); vi.unstubAllGlobals(); setLocale('pt-BR'); });

describe('assistente: briefing, prévia e confirmação', () => {
  it('parte sem datas nem modelo opt-in e só consulta capabilities/planos no carregamento', async () => {
    expect(newAssistantBrief()).toMatchObject({ chartStart: '', chartEnd: '', useModel: false });
    render(); await tick(); expect(post).not.toHaveBeenCalled(); expect(api).toHaveBeenCalledWith('/assistant/capabilities');
    expect(render().find(node => node.type === 'input' && node.props.checked === false && text(node.props.children))?.props.checked).not.toBe(true);
    expect(props.onDirty).toHaveBeenLastCalledWith(false);
    const model = render().find(node => node.type === 'input' && node.props.type === 'checkbox' && node.props.disabled === true);
    expect(model?.props.checked).toBe(false); expect(button('Gerar prévia para revisão').props.disabled).toBe(false);
  });
  it('gerar é somente preview, preserva briefing entre abas e invalida prévia após edição', async () => {
    render(); await tick(); setBrief('Componente: Módulo'); await generate();
    expect(post).toHaveBeenCalledWith('/assistant/drafts', expect.objectContaining({ brief: 'Componente: Módulo', useModel: false }));
    expect(render().some(node => node.type === AssistantDraftPreview)).toBe(true); expect(post).not.toHaveBeenCalledWith('/plans', expect.anything());
    props.tab = 'chat'; expect(render()[0].props.hidden).toBe(true); props.tab = 'draft'; expect(briefing().props.value).toBe('Componente: Módulo');
    setBrief('Componente: Módulo novo'); expect(render().some(node => node.type === AssistantDraftPreview)).toBe(false);
    expect(render().some(node => node.type === 'button' && text(node.props.children) === 'Conferi a prévia · criar rascunho')).toBe(false);
    expect(props.onDirty).toHaveBeenLastCalledWith(true);
  });
  it('não duplica geração antes do render; erro preserva briefing para corrigir e reenviar', async () => {
    render(); await tick(); setBrief('Marco: Revisão'); const pending = deferred<AssistantDraftReply>(); vi.mocked(post).mockReturnValueOnce(pending.promise);
    const tree = render(), running = generate(tree); await generate(tree); expect(post).toHaveBeenCalledOnce(); pending.resolve(reply()); await running;
    vi.mocked(post).mockRejectedValueOnce(new Error('Endpoint indisponível')); await generate(); expect(currentError()).toBe('Endpoint indisponível'); expect(briefing().props.value).toBe('Marco: Revisão');
    expect(render().some(node => node.type === AssistantDraftPreview)).toBe(false);
  });
  it('confirmar inclui a versão de referência e registra criação assistida sem duplicar POST', async () => {
    const source = context.data.plans[0]; props.initialPlanId = source.id; render(); await tick(); setBrief('Conferir a referência');
    vi.mocked(post).mockResolvedValueOnce(reply({ sourcePlanId: source.id, sourceVersion: 7 })); await generate();
    const pending = deferred<any>(); vi.mocked(post).mockReturnValueOnce(pending.promise);
    const confirm = button('Conferi a prévia · criar rascunho'), running = confirm.props.onClick(); await confirm.props.onClick();
    expect(post).toHaveBeenLastCalledWith('/plans', expect.objectContaining({ assistedDraft: true, assistantSourcePlanId: source.id, expectedSourceVersion: 7 }));
    expect(vi.mocked(post).mock.calls.filter(call => call[0] === '/plans')).toHaveLength(1);
    pending.resolve({ ...source, id: 'created', name: 'Rascunho revisado' }); await running;
    expect(props.onOpenPlan).toHaveBeenCalledWith('created'); expect(props.onDirty).toHaveBeenLastCalledWith(false);
    expect(button('Abrir rascunho salvo')).toBeDefined(); expect(render().some(node => node.type === 'button' && text(node.props.children) === 'Conferi a prévia · criar rascunho')).toBe(false);
  });
  it('criação salva com falha de refresh oferece abrir o mesmo plano, sem nova confirmação/duplicação', async () => {
    render(); await tick(); setBrief('Componente: Módulo'); await generate();
    const plan = { ...context.data.plans[0], id: 'created' }; vi.mocked(post).mockResolvedValueOnce(plan); vi.mocked(context.refresh).mockRejectedValueOnce(new Error('Lista offline'));
    await button('Conferi a prévia · criar rascunho').props.onClick(); expect(currentError()).toContain('O rascunho foi criado'); expect(props.onOpenPlan).not.toHaveBeenCalled();
    await button('Abrir rascunho salvo').props.onClick(); expect(props.onOpenPlan).toHaveBeenCalledWith('created');
    expect(vi.mocked(post).mock.calls.filter(call => call[0] === '/plans')).toHaveLength(1);
  });
  it('fonte revogada/obsoleta ao confirmar retém preview e briefing para regenerar', async () => {
    render(); await tick(); setBrief('Minha referência'); await generate(); vi.mocked(post).mockRejectedValueOnce(new Error('Plano de referência mudou'));
    await button('Conferi a prévia · criar rascunho').props.onClick(); expect(currentError()).toContain('referência mudou'); expect(briefing().props.value).toBe('Minha referência');
    expect(render().some(node => node.type === AssistantDraftPreview)).toBe(true); expect(props.onOpenPlan).not.toHaveBeenCalled(); expect(props.onDirty).toHaveBeenLastCalledWith(true);
  });
  it('não permite confirmar snapshot diferente do briefing', () => {
    const brief = newAssistantBrief(), preview = reply(); expect(draftIsCurrent(preview, JSON.stringify(brief), brief)).toBe(true);
    expect(draftIsCurrent(preview, JSON.stringify(brief), { ...brief, classification: 'C4' })).toBe(false); expect(draftIsCurrent(null, JSON.stringify(brief), brief)).toBe(false);
  });
  it('prévia mostra fonte, datas, perguntas e modo real com texto HTML escapado', () => {
    const preview = reply({ sourcePlanId: 'source', sourceVersion: 9, warnings: ['<img src=x onerror=alert(1)>'], questions: ['Qual <script>responsável?</script>'] });
    const html = renderToStaticMarkup(createElement(AssistantDraftPreview, { reply: preview }));
    expect(html).toContain('Rascunho estruturado por regras locais'); expect(html).toContain('versão 9'); expect(html).toContain('Conferir atividades e datas'); expect(html).toContain('Perguntas para concluir');
    expect(html).not.toContain('<script>'); expect(html).not.toContain('<img src=x'); expect(html).toContain('&lt;script&gt;');
    preview.mode = 'model-serving'; expect(renderToStaticMarkup(createElement(AssistantDraftPreview, { reply: preview }))).toContain('Rascunho gerado pela IA corporativa');
  });
});
