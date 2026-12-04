import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AssistantDraftReply, AssistantDraftRequest, AssistantPlanMatch, AssistantWorkflowCapabilities } from '../shared/assistant-workflow-types';
import type { Anchor, Plan } from '../shared/types';
import { canContainClassification } from '../shared/classification';
import { resolveAnchor } from '../shared/time';
import { api, fmtDate, message, post } from './api';
import { useApp } from './context';
import { ClassificationBadge, ConfidentialitySelect } from './confidentiality';
import { t } from './i18n';
import { ErrorBox, Field, Icon } from './ui';
import './assistant-workflow.css';

export type AssistantWorkflowTab = 'chat' | 'find' | 'draft';
export const newAssistantBrief = (): AssistantDraftRequest => ({ brief: '', name: '', type: 'custom', region: 'SA', classification: 'C2', programIds: [], chartStart: '', chartEnd: '', useModel: false });
export function draftIsCurrent(reply: AssistantDraftReply | null, generatedFrom: string, request: AssistantDraftRequest): boolean { return !!reply && generatedFrom === JSON.stringify(request); }
export function previewAnchor(anchor: Anchor, reply: AssistantDraftReply): string {
  if (!reply.input.document) return t('Não definida');
  try { return fmtDate(resolveAnchor(anchor, reply.input.document, reply.input.sopDate || '')); } catch { return t('Data a conferir'); }
}

export function AssistantDraftPreview({ reply }: { reply: AssistantDraftReply }) {
  const doc = reply.input.document;
  return <section className="assistant-draft-preview" aria-label={t('Prévia do plano')}>
    <div className="section-heading"><h3>{reply.input.name}</h3><ClassificationBadge value={reply.input.classification}/></div>
    <p className="reply-mode">{reply.mode === 'model-serving' ? t('Rascunho gerado pela IA corporativa') : t('Rascunho estruturado por regras locais')}</p>
    {reply.sourcePlanId && <p className="muted">{t('Plano de referência · versão {0}', [reply.sourceVersion ?? '—'])}</p>}
    <p>{t('Janela: {0} → {1}', [fmtDate(doc?.meta.chartStart || reply.input.timeline?.chartStart), fmtDate(doc?.meta.chartEnd || reply.input.timeline?.chartEnd)])}</p>
    <div className="assistant-preview-counts"><span><b>{doc?.components.length || 0}</b> {t('Raias')}</span><span><b>{doc?.activities.length || 0}</b> {t('Atividades')}</span><span><b>{doc?.events.length || 0}</b> {t('Marcos / eventos')}</span></div>
    {reply.summary.length > 0 && <ul>{reply.summary.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    {!!reply.warnings.length && <div className="warning-box"><strong>{t('Confira antes de criar')}</strong><ul>{reply.warnings.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
    {!!reply.questions.length && <div className="assistant-review-questions"><h4>{t('Perguntas para concluir o planejamento')}</h4><ul>{reply.questions.map((line, i) => <li key={i}>{line}</li>)}</ul><p>{t('Responda no briefing e gere uma nova prévia, ou registre estas pendências no rascunho após criar.')}</p></div>}
    {!!doc?.activities.length && <details><summary>{t('Conferir atividades e datas')}</summary><div className="table-scroll"><table><thead><tr><th>{t('Atividade')}</th><th>{t('Raia')}</th><th>{t('Início')}</th><th>{t('Fim')}</th></tr></thead><tbody>{doc.activities.map(a => <tr key={a.id}><td>{a.name}</td><td>{doc.components.find(c => c.id === a.componentId)?.name || t('Não definida')}</td><td>{previewAnchor(a.start, reply)}</td><td>{previewAnchor(a.end, reply)}</td></tr>)}</tbody></table></div></details>}
    {!!doc?.events.length && <details><summary>{t('Conferir marcos e eventos')}</summary><ul>{doc.events.map(e => <li key={e.id}><strong>{e.label}</strong> · {previewAnchor(e.when, reply)}</li>)}</ul></details>}
    <p className="muted">{t('A prévia ainda não está salva. Criar um rascunho não aprova marcos nem modifica o plano de referência.')}</p>
  </section>;
}

export function AssistantWorkflow({ tab, initialPlanId, onDirty, onBusy, onSelectPlan, onUseReference, onOpenPlan }: { tab: AssistantWorkflowTab; initialPlanId?: string; onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void; onSelectPlan: (id: string) => void; onUseReference: () => void; onOpenPlan: (id: string) => void }) {
  const { data, refresh, notify } = useApp();
  const [capabilities, setCapabilities] = useState<AssistantWorkflowCapabilities | null>(null), [capabilityError, setCapabilityError] = useState('');
  const [search, setSearch] = useState(''), [plans, setPlans] = useState<AssistantPlanMatch[]>([]), [searching, setSearching] = useState(false), [searchError, setSearchError] = useState('');
  const [brief, setBrief] = useState<AssistantDraftRequest>(() => {
    const source = data.plans.find(plan => plan.id === initialPlanId);
    return { ...newAssistantBrief(), ...(source ? { sourcePlanId: source.id, classification: source.classification, type: source.type, region: source.region } : {}) };
  });
  const [reply, setReply] = useState<AssistantDraftReply | null>(null), [generatedFrom, setGeneratedFrom] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [createdPlan, setCreatedPlan] = useState<Plan | null>(null);
  const mounted = useRef(true), submitting = useRef(false), searchId = useRef(0), initialBrief = useRef(JSON.stringify(brief));
  const dirty = !createdPlan && (JSON.stringify(brief) !== initialBrief.current || !!reply);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  useEffect(() => {
    mounted.current = true;
    api<AssistantWorkflowCapabilities>('/assistant/capabilities').then(result => { if (mounted.current) setCapabilities(result); }).catch(e => { if (mounted.current) setCapabilityError(message(e)); });
    void findPlans('');
    return () => { mounted.current = false; searchId.current++; };
  }, []);
  async function findPlans(query: string) {
    const id = ++searchId.current; setSearching(true); setSearchError('');
    try { const result = await api<{ plans: AssistantPlanMatch[] }>(`/assistant/plans?q=${encodeURIComponent(query)}`); if (mounted.current && id === searchId.current) setPlans(result.plans); }
    catch (e) { if (mounted.current && id === searchId.current) setSearchError(message(e)); }
    finally { if (mounted.current && id === searchId.current) setSearching(false); }
  }
  const set = <K extends keyof AssistantDraftRequest>(key: K, value: AssistantDraftRequest[K]) => {
    if (submitting.current || createdPlan) return;
    setBrief(old => ({ ...old, [key]: value })); setReply(null); setGeneratedFrom(''); setError('');
  };
  const setSource = (id: string) => {
    if (submitting.current || createdPlan) return;
    const source = data.plans.find(plan => plan.id === id);
    setBrief(old => ({ ...old, sourcePlanId: id || undefined, classification: source && !canContainClassification(old.classification, source.classification) ? source.classification : old.classification }));
    setReply(null); setGeneratedFrom(''); setError('');
  };
  const generate = async (event: FormEvent) => {
    event.preventDefault(); if (submitting.current || createdPlan) return;
    submitting.current = true; setBusy(true); setError(''); setReply(null); setGeneratedFrom('');
    const snapshot = JSON.stringify(brief);
    try { const result = await post<AssistantDraftReply>('/assistant/drafts', brief); if (mounted.current) { setReply(result); setGeneratedFrom(snapshot); } }
    catch (e) { if (mounted.current) setError(message(e)); }
    finally { submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const openCreated = async (plan: Plan) => {
    try { await refresh(); onOpenPlan(plan.id); }
    catch (e) { if (mounted.current) setError(t('O rascunho foi criado, mas a lista não pôde ser atualizada. Abra o plano salvo ou tente atualizar novamente. {0}', [message(e)])); }
  };
  const create = async () => {
    if (submitting.current || createdPlan || !draftIsCurrent(reply, generatedFrom, brief) || !reply) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      const plan = await post<Plan>('/plans', { ...reply.input, assistedDraft: true, ...(reply.sourcePlanId ? { assistantSourcePlanId: reply.sourcePlanId, expectedSourceVersion: reply.sourceVersion } : {}) });
      if (mounted.current) { setCreatedPlan(plan); onDirty(false); notify(t('Rascunho criado. Confira datas, responsáveis e evidências antes de usar.')); await openCreated(plan); }
    } catch (e) { if (mounted.current) setError(message(e)); }
    finally { submitting.current = false; if (mounted.current) setBusy(false); }
  };
  const source = data.plans.find(plan => plan.id === brief.sourcePlanId);
  return <div className="assistant-workflow" hidden={tab === 'chat'}>
    {tab === 'find' && <section aria-label={t('Encontrar plano')}>
      <h3>{t('Encontre um plano pelo contexto')}</h3><p>{t('Busque por nome, tipo, região ou conteúdo. Somente planos autorizados aparecem nos resultados.')}</p>
      <form className="assistant-plan-search" onSubmit={e => { e.preventDefault(); void findPlans(search); }}><input aria-label={t('Buscar plano para o assistente')} value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Nome do veículo, módulo ou atividade…')}/><button className="primary-button" disabled={searching}>{searching ? t('Buscando…') : t('Buscar')}</button></form>
      <ErrorBox error={searchError}/><p role="status">{searching ? t('Consultando planos autorizados…') : t('{0} planos encontrados', [plans.length])}</p>
      <div className="assistant-plan-results">{plans.map(plan => <article key={plan.id}><strong>{plan.name}</strong><small>{plan.type} · {plan.region} · {t('Versão {0}', [plan.version])}</small><ClassificationBadge value={plan.classification}/><div className="button-row"><button type="button" className="small-button" disabled={busy} onClick={() => onSelectPlan(plan.id)}>{t('Consultar este plano')}</button><button type="button" className="small-button" disabled={busy || !!createdPlan} onClick={() => { setSource(plan.id); onUseReference(); }}>{t('Usar como referência')}</button><button type="button" className="text-link" disabled={busy} onClick={() => onOpenPlan(plan.id)}>{t('Abrir plano')}</button></div></article>)}</div>
      {!searching && !searchError && !plans.length && <p>{t('Nenhum plano encontrado. Revise a busca ou importe um arquivo para reconstrução.')}</p>}
    </section>}
    <section hidden={tab !== 'draft'} aria-label={t('Criar plano com o assistente')}>
      <h3>{t('Do briefing ao rascunho revisável')}</h3><p>{t('Descreva objetivo, componentes, atividades, datas conhecidas e restrições. Gere uma prévia e confirme somente após conferir.')}</p>
      <ErrorBox error={capabilityError}/><form onSubmit={generate}>
        <fieldset disabled={busy || !!createdPlan}><div className="form-grid">
          <Field label={t('Briefing do plano')} full><textarea required maxLength={12000} rows={6} value={brief.brief} onChange={e => set('brief', e.target.value)} placeholder={t('Ex.: validar o módulo. Liste atividades e datas confirmadas, uma por linha. Inclua pendências sem inventar prazos.')}/></Field>
          <div className="field-full assistant-brief-format"><details><summary>{t('Como estruturar o briefing no modo local')}</summary><p>{t('Use estes prefixos em português, uma instrução por linha. Substitua AAAA-MM-DD por datas confirmadas. Para deixar datas pendentes, informe somente nome e componente.')}</p><pre>{'Componente: Módulo\nAtividade: Validação | Módulo | AAAA-MM-DD | AAAA-MM-DD\nAtividade: Ensaio pendente | Módulo\nMarco: Revisão | AAAA-MM-DD\nSOP: AAAA-MM-DD'}</pre><p>{t('Texto livre é preservado no briefing; sua interpretação depende do modelo corporativo configurado.')}</p></details></div>
          <Field label={t('Nome do plano')} full><input required maxLength={180} value={brief.name} onChange={e => set('name', e.target.value)}/></Field>
          <Field label={t('Tipo')}><select value={brief.type} onChange={e => set('type', e.target.value)}>{[['custom','Personalizado'],['vehicle','Veículo'],['module','Módulo'],['platform','Plataforma'],['powertrain','Propulsão'],['software','Software'],['supplier','Fornecedor']].map(([value,label]) => <option value={value} key={value}>{t(label)}</option>)}</select></Field>
          <Field label={t('Região')}><select value={brief.region} onChange={e => set('region', e.target.value)}>{['SA','NA','EMEA','APAC','GLOBAL'].map(value => <option key={value}>{value}</option>)}</select></Field>
          <Field label={t('Início da janela')}><input required type="date" value={brief.chartStart} onChange={e => set('chartStart', e.target.value)}/></Field>
          <Field label={t('Fim da janela')}><input required type="date" min={brief.chartStart || undefined} value={brief.chartEnd} onChange={e => set('chartEnd', e.target.value)}/></Field>
          <Field label={t('Classificação')} full><ConfidentialitySelect value={brief.classification} onChange={value => set('classification', value)} c3Eligible={data.user.c3}/></Field>
          <Field label={t('Plano de referência (opcional)')} full><select value={brief.sourcePlanId || ''} onChange={e => setSource(e.target.value)}><option value="">{t('Criar a partir do briefing')}</option>{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></Field>
        </div>{source && <p className="muted">{t('A referência é copiada para a prévia. O plano original e suas permissões permanecem preservados.')} <ClassificationBadge value={source.classification}/></p>}
        {!!data.programs.length && <div className="choice-group"><strong>{t('Vincular aos programas')}</strong>{data.programs.map(program => <label key={program.id}><input type="checkbox" checked={brief.programIds.includes(program.id)} disabled={!brief.programIds.includes(program.id) && !canContainClassification(program.classification, brief.classification)} onChange={e => set('programIds', e.target.checked ? [...brief.programIds, program.id] : brief.programIds.filter(id => id !== program.id))}/>{program.name}</label>)}</div>}
        <label className="checkbox-field assistant-model-optin"><input type="checkbox" checked={!!brief.useModel} disabled={!capabilities?.modelConfigured} onChange={e => set('useModel', e.target.checked)}/>{t('Usar o modelo corporativo configurado')}</label>
        <small>{capabilities?.modelConfigured ? t('Quando marcado, o briefing e a referência autorizada são enviados ao endpoint corporativo. Nenhum plano é salvo nesta etapa.') : t('Sem modelo configurado: estrutura por regras locais e dados explícitos. Não há interpretação livre de qualquer plano.')}</small>
        <button className="primary-button assistant-generate" disabled={!capabilities?.canDraft}>{busy ? t('Preparando prévia…') : t('Gerar prévia para revisão')}<Icon name="spark" size={17}/></button>
        </fieldset>
      </form><ErrorBox error={error}/>{reply && <AssistantDraftPreview reply={reply}/>}
      {reply && !createdPlan && <button type="button" className="primary-button assistant-confirm" disabled={busy || !draftIsCurrent(reply, generatedFrom, brief)} onClick={create}>{busy ? t('Criando rascunho…') : t('Conferi a prévia · criar rascunho')}</button>}
      {createdPlan && <div className="subtle-banner"><strong>{t('Rascunho salvo: {0}', [createdPlan.name])}</strong><button type="button" className="small-button" disabled={busy} onClick={() => void openCreated(createdPlan)}>{t('Abrir rascunho salvo')}</button></div>}
    </section>
  </div>;
}
