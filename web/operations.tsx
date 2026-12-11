import { t, localeTag } from './i18n';
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import type { AssistantReply, Classification, Deliverable, ImportItem, ImportJob, Plan, Proposal, Risk } from '../shared/types';
import { api, post, patch, remove, copy, fmtDate, fmtTime, message, today, uploadWithProgress } from './api';
import { useApp } from './context';
import { ConfidentialitySelect, ClassificationBadge } from './confidentiality';
import { canContainClassification, classificationLabel } from '../shared/classification';
import { isSopMilestone, synchronizePlanSop } from '../shared/milestone-presets';
import { isIsoDate, resolveAnchor } from '../shared/time';
import { Icon, Modal, Empty, ErrorBox, Field } from './ui';
import { AnchorInput } from './anchor-input';
import { ImportProgressBar } from './import-progress';
import { ImportStudioPreview } from './import-studio-preview';
import { RiskManagementPage } from './risks';
import { AccessRequestsPanel, AuditPanel } from './management';
import './operations-ux.css';
import { normalizeSearch } from './presentation';
import { ASSISTANT_NAME } from '../shared/brand';
import { AssistantContent } from './assistant-content';
import type { Route } from './context';
import { AssistantWorkflow, type AssistantWorkflowTab } from './assistant-workflow';

const importStatus: Record<ImportJob['status'], string> = { processing: 'Processando', needs_review: 'Pronto para salvar', requires_model: 'Plano não identificado', failed: 'Falha na leitura', committed: 'Salvo em Planos', discarded: 'Descartada' };
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { data, refresh, navigate } = useApp(); const [file, setFile] = useState<File | null>(null), [classification, setClassification] = useState<Classification>('C2'), [error, setError] = useState(''), [busy, setBusy] = useState(false), [uploadProgress, setUploadProgress] = useState(0), [reimportOf, setReimportOf] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); if (!file) return setError(t("Selecione um arquivo para importar.")); if (file.size > data.capabilities.maxUploadBytes) return setError(t("O limite de arquivo é {0} MB.", [Math.round(data.capabilities.maxUploadBytes / 1024 / 1024)])); setBusy(true); setUploadProgress(8); setError(''); try { const form = new FormData(); form.append('file', file); form.append('classification', classification); if (reimportOf) form.append('reimportOf', reimportOf); const result = await uploadWithProgress<any>('/imports', form, pct => setUploadProgress(Math.max(8, Math.round(pct * 0.35)))); await refresh(); onClose(); navigate({ page: 'imports', id: result.import?.id || result.job?.id || result.id }); } catch (e) { setError(message(e)); } finally { setBusy(false); setUploadProgress(0); } };
  return <Modal title={t("Importar plano")} onClose={onClose}><form onSubmit={submit}><p>{t("Envie um arquivo para identificar marcos, atividades e datas automaticamente.")}</p><label className={`upload-drop ${file ? 'has-file' : ''}`}><Icon name="import" size={38}/><strong>{file ? file.name : t("Escolha um arquivo")}</strong><span>{t("PDF, PowerPoint, Excel, CSV, imagem ou JSON do protótipo")}</span><small>{t("Até ")}{Math.round(data.capabilities.maxUploadBytes / 1024 / 1024)}{t(" MB")}</small><input required type="file" aria-label={t("Arquivo do plano")} accept=".pdf,.pptx,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.json" onChange={e => setFile(e.target.files?.[0] || null)}/></label><div className="form-grid"><Field label={t("Classificação")}><ConfidentialitySelect value={classification} onChange={setClassification} c3Eligible={data.user.c3} scope="import"/></Field><Field label={t("Reimportação")}><select value={reimportOf} onChange={e => setReimportOf(e.target.value)}><option value="">{t("Nova importação")}</option>{data.imports.filter(i => i.status === 'committed').map(i => <option key={i.id} value={i.id}>{i.filename}</option>)}</select></Field></div>{busy && file && <ImportProgressBar filename={file.name} percent={uploadProgress} stage="Enviando arquivo para leitura" tone="active"/>}{!data.capabilities.visualImport && <div className="subtle-banner"><Icon name="file" size={17}/>{t("Gráficos legíveis em PDF, PowerPoint e imagens podem virar um cronograma editável. Confira no original as datas estimadas pelo eixo.")}</div>}<ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" onClick={onClose}>{t("Cancelar")}</button><button className="primary-button" disabled={busy}>{busy ? t("Enviando…") : t("Processar arquivo")}</button></footer></form></Modal>;
}
export function ImportsPage({ id }: { id?: string }) {
  const { data, navigate, refresh, notify, importFile } = useApp();
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all');
  const [quickFile, setQuickFile] = useState<File | null>(null), [quickClass, setQuickClass] = useState<Classification>('C2'), [quickBusy, setQuickBusy] = useState(false), [quickProgress, setQuickProgress] = useState(0), [quickError, setQuickError] = useState(''), [dragOver, setDragOver] = useState(false), [deletingId, setDeletingId] = useState(''), [listError, setListError] = useState('');
  if (id) return <ImportReview key={id} id={id}/>;
  const deleteImport = async (job: ImportJob) => {
    if (!window.confirm(t('Excluir a importação "{0}"? O arquivo enviado será removido. Planos já salvos em Planos não serão apagados.', [job.filename]))) return;
    setDeletingId(job.id); setListError('');
    try {
      await remove(`/imports/${job.id}`);
      await refresh();
      notify(t("Importação excluída."));
    } catch (e) { setListError(message(e)); } finally { setDeletingId(''); }
  };
  const uploadQuick = async (selectedFile: File) => {
    if (selectedFile.size > data.capabilities.maxUploadBytes) return setQuickError(t("O limite de arquivo é {0} MB.", [Math.round(data.capabilities.maxUploadBytes / 1024 / 1024)]));
    setQuickBusy(true); setQuickProgress(8); setQuickError('');
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('classification', quickClass);
      const result = await uploadWithProgress<any>('/imports', form, pct => setQuickProgress(Math.max(8, Math.round(pct * 0.35))));
      await refresh();
      navigate({ page: 'imports', id: result.import?.id || result.job?.id || result.id });
    } catch (e) { setQuickError(message(e)); } finally { setQuickBusy(false); setQuickProgress(0); }
  };
  const onDropFile = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault(); setDragOver(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) { setQuickFile(dropped); void uploadQuick(dropped); }
  };
  const groups = [
    { key: 'all', label: 'Todas', count: data.imports.length },
    { key: 'review', label: 'Prontas para salvar', count: data.imports.filter(j => j.status === 'needs_review').length },
    { key: 'attention', label: 'Precisam de atenção', count: data.imports.filter(j => ['requires_model', 'failed'].includes(j.status)).length },
    { key: 'committed', label: 'Salvos em Planos', count: data.imports.filter(j => j.status === 'committed').length },
  ];
  const jobs = data.imports.filter(job => (filter === 'all' || filter === 'review' && job.status === 'needs_review' || filter === 'attention' && ['requires_model', 'failed'].includes(job.status) || filter === 'committed' && job.status === 'committed') && normalizeSearch(`${job.filename} ${t(importStatus[job.status])}`).includes(normalizeSearch(query))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reset = () => { setQuery(''); setFilter('all'); };
  return <div className="operations-page"><div className="page-heading"><div><span className="eyebrow">{t("DO ARQUIVO AO PLANEJAMENTO")}</span><h1>{t("Importações")}</h1><p>{t("Importe um arquivo para identificar marcos e atividades automaticamente e salvar em Planos.")}</p></div><button className="primary-button" onClick={importFile}><Icon name="import"/>{t("Importar arquivo")}</button></div>
    <div className="operations-steps" aria-label={t("Etapas da importação")}><span><b>1</b>{t("Enviar arquivo")}</span><Icon name="chevron" size={16}/><span><b>2</b>{t("Revisar marcos no estúdio")}</span><Icon name="chevron" size={16}/><span><b>3</b>{t("Salvar em Planos")}</span></div>
    <section className="panel import-quick-panel"><div className="section-heading"><div><h2>{t("Importação automática de cronograma")}</h2><p className="operations-description">{t("Arraste um arquivo PPTX, PDF, Excel, CSV ou JSON para gerar os marcos e abrir a prévia interativa.")}</p></div></div>
      <form className="import-quick-form" onSubmit={e => { e.preventDefault(); if (quickFile) void uploadQuick(quickFile); else setQuickError(t("Selecione um arquivo para importar.")); }}>
        <label className={`upload-drop import-quick-drop ${quickFile ? 'has-file' : ''} ${dragOver ? 'is-drag-over' : ''}`} onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDropFile}>
          <Icon name="import" size={32}/>
          <strong>{quickFile ? quickFile.name : t("Arraste o arquivo aqui ou clique para escolher")}</strong>
          <span>{t("PPTX, PDF, XLSX, XLS, CSV, JSON ou imagem")}</span>
          <input type="file" aria-label={t("Arquivo para importação automática")} accept=".pdf,.pptx,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.json" onChange={e => { const picked = e.target.files?.[0] || null; setQuickFile(picked); if (picked) void uploadQuick(picked); }}/>
        </label>
        <div className="import-quick-controls">
          <Field label={t("Classificação")}><ConfidentialitySelect value={quickClass} onChange={setQuickClass} c3Eligible={data.user.c3} scope="import"/></Field>
          <button type="submit" className="primary-button" disabled={quickBusy}>{quickBusy ? t("Interpretando…") : t("Gerar plano automaticamente")}</button>
        </div>
      </form>
      {quickBusy && quickFile && <ImportProgressBar filename={quickFile.name} percent={quickProgress} stage="Enviando arquivo para leitura" tone="active"/>}
      <ErrorBox error={quickError}/>
    </section>
    <section className="panel"><ErrorBox error={listError}/><div className="operations-filter-chips" aria-label={t("Filtrar importações")}>{groups.map(group => <button key={group.key} aria-pressed={filter === group.key} onClick={() => setFilter(group.key)}>{t(group.label)}<span>{group.count}</span></button>)}</div><div className="operations-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar importações")} placeholder={t("Buscar pelo nome do arquivo")} value={query} onChange={e => setQuery(e.target.value)}/></div><span className="operations-result-count" role="status">{jobs.length}{t(" de ")}{data.imports.length}{t(" importações")}</span>{(query || filter !== 'all') && <button className="text-link" onClick={reset}>{t("Limpar filtros")}</button>}</div>
    {jobs.length > 0 ? <div className="table-scroll"><table><thead><tr><th>{t("Arquivo")}</th><th>{t("Situação")}</th><th>{t("Classificação")}</th><th>{t("Enviado em")}</th><th>{t("Próximo passo")}</th></tr></thead><tbody>{jobs.map(job => <tr key={job.id}><td><div className="operations-file-name"><Icon name="file" size={18}/><div><strong>{job.suggestedName || job.filename}</strong><small>{job.filename}{job.reimportOf ? t(" · Reimportação") : ''}</small></div></div></td><td><span className={`pill ${job.status === 'failed' ? 'pill-red' : job.status === 'committed' ? 'pill-green' : ''}`}>{t(importStatus[job.status])}</span></td><td><ClassificationBadge value={job.classification}/></td><td>{fmtTime(job.createdAt)}</td><td><div className="button-row"><button className="small-button" onClick={() => navigate({ page: 'imports', id: job.id })}>{job.status === 'committed' ? t("Abrir resultado") : job.status === 'needs_review' ? t("Revisar e salvar") : t("Ver detalhes")}<Icon name="arrow" size={14}/></button><button type="button" className="icon-button danger" disabled={deletingId === job.id} aria-label={t("Excluir {0}", [job.filename])} title={t("Excluir importação")} onClick={() => void deleteImport(job)}><Icon name="trash" size={16}/></button></div></td></tr>)}</tbody></table></div> : data.imports.length ? <Empty title={t("Nenhuma importação com estes filtros")} text={t("Busque outro arquivo ou volte a exibir todas as importações.")} action={<button className="secondary-button" onClick={reset}>{t("Limpar filtros")}</button>}/> : <Empty title={t("Traga seu primeiro cronograma")} text={t("O arquivo original fica preservado. Você compara a reconstrução e decide o que entra no plano.")} action={<button className="primary-button" onClick={importFile}><Icon name="import"/>{t("Escolher arquivo")}</button>}/>}</section>
    <div className="operations-footnote"><Icon name="shield" size={17}/><span>{t("Ao salvar, o plano vai para o menu Planos e pode ser editado livremente.")}</span></div>
  </div>;
}
function ImportReview({ id }: { id: string }) {
  const { data, refresh, navigate, notify } = useApp();
  const [job, setJob] = useState<ImportJob | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [name, setName] = useState(''), [programIds, setProgramIds] = useState<string[]>([]), [correcting, setCorrecting] = useState<ImportItem | null>(null);
  const [savedReview, setSavedReview] = useState(''), [manualCanvasOpen, setManualCanvasOpen] = useState(false), [reviewTab, setReviewTab] = useState<'items' | 'original' | 'programs'>('items');
  const stamp = (value: ImportJob) => JSON.stringify([value.document, value.sopDate, value.items, value.conflicts]);
  const defaultNameFor = (value: ImportJob) => value.suggestedName || value.filename.replace(/\.[^.]+$/, '');
  const dirty = !!job && ['needs_review', 'requires_model'].includes(job.status) && (stamp(job) !== savedReview || name !== defaultNameFor(job) || programIds.length > 0);
  useEffect(() => { document.body.dataset.argusUnsaved = dirty ? 'true' : ''; const before = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', before); return () => { document.body.dataset.argusUnsaved = ''; window.removeEventListener('beforeunload', before); }; }, [dirty]);
  const load = async () => { const result = await api<any>(`/imports/${id}`); const next: ImportJob = result.job || result.import || result; setJob(copy(next)); setSavedReview(stamp(next)); setName(defaultNameFor(next)); };
  useEffect(() => { load().catch(e => setError(message(e))); }, [id]);
  useEffect(() => { if (job?.status !== 'processing') return; const timer = setInterval(() => load().catch(e => setError(message(e))), 250); return () => clearInterval(timer); }, [job?.status]);
  if (!job) return <><ErrorBox error={error}/>{!error && <p>{t("Carregando importação…")}</p>}</>;

  const rejectedIds = new Set(job.items.filter(item => !item.accepted).map(item => item.id));
  const previewDoc = copy(job.document);
  previewDoc.components = previewDoc.components.filter(c => !rejectedIds.has(c.id));
  previewDoc.events = previewDoc.events.filter(e => !rejectedIds.has(e.id));
  previewDoc.activities = previewDoc.activities.filter(a => !rejectedIds.has(a.id) && !rejectedIds.has(a.componentId));
  const preview: Plan = { id: `import-${job.id}`, name: name || job.filename, type: 'supplier', region: 'SA', ownerId: job.ownerId, classification: job.classification, status: 'attention', sopDate: job.sopDate, version: 0, programIds: [], folderIds: [], document: previewDoc, createdAt: job.createdAt, updatedAt: job.updatedAt, illustrative: false };

  const canReview = job.status === 'needs_review' || (job.status === 'requires_model' && manualCanvasOpen);
  const canSaveToPlans = canReview && (previewDoc.events.length > 0 || previewDoc.activities.length > 0);

  const handleStudioChange = (nextPlan: Plan) => {
    setJob(current => {
      if (!current) return current;
      const hiddenCompIds = new Set(current.items.filter(i => i.kind === 'component' && !i.accepted).map(i => i.id));
      const hiddenEventIds = new Set(current.items.filter(i => i.kind === 'event' && !i.accepted).map(i => i.id));
      const hiddenActIds = new Set(current.items.filter(i => i.kind === 'activity' && !i.accepted).map(i => i.id));

      const mergedDoc = copy(nextPlan.document);
      for (const comp of current.document.components) if (hiddenCompIds.has(comp.id)) mergedDoc.components.push(comp);
      for (const ev of current.document.events) if (hiddenEventIds.has(ev.id)) mergedDoc.events.push(ev);
      for (const act of current.document.activities) if (hiddenActIds.has(act.id) || hiddenCompIds.has(act.componentId)) mergedDoc.activities.push(act);

      const nextItems: ImportItem[] = [];
      const existingById = new Map(current.items.map(item => [item.id, item]));
      const previousEvents = new Map(current.document.events.map(event => [event.id, event]));
      const previousActivities = new Map(current.document.activities.map(activity => [activity.id, activity]));
      const ref = current.id;

      for (const c of mergedDoc.components) {
        const old = existingById.get(c.id);
        nextItems.push(old ? { ...old, label: c.name } : { id: c.id, kind: 'component', label: c.name, source: { kind: 'import', ref, confidence: 1 }, accepted: true, issues: [], manuallyCorrected: true });
      }
      for (const ev of mergedDoc.events) {
        const old = existingById.get(ev.id);
        const previous = previousEvents.get(ev.id);
        if (old && JSON.stringify(previous?.when) === JSON.stringify(ev.when) && nextPlan.sopDate === current.sopDate) {
          nextItems.push({ ...old, label: ev.label });
          continue;
        }
        let valid = false;
        try { valid = isIsoDate(resolveAnchor(ev.when, mergedDoc, nextPlan.sopDate)); } catch { valid = false; }
        nextItems.push(old ? { ...old, label: ev.label, issues: valid ? [] : ['Data do evento ausente ou inválida.'], manuallyCorrected: true } : { id: ev.id, kind: 'event', label: ev.label, source: ev.source ?? { kind: 'import', ref, confidence: 1 }, accepted: valid, issues: valid ? [] : ['Data do evento ausente ou inválida.'], manuallyCorrected: true });
      }
      for (const act of mergedDoc.activities) {
        const old = existingById.get(act.id);
        const previous = previousActivities.get(act.id);
        if (old && JSON.stringify([previous?.start, previous?.end]) === JSON.stringify([act.start, act.end]) && nextPlan.sopDate === current.sopDate) {
          nextItems.push({ ...old, label: act.name });
          continue;
        }
        let valid = false;
        try {
          const start = resolveAnchor(act.start, mergedDoc, nextPlan.sopDate);
          const end = resolveAnchor(act.end, mergedDoc, nextPlan.sopDate);
          valid = isIsoDate(start) && isIsoDate(end) && start <= end;
        } catch { valid = false; }
        nextItems.push(old ? { ...old, label: act.name, issues: valid ? [] : ['Início ou fim ausente ou inválido.'], manuallyCorrected: true } : { id: act.id, kind: 'activity', label: act.name, source: act.source ?? { kind: 'import', ref, confidence: 1 }, accepted: valid, issues: valid ? [] : ['Início ou fim ausente ou inválido.'], manuallyCorrected: true });
      }

      const sopEvent = mergedDoc.events.find(isSopMilestone);
      const nextSop = sopEvent?.when.kind === 'absolute' && isIsoDate(sopEvent.when.date) ? sopEvent.when.date : nextPlan.sopDate;
      return { ...current, document: mergedDoc, sopDate: nextSop, items: nextItems };
    });
  };

  const handleSopChange = (nextDate: string) => {
    setJob(current => {
      if (!current) return current;
      if (isIsoDate(nextDate) && current.document.events.some(isSopMilestone)) {
        try {
          const synced = synchronizePlanSop({ document: current.document, sopDate: current.sopDate }, nextDate);
          return { ...current, document: synced.document, sopDate: synced.sopDate };
        } catch { /* fall back to direct sopDate update */ }
      }
      return { ...current, sopDate: nextDate };
    });
  };

  const saveReview = async () => { const result = await patch<any>(`/imports/${id}`, { document: job.document, sopDate: job.sopDate, items: job.items, acceptedItemIds: job.items.filter(i => i.accepted).map(i => i.id), resolvedConflictIds: job.conflicts?.filter(c => c.resolved).map(c => c.itemId) }); const next: ImportJob = result.job || result.import || result; setJob(copy(next)); setSavedReview(stamp(next)); };
  const save = async () => { setBusy(true); setError(''); try { await saveReview(); notify(t("Itens da conferência salvos.")); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const commit = async () => {
    const reimportPlanId = job.reimportOf ? data.imports.find(i => i.id === job.reimportOf)?.committedPlanId : undefined;
    if (job.reimportOf && !window.confirm(t("Aplicar a reimportação conferida em uma nova versão? Mudanças manuais preservadas e conflitos resolvidos serão mantidos."))) return;
    setBusy(true); setError('');
    try {
      await saveReview();
      let expectedVersion: number | undefined;
      if (reimportPlanId) {
        const detail = await api<any>(`/plans/${reimportPlanId}`);
        expectedVersion = detail.plan.version;
        await post(`/plans/${reimportPlanId}/lock`);
      }
      const result = await post<any>(`/imports/${id}/approve`, { name: name.trim() || job.filename.replace(/\.[^.]+$/, ''), programIds, expectedVersion });
      await refresh();
      notify(job.reimportOf ? t("Reimportação aplicada em uma nova versão.") : t("Plano salvo! Disponível no menu Planos."));
      document.body.dataset.argusUnsaved = '';
      navigate({ page: 'plan', id: result.plan?.id || result.committedPlanId || result.job?.committedPlanId || result.id, tab: 'studio' });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const discard = async () => { if (!window.confirm(t("Descartar esta importação? O processamento não criará um plano."))) return; try { await post(`/imports/${id}/discard`); await refresh(); document.body.dataset.argusUnsaved = ''; navigate({ page: 'imports' }); notify(t("Importação descartada.")); } catch (e) { setError(message(e)); } };
  const deleteCurrent = async () => {
    if (!window.confirm(t('Excluir a importação "{0}"? O arquivo enviado será removido. Planos já salvos em Planos não serão apagados.', [job.filename]))) return;
    setBusy(true); setError('');
    try {
      await remove(`/imports/${id}`);
      await refresh();
      document.body.dataset.argusUnsaved = '';
      navigate({ page: 'imports' });
      notify(t("Importação excluída."));
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const corrected = (plan: Plan) => {
    if (!correcting) return;
    const activity = plan.document.activities.find(a => a.id === correcting.id);
    const event = plan.document.events.find(e => e.id === correcting.id);
    const component = plan.document.components.find(c => c.id === correcting.id);
    const sopDate = event && isSopMilestone(event) && event.when.kind === 'absolute' && isIsoDate(event.when.date)
      ? event.when.date : plan.sopDate;
    const dates = activity ? [activity.start, activity.end] : event ? [event.when] : [];
    let valid = true;
    try {
      const resolved = dates.map(date => resolveAnchor(date, plan.document, sopDate));
      valid = resolved.every(isIsoDate) && (resolved.length < 2 || resolved[0] <= resolved[1]);
    } catch {
      valid = false;
    }
    const issues = valid ? [] : [t("Confira as datas do item antes de salvar.")];
    setJob(j => j && {
      ...j, document: plan.document, sopDate,
      items: j.items.map(item => item.id !== correcting.id ? item : {
        ...item, label: activity?.name ?? event?.label ?? component?.name ?? item.label,
        accepted: valid, issues, source: { ...item.source, ambiguous: !valid },
      }),
    });
    setCorrecting(null);
  };
  const extension = job.filename.split('.').pop()?.toLowerCase();
  const accepted = job.items.filter(item => item.accepted).length, issues = job.items.filter(item => item.issues.length || item.source.ambiguous).length, conflicts = job.conflicts?.filter(c => !c.resolved).length || 0;
  const unidentified = job.status === 'failed' || job.status === 'requires_model' || (job.status === 'needs_review' && job.document.events.length === 0 && job.document.activities.length === 0);
  const showStudio = job.status !== 'processing' && (previewDoc.events.length > 0 || previewDoc.activities.length > 0 || previewDoc.components.length > 0 || manualCanvasOpen);

  return <><div className="breadcrumb"><button onClick={() => navigate({ page: 'imports' })}>{t("Importações")}</button><Icon name="chevron" size={14}/><span>{job.filename}</span></div>
    <div className="page-heading">
      <div><span className="eyebrow">{t(classificationLabel(job.classification))} · {t(importStatus[job.status])}</span><h1>{name || job.filename}</h1><p>{job.filename} · {job.stage}</p></div>
      <div className="button-row">
        {job.committedPlanId && <button className="primary-button" onClick={() => navigate({ page: 'plan', id: job.committedPlanId, tab: 'studio' })}>{t("Abrir em Planos")}</button>}
        {canReview && <>
          <button className="secondary-button" disabled={busy} onClick={save}>{t("Salvar conferência")}</button>
          <button className="primary-button" disabled={busy || !canSaveToPlans} onClick={commit}><Icon name="check" size={16}/>{busy ? t("Salvando…") : job.reimportOf ? t("Aplicar reimportação") : t("Salvar em Planos")}</button>
        </>}
      </div>
    </div>

    <ErrorBox error={error || job.error}/>
    {job.warnings.length > 0 && <div className="warning-box"><Icon name="alert" size={18}/><ul>{job.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}

    {job.status === 'processing' && <div className="panel import-processing-panel"><ImportProgressBar filename={job.filename} percent={Math.max(35, job.progress ?? 45)} stage={job.stage || 'Lendo conteúdo do arquivo'} tone="active"/></div>}

    {job.status === 'needs_review' && !unidentified && <div className="import-reading-success" role="status"><Icon name="check" size={17}/><span>{t("Leitura concluída: {0} marcos e {1} atividades identificados.", [job.document.events.length, job.document.activities.length])}</span></div>}

    {unidentified && !manualCanvasOpen && <div className={`panel import-unidentified-card ${job.status === 'failed' ? 'is-error' : ''}`} role="alert">
      <div className="import-unidentified-head">
        <span className="icon-tile red"><Icon name="alert" size={22}/></span>
        <div>
          <h2>{t("Não foi possível identificar o plano neste arquivo")}</h2>
          <p>{job.status === 'failed'
            ? (job.error || t("Verifique se o arquivo está íntegro e contém um cronograma válido (PPTX, PDF com texto, Excel, CSV ou JSON)."))
            : t("O sistema concluiu a leitura do arquivo, mas não encontrou marcos, datas ou tabelas de atividades reconhecíveis para montar o plano automaticamente.")}</p>
        </div>
      </div>
      <p className="import-unidentified-hint">{t("Use um arquivo com eixo de datas, rótulos e barras legíveis. Você também pode montar o cronograma a partir do original.")}</p>
      <div className="button-row">
        <button type="button" className="primary-button" onClick={() => navigate({ page: 'imports' })}><Icon name="import" size={16}/>{t("Tentar outro arquivo")}</button>
        {job.status !== 'failed' && <button type="button" className="secondary-button" onClick={() => setManualCanvasOpen(true)}><Icon name="plus" size={16}/>{t("Montar cronograma manualmente")}</button>}
        <button type="button" className="danger-button" disabled={busy} onClick={() => void deleteCurrent()}><Icon name="trash" size={16}/>{t("Excluir importação")}</button>
        <button type="button" className="text-link" onClick={() => setReviewTab('original')}>{t("Ver documento original")}</button>
      </div>
    </div>}

    {showStudio && <section className="panel import-studio-section">
      <div className="import-plan-meta-bar">
        <Field label={t("Nome do plano")}><input disabled={!canReview} value={name} onChange={e => setName(e.target.value)} placeholder={t("Nome do plano")}/></Field>
        <Field label={t("SOP de referência (opcional)")}><input disabled={!canReview} type="date" value={job.sopDate || ''} onChange={e => handleSopChange(e.target.value)}/></Field>
      </div>
      <div className="section-heading import-studio-heading">
        <div><h2>{t("Milestones e cronograma identificados")}</h2><p className="operations-description">{t("Clique em qualquer marco ou atividade para ajustar datas, cores, formato ou opacidade antes de salvar em Planos.")}</p></div>
      </div>
      <ImportStudioPreview plan={preview} editable={canReview} onChange={handleStudioChange} onNotify={notify}/>
    </section>}

    <div className="operations-review-summary" role="status">
      <span><b>{job.items.length}</b>{t(" itens identificados")}</span>
      <span><b>{accepted}</b>{t(" aceitos")}</span>
      <span><b>{issues}</b>{t(" com pendências")}</span>
      {conflicts > 0 && <span className="danger"><b>{conflicts}</b>{t(" conflitos a resolver")}</span>}
      {canReview && issues > 0 && <button className="small-button" disabled={busy} onClick={() => setJob({ ...job, items: job.items.map(item => !item.issues.length && !item.source.ambiguous ? { ...item, accepted: true } : item) })}>{t("Aceitar itens sem pendências")}</button>}
    </div>

    <nav className="workspace-tabs standalone-tabs" aria-label={t("Detalhes da importação")}>
      <button className={reviewTab === 'items' ? 'active' : ''} onClick={() => setReviewTab('items')}>{t("Itens identificados")} <span className="tab-count">{job.items.length}</span></button>
      <button className={reviewTab === 'original' ? 'active' : ''} onClick={() => setReviewTab('original')}>{t("Documento original")}</button>
      {canReview && <button className={reviewTab === 'programs' ? 'active' : ''} onClick={() => setReviewTab('programs')}>{t("Programas")} <span className="tab-count">{programIds.length}</span></button>}
    </nav>

    {reviewTab === 'items' && <section className="panel import-items">
      {job.items.map(item => <article className={`import-item ${item.issues.length ? 'import-item-warning' : ''}`} key={item.id}><label><input type="checkbox" disabled={!canReview} checked={item.accepted} onChange={e => setJob({ ...job, items: job.items.map(i => i.id === item.id ? { ...i, accepted: e.target.checked } : i) })}/><strong>{item.label}</strong></label><small>{t({ activity: 'Atividade', event: 'Marco / evento', component: 'Componente' }[item.kind])} · {item.source.page ? t("Página {0} · ", [item.source.page]) : ''}{item.source.item || (t("Origem no documento"))}{item.source.confidence !== undefined ? t(" · {0}% de confiança", [Math.round(item.source.confidence * 100)]) : ''}</small>{item.issues.map((issue, i) => <p className="item-issue" key={i}>{issue}</p>)}{canReview && <button className="text-link" onClick={() => setCorrecting(item)}>{t("Corrigir item")}</button>}</article>)}
      {!job.items.length && <Empty title={job.status === 'processing' ? t("Interpretando documento…") : t("Ainda não há itens reconstruídos")} text={t("Os itens extraídos serão apresentados para conferência.")}/>}
      {job.conflicts?.map(conflict => <label className="conflict-row" key={conflict.itemId}><input disabled={!canReview} type="checkbox" checked={conflict.resolved} onChange={e => setJob({ ...job, conflicts: job.conflicts?.map(c => c.itemId === conflict.itemId ? { ...c, resolved: e.target.checked } : c) })}/><span>{conflict.reason}<small>{t("Confirme após comparar e corrigir a reconstrução.")}</small></span></label>)}
    </section>}

    {reviewTab === 'original' && <section className="panel original-panel"><div className="section-heading"><h2>{t("Documento original")}</h2><a className="text-link" href={`/api/imports/${id}/file`} target="_blank" rel="noreferrer">{t("Abrir original ")}<Icon name="export" size={15}/></a></div>{extension === 'pdf' ? <iframe title={t("Documento original da importação")} src={`/api/imports/${id}/file`}/> : ['png','jpg','jpeg'].includes(extension || '') ? <img className="import-original-image" src={`/api/imports/${id}/file`} alt={t("Original: {0}", [job.filename])}/> : <pre className="extracted-text">{job.extractedText || (t("O formato original pode ser aberto pelo link acima. Os itens extraídos aparecem na conferência ao lado."))}</pre>}</section>}

    {reviewTab === 'programs' && canReview && <section className="panel"><fieldset className="choice-group"><legend>{t("Vincular plano aos programas")}</legend>{data.programs.map(p => <label key={p.id}><input type="checkbox" checked={programIds.includes(p.id)} disabled={!programIds.includes(p.id) && !canContainClassification(p.classification, job.classification)} onChange={e => setProgramIds(e.target.checked ? [...programIds, p.id] : programIds.filter(id => id !== p.id))}/>{p.name} <small>{t(classificationLabel(p.classification))}{!canContainClassification(p.classification, job.classification) ? t(" · nível insuficiente para este plano") : ""}</small></label>)}</fieldset></section>}

    <div className="button-row spaced-heading">
      {canReview && <button type="button" className="text-link danger" disabled={busy} onClick={discard}>{t("Descartar importação")}</button>}
      <button type="button" className="text-link danger" disabled={busy} onClick={() => void deleteCurrent()}><Icon name="trash" size={15}/>{t("Excluir importação")}</button>
    </div>
    {correcting && <CorrectImportItem item={correcting} plan={{ ...preview, document: job.document }} onSave={corrected} onClose={() => setCorrecting(null)}/>}
  </>;
}
function CorrectImportItem({ item, plan, onSave, onClose }: { item: ImportItem; plan: Plan; onSave: (plan: Plan) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(copy(plan));
  const dirty = JSON.stringify(draft) !== JSON.stringify(plan);
  useEffect(() => { document.body.dataset.argusWorkUnsaved = dirty ? 'true' : ''; const before = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', before); return () => { document.body.dataset.argusWorkUnsaved = ''; window.removeEventListener('beforeunload', before); }; }, [dirty]);
  const close = () => { if (dirty && !window.confirm(t("Descartar as alterações desta correção?"))) return; onClose(); };
  const event = draft.document.events.find(e => e.id === item.id);
  const activity = draft.document.activities.find(a => a.id === item.id);
  const component = draft.document.components.find(c => c.id === item.id);
  const mutate = (fn: (next: Plan) => void) => setDraft(old => { const next = copy(old); fn(next); return next; });
  return <Modal title={t("Corrigir item reconstruído")} onClose={close}><form onSubmit={e => { e.preventDefault(); onSave(draft); }}><p>{t("Origem: ")}{item.source.item || item.label}{t(". Faça a conferência no documento original.")}</p><div className="form-grid">{event && <><Field label={t("Nome do evento")} full><input required value={event.label} onChange={e => mutate(next => { next.document.events.find(v => v.id === event.id)!.label = e.target.value; })}/></Field><Field label={t("Data / referência")} full><AnchorInput plan={draft} value={event.when} exclude={event.id} onChange={when => mutate(next => { next.document.events.find(v => v.id === event.id)!.when = when; })}/></Field></>}{activity && <><Field label={t("Nome da atividade")} full><input required value={activity.name} onChange={e => mutate(next => { next.document.activities.find(v => v.id === activity.id)!.name = e.target.value; })}/></Field><Field label={t("Início")} full><AnchorInput plan={draft} value={activity.start} onChange={start => mutate(next => { next.document.activities.find(v => v.id === activity.id)!.start = start; })}/></Field><Field label={t("Fim")} full><AnchorInput plan={draft} value={activity.end} onChange={end => mutate(next => { next.document.activities.find(v => v.id === activity.id)!.end = end; })}/></Field></>}{component && <Field label={t("Nome do componente")} full><input required value={component.name} onChange={e => mutate(next => { next.document.components.find(v => v.id === component.id)!.name = e.target.value; })}/></Field>}{!event && !activity && !component && <p>{t("O item precisa ser associado à reconstrução antes de ser corrigido.")}</p>}</div><footer className="dialog-actions"><button className="secondary-button" type="button" onClick={close}>{t("Cancelar")}</button><button className="primary-button" disabled={!event && !activity && !component}>{t("Confirmar correção")}</button></footer></form></Modal>;
}
export function KnowledgePage({ id }: { id?: string }) {
  const { data } = useApp(); const [query, setQuery] = useState(''), [selected, setSelected] = useState(data.knowledge[0]?.id), [source, setSource] = useState(''), [validation, setValidation] = useState('');
  useEffect(() => { if (id) setSelected(id); }, [id]);
  const search = normalizeSearch;
  const items = data.knowledge.filter(k => search(`${k.title} ${k.text} ${k.section} ${k.source}`).includes(search(query.trim())) && (!source || k.source === source) && (!validation || k.status === validation)), item = items.find(k => k.id === selected) || items[0];
  const reset = () => { setQuery(''); setSource(''); setValidation(''); };
  return <div className="operations-page"><div className="page-heading"><div><span className="eyebrow">{t("REFERÊNCIAS PARA DECIDIR MELHOR")}</span><h1>{t("Base de conhecimento")}</h1><p>{t("Encontre termos, marcos e regras do PDP. Confira a fonte e a versão antes de aplicar.")}</p></div></div>
    <div className="operations-toolbar knowledge-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar na base de conhecimento")} placeholder={t("Buscar termo, marco ou regra")} value={query} onChange={e => setQuery(e.target.value)}/></div><Field label={t("Fonte")}><select value={source} onChange={e => setSource(e.target.value)}><option value="">{t("Todas as fontes")}</option>{[...new Set(data.knowledge.map(k => k.source))].sort().map(value => <option key={value}>{value}</option>)}</select></Field><Field label={t("Validação")}><select value={validation} onChange={e => setValidation(e.target.value)}><option value="">{t("Todas as referências")}</option><option value="validated">{t("Validadas")}</option><option value="pending_validation">{t("A validar")}</option></select></Field>{(query || source || validation) && <button className="text-link" onClick={reset}>{t("Limpar filtros")}</button>}</div>
    <div className="knowledge-grid"><section className="panel knowledge-list"><div className="operations-section-label" role="status">{items.length} {items.length === 1 ? t("referência encontrada") : t("referências encontradas")}</div>{items.map(k => <button key={k.id} className={item?.id === k.id ? 'selected' : ''} aria-pressed={item?.id === k.id} onClick={() => setSelected(k.id)}><Icon name="book" size={18}/><span><strong>{k.title}</strong><small>{k.source} · {k.status === 'validated' ? t("Validada") : t("A validar")}</small></span><Icon name="chevron" size={14}/></button>)}{!items.length && <Empty title={t("Nenhuma referência encontrada")} text={data.knowledge.length ? t("Tente outro termo ou ajuste os filtros.") : t("As referências autorizadas aparecerão aqui.")} action={data.knowledge.length ? <button className="small-button" onClick={reset}>{t("Limpar filtros")}</button> : undefined}/>}</section><section className="panel knowledge-detail">{item ? <><div className="operations-reference-heading"><span className={`pill ${item.status === 'validated' ? 'pill-green' : ''}`}>{item.status === 'validated' ? t("Referência validada") : t("Pendente de validação")}</span><ClassificationBadge value={item.classification}/></div><h2>{item.title}</h2><p className="knowledge-text">{item.text}</p><div className="source-reference"><Icon name="book"/><div><strong>{item.source}</strong><small>{item.section}{t(" · Versão ")}{item.version} · {item.classification}</small></div></div>{item.status !== 'validated' && <div className="warning-box"><Icon name="alert" size={18}/>{t("Esta referência precisa ser validada antes de orientar modelos de plano ou cálculos automáticos.")}</div>}<div className="operations-footnote"><Icon name="shield" size={17}/><span>{t("Considere a aplicabilidade desta fonte ao seu programa. Versões diferentes podem conter orientações diferentes.")}</span></div></> : <Empty title={t("Sua consulta começa pelas referências")} text={t("Use a busca e os filtros para encontrar uma fonte autorizada.")}/>}</section></div></div>;
}
export function TasksPage({ tab = 'deliverables', planIds, programId, embedded = false }: { tab?: string; planIds?: string[]; programId?: string; embedded?: boolean }) {
  const { data, refresh, notify, navigate } = useApp();
  const [active, setActive] = useState(tab), [modal, setModal] = useState(false), [selected, setSelected] = useState<Deliverable | undefined>(), [error, setError] = useState(''), [proposal, setProposal] = useState<Proposal | null>(null), [busyId, setBusyId] = useState('');
  const [query, setQuery] = useState(''), [focus, setFocus] = useState('all'), [scope, setScope] = useState(''), [mine, setMine] = useState(false);
  useEffect(() => { setActive(tab || 'deliverables'); setFocus('all'); }, [tab]);
  const include = (planId: string) => !planIds || planIds.includes(planId);
  const allDeliverables = data.deliverables.filter(d => include(d.planId)), allProposals = data.proposals.filter(p => include(p.planId));
  const planName = (id: string) => data.plans.find(p => p.id === id)?.name || t('Plano autorizado');
  const search = normalizeSearch;
  const now = today();
  const reset = () => { setQuery(''); setFocus('all'); setScope(''); setMine(false); };
  const deliverables = allDeliverables.filter(d => (!scope || d.planId === scope) && (!mine || d.ownerId === data.user.id) && search(`${d.title} ${planName(d.planId)} ${data.users.find(u => u.id === d.ownerId)?.name || ''} ${d.evidence}`).includes(search(query.trim())) && (focus === 'all' || focus === 'open' && d.status !== 'done' || focus === 'overdue' && !!d.dueDate && d.dueDate < now && d.status !== 'done' || focus === 'evidence' && !d.evidence.trim() || focus === 'done' && d.status === 'done' || focus === 'p1' && d.p1)).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.title.localeCompare(b.title, localeTag()));
  const proposals = allProposals.filter(p => (!scope || p.planId === scope) && (!mine || p.authorId === data.user.id) && search(`${p.title} ${p.explanation} ${planName(p.planId)}`).includes(search(query.trim())) && (focus === 'all' || p.status === focus)).sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.createdAt.localeCompare(a.createdAt));
  const complete = async (item: Deliverable) => {
    if (document.body.dataset.argusUnsaved === 'true') return setError(t("Salve ou descarte as alterações do editor antes de atualizar este entregável."));
    setBusyId(item.id); setError('');
    try { await post(`/plans/${item.planId}/lock`); await patch(`/deliverables/${item.id}`, { status: item.status === 'done' ? 'pending' : 'done' }); await refresh(); notify(item.status === 'done' ? t("Entregável reaberto.") : t("Entregável concluído.")); } catch (e) { setError(message(e)); } finally { setBusyId(''); }
  };
  const changeTab = (key: string) => { setActive(key); reset(); if (!embedded) navigate({ page: 'tasks', tab: key }); };
  const filters = active === 'proposals' ? [['all', 'Todas'], ['pending', 'A revisar'], ['applied', 'Aplicadas'], ['discarded', 'Descartadas']] : [['all', 'Todos'], ['open', 'Em aberto'], ['overdue', 'Em atraso'], ['p1', 'Expectativas P1'], ['evidence', 'Sem evidência'], ['done', 'Concluídos']];
  return <div className="operations-page">{!embedded && <><div className="page-heading"><div><span className="eyebrow">{t("DA ATENÇÃO À AÇÃO")}</span><h1>{t("Pendências")}</h1><p>{t("Priorize entregas, acompanhe riscos e revise mudanças dos seus planos.")}</p></div>{active === 'deliverables' && <button className="primary-button" disabled={!data.plans.some(p => include(p.id))} onClick={() => { setSelected(undefined); setModal(true); }}><Icon name="plus"/>{t("Novo entregável")}</button>}</div><nav className="workspace-tabs standalone-tabs" aria-label={t("Tipos de pendência")}>{[['deliverables','Entregáveis'],['risks','Riscos'],['proposals','Mudanças propostas']].map(([key, label]) => <button key={key} aria-current={active === key ? 'page' : undefined} className={active === key ? 'active' : ''} onClick={() => changeTab(key)}>{t(label)}{key === 'deliverables' ? t(" ({0} em aberto)", [allDeliverables.filter(d => d.status !== 'done').length]) : key === 'proposals' ? t(" ({0} a revisar)", [allProposals.filter(p => p.status === 'pending').length]) : ''}</button>)}</nav></>}
  {active === 'risks' ? <RiskManagementPage programId={programId} planId={!programId && planIds?.length === 1 ? planIds[0] : undefined} embedded/> : <>
  <ErrorBox error={error}/><section className="panel"><div className="section-heading"><div><h2>{active === 'proposals' ? t("Mudanças para decidir") : t("Entregas e evidências")}</h2><p className="operations-description">{active === 'proposals' ? t("Compare as diferenças antes de aplicar. Cada aplicação cria uma versão registrada.") : t("As entregas em aberto aparecem primeiro, do prazo mais próximo ao mais distante.")}</p></div>{embedded && active === 'deliverables' && <button className="primary-button small" disabled={!data.plans.some(p => include(p.id))} onClick={() => { setSelected(undefined); setModal(true); }}><Icon name="plus" size={16}/>{t("Novo entregável")}</button>}</div>
  <div className="operations-filter-chips" aria-label={t("Filtrar pendências")}>{filters.map(([key, label]) => <button key={key} aria-pressed={focus === key} onClick={() => setFocus(key)}>{t(label)}</button>)}</div>
  <div className="operations-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar pendências")} placeholder={active === 'proposals' ? t("Buscar título ou plano") : t("Buscar entrega, responsável ou plano")} value={query} onChange={e => setQuery(e.target.value)}/></div><Field label={t("Plano")}><select value={scope} onChange={e => setScope(e.target.value)}><option value="">{t("Todos os planos")}</option>{data.plans.filter(p => include(p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><label className="operations-mine"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)}/>{active === 'proposals' ? t("Minhas propostas") : t("Sob minha responsabilidade")}</label>{(query || focus !== 'all' || scope || mine) && <button className="text-link" onClick={reset}>{t("Limpar filtros")}</button>}</div>
  <p className="operations-result-count" role="status">{active === 'proposals' ? t("{0} de {1} propostas", [proposals.length, allProposals.length]) : t("{0} de {1} entregáveis", [deliverables.length, allDeliverables.length])}</p>
  {active === 'deliverables' && (deliverables.length ? <div className="table-scroll"><table><thead><tr><th>{t("Entregável / plano")}</th><th>{t("Responsável")}</th><th>{t("Prazo")}</th><th>{t("Situação")}</th><th>{t("Prioridade")}</th><th>{t("Evidência")}</th><th>{t("Ações")}</th></tr></thead><tbody>{deliverables.map(d => <tr key={d.id}><td><strong>{d.title}</strong><button className="text-button subtext" onClick={() => navigate({ page: 'plan', id: d.planId })}>{planName(d.planId)}</button></td><td>{data.users.find(u => u.id === d.ownerId)?.name || (t("Não definido"))}</td><td><span className={d.dueDate && d.dueDate < now && d.status !== 'done' ? 'danger' : ''}>{fmtDate(d.dueDate)}</span>{d.dueDate && d.dueDate < now && d.status !== 'done' && <small className="danger">{t("Em atraso")}</small>}</td><td><span className={`pill ${d.status === 'done' ? 'pill-green' : ''}`}>{d.status === 'done' ? t("Concluído") : d.status === 'in_progress' ? t("Em andamento") : t("Pendente")}</span></td><td>{d.p1 ? <span className="pill pill-red">{t("Expectativa P1")}</span> : t("Regular")}</td><td>{d.evidence ? /^https?:\/\//i.test(d.evidence) ? <a className="text-link" href={d.evidence} target="_blank" rel="noreferrer">{t("Ver evidência")}<Icon name="export" size={13}/></a> : <span>{d.evidence}</span> : <span className="muted">{t("A registrar")}</span>}</td><td><div className="button-row"><button className="small-button" onClick={() => { setSelected(d); setModal(true); }}>{t("Editar")}</button><button className="small-button" disabled={!!busyId} aria-label={d.status === 'done' ? t("Reabrir {0}", [d.title]) : t("Concluir {0}", [d.title])} onClick={() => complete(d)}><Icon name={d.status === 'done' ? 'history' : 'check'} size={15}/>{busyId === d.id ? t("Atualizando…") : d.status === 'done' ? t("Reabrir") : t("Concluir")}</button></div></td></tr>)}</tbody></table></div> : <Empty title={allDeliverables.length ? t("Nenhum entregável com estes filtros") : t("Organize a próxima entrega")} text={allDeliverables.length ? t("Ajuste a busca ou volte a exibir todos os entregáveis.") : t("Registre o responsável, o prazo e a evidência para acompanhar o compromisso.")} action={allDeliverables.length ? <button className="secondary-button" onClick={reset}>{t("Limpar filtros")}</button> : <button className="primary-button" disabled={!data.plans.some(p => include(p.id))} onClick={() => { setSelected(undefined); setModal(true); }}>{t("Novo entregável")}</button>}/>)}
  {active === 'proposals' && <div className="proposal-list">{proposals.map(p => <article className="proposal-summary" key={p.id}><span className="icon-tile"><Icon name="changes"/></span><div><h3>{p.title}</h3><p>{p.explanation}</p><small>{planName(p.planId)}{t(" · Versão ")}{p.baseVersion} · {fmtTime(p.createdAt)}</small><span className={`pill ${p.status === 'applied' ? 'pill-green' : ''}`}>{p.status === 'pending' ? t("Aguardando decisão") : p.status === 'applied' ? t("Aplicada") : t("Descartada")}</span></div><button className="small-button" onClick={() => setProposal(p)}>{p.status === 'pending' ? t("Comparar e decidir") : t("Ver decisão")}<Icon name="arrow" size={14}/></button></article>)}{!proposals.length && <Empty title={allProposals.length ? t("Nenhuma proposta com estes filtros") : t("Nenhuma mudança aguardando revisão")} text={allProposals.length ? t("Altere os filtros para consultar outras decisões.") : t("Mudanças propostas ficam aqui para sua análise antes de serem aplicadas.")} action={allProposals.length ? <button className="secondary-button" onClick={reset}>{t("Limpar filtros")}</button> : undefined}/>}</div>}
  </section></>}
  {modal && <WorkItemDialog kind="deliverable" selected={selected} planIds={planIds} onClose={() => setModal(false)} onSaved={async () => { await refresh(); setModal(false); notify(t("Entregável salvo.")); }}/>} {proposal && <Modal title={t("Comparar e decidir mudança")} onClose={() => setProposal(null)} wide><ProposalView proposal={proposal} onApplied={() => setProposal(null)}/></Modal>}
  </div>;
}
function WorkItemDialog({ kind, selected, planIds, onClose, onSaved }: { kind: 'deliverable' | 'risk'; selected?: Deliverable | Risk; planIds?: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const { data } = useApp(); const plans = data.plans.filter(p => !planIds || planIds.includes(p.id));
  const [value, setValue] = useState<any>(copy(selected || (kind === 'risk' ? { planId: plans[0]?.id || '', title: '', description: '', ownerId: data.user.id, severity: 'medium', status: 'open', dueDate: today(), action: '', oprCardId: '' } : { planId: plans[0]?.id || '', title: '', ownerId: data.user.id, dueDate: today(), status: 'pending', p1: false, evidence: '', comment: '', eventId: '' }))), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const original = useRef(copy(value)), dirty = JSON.stringify(original.current) !== JSON.stringify(value);
  useEffect(() => { document.body.dataset.argusWorkUnsaved = dirty ? 'true' : ''; const before = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', before); return () => { document.body.dataset.argusWorkUnsaved = ''; window.removeEventListener('beforeunload', before); }; }, [dirty]);
  const close = () => { if (busy || dirty && !window.confirm(t("Descartar as alterações deste entregável?"))) return; onClose(); };
  const set = (key: string, val: unknown) => setValue((old: any) => ({ ...old, [key]: val }));
  const plan = plans.find(p => p.id === value.planId);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { await post(`/plans/${value.planId}/lock`); if (selected) await patch(`/${kind === 'risk' ? 'risks' : 'deliverables'}/${selected.id}`, value); else await post(`/${kind === 'risk' ? 'risks' : 'deliverables'}`, value); await onSaved(); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  return <Modal title={kind === 'risk' ? selected ? t("Editar risco") : t("Registrar risco") : selected ? t("Editar entregável") : t("Registrar entregável")} onClose={close}><form onSubmit={submit}><div className="form-grid"><Field label={t("Título")} full><input required autoFocus value={value.title} onChange={e => set('title', e.target.value)}/></Field><Field label={t("Plano de origem")} full><select required disabled={!!selected} value={value.planId} onChange={e => set('planId', e.target.value)}>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label={t("Responsável")}><select required value={value.ownerId} onChange={e => set('ownerId', e.target.value)}>{data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field><Field label={t("Prazo")}><input type="date" required value={value.dueDate} onChange={e => set('dueDate', e.target.value)}/></Field><Field label={t("Estado")}><select value={value.status} onChange={e => set('status', e.target.value)}>{(kind === 'risk' ? [['open','Aberto'],['mitigated','Mitigado'],['closed','Fechado']] : [['pending','Pendente'],['in_progress','Em andamento'],['done','Concluído']]).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></Field>{kind === 'risk' ? <><Field label={t("Prioridade")}><select value={value.severity} onChange={e => set('severity', e.target.value)}><option value="low">{t("Baixa")}</option><option value="medium">{t("Média")}</option><option value="high">{t("Alta")}</option></select></Field><Field label={t("Descrição")} full><textarea value={value.description} onChange={e => set('description', e.target.value)} rows={2}/></Field><Field label={t("Ação de recuperação")} full><textarea value={value.action} onChange={e => set('action', e.target.value)} rows={2}/></Field><Field label={t("Vincular à OPR")} full><select value={value.oprCardId || ''} onChange={e => set('oprCardId', e.target.value)}><option value="">{t("Selecionar depois")}</option>{plan?.document.oprCards.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field></> : <><Field label={t("Marco relacionado")}><select value={value.eventId || ''} onChange={e => set('eventId', e.target.value)}><option value="">{t("Sem marco")}</option>{plan?.document.events.map(event => <option key={event.id} value={event.id}>{event.label}</option>)}</select></Field><label className="checkbox-field"><input type="checkbox" checked={value.p1} onChange={e => set('p1', e.target.checked)}/>{t("Expectativa P1")}</label><Field label={t("Evidência (link ou referência)")} full><input value={value.evidence} onChange={e => set('evidence', e.target.value)} placeholder={t("Documento, número de referência ou URL")}/></Field><Field label={t("Observações")} full><textarea value={value.comment} onChange={e => set('comment', e.target.value)} rows={2}/></Field></>}</div><ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" disabled={busy} onClick={close}>{t("Cancelar")}</button><button className="primary-button" disabled={busy || !value.planId}>{busy ? t("Salvando…") : t("Salvar registro")}</button></footer></form></Modal>;
}
export function ProposalView({ proposal, onApplied }: { proposal: Proposal; onApplied?: () => void }) {
  const { refresh, notify, navigate } = useApp(); const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const apply = async () => { if (document.body.dataset.argusUnsaved === 'true') return setError(t("Salve ou descarte as alterações locais do editor antes de aplicar esta proposta.")); if (!window.confirm(t("Aplicar os itens desta proposta em uma nova versão do plano? As permissões e a versão atual serão revalidadas."))) return; setBusy(true); try { await post(`/plans/${proposal.planId}/lock`); await post(`/proposals/${proposal.id}/apply`, { expectedVersion: proposal.baseVersion }); await refresh(); window.dispatchEvent(new CustomEvent('argus:plan-changed', { detail: proposal.planId })); notify(t("Proposta aplicada e registrada no histórico.")); onApplied?.(); } catch (e) { setError(message(e)); } finally { setBusy(false); } };
  const discard = async () => { try { await post(`/proposals/${proposal.id}/discard`); await refresh(); notify(t("Proposta descartada.")); onApplied?.(); } catch (e) { setError(message(e)); } };
  return <section className="proposal-detail"><h3>{proposal.title}</h3><p>{proposal.explanation}</p><span className="pill">{t("Versão de origem: ")}{proposal.baseVersion}</span><ul>{proposal.diff.map((line, i) => <li key={i}>{line}</li>)}</ul><ErrorBox error={error}/><div className="button-row"><button className="secondary-button small" onClick={() => navigate({ page: 'plan', id: proposal.planId })}>{t("Abrir plano")}</button>{proposal.status === 'pending' && <><button className="secondary-button small" disabled={busy} onClick={discard}>{t("Descartar")}</button><button className="primary-button small" disabled={busy} onClick={apply}>{busy ? t("Aplicando…") : t("Confirmar e aplicar")}</button></>}</div></section>;
}
type AssistantSession = { query: string; suggestedQuestion?: { display: string; canonical: string }; conversation: { query: string; reply: AssistantReply }[]; error: string };
const emptyAssistantSession = (): AssistantSession => ({ query: '', conversation: [], error: '' });
const assistantScopeKey = (scope: string) => scope ? `plan:${scope}` : 'knowledge';

export function AssistantPanel({ planId, onClose }: { planId?: string; onClose: () => void }) {
  const { data, refresh, navigate, notify, importFile } = useApp();
  const [workflowTab, setWorkflowTab] = useState<AssistantWorkflowTab>('chat'), [workflowBusy, setWorkflowBusy] = useState(false);
  const workflowDirty = useRef(false);
  const [scope, setScope] = useState(planId || '');
  const [sessions, setSessions] = useState<Record<string, AssistantSession>>({});
  const [busy, setBusy] = useState(false);
  const { query, suggestedQuestion, conversation, error } = sessions[assistantScopeKey(scope)] || emptyAssistantSession();
  const selectedPlan = data.plans.find(plan => plan.id === scope);
  const available = !scope || !!selectedPlan;
  const panel = useRef<HTMLElement>(null), conversationPanel = useRef<HTMLDivElement>(null), latestEntry = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const mounted = useRef(true), composing = useRef(false);
  // A synchronous guard also covers two submits before React's next render.
  const request = useRef<{ scope: string } | null>(null);
  const updateSession = (target: string, update: (old: AssistantSession) => AssistantSession) => {
    const key = assistantScopeKey(target);
    setSessions(old => ({ ...old, [key]: update(old[key] || emptyAssistantSession()) }));
  };
  const hasDrafts = Object.values(sessions).some(session => session.query.trim());
  const confirmLeaving = (action: string) => workflowDirty.current
    ? window.confirm(t("{0} e descartar o briefing e as perguntas não enviadas?", [t(action)]))
    : !hasDrafts || window.confirm(t("{0} e descartar as perguntas não enviadas de todos os escopos?", [t(action)]));
  const close = () => { if (!workflowBusy && confirmLeaving('Fechar o assistente')) closeRef.current(); };
  const safeClose = useRef(close); safeClose.current = close;
  useEffect(() => {
    mounted.current = true;
    const previous = document.activeElement as HTMLElement | null;
    (panel.current?.querySelector('textarea') as HTMLElement | null)?.focus();
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || composing.current) return;
      if (e.key === 'Escape' && panel.current?.contains(e.target as Node)) { e.preventDefault(); e.stopPropagation(); safeClose.current(); }
    };
    document.addEventListener('keydown', listener);
    return () => {
      mounted.current = false; request.current = null;
      document.removeEventListener('keydown', listener);
      if (previous && previous.isConnected !== false) previous.focus();
      else document.querySelector<HTMLButtonElement>('.assistant-launcher')?.focus();
    };
  }, []);
  useEffect(() => {
    if (!busy && workflowTab === 'chat') {
      const container = conversationPanel.current;
      if (container) container.scrollTop = latestEntry.current
        ? Math.max(0, container.scrollTop + latestEntry.current.getBoundingClientRect().top - container.getBoundingClientRect().top - 16)
        : 0;
      if (panel.current?.contains(document.activeElement)) panel.current.querySelector<HTMLTextAreaElement>('textarea')?.focus();
    }
  }, [scope, conversation.length, busy, workflowTab]);
  const changeScope = (next: string) => {
    if (request.current || composing.current || next && !data.plans.some(plan => plan.id === next)) return;
    setScope(next);
  };
  const newConversation = () => {
    if (request.current || composing.current) return;
    if (query.trim() && !window.confirm(t("Iniciar nova conversa neste escopo e descartar a pergunta não enviada?"))) return;
    updateSession(scope, emptyAssistantSession);
    panel.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  };
  const suggest = (canonical: string) => {
    const text = t(canonical);
    if (request.current || composing.current) return;
    if (query.trim() && query !== text && !window.confirm(t("Substituir a pergunta não enviada por esta sugestão?"))) return;
    updateSession(scope, old => ({ ...old, query: text, suggestedQuestion: { display: text, canonical }, error: '' }));
    panel.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  };
  const ask = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim() || request.current || composing.current) return;
    if (!available) { updateSession(scope, old => ({ ...old, error: t('O plano selecionado não está disponível. Escolha outro escopo para consultar.') })); return; }
    const pending = { scope }, text = query.trim();
    // Only an unchanged suggestion sends its canonical Portuguese query to the local engine.
    const engineQuery = suggestedQuestion && text === suggestedQuestion.display.trim() ? suggestedQuestion.canonical : text;
    request.current = pending; setBusy(true);
    updateSession(scope, old => ({ ...old, error: '' }));
    try {
      const reply = await post<AssistantReply>('/assistant', { query: engineQuery, planId: pending.scope || undefined });
      if (!mounted.current || request.current !== pending) return;
      updateSession(pending.scope, old => ({ ...old, conversation: [...old.conversation, { query: text, reply }], query: '', suggestedQuestion: undefined, error: '' }));
      // A refresh failure must not turn a received proposal into a retryable question.
      if (reply.proposal) {
        try { await refresh(); } catch (e) { if (mounted.current) notify(t("Proposta recebida, mas não foi possível atualizar as pendências: {0}", [message(e)]), 'error'); }
      }
    } catch (e) {
      const explanation = e instanceof TypeError && /fetch|network|load failed/i.test(e.message)
        ? t('Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.')
        : message(e);
      if (mounted.current && request.current === pending) updateSession(pending.scope, old => ({ ...old, error: explanation }));
    } finally {
      if (mounted.current && request.current === pending) { request.current = null; setBusy(false); }
    }
  };
  const openSource = (target: Route) => {
    if (request.current || !confirmLeaving('Abrir a fonte')) return;
    if (navigate(target) === true) closeRef.current();
  };
  const suggestions = scope
    ? ['Resuma o plano salvo.', 'Quero alterar a data do SOP.', 'Altere o nome de uma atividade existente.', 'Quais são os riscos do plano?', 'Liste os entregáveis pendentes.', 'Quais são os próximos marcos?', 'Diagnóstico e próximos passos do plano.', 'Quais critérios de governança precisam de atenção?']
    : ['O que é SHRM?', 'Qual a diferença entre milestone e review?', 'Como os planos contribuintes se integram?', 'Como construir um plano e conduzir todo o processo?'];
  const suggestionButtons = <div className={`assistant-suggestions${conversation.length ? ' assistant-followups' : ''}`} aria-label={conversation.length ? t("Próximas perguntas") : t("Sugestões de perguntas")}>{suggestions.map(text => <button type="button" disabled={busy || !available} key={text} onClick={() => suggest(text)}>{t(text)}<Icon name="arrow" size={14}/></button>)}</div>;
  return <section id="assistant-chat-window" ref={panel} className="assistant-panel operations-assistant assistant-chat-window" role="dialog" aria-label={t("Assistente {0}", [ASSISTANT_NAME])}>
    <header><span className="icon-tile"><Icon name="spark"/></span><div className="assistant-heading"><h2>{t("Assistente ")}{ASSISTANT_NAME}</h2><small>{data.capabilities.ai.enabled ? t("IA corporativa habilitada · consultas locais") : t("Consulta local · sem modelo corporativo")}</small></div><button type="button" className="icon-button" disabled={workflowBusy} aria-label={t("Fechar assistente {0}", [ASSISTANT_NAME])} onClick={close}><Icon name="close"/></button></header>
    <nav className="assistant-workflow-tabs" aria-label={t('Etapas do assistente')}>
      {([['chat','Conversar'],['find','Encontrar plano'],['draft','Criar plano']] as const).map(([tab,label]) => <button type="button" key={tab} disabled={busy || workflowBusy} aria-pressed={workflowTab === tab} onClick={() => setWorkflowTab(tab)}>{t(label)}</button>)}
      <button type="button" disabled={busy || workflowBusy} onClick={() => { if (!confirmLeaving('Importar arquivo')) return; closeRef.current(); importFile(); }}>{t('Importar arquivo')}</button>
    </nav>
    <AssistantWorkflow tab={workflowTab} initialPlanId={planId} onDirty={value => { workflowDirty.current = value; }} onBusy={setWorkflowBusy} onSelectPlan={id => { changeScope(id); setWorkflowTab('chat'); }} onUseReference={() => setWorkflowTab('draft')} onOpenPlan={id => openSource({ page: 'plan', id })}/>
    <div className="assistant-chat-flow" hidden={workflowTab !== 'chat'}>
    <div className="assistant-scope"><div className="assistant-scope-actions"><label>{t("Consultar ou editar")}<select aria-label={t("Escopo da consulta")} disabled={busy} value={scope} onChange={e => changeScope(e.target.value)}><option value="">{t("Base de conhecimento")}</option>{scope && !selectedPlan && <option value={scope}>{t("Plano indisponível")}</option>}{data.plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label><button type="button" className="small-button" disabled={busy} onClick={newConversation}><Icon name="plus" size={15}/>{t("Nova conversa")}</button></div>
      <details><summary>{t("Como funciona")}</summary>
        <small>{scope ? t("Respostas usam a versão salva; alterações não salvas no editor não entram na resposta. Peça uma alteração específica; a IA prepara uma proposta para você comparar e confirmar.") : t("Selecione um plano salvo para pedir alterações, ou consulte a base de conhecimento.")}</small>
        <small>{t("Sessão por escopo até fechar o painel. Consultas independentes, sem envio do histórico.")}</small>
      </details>
    </div>
    <div key={scope} ref={conversationPanel} className="assistant-conversation" role="log" aria-label={t("Conversa com {0} · {1}", [ASSISTANT_NAME, selectedPlan?.name || (scope ? t('Plano indisponível') : t('Base de conhecimento'))])} aria-live="polite" aria-relevant="additions" aria-busy={busy}>
      {!conversation.length && <div className="assistant-welcome"><div className="argus-eye"><svg viewBox="0 0 42 26" aria-hidden="true"><path d="M2 13s7-11 19-11 19 11 19 11-7 11-19 11S2 13 2 13Z"/><circle cx="21" cy="13" r="6"/><circle cx="21" cy="13" r="2"/></svg></div><h3>{t("Uma boa decisão começa com contexto.")}</h3><p>{scope ? t("Consulte o plano ou peça uma alteração. A proposta mostra as diferenças antes de criar uma nova versão.") : t("Escolha um plano para consultar ou editar; a base de conhecimento responde perguntas gerais.")}</p>{!data.capabilities.ai.enabled && <div className="subtle-banner">{t("Resumos de planos salvos e consultas ao catálogo estão disponíveis localmente. Interpretações por IA corporativa dependem de sua ativação.")}</div>}{suggestionButtons}</div>}
      {conversation.map((entry, index) => <article ref={index === conversation.length - 1 ? latestEntry : undefined} className="conversation-entry" key={index} aria-label={t("Consulta {0}", [index + 1])}><p className="user-message">{entry.query}</p><div className="assistant-message"><span className="reply-mode">{entry.reply.mode === 'rules-only' ? t("Consulta local · sem execução de modelo") : t("Resposta da IA corporativa")}</span><AssistantContent answer={entry.reply.answer}/>
        {entry.reply.sources.length > 0 && <><strong className="operations-section-label">{t("Fontes da resposta")}</strong><div className="source-chips">{entry.reply.sources.map((source, i) => {
          const plan = source.planId ? data.plans.find(plan => plan.id === source.planId) : undefined;
          const reference = !source.planId ? data.knowledge.find(item => item.title === source.title && item.source === source.source && item.section === source.section && item.version === source.version) : undefined;
          const target: Route | undefined = plan ? { page: 'plan', id: plan.id } : reference ? { page: 'knowledge', id: reference.id } : undefined;
          const label = plan ? t('Abrir plano salvo: {0}', [plan.name]) : t('Abrir referência: {0}', [source.title]);
          return target ? <button type="button" disabled={busy} className="operations-source-button" key={i} aria-label={label} onClick={() => openSource(target)}><span><Icon name={plan ? 'plans' : 'book'} size={14}/>{source.title}<Icon name="arrow" size={13}/></span><small>{source.source} · {source.section} · {source.version}</small>{plan && <small>{t("Abrir plano salvo · fonte: ")}{source.version}</small>}</button> : source.excerpt ? <details className="operations-source-excerpt" key={i}><summary><Icon name="book" size={14}/>{source.title}</summary><small>{source.source} · {source.section} · {source.version}</small><p>{source.excerpt}</p>{source.extractionMethod === 'pdf-ocr-local' && <small>{t("Texto extraído por OCR; confira o documento original e o diagrama.")}</small>}</details> : <span key={i}><Icon name="book" size={13}/>{source.title}<small>{source.source} · {source.section} · {source.version}</small><small>{t("Fonte indisponível para navegação")}</small></span>;
        })}</div></>}
        {entry.reply.proposal && <ProposalView proposal={entry.reply.proposal}/>}</div></article>)}
      {conversation.length > 0 && suggestionButtons}
      {busy && <p className="loading-copy" role="status">{t("Consultando as fontes autorizadas…")}</p>}
    </div>
    {error && <div className="assistant-error"><ErrorBox error={error}/><p>{t("Sua pergunta foi preservada. Confira o texto e tente enviar novamente.")}</p></div>}
    <form className="assistant-input" onSubmit={ask}><textarea autoFocus disabled={busy} aria-label={t("Pergunta ao assistente {0}", [ASSISTANT_NAME])} placeholder={scope ? t("Pergunte ou peça uma alteração no plano salvo…") : t("Pergunte sobre termos e regras do PDP…")} value={query} onChange={e => { if (!request.current) updateSession(scope, old => ({ ...old, query: e.target.value, suggestedQuestion: undefined, error: '' })); }} rows={2} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229 && !composing.current) { e.preventDefault(); void ask(e); } }}/><button type="submit" className="primary-button" disabled={busy || !available || !query.trim()} aria-label={error ? t("Tentar enviar pergunta novamente") : t("Enviar pergunta")}><Icon name="send" size={19}/></button></form>
    <footer>{t("Enter envia · Shift + Enter quebra a linha. Confira as fontes; edições exigem confirmação.")}</footer>
    </div>
  </section>;
}
export function NotificationsPage({ embedded = false, onNavigate }: { embedded?: boolean; onNavigate?: () => void }) {
  const { data, refresh, navigate } = useApp(); const [error, setError] = useState('');
  const read = async (id: string) => { try { await patch(`/notifications/${id}`, { read: true }); await refresh(); } catch (e) { setError(message(e)); } };
  return <>{!embedded && <div className="page-heading"><div><span className="eyebrow">{t("SEU ESPAÇO DE TRABALHO")}</span><h1>{t("Notificações")}</h1><p>{t("Mudanças e pendências dos seus planos.")}</p></div></div>}<AccessRequestsPanel onNavigate={onNavigate}/><ErrorBox error={error}/><section className="panel notification-list">{data.notifications.map(n => <article key={n.id} className={!n.read ? 'unread' : ''}><span className="icon-tile"><Icon name="bell"/></span><div><h3>{n.title}</h3><p>{n.message}</p><small>{fmtTime(n.createdAt)}</small></div><div className="button-row">{n.planId && <button className="small-button" onClick={() => { navigate({ page: 'plan', id: n.planId }); onNavigate?.(); }}>{t("Abrir plano")}</button>}{!n.read && <button className="text-link" onClick={() => read(n.id)}>{t("Marcar como lida")}</button>}</div></article>)}{!data.notifications.length && <Empty title={t("Nenhuma notificação")} text={t("Novas mudanças e pedidos aparecerão aqui.")}/>}</section></>;
}
export function AuditPage() {
  const { data } = useApp();
  return <div className="operations-page"><div className="page-heading"><div><span className="eyebrow">{t("DECISÕES COM RASTREABILIDADE")}</span><h1>{t("Histórico e auditoria")}</h1><p>{t("Entenda o que mudou, quem alterou e como cada decisão foi registrada.")}</p></div></div><div className="operations-audit-scope"><Icon name="shield" size={24}/><div><strong>{t("Seu histórico autorizado")}</strong><p>{t("Filtre por plano, período, autor e origem. Abra um registro para comparar os valores anteriores e posteriores quando disponíveis.")}</p></div></div><AuditPanel/>{data.user.admin && <details className="panel environment-panel operations-environment"><summary>{t("Diagnóstico do ambiente")}</summary><div className="environment-grid"><span>{t("Ambiente")}<strong>{data.capabilities.demo ? t("Demonstração local") : t("Corporativo")}</strong></span><span>{t("Persistência")}<strong>{data.capabilities.storage}</strong></span><span>{t("Assistente")}<strong>{data.capabilities.ai.enabled ? t("Model Serving configurado") : t("Catálogo local")}</strong></span></div>{data.capabilities.warnings.map((warning,i) => <p className="warning-box" key={i}>{warning}</p>)}</details>}</div>;
}
