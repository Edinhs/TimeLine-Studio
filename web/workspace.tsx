import { getLocale, isLocale, t, type Locale } from './i18n';
import { LanguageSelector } from './language-selector';
import { translateBuilderError } from './builder-error-copy';
import { PublicationPanel } from './management';
import { classificationLabel } from './confidentiality';
import { AccessView } from './plan-access';
import { useEffect, useState, type FormEvent } from 'react';
import type { Anchor, Plan, PlanDetail, PlanDocument, TimelineEvent } from '../shared/types';
import { api, post, put, patch, remove, copy, fmtDate, fmtTime, makeId, message, today } from './api';
import { useApp } from './context';
import { Icon, Modal, Empty, ErrorBox, Status, Field } from './ui';
import { Timeline, resolveAnchor, activityStyles } from './timeline';
import { exportPlan, exportPresentation } from '../lib/export';
import { typeLabel, normalizeSearch, eventLabel } from './presentation';
import { PdpStudioEditor } from './studio/PdpStudioEditor';
import type { StudioAutosaveState } from './studio/studio-types';
import { builderError, eventDependents, orderedBuilderComponents, removeBuilderComponent } from './pdp-builder-state';
import { AnchorInput } from './anchor-input';
import { PresentationView } from './plan-presentation';
import { removeReportActivityReferences } from '../shared/opr';
import type { PresentationSources } from '../shared/opr-types';
import { addDays } from '../shared/time';
import { editPlanMilestone } from '../shared/milestone-presets';
import {
  addStudioDependency,
  addSubordinateActivity,
  duplicateActivity,
  duplicateEvent,
  removeStudioDependency,
  setActivityDurationDays,
} from '../shared/studio-editor';
import { ActivityEditorModal, ComponentEditorModal, MilestoneEditorModal } from './studio/StudioPopups';

const tabs = [['studio','Editor visual'],['milestones','Marcos e eventos'],['timeline','Atividades'],['presentation','Apresentação'],['versions','Versões e cenários'],['access','Compartilhamento']] as const;
type WorkspacePopup = { kind: 'event' | 'activity' | 'component'; id: string; isNew?: boolean } | null;
type PlanContent = Pick<Plan, 'name' | 'sopDate' | 'document'>;
function changedPlanContent(left: PlanContent, right: PlanContent) {
  return left.name !== right.name || left.sopDate !== right.sopDate ||
    (left.document !== right.document && JSON.stringify(left.document) !== JSON.stringify(right.document));
}
export function PlanWorkspace({ id, tab: requestedTab }: { id: string; tab: string }) {
  const { data, refresh, navigate, notify, createPlan, importFile } = useApp();
  const tab = requestedTab === "opr" ? "presentation" : tabs.some(([key]) => key === requestedTab) ? requestedTab : "studio";
  const presentationArea = tab === 'presentation';
  const [eventQuery, setEventQuery] = useState(""), [activityQuery, setActivityQuery] = useState(""), [activityStatus, setActivityStatus] = useState("all");
  const [detail, setDetail] = useState<PlanDetail | null>(null), [draft, setDraft] = useState<Plan | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [popupEditor, setPopupEditor] = useState<WorkspacePopup>(null), [saveOpen, setSaveOpen] = useState(false), [saveMessage, setSaveMessage] = useState('Atualização do plano'), [exporting, setExporting] = useState(false);
  const [autosaveState, setAutosaveState] = useState<StudioAutosaveState>('idle'), [autosaveTime, setAutosaveTime] = useState('');
  const [failedDraft, setFailedDraft] = useState<Plan | null>(null);
  const languageKey = `timeline-studio-plan-language:${JSON.stringify([data.user.id, id])}`;
  const [languageChoice, setLanguageChoice] = useState<{ key: string; locale: Locale }>();
  let planLocale = getLocale();
  if (languageChoice?.key === languageKey) planLocale = languageChoice.locale;
  else {
    try {
      const stored = localStorage.getItem(languageKey);
      if (isLocale(stored)) planLocale = stored;
    } catch { /* Browser storage may be unavailable. */ }
  }
  const setPlanLocale = (locale: Locale) => {
    setLanguageChoice({ key: languageKey, locale });
    try { localStorage.setItem(languageKey, locale); } catch { /* The open plan still uses the selected language. */ }
  };
  const load = async (preserveDraft = false) => { const result = await api<PlanDetail>(`/plans/${id}`); setDetail(result); if (!preserveDraft) { setDraft(copy(result.plan)); setPopupEditor(null); } else setDraft(current => current ? { ...current, publication: result.plan.publication, ownerId: result.plan.ownerId } : copy(result.plan)); setError(''); };
  useEffect(() => { load().catch(e => setError(message(e))); }, [id]);
  useEffect(() => { const listener = (event: Event) => { if ((event as CustomEvent).detail === id) load().catch(e => setError(message(e))); }; window.addEventListener('argus:plan-changed', listener); return () => window.removeEventListener('argus:plan-changed', listener); }, [id]);
  const dirty = !!detail && !!draft && changedPlanContent(draft, detail.plan);
  const checkpoint = detail?.versions.find(version => version.version === detail.plan.version);
  const canCreateVersion = dirty || !!(draft && checkpoint && changedPlanContent(draft, checkpoint));
  const [, refreshLeaseStatus] = useState(0);
  useEffect(()=>{setPopupEditor(null);},[tab]);
  const editing = !!detail?.lock && detail.lock.userId === data.user.id && Date.parse(detail.lock.expiresAt) > Date.now() && detail.access.canEdit;
  useEffect(() => { document.body.dataset.argusUnsaved = dirty ? 'true' : ''; const before = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', before); return () => { document.body.dataset.argusUnsaved = ''; window.removeEventListener('beforeunload', before); }; }, [dirty]);
  useEffect(() => {
    if (!editing) return;
    const interval = setInterval(() => { post(`/plans/${id}/lock`).then(lock => setDetail(old => old ? { ...old, lock: lock.lock || lock } : old)).catch(e => { setError(t("A reserva de edição precisa ser renovada: {0}", [message(e)])); setDetail(old => old ? { ...old, lock: null } : old); }); }, Math.max(10000, Math.min(30000, data.capabilities.leaseSeconds * 1000 / 4)));
    return () => clearInterval(interval);
  }, [editing, id, data.capabilities.leaseSeconds]);
  useEffect(() => { const interval = setInterval(() => refreshLeaseStatus(value => value + 1), 5000); return () => clearInterval(interval); }, []);
  useEffect(() => {
    if (!editing || !dirty || !draft || !detail || busy || saveOpen || autosaveState === 'saving' || failedDraft === draft) return;
    const timer = setTimeout(() => {
      const invalid = translateBuilderError(builderError(draft));
      if (invalid) return;
      setAutosaveState('saving');
      patch<{ plan: Plan; savedAt: string }>(`/plans/${id}/autosave`, {
        expectedVersion: detail.plan.version,
        expectedUpdatedAt: detail.plan.updatedAt,
        document: draft.document,
        name: draft.name,
        sopDate: draft.sopDate,
      }).then(res => {
        setDetail(old => old?.plan.id === res.plan.id ? { ...old, plan: res.plan } : old);
        setDraft(current => current === draft ? copy(res.plan) : current);
        setFailedDraft(null);
        setAutosaveState('saved');
        setAutosaveTime(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
      }).catch(e => {
        setFailedDraft(draft);
        setError(message(e));
        setAutosaveState('error');
      });
    }, 2400);
    return () => clearTimeout(timer);
  }, [editing, dirty, draft, detail?.plan.version, detail?.plan.updatedAt, busy, saveOpen, autosaveState, failedDraft, id]);
  const startEdit = async () => { setBusy(true); try { const result = await post(`/plans/${id}/lock`); setDetail(old => old ? { ...old, lock: result.lock || result } : old); setError(''); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const stopEdit = async () => { if (dirty && !window.confirm(t("Descartar as alterações ainda não salvas neste plano?"))) return; try { await remove(`/plans/${id}/lock`); await load(); } catch (e) { setError(message(e)); } };
  const save = async (e: FormEvent) => { e.preventDefault(); if (!draft || !detail || autosaveState === 'saving') return; setBusy(true); try { await put(`/plans/${id}`, { expectedVersion: detail.plan.version, expectedUpdatedAt: detail.plan.updatedAt, document: draft.document, name: draft.name, sopDate: draft.sopDate, message: saveMessage }); await load(); await refresh(); setSaveOpen(false); notify(t("Plano salvo. As visões dos programas já refletem esta versão.")); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const updateDoc = (fn: (doc: PlanDocument) => void) => { if (!editing) return; setDraft(old => { if (!old) return old; const next = copy(old); fn(next.document); return next; }); };
  const doExport = async (format: Parameters<typeof exportPlan>[1] | 'opr', componentId?: string) => { setExporting(true); try { if (format === 'opr' && dirty) throw new Error(t('Salve as alterações antes de exportar a apresentação.')); const verified = await api<{ plan: Plan } & PresentationSources>(`/plans/${id}/export-data`); if (format === 'opr') await exportPresentation(verified.plan, componentId, { ...verified, locale: planLocale }); else await exportPlan(verified.plan, format, planLocale); notify(t("Exportação gerada com a última versão salva.")); } catch (e) { setError(message(e)); } finally { setExporting(false); } };
  if (!draft || !detail) return <><ErrorBox error={error}/>{!error && <p className="loading-copy">{presentationArea ? t("Carregando apresentação…") : t("Carregando plano…")}</p>}</>;
  const addEvent = () => {
    if (!editing || !draft) return;
    const newId = makeId();
    const defaultDate = draft.document.meta.chartStart || today();
    updateDoc(doc => {
      doc.events.push({
        id: newId,
        label: 'Novo marco',
        kind: 'milestone',
        when: { kind: 'absolute', date: defaultDate },
        showLine: true,
        lineColor: '#152D83',
        shape: 'diamond',
        size: 16,
      });
    });
    setError('');
    setPopupEditor({ kind: 'event', id: newId, isNew: true });
  };
  const updateMilestone = (eventId: string, patch: Partial<TimelineEvent>) => {
    if (!editing || !draft) return;
    try {
      const next = editPlanMilestone(draft, eventId, patch);
      setDraft(current => current ? { ...current, document: next.document } : current);
      setError('');
    } catch (err) {
      notify(err instanceof Error ? err.message : t('Revise a seleção de milestones padrão.'), 'error');
    }
  };
  const deleteMilestone = (eventId: string) => {
    if (!editing || !draft) return;
    const deps = eventDependents(draft, eventId);
    if (deps.length) {
      notify(t('Este marco é referência de: ') + deps.join(', '), 'error');
      return;
    }
    updateDoc(doc => {
      doc.events = doc.events.filter(e => e.id !== eventId);
    });
  };
  const addComponent = () => {
    if (!editing || !draft) return;
    const newId = makeId();
    updateDoc(doc => {
      doc.components.push({
        id: newId,
        name: 'Novo componente',
        order: Math.max(-1, ...doc.components.map(c => c.order)) + 1,
        color: '#1B3584',
      });
    });
    setError('');
    setPopupEditor({ kind: 'component', id: newId, isNew: true });
  };
  const addActivity = () => {
    if (!editing || !draft) return;
    const comp = orderedBuilderComponents(draft)[0];
    if (!comp) return;
    const newId = makeId();
    const start = draft.document.meta.chartStart || today();
    const end = draft.document.meta.chartEnd ? [addDays(start, 7), draft.document.meta.chartEnd].sort()[0] : addDays(start, 7);
    const lane = Math.min(100, Math.max(-1, ...draft.document.activities.filter(a => a.componentId === comp.id).map(a => a.lane)) + 1);
    updateDoc(doc => {
      doc.activities.push({
        id: newId,
        componentId: comp.id,
        name: 'Nova atividade',
        start: { kind: 'absolute', date: start },
        end: { kind: 'absolute', date: end },
        status: 'planned',
        lane,
        progress: 0,
        markers: [],
        delays: [],
      });
    });
    setError('');
    setPopupEditor({ kind: 'activity', id: newId, isNew: true });
  };
  const deleteActivity = (activityId: string) => {
    if (!editing) return;
    updateDoc(doc => {
      doc.activities = doc.activities.filter(a => a.id !== activityId);
      removeReportActivityReferences(doc, activityId);
    });
  };
  const studioOpen = tab === 'studio';
  const saveModal = saveOpen && <Modal title={t("Salvar uma nova versão")} onClose={() => setSaveOpen(false)}><form onSubmit={save}><p>{t("Esta alteração atualiza o plano de origem e as visões dos programas vinculados.")}</p><Field label={t("Descrição da mudança")}><textarea required value={saveMessage} onChange={e => setSaveMessage(e.target.value)} rows={3}/></Field>{draft.sopDate !== detail.plan.sopDate && <div className="subtle-banner">{t("SOP: ")}{fmtDate(detail.plan.sopDate)} → {fmtDate(draft.sopDate)}{t(". Os compromissos dos outros planos serão preservados.")}</div>}<ErrorBox error={error}/><footer className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setSaveOpen(false)}>{t("Cancelar")}</button><button className="primary-button" disabled={busy}>{busy ? t("Salvando…") : t("Confirmar e salvar")}</button></footer></form></Modal>;
  if (studioOpen) {
    return <>
      <PdpStudioEditor
        key={id}
        plan={draft}
        locale={planLocale}
        plans={data.plans}
        programs={data.programs}
        users={data.users}
        canEdit={detail.access.canEdit}
        editing={editing}
        lockedByName={detail.lock && detail.lock.userId !== data.user.id && Date.parse(detail.lock.expiresAt) > Date.now() ? (data.users.find(u => u.id === detail.lock?.userId)?.name || t('outro usuário')) : undefined}
        dirty={dirty}
        busy={busy}
        exporting={exporting}
        autosaveState={autosaveState}
        autosaveTime={autosaveTime}
        AnchorField={AnchorInput}
        onDraftChange={next => setDraft(current => current ? { ...current, name: next.name, sopDate: next.sopDate, document: next.document } : current)}
        onStartEdit={startEdit}
        onEndEdit={stopEdit}
        onOpenSaveModal={() => {
          const invalid = translateBuilderError(builderError(draft));
          if (invalid) { notify(invalid, 'error'); return; }
          setSaveOpen(true);
        }}
        onBack={() => { setPopupEditor(null); navigate({ page: 'library' }); }}
        onSelectPlan={planId => { setPopupEditor(null); navigate({ page: 'plan', id: planId, tab: 'studio' }); }}
        onCreatePlan={() => createPlan()}
        onImportFile={() => importFile()}
        onExport={format => doExport(format)}
        onNavigateTab={targetTab => { setPopupEditor(null); navigate({ page: 'plan', id, tab: targetTab }); }}
        onOpenRisks={() => { setPopupEditor(null); navigate({ page: 'risks', id: 'all', tab: id }); }}
        onNotify={(msg, kind) => notify(msg, kind)}
      />
      {saveModal}
    </>;
  }
  const popupEvent = popupEditor?.kind === 'event' ? draft.document.events.find(e => e.id === popupEditor.id) : undefined;
  const popupActivity = popupEditor?.kind === 'activity' ? draft.document.activities.find(a => a.id === popupEditor.id) : undefined;
  const popupComponent = popupEditor?.kind === 'component' ? draft.document.components.find(c => c.id === popupEditor.id) : undefined;
  return <div className={`workspace-page${presentationArea ? ' presentation-workspace' : ''}`} aria-label={presentationArea ? t("Área de Apresentação") : undefined}>
    <div className="breadcrumb"><button onClick={() => navigate({ page: presentationArea ? 'presentation' : 'library' })}>{presentationArea ? t("Apresentação") : t("Planos")}</button><Icon name="chevron" size={14}/><span>{draft.name}</span></div>
    <div className="page-heading workspace-heading">
      <div><span className="eyebrow">{presentationArea && <>{t("ESTÚDIO DE SLIDES")} · </>}{typeLabel(draft.type)} · {draft.region} · {classificationLabel(draft.classification)}</span>
        <h1>{presentationArea ? t("Apresentação") : draft.name}</h1>
        {presentationArea && <p className="presentation-origin">{t("Plano de origem: ")}{draft.name}</p>}
        <p><span>{t("Responsável: ")}{data.users.find(u => u.id === draft.ownerId)?.name}</span><span className="divider">·</span>{t("Versão ")}{detail.plan.version}<span className="divider">·</span><Status value={draft.status}/></p>
      </div>
      <div className="button-row">
        {!presentationArea && <div className="export-menu"><select aria-label={t("Exportar plano")} disabled={exporting} value="" onChange={e => { if (e.target.value) doExport(e.target.value as any); }}><option value="">{exporting ? t("Exportando…") : t("↓ Exportar")}</option>{['pdf','xlsx','pptx','png','svg','csv','json'].map(format => <option key={format} value={format}>{format.toUpperCase()}</option>)}<option value="opr">{t("Apresentação · PowerPoint")}</option></select></div>}
      </div>
    </div>
    {draft.illustrative && <div className="subtle-banner"><Icon name="file" size={15}/>{t("Plano demonstrativo. Datas e programas ilustrativos.")}</div>}{draft.importId && <div className="subtle-banner"><Icon name="file" size={15}/>{t("Plano reconstruído de importação revisada. A conferência não representa aprovação formal dos marcos.")}</div>}
    <div className={`workspace-bar${presentationArea ? ' presentation-workspace-bar' : ''}`}>
      {presentationArea ? <nav className="presentation-workspace-links" aria-label={t("Navegação da apresentação")}>
        <button className="secondary-button small" onClick={() => navigate({ page: 'presentation' })}><Icon name="presentation" size={16}/>{t("Trocar apresentação")}</button>
        <button className="text-link" onClick={() => navigate({ page: 'plan', id, tab: 'studio' })}>{t("Abrir plano")}<Icon name="arrow" size={14}/></button>
      </nav> : <nav className="workspace-tabs" aria-label={t("Áreas do plano")}>{tabs.filter(([key]) => key !== 'presentation').map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} aria-current={tab === key ? "page" : undefined} onClick={() => { setPopupEditor(null); navigate({ page: 'plan', id, tab: key }); }}>{t(label)}{["milestones", "timeline", "versions"].includes(key) && <span className="tab-count">{key === "milestones" ? draft.document.events.length : key === "timeline" ? draft.document.activities.length : detail.versions.length}</span>}</button>)}</nav>}
      <div className="edit-state">{editing ? <><span className="editing-badge"><Icon name="unlock" size={14}/>{t("Sua reserva está ativa")}</span><button className="text-link" onClick={stopEdit}>{t("Encerrar edição")}</button><button className="primary-button small" disabled={!canCreateVersion || busy || autosaveState === 'saving'} onClick={() => { const invalid=translateBuilderError(builderError(draft));if(invalid){setError(invalid);return;}setPopupEditor(null);setSaveOpen(true); }}>{t("Salvar alterações")}{dirty ? ' •' : ''}</button></> : <><span className="read-badge"><Icon name="lock" size={14}/>{detail.lock ? t("Em edição por {0}", [data.users.find(u => u.id === detail.lock?.userId)?.name || t('outro usuário')]) : t("Visualização")}</span>{detail.access.canEdit && <button className="primary-button small" disabled={busy} onClick={startEdit}>{busy ? t("Reservando…") : presentationArea ? t("Editar apresentação") : t("Editar plano")}</button>}</>}</div>
    </div>
    <ErrorBox error={error}/>
    <div className="workspace-guide" role="status"><Icon name={editing ? "unlock" : "lock"} size={17}/><span>{editing ? dirty ? t("Você tem alterações na prévia. Salve uma nova versão para concluir.") : presentationArea ? t("Edição ativa. Clique nos slides para editar e salve uma nova versão.") : t("Edição ativa. Ajuste os itens e revise a prévia antes de salvar.") : detail.access.canEdit ? presentationArea ? t("Você está em modo de consulta. Use Editar apresentação para habilitar as alterações.") : t("Você está em modo de consulta. Use Editar plano para habilitar as alterações.") : presentationArea ? t("Você tem acesso de leitura a esta apresentação.") : t("Você tem acesso de leitura a este plano.")}</span>{!presentationArea && <button className="text-link" onClick={() => navigate({ page: "risks", id: "all", tab: id })}>{t("Riscos do plano")}<Icon name="arrow" size={14}/></button>}</div>
    {tab === 'milestones' && <section className="panel"><div className="section-heading"><div><h2>{t("Marcos e eventos")}</h2><p>{t("Datas fixas ou âncoras relativas ao SOP e a outros eventos.")}</p></div><button className="primary-button small" disabled={!editing} onClick={addEvent}><Icon name="plus" size={16}/>{t("Adicionar evento")}</button></div><div className="list-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar marcos e eventos")} placeholder={t("Nome ou código do marco…")} value={eventQuery} onChange={e => setEventQuery(e.target.value)}/></div>{eventQuery && <button className="small-button" onClick={() => setEventQuery("")}>{t("Limpar busca")}</button>}<span role="status">{draft.document.events.filter(event => normalizeSearch(`${event.label} ${event.code || ""}`).includes(normalizeSearch(eventQuery))).length}{t(" de ")}{draft.document.events.length}{t(" eventos")}</span></div><div className="table-scroll"><table><thead><tr><th>{t("Evento")}</th><th>{t("Tipo")}</th><th>{t("Âncora")}</th><th>{t("Data calculada")}</th><th>{t("Ações")}</th></tr></thead><tbody>{draft.document.events.filter(event => normalizeSearch(`${event.label} ${event.code || ""}`).includes(normalizeSearch(eventQuery))).map(event => <tr key={event.id} className={editing ? 'workspace-clickable-row' : undefined} onClick={editing ? () => setPopupEditor({ kind: 'event', id: event.id }) : undefined}><td><button type="button" className="text-button workspace-item-trigger" disabled={!editing} onClick={e => { e.stopPropagation(); setPopupEditor({ kind: 'event', id: event.id }); }}><Icon name="milestone" size={15}/> <strong>{event.label}</strong></button></td><td>{eventLabel(event.kind)}</td><td>{anchorLabel(event.when, draft)}</td><td>{safeDate(event.when, draft)}</td><td><button className="small-button" disabled={!editing} onClick={e => { e.stopPropagation(); setPopupEditor({ kind: 'event', id: event.id }); }}>{t("Editar")}</button><button className="icon-button danger" disabled={!editing} aria-label={t("Remover {0}", [event.label])} onClick={e => { e.stopPropagation(); deleteMilestone(event.id); }}><Icon name="trash" size={16}/></button></td></tr>)}</tbody></table></div>{!!eventQuery && !draft.document.events.some(event => normalizeSearch(`${event.label} ${event.code || ""}`).includes(normalizeSearch(eventQuery))) && <Empty title={t("Nenhum evento corresponde à busca")} action={<button className="small-button" onClick={() => setEventQuery("")}>{t("Mostrar todos")}</button>}/>} {!draft.document.events.length && <Empty title={t("Nenhum evento cadastrado")} text={t("Adicione milestones, reviews ou eventos de estilo conforme o PDP.")}/>}</section>}
    {tab === 'timeline' && <section className="panel"><div className="section-heading"><div><h2>{t("Componentes e atividades")}</h2><p>{t("Organize as frentes de trabalho e seus compromissos.")}</p></div><div className="button-row"><button className="secondary-button small" disabled={!editing} onClick={addComponent}><Icon name="plus" size={16}/>{t("Componente")}</button><button className="primary-button small" disabled={!editing || !draft.document.components.length} onClick={addActivity}><Icon name="plus" size={16}/>{t("Atividade")}</button></div></div><div className="list-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar atividades")} placeholder={t("Atividade, componente ou responsável…")} value={activityQuery} onChange={e => setActivityQuery(e.target.value)}/></div><select aria-label={t("Situação das atividades")} value={activityStatus} onChange={e => setActivityStatus(e.target.value)}><option value="all">{t("Todas as situações")}</option>{Object.keys(activityStyles).map(status => <option key={status} value={status}>{activityLabel(status)}</option>)}</select>{(activityQuery || activityStatus !== "all") && <button className="small-button" onClick={() => { setActivityQuery(""); setActivityStatus("all"); }}>{t("Limpar filtros")}</button>}</div>{draft.document.components.filter(component => (!activityQuery && activityStatus === "all") || draft.document.activities.some(a => a.componentId === component.id && normalizeSearch(`${a.name} ${a.owner || ""} ${component.name}`).includes(normalizeSearch(activityQuery)) && (activityStatus === "all" || a.status === activityStatus))).map(component => <div className="component-block" key={component.id}><div className="component-heading"><h3><button type="button" className="text-button workspace-item-trigger" disabled={!editing} onClick={() => setPopupEditor({ kind: 'component', id: component.id })}>{component.name}<small>{component.supplier}</small></button></h3><button className="text-link" disabled={!editing} onClick={() => setPopupEditor({ kind: 'component', id: component.id })}>{t("Editar componente")}</button></div><div className="table-scroll"><table><thead><tr><th>{t("Atividade")}</th><th>{t("Início")}</th><th>{t("Fim")}</th><th>{t("Status")}</th><th>{t("Responsável")}</th><th>{t("Ações")}</th></tr></thead><tbody>{draft.document.activities.filter(a => a.componentId === component.id && normalizeSearch(`${a.name} ${a.owner || ""} ${component.name}`).includes(normalizeSearch(activityQuery)) && (activityStatus === "all" || a.status === activityStatus)).map(activity => <tr key={activity.id} className={editing ? 'workspace-clickable-row' : undefined} onClick={editing ? () => setPopupEditor({ kind: 'activity', id: activity.id }) : undefined}><td><button type="button" className="text-button workspace-item-trigger" disabled={!editing} onClick={e => { e.stopPropagation(); setPopupEditor({ kind: 'activity', id: activity.id }); }}><strong>{activity.name}</strong></button></td><td>{safeDate(activity.start, draft)}</td><td>{safeDate(activity.end, draft)}</td><td>{activityLabel(activity.status)}</td><td>{activity.owner || '—'}</td><td><button className="small-button" disabled={!editing} onClick={e => { e.stopPropagation(); setPopupEditor({ kind: 'activity', id: activity.id }); }}>{t("Editar")}</button><button className="icon-button danger" disabled={!editing} aria-label={t("Remover {0}", [activity.name])} onClick={e => { e.stopPropagation(); deleteActivity(activity.id); }}><Icon name="trash" size={16}/></button></td></tr>)}</tbody></table></div></div>)}{(!!activityQuery || activityStatus !== "all") && !draft.document.activities.some(a => normalizeSearch(`${a.name} ${a.owner || ""} ${draft.document.components.find(c => c.id === a.componentId)?.name || ""}`).includes(normalizeSearch(activityQuery)) && (activityStatus === "all" || a.status === activityStatus)) && <Empty title={t("Nenhuma atividade corresponde aos filtros")} action={<button className="small-button" onClick={() => { setActivityQuery(""); setActivityStatus("all"); }}>{t("Mostrar todas")}</button>}/>} {!draft.document.components.length && <Empty title={t("Adicione uma frente de trabalho")} text={t("Cadastre um componente e depois suas atividades.")}/>}</section>}
    {tab === 'presentation' && <PresentationView key={id} plan={draft} editing={editing} update={presentation => updateDoc(doc => { doc.presentation = presentation; })} onExport={componentId => doExport('opr', componentId)} exporting={exporting} dirty={dirty} languageSelector={<LanguageSelector locale={planLocale} label={t('Idioma do plano')} onChange={setPlanLocale}/>} onCreateComponent={name => {
      if (!editing || draft.document.components.length >= 500) return;
      const componentId = makeId();
      updateDoc(doc => { doc.components.push({ id: componentId, name, order: Math.max(-1, ...doc.components.map(item => item.order)) + 1 }); });
      return componentId;
    }} sources={{ risks: data.risks, deliverables: data.deliverables, responsibleName: data.users.find(user => user.id === draft.ownerId)?.name, locale: planLocale }}/>}
    {tab === 'versions' && <VersionsView detail={detail} onReload={load} editing={editing} draft={draft} locale={planLocale}/>}
    {tab === 'access' && <><AccessView detail={detail} onReload={() => load(true)}/>{detail.access.isOwner && <PublicationPanel plan={detail.plan} onChanged={async () => { await load(true); await refresh(); }}/>}</>}
    {saveModal}
    {popupEvent && <MilestoneEditorModal
      title={popupEditor?.isNew ? t('Adicionar evento') : t('Editar marco')}
      plan={draft}
      event={popupEvent}
      editable={editing}
      AnchorField={AnchorInput}
      onUpdate={patch => updateMilestone(popupEvent.id, patch)}
      onDuplicate={() => setDraft(old => old ? duplicateEvent(old, popupEvent.id, makeId()) : old)}
      onDelete={() => deleteMilestone(popupEvent.id)}
      onClose={() => setPopupEditor(null)}
    />}
    {popupActivity && <ActivityEditorModal
      title={popupEditor?.isNew ? t('Nova atividade') : t('Editar atividade')}
      plan={draft}
      activity={popupActivity}
      editable={editing}
      AnchorField={AnchorInput}
      onUpdate={patch => updateDoc(doc => {
        const act = doc.activities.find(a => a.id === popupActivity.id);
        if (act) Object.assign(act, patch);
      })}
      onSetDuration={days => setDraft(old => old ? setActivityDurationDays(old, popupActivity.id, days) : old)}
      onAddDependency={(toId, type) => setDraft(old => old ? addStudioDependency(old, popupActivity.id, toId, type, makeId()) : old)}
      onDeleteDependency={depId => setDraft(old => old ? removeStudioDependency(old, depId) : old)}
      onAddSubordinate={() => setDraft(old => old ? addSubordinateActivity(old, popupActivity.id, makeId()) : old)}
      onDuplicate={() => setDraft(old => old ? duplicateActivity(old, popupActivity.id, makeId()) : old)}
      onDelete={() => deleteActivity(popupActivity.id)}
      onClose={() => setPopupEditor(null)}
    />}
    {popupComponent && <ComponentEditorModal
      title={popupEditor?.isNew ? t('Novo componente') : t('Editar componente')}
      plan={draft}
      component={popupComponent}
      editable={editing}
      onUpdate={patch => updateDoc(doc => {
        const comp = doc.components.find(c => c.id === popupComponent.id);
        if (comp) Object.assign(comp, patch);
      })}
      onDelete={() => setDraft(old => old ? removeBuilderComponent(old, popupComponent.id) : old)}
      onClose={() => setPopupEditor(null)}
    />}
  </div>;
}
function activityLabel(value: string) { const labels: Record<string, string> = { planned: "Planejada", ongoing: "Em andamento", concluded: "Concluída", concluded_delay: "Concluída com atraso", delayed: "Atrasada", attention: "Atenção" }; return labels[value] ? t(labels[value]) : value; }
function safeDate(anchor: Anchor, plan: Plan) { try { return fmtDate(resolveAnchor(anchor, plan)); } catch (e) { return message(e); } }
function anchorLabel(anchor: Anchor, plan: Plan) { return anchor.kind === 'absolute' ? t('Data fixa') : anchor.kind === 'sop' ? `${anchor.weeks > 0 ? '+' : ''}${anchor.weeks} ${t('semanas do SOP')}` : `${plan.document.events.find(e => e.id === anchor.eventId)?.label || t('Evento ausente')} ${anchor.weeks > 0 ? '+' : ''}${anchor.weeks} ${t('semanas')}`; }
function VersionsView({ detail, onReload, editing, draft, locale }: { detail: PlanDetail; onReload: (preserveDraft?: boolean) => Promise<void>; editing: boolean; draft: Plan; locale: Locale }) {
  const { data, refresh, notify } = useApp(); const [dialog, setDialog] = useState<'baseline' | 'scenario' | null>(null), [name, setName] = useState(''), [sop, setSop] = useState(draft.sopDate), [error, setError] = useState(''), [busy, setBusy] = useState(false), [preview, setPreview] = useState<Plan | null>(null);
  const create = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { await post(`/plans/${draft.id}/${dialog === 'baseline' ? 'baselines' : 'scenarios'}`, { name, sopDate: sop, document: draft.document, expectedVersion: detail.plan.version }); await onReload(true); setDialog(null); setName(''); notify(dialog === 'baseline' ? t("Baseline congelada registrada.") : t("Cenário criado sem alterar o plano ativo.")); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const pending = JSON.stringify(draft) !== JSON.stringify(detail.plan) ? t(' As alterações locais ainda não salvas serão descartadas.') : '';
  const restore = async (version: number) => { if (!window.confirm(t("Restaurar a versão {0}? A restauração criará uma nova versão auditada.{1}", [version, pending]))) return; try { await post(`/plans/${draft.id}/restore`, { version, expectedVersion: detail.plan.version }); await onReload(); await refresh(); notify(t("Versão restaurada em uma nova revisão.")); } catch (e) { setError(message(e)); } };
  const promote = async (scenarioId: string) => { if (!window.confirm(t("Promover este cenário para uma nova versão do plano ativo?{0}", [pending]))) return; try { await post(`/scenarios/${scenarioId}/promote`, { expectedVersion: detail.plan.version }); await onReload(); await refresh(); notify(t("Cenário promovido para o plano ativo.")); } catch (e) { setError(message(e)); } };
  return <><div className="section-heading"><div><h2>{t("Versões, baselines e cenários")}</h2><p>{t("Histórico imutável e alternativas que preservam o plano ativo.")}</p></div><div className="button-row"><button className="secondary-button small" disabled={!editing} onClick={() => { setDialog('baseline'); setError(''); }}>{t("Congelar baseline")}</button><button className="primary-button small" disabled={!editing} onClick={() => { setDialog('scenario'); setError(''); }}>{t("Criar cenário")}</button></div></div><ErrorBox error={error}/><div className="versions-layout"><section className="panel"><h3>{t("Histórico de versões")}</h3>{detail.versions.slice().reverse().map(v => <article className="history-item" key={v.id}><span className="version-number">{t("V")}{v.version}</span><div><strong>{v.message}</strong><small>{data.users.find(u => u.id === v.authorId)?.name || v.authorId} · {fmtTime(v.createdAt)} · {v.origin}</small></div><button className="small-button" onClick={() => setPreview({ ...draft, name: v.name, sopDate: v.sopDate, document: v.document, version: v.version })}>{t("Prévia")}</button>{editing && <button className="text-link" onClick={() => restore(v.version)}>{t("Restaurar")}</button>}</article>)}{!detail.versions.length && <Empty title={t("Sem versões anteriores")}/>}</section><section className="panel"><h3>{t("Baselines congeladas")}</h3>{detail.baselines.map(b => <article className="history-item" key={b.id}><Icon name="lock"/><div><strong>{b.name}</strong><small>{t("V")}{b.version} · {fmtTime(b.createdAt)}</small></div><button className="small-button" onClick={() => setPreview({ ...draft, name: `${b.name} · ${draft.name}`, sopDate: b.sopDate, document: b.document, version: b.version })}>{t("Ver referência")}</button></article>)}{!detail.baselines.length && <p className="muted">{t("Capture uma referência para medir a evolução do plano.")}</p>}<h3 className="spaced-heading">{t("Cenários")}</h3>{detail.scenarios.map(s => <article className="history-item" key={s.id}><Icon name="changes"/><div><strong>{s.name}</strong><small>{t("Base V")}{s.baseVersion}{t(" · SOP ")}{fmtDate(s.sopDate)}</small></div><button className="small-button" onClick={() => setPreview({ ...draft, name: `${s.name} · ${draft.name}`, sopDate: s.sopDate, document: s.document })}>{t("Prévia")}</button>{editing && <button className="text-link" onClick={() => promote(s.id)}>{t("Promover")}</button>}</article>)}{!detail.scenarios.length && <p className="muted">{t("Crie alternativas sem reprogramar o projeto.")}</p>}</section></div>{dialog && <Modal title={dialog === 'baseline' ? t("Congelar baseline") : t("Criar cenário")} onClose={() => setDialog(null)}><form onSubmit={create}><div className="form-grid"><Field label={t("Nome da referência")} full><input required autoFocus value={name} onChange={e => setName(e.target.value)}/></Field>{dialog === 'scenario' && draft.sopDate && <Field label={t("SOP do cenário")} full><input required type="date" value={sop} onChange={e => setSop(e.target.value)}/></Field>}</div><ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setDialog(null)}>{t("Cancelar")}</button><button className="primary-button" disabled={busy}>{busy ? t("Criando…") : t("Criar referência")}</button></footer></form></Modal>}{preview && <Modal title={t("Comparação de referência")} onClose={() => setPreview(null)} wide><p>{t("Referência: ")}{preview.name}{t(" · SOP ")}{fmtDate(preview.sopDate)}<br/>{t("Ativo: ")}{draft.name}{t(" · SOP ")}{fmtDate(draft.sopDate)}</p><h3>{t("Referência")}</h3><Timeline plan={preview} locale={locale}/><h3>{t("Plano ativo")}</h3><Timeline plan={draft} locale={locale}/></Modal>}</>;
}
