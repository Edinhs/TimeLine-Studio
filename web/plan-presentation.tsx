import { t, getLocale } from './i18n';
import { useEffect, useRef, useState } from 'react';
import type { Plan, Rag } from '../shared/types';
import type { ComponentReport, PlanPresentation, PresentationSources, ReportSection, ReportTopic } from '../shared/opr-types';
import { REPORT_TOPICS, defaultReport, presentationPages, reportFor, saveComponentReport } from '../shared/opr';
import { Empty, Field, Icon, Modal } from './ui';
import { presentationSettings } from '../shared/presentation-layout';
import { PresentationCover, PresentationOverview, PresentationComponent } from './presentation-slides';
import { defaultSlideScene, presentationSlideScene, saveSlideScene } from '../shared/slide-scene';
import { SlideCanvas, SlideEditor } from './slide-editor';
import './plan-presentation.css';
import './presentation-template.css';
export interface PresentationViewProps {
  plan: Plan;
  editing: boolean;
  update: (presentation: PlanPresentation) => void;
  onExport: (componentId?: string) => void;
  exporting?: boolean;
  dirty?: boolean;
  sources?: PresentationSources;
}
const TOPICS: { value: ReportTopic; label: string }[] = [
  { value: 'schedule', label: 'Cronograma' }, { value: 'sourcing', label: 'Sourcing' },
  { value: 'mechanical', label: 'Desenvolvimento mecânico' }, { value: 'software', label: 'Software' },
  { value: 'hardware', label: 'Hardware' }, { value: 'validation', label: 'Validação' },
  { value: 'requirements', label: 'Requisitos funcionais' }, { value: 'custom', label: 'Personalizado' },
];
const RAG_LABELS: Record<Rag, string> = { green: 'Em dia', orange: 'Atenção', red: 'Risco', none: 'Não avaliado' };
export function PresentationView({ plan, editing, update, onExport, exporting = false, dirty = false, sources }: PresentationViewProps) {
  const locale = sources?.locale ?? getLocale();
  const localizedSources = { ...sources, locale };
  const components = [...plan.document.components].sort((a, b) => a.order - b.order);
  const [selected, setSelected] = useState(components[0]?.id || '');
  const [imageError, setImageError] = useState('');
  const [previewKind, setPreviewKind] = useState<'cover' | 'overview' | 'component'>('component');
  const [presenting, setPresenting] = useState(false);
  const [visualEditor, setVisualEditor] = useState(true);
  const latest = useRef({ plan, editing, selected }); latest.current = { plan, editing, selected };
  useEffect(() => { if (!components.some(item => item.id === selected)) setSelected(components[0]?.id || ''); }, [selected, plan.document.components]);
  const component = components.find(item => item.id === selected) || components[0];
  const id = component?.id || '';
  const presentation = plan.document.presentation || { reports: [] };
  const report = component ? reportFor(plan, id) : defaultReport('');
  const page = presentationPages(plan, localizedSources).find(item => item.componentId === id);
  const visible = page?.sections.filter(item => item.visible) || [];
  const activities = plan.document.activities.filter(item => item.componentId === id).sort((a, b) => a.lane - b.lane);
  const risks = (sources?.risks || []).filter(item => item.planId === plan.id);
  const deliverables = (sources?.deliverables || []).filter(item => item.planId === plan.id);
  const settings = presentationSettings(plan, locale), accent = settings.accentColor;
  const slides = [
    ...(settings.includeCover ? [{ key: 'cover', label: t('Capa'), kind: 'cover' as const }] : []),
    ...(settings.includeOverview ? [{ key: 'overview', label: t('Cronograma geral'), kind: 'overview' as const }] : []),
    ...components.map(item => ({ key: item.id, label: item.name, kind: 'component' as const })),
  ];
  const activeSlide = slides.findIndex(item => item.key === (previewKind === 'component' ? id : previewKind));
  const showSlide = (index: number) => {
    const next = slides[index]; if (!next) return;
    setPreviewKind(next.kind); if (next.kind === 'component') setSelected(next.key);
    setImageError('');
  };
  useEffect(() => {
    if (previewKind === 'cover' && !settings.includeCover || previewKind === 'overview' && !settings.includeOverview) setPreviewKind('component');
  }, [previewKind, settings.includeCover, settings.includeOverview]);
  useEffect(() => {
    if (!presenting) return;
    const handle = (event: KeyboardEvent) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || (event.target as HTMLElement)?.matches('input,textarea,select')) return;
      event.preventDefault(); showSlide(activeSlide + (event.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle);
  }, [presenting, activeSlide, slides.length]);
  const mutate = (next: ComponentReport) => { if (editing) update(saveComponentReport(plan.document, next)); };
  const customize = (patch: Partial<PlanPresentation>) => { if (editing) update({ ...presentation, ...patch }); };
  const sectionChange = (sectionId: string, patch: Partial<ReportSection>) => mutate({ ...report, sections: report.sections.map(item => item.id === sectionId ? { ...item, ...patch } : item) });
  const toggleId = (values: string[] | undefined, value: string, checked: boolean) => checked ? [...new Set([...(values || []), value])] : (values || []).filter(item => item !== value);
  const move = (index: number, delta: number) => {
    const sections = [...report.sections], destination = index + delta;
    if (index < 1 || destination < 1 || destination >= sections.length) return;
    [sections[index], sections[destination]] = [sections[destination], sections[index]];
    mutate({ ...report, sections });
  };
  const add = () => {
    if (report.sections.length >= 8) return;
    mutate({ ...report, sections: [...report.sections, { id: crypto.randomUUID(), topic: 'custom', title: 'Informações adicionais', mode: 'manual', text: '', status: 'none', visible: true }] });
  };
  const imageUpload = (file: File | undefined, sectionId: string) => {
    setImageError(''); if (!file || !editing) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 400 * 1024) { setImageError('Use uma imagem PNG ou JPEG de até 400 KB.'); return; }
    const originalPlanId = plan.id, originalComponentId = id;
    const reader = new FileReader();
    reader.onerror = () => setImageError('Não foi possível ler a imagem. Tente novamente.');
    reader.onload = () => {
      const current = latest.current;
      if (!current.editing || current.plan.id !== originalPlanId || current.selected !== originalComponentId || typeof reader.result !== 'string') return;
      const currentReport = reportFor(current.plan, originalComponentId);
      if (!currentReport.sections.some(item => item.id === sectionId)) return;
      update(saveComponentReport(current.plan.document, { ...currentReport, sections: currentReport.sections.map(item => item.id === sectionId ? { ...item, image: reader.result as string } : item) }));
    };
    reader.readAsDataURL(file);
  };
  const canExport = !!component && !dirty && !exporting;
  const slideId=previewKind==='component'?`component:${id}`:previewKind;
  const baseScene=component?defaultSlideScene(plan,slideId,localizedSources):undefined;
  const scene=baseScene?presentationSlideScene(plan,slideId,localizedSources):undefined;
  const customized=!!presentation.slideEdits?.some(edit=>edit.slideId===slideId);
  const slidePreview = scene && customized ? <SlideCanvas plan={plan} scene={scene} baseScene={baseScene} locale={locale} editing={false}/> : previewKind === 'cover' ? <PresentationCover plan={plan} locale={locale}/> : previewKind === 'overview' ? <PresentationOverview plan={plan} locale={locale}/> : page ? <PresentationComponent plan={plan} locale={locale} page={page} report={report} dirty={dirty}/> : null;
  const slideControls = <div className="report-slide-controls"><button className="small-button" aria-label={t("Slide anterior")} disabled={activeSlide <= 0} onClick={() => showSlide(activeSlide - 1)}>←</button><span role="status">{t("Slide ")}{activeSlide + 1}{t(" de ")}{slides.length} · {slides[activeSlide]?.label}</span><button className="small-button" aria-label={t("Próximo slide")} disabled={activeSlide >= slides.length - 1} onClick={() => showSlide(activeSlide + 1)}>→</button></div>;
  return <section className="plan-presentation" aria-label={t("Apresentação do plano")}>
    <div className="report-toolbar">
      <div><h2>{t("Apresentação")}</h2><p>{t("Modelo Stellantis · capa, cronograma geral e One Page Report por componente.")}</p></div>
      <div className="report-export-actions"><button className="small-button" disabled={!component} onClick={() => setPresenting(true)}><Icon name="file" size={15}/>{t(" Apresentar")}</button><button className="small-button" disabled={!canExport} onClick={() => onExport(id)}><Icon name="export" size={15}/>{t(" Exportar componente")}</button><button className="primary-button" disabled={!canExport} onClick={() => onExport()}>{exporting ? t("Preparando…") : t("Exportar apresentação")}</button></div>
    </div>
    {dirty && <p className="report-save-hint" role="status">{t("Salve a nova versão para exportar esta prévia atualizada.")}</p>}
    {customized && <p className="report-save-hint">{t("Este slide possui objetos personalizados. Os demais continuam automáticos; Restaurar slide reaplica o modelo atual.")}</p>}
    <div className="report-edit-mode"><p>{editing ? t("Clique em um texto para abrir a edição. Clique em RISK para escolher Verde, Amarelo ou Vermelho. Arraste os objetos para ajustar a posição.") : t("Use Editar apresentação para editar textos, imagens e posições diretamente no slide.")}</p>{editing && <button className="small-button" onClick={()=>setVisualEditor(!visualEditor)}>{visualEditor ? t("Configurar conteúdo automático") : t("Editar diretamente no slide")}</button>}</div>
    {!component ? <Empty title={t("Nenhum componente no plano")} text={t("Adicione componentes em Atividades para gerar suas páginas automaticamente.")}/> : <>
      <div className="report-selector"><Field label={t("Componente da apresentação")}><select aria-label={t("Componente da apresentação")} value={id} onChange={event => { setSelected(event.target.value); setPreviewKind('component'); setImageError(''); }}>{components.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><span>{components.length}{t(components.length === 1 ? " página de componente" : " página(s) de componente")}{settings.includeCover ? t(" + capa") : ''}{settings.includeOverview ? t(" + cronograma geral") : ''} · {activities.length}{t(activities.length === 1 ? " atividade neste componente" : " atividade(s) neste componente")}</span></div>
      <nav className="report-slide-strip" aria-label={t("Slides da apresentação")}>{slides.map((item, index) => <button key={item.key} className={activeSlide === index ? 'active' : ''} aria-current={activeSlide === index ? 'step' : undefined} onClick={() => showSlide(index)}><span className={`report-slide-mini report-slide-mini-${item.kind}`} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span><strong>{item.label}</strong><small>{item.kind === 'component' ? t("One Page Report") : item.kind === 'cover' ? t("Capa Stellantis") : t("Cronograma e Next Steps")}</small></span></button>)}</nav>
      <div className={`report-workbench${editing && visualEditor?' report-workbench-visual':''}`}>
        <aside className="report-customization" aria-label={t("Personalização da apresentação")}>
          {!editing && <p className="report-readonly">{t("Reserve o plano em Editar para personalizar. A prévia automática já está disponível.")}</p>}
          <fieldset disabled={!editing}>
            <details className="report-menu"><summary>{t("Estilo da apresentação")}</summary><div className="report-menu-body">
              <Field label={t("Título da apresentação")}><input aria-label={t("Título da apresentação")} value={presentation.title || ''} placeholder={settings.title} maxLength={300} onChange={event => customize({ title: event.target.value })}/></Field>
              <div className="report-field-pair"><Field label={t("Cor dos títulos")}><input aria-label={t("Cor dos títulos")} type="color" value={accent} onChange={event => customize({ accentColor: event.target.value })}/></Field><Field label={t("Escala da fonte")}><input aria-label={t("Escala da fonte")} type="number" min={0.8} max={1.2} step={0.05} value={presentation.fontScale ?? 1} onChange={event => customize({ fontScale: Math.max(.8, Math.min(1.2, Number(event.target.value) || 1)) })}/></Field></div>
              <label className="report-check"><input type="checkbox" checked={settings.includeCover} onChange={event => customize({ includeCover: event.target.checked })}/>{t(" Incluir capa na apresentação")}</label>
              <label className="report-check"><input type="checkbox" checked={settings.includeOverview} onChange={event => customize({ includeOverview: event.target.checked })}/>{t(" Incluir cronograma geral e Next Steps")}</label>
            </div></details>
            <details key={`component-${id}`} className="report-menu"><summary>{t("Identificação do componente")}</summary><div className="report-menu-body">
              <Field label={t("Título da página")}><input aria-label={t("Título da página")} value={report.title || ''} placeholder={component.name} maxLength={300} onChange={event => mutate({ ...report, title: event.target.value })}/></Field>
              <Field label={t("Subtítulo")}><input aria-label={t("Subtítulo da página")} value={report.subtitle || ''} placeholder={plan.name} maxLength={300} onChange={event => mutate({ ...report, subtitle: event.target.value })}/></Field>
              <label className="report-check"><input type="checkbox" checked={report.showTimeline} onChange={event => mutate({ ...report, showTimeline: event.target.checked })}/>{t(" Mostrar cronograma deste componente")}</label>
              <p className="report-small">{t("A seleção automática por assunto usa o nome das atividades. Revise as fontes de cada card quando precisar de uma seleção exata.")}</p>
              <button type="button" className="small-button" onClick={() => mutate(defaultReport(id))}>{t("Restaurar esta página")}</button>
            </div></details>
            {report.sections.map((section, index) => {
              const defaultTitle = REPORT_TOPICS.find(item => item.topic === section.topic)?.title;
              const displayTitle = page?.sections.find(item => item.id === section.id)?.title || section.title;
              return <details key={`${id}-${section.id}`} className="report-menu"><summary><span>{index + 1}. {displayTitle}</span>{!section.visible && <small>{t("Oculto")}</small>}</summary><div className="report-menu-body">
              <Field label={t("Título do card")}><input aria-label={t("Título do card {0}", [displayTitle])} value={section.title === defaultTitle ? '' : section.title} placeholder={displayTitle} maxLength={300} onChange={event => sectionChange(section.id, { title: event.target.value || defaultTitle || section.title })}/></Field>
              <div className="report-field-pair"><Field label={t("Assunto")}><select aria-label={t("Assunto de {0}", [section.title])} value={section.topic} disabled={index === 0} onChange={event => sectionChange(section.id, { topic: event.target.value as ReportTopic })}>{TOPICS.map(item => <option key={item.value} value={item.value}>{t(item.label)}</option>)}</select></Field><Field label={t("Conteúdo")}><select aria-label={t("Modo de conteúdo de {0}", [section.title])} value={section.mode} onChange={event => sectionChange(section.id, { mode: event.target.value as ReportSection['mode'] })}><option value="automatic">{t("Automático")}</option><option value="manual">{t("Texto personalizado")}</option></select></Field></div>
              {section.mode === 'automatic' && <details className="report-source-menu"><summary>{t("Conteúdo gerado · ")}{page?.sections.find(item => item.id === section.id)?.activityCount || 0}{t(page?.sections.find(item => item.id === section.id)?.activityCount === 1 ? " atividade" : " atividade(s)")}</summary><div><p className="report-generated-text">{page?.sections.find(item => item.id === section.id)?.automaticContent || (t("Sem dados vinculados."))}</p></div></details>}
              {section.mode === 'manual' ? <Field label={t("Texto personalizado")}><textarea aria-label={t("Texto personalizado de {0}", [section.title])} rows={5} maxLength={15000} value={section.text} onChange={event => sectionChange(section.id, { text: event.target.value })}/></Field> : <Field label={t("Observações complementares")}><textarea aria-label={t("Observações de {0}", [section.title])} rows={3} maxLength={5000} value={section.notes || ''} onChange={event => sectionChange(section.id, { notes: event.target.value })}/></Field>}
              <Field label={t("Semáforo")}><select aria-label={t("Semáforo de {0}", [section.title])} value={section.status} onChange={event => sectionChange(section.id, { status: event.target.value as ReportSection['status'] })}><option value="auto">{t("Automático pelos dados selecionados")}</option>{Object.entries(RAG_LABELS).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></Field>
              <label className="report-check"><input type="checkbox" checked={section.visible} disabled={index === 0} onChange={event => sectionChange(section.id, { visible: event.target.checked })}/>{t(" Mostrar na página")}</label>
              <details className="report-source-menu"><summary>{t("Atividades e fontes selecionadas")}</summary><div>
                <label className="report-check"><input type="checkbox" checked={section.activityIds === undefined} onChange={event => sectionChange(section.id, { activityIds: event.target.checked ? undefined : [] })}/>{t(" Selecionar atividades automaticamente pelo assunto")}</label>
                {section.activityIds !== undefined && <div className="report-source-list">{activities.length ? activities.map(item => <label key={item.id} className="report-check"><input type="checkbox" checked={section.activityIds?.includes(item.id) || false} onChange={event => sectionChange(section.id, { activityIds: toggleId(section.activityIds, item.id, event.target.checked) })}/>{item.name}</label>) : <p>{t("Sem atividades neste componente.")}</p>}</div>}
                <h4>{t("Riscos do plano")}</h4><p className="report-small">{t("Inclua explicitamente os riscos relevantes para este componente.")}</p><div className="report-source-list">{risks.length ? risks.map(item => <label key={item.id} className="report-check"><input type="checkbox" checked={section.riskIds?.includes(item.id) || false} onChange={event => sectionChange(section.id, { riskIds: toggleId(section.riskIds, item.id, event.target.checked) })}/>{item.title}</label>) : <p>{t("Nenhum risco disponível.")}</p>}</div>
                <h4>{t("Entregáveis do plano")}</h4><div className="report-source-list">{deliverables.length ? deliverables.map(item => <label key={item.id} className="report-check"><input type="checkbox" checked={section.deliverableIds?.includes(item.id) || false} onChange={event => sectionChange(section.id, { deliverableIds: toggleId(section.deliverableIds, item.id, event.target.checked) })}/>{item.title}</label>) : <p>{t("Nenhum entregável disponível.")}</p>}</div>
              </div></details>
              <details className="report-source-menu"><summary>{t("Imagem e conteúdo anterior")}</summary><div>
                <Field label={t("Imagem PNG ou JPEG (até 400 KB)")}><input aria-label={t("Imagem de {0}", [section.title])} type="file" accept="image/png,image/jpeg" onChange={event => imageUpload(event.target.files?.[0], section.id)}/></Field>
                {section.image && <button type="button" className="small-button" onClick={() => sectionChange(section.id, { image: undefined })}>{t("Remover imagem")}</button>}
                <Field label={t("Copiar texto de card OPR anterior")} hint={t("A cópia exige sua seleção e pertence somente a esta página.")}><select value="" onChange={event => { const card = plan.document.oprCards.find(item => item.id === event.target.value); if (card) sectionChange(section.id, { mode: 'manual', text: card.text, status: card.status }); }}><option value="">{t("Selecione um card para copiar…")}</option>{plan.document.oprCards.map(card => <option key={card.id} value={card.id}>{card.title}{card.componentId ? ` · ${plan.document.components.find(item => item.id === card.componentId)?.name || t('Componente removido')}` : t(" · conteúdo global anterior")}</option>)}</select></Field>
              </div></details>
              {index > 0 && <div className="report-order-actions"><button type="button" className="small-button" aria-label={t("Mover {0} para cima", [section.title])} disabled={index === 1} onClick={() => move(index, -1)}>↑</button><button type="button" className="small-button" aria-label={t("Mover {0} para baixo", [section.title])} disabled={index === report.sections.length - 1} onClick={() => move(index, 1)}>↓</button><button type="button" className="danger-button" onClick={() => mutate({ ...report, sections: report.sections.filter(item => item.id !== section.id) })}>{t("Excluir card")}</button></div>}
            </div></details>; })}
            <button type="button" className="small-button report-add" disabled={report.sections.length >= 8} onClick={add}><Icon name="plus" size={15}/>{t(" Adicionar card")}</button>
          </fieldset>
          {imageError && <p className="report-warning" role="alert">{t(imageError)}</p>}
        </aside>
        <div className="report-preview-region"><div className="report-preview-label"><strong>{t("Prévia ao vivo · ")}{slides[activeSlide]?.label}{dirty ? t(" · Prévia não salva") : ''}</strong><span>{t("16:9 · modelo Stellantis")}</span></div>
          {editing && visualEditor && scene && baseScene ? <SlideEditor key={`${plan.id}-${slideId}`} plan={plan} scene={scene} baseScene={baseScene} locale={locale} editing={editing} onChange={next=>{if(latest.current.editing)update(saveSlideScene(presentation,baseScene,next));}} onReset={()=>{if(latest.current.editing)update({...presentation,slideEdits:presentation.slideEdits?.filter(edit=>edit.slideId!==slideId)});}}/> : <div className="report-page-scroll">{slidePreview}</div>}
          {slideControls}
          {previewKind === 'component' && !!page?.warnings.length && <div className="report-warning" role="status">{page.warnings.map((warning, index) => <p key={index}>{warning}</p>)}</div>}
          {previewKind === 'component' && visible.some((section, index) => section.content.length > (index === 0 ? 900 : 650)) && <p className="report-warning">{t("Há texto extenso. A prévia reduz a fonte e limita o espaço do card; revise o conteúdo antes de apresentar. O texto completo permanece no editor.")}</p>}
          <p className="report-small report-preview-note">{t("Objetos não personalizados acompanham os dados selecionados. A exportação PowerPoint mantém textos, formas e cronograma editáveis.")}</p>
        </div>
      </div>
    </>}
    {presenting && <Modal title={t("Apresentação · {0}", [plan.name])} wide onClose={() => setPresenting(false)}><div className="report-presenter"><div className="report-page-scroll">{slidePreview}</div>{slideControls}<p className="report-small">{t("Use ← e → para trocar de slide e Esc para sair.")}{dirty && (t(" Prévia não salva."))}</p></div></Modal>}
  </section>;
}
