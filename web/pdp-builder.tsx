import { t } from './i18n';
import { translateBuilderError } from './builder-error-copy';
import { removeReportActivityReferences } from '../shared/opr';
import { useEffect, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import type { Activity, Anchor, Component, Plan, TimelineEvent } from '../shared/types';
import { resolveAnchor } from '../shared/time';
import { copy, fmtDate, makeId } from './api';
import { Field, ErrorBox, Icon } from './ui';
import { FloatingEditor } from './floating-editor';
import { builderError, eventDependents, removeBuilderComponent, moveBuilderComponent, moveBuilderActivity, orderedBuilderComponents, orderedBuilderActivities, activityMidpoint } from './pdp-builder-state';
import { DIMENSIONS, DIMENSION_PRESETS, dimension, legendSettings, defaultLegend, MILESTONE_LINE_COLORS, milestoneLineColor, activityPresentation, MARKER_COLORS, type DimensionKey } from '../shared/presentation';
import { isoWeek } from '../shared/calendar';
import { DurationInfo } from './duration-info';
import './pdp-builder.css';
import { DateInput } from './date-input';
import { ICON_OPTIONS, ICON_PATHS } from '../shared/activity-icons';
import { defaultDelay } from '../shared/timeline-edit';
import { PlanCoverEditor } from './plan-cover';
import { MilestonePresetDialog } from './milestone-presets';
import { editPlanMilestone, isSopMilestone, milestoneDateChanges } from '../shared/milestone-presets';

export type BuilderSelection = { kind: 'settings' } | { kind: 'event'; value?: TimelineEvent; create?: boolean } | { kind: 'activity'; value?: Activity; create?: boolean } | { kind: 'component'; value?: Component; create?: boolean };
type AnchorFieldProps = { value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string; dateAction?: ReactNode };
const statuses: Record<Activity['status'], string> = { planned: 'Planejada', ongoing: 'Em andamento', delayed: 'Atrasada', concluded: 'Concluída', concluded_delay: 'Concluída com atraso', attention: 'Atenção' };
const iconColors=[{label:'Dourado',value:'#F4B400'},...MARKER_COLORS,{label:'Grafite',value:'#28364A'},{label:'Turquesa',value:'#249BC0'}];
function Section({ number, title, hint, children }: { number: number; title: string; hint?: string; children: ReactNode }) {
  const [expanded,setExpanded]=useState(false);
  return <details className="builder-section" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)} onInvalidCapture={e=>{e.currentTarget.open=true;setExpanded(true);}}><summary className="builder-section-heading"><span>{number}</span><div><h3>{title}</h3>{hint && <p>{hint}</p>}</div><Icon name="chevron" size={14}/></summary><div className="form-grid">{children}</div></details>;
}
function eventDate(event: TimelineEvent, plan: Plan) { try { return fmtDate(resolveAnchor(event.when, plan.document, plan.sopDate)); } catch { return t('Data pendente'); } }
function calculatedWeek(event: TimelineEvent, plan: Plan) {
  try { const date=resolveAnchor(event.when,plan.document,plan.sopDate),week=isoWeek(date);return week?`${t('Semana')} ${week.week}${week.year!==Number(date.slice(0,4))?` · ${week.year}`:''}`:t('Preencha a data'); } catch { return t('Preencha a data'); }
}
function resolvedDate(anchor:Anchor,plan:Plan){try{return resolveAnchor(anchor,plan.document,plan.sopDate);}catch{return '';}}
function PositionArrows({kind,canUp,canDown,disabled,move}:{kind:'componente'|'atividade';canUp:boolean;canDown:boolean;disabled:boolean;move:(direction:-1|1)=>void}){
 return <div className="builder-position" role="group" aria-label={kind==='componente'?t('Posição do componente'):t('Posição da atividade')}><button type="button" className="small-button" aria-label={t("Mover {0} para cima", [kind==='componente'?t('componente'):t('atividade')])} title={t("Mover para cima")} disabled={disabled||!canUp} onClick={()=>move(-1)}><Icon name="arrow" className="position-up" size={18}/></button><button type="button" className="small-button" aria-label={t("Mover {0} para baixo", [kind==='componente'?t('componente'):t('atividade')])} title={t("Mover para baixo")} disabled={disabled||!canDown} onClick={()=>move(1)}><Icon name="arrow" className="position-down" size={18}/></button><small>{t("Troca de posição com o item vizinho.")}</small></div>;
}

export function PdpBuilder({ plan, selection, editable, onPreview, onDone, AnchorField }: { plan: Plan; selection: BuilderSelection; editable: boolean; onPreview: (plan: Plan) => void; onDone: () => void; AnchorField: ComponentType<AnchorFieldProps> }) {
  const baseline = useRef(copy(plan));
  const [value, setValue] = useState(() => copy(plan)), [error, setError] = useState('');
  const [presetOpen, setPresetOpen] = useState(false);
  const [eventId, setEventId] = useState(selection.kind === 'event' ? selection.value?.id || plan.document.events[0]?.id || '' : '');
  const selectedComponent = selection.kind === 'component' ? selection.value?.id : selection.kind === 'activity' ? selection.value?.componentId : undefined;
  const [componentId, setComponentId] = useState(selectedComponent || plan.document.components[0]?.id || '');
  const [activityId, setActivityId] = useState(selection.kind === 'activity' ? selection.value?.id || plan.document.activities.find(a => a.componentId === selectedComponent || !selectedComponent)?.id || '' : plan.document.activities.find(a => a.componentId === selectedComponent)?.id || '');
  const createdRef = useRef(false);
  const previewRef = useRef(onPreview); previewRef.current = onPreview;
  useEffect(() => { previewRef.current(value); }, [value]);
  const changed = JSON.stringify(value) !== JSON.stringify(baseline.current);
  const currentError = translateBuilderError(builderError(value));
  const mutate = (fn: (next: Plan) => void) => { if (!editable) return; setValue(old => { const next=copy(old);fn(next);return next; });setError(''); };
  const meta = (key: keyof Plan['document']['meta'], input: unknown) => mutate(next => { Object.assign(next.document.meta, { [key]: input }); });
  const finish = () => { if (editable && currentError) { setError(currentError);return; }onDone(); };
  const cancel = () => { if (changed && !window.confirm(t("Descartar somente as alterações feitas neste painel? As mudanças anteriores do plano serão preservadas."))) return;previewRef.current(copy(baseline.current));onDone(); };
  const close = () => { if (editable && currentError && changed) { setError(currentError);if(window.confirm(t("Há campos incompletos neste painel. Descartar somente estas alterações e fechar?")))cancelWithoutPrompt();return; }finish(); };
  const cancelWithoutPrompt = () => { previewRef.current(copy(baseline.current));onDone(); };
  const submit = (event: FormEvent) => { event.preventDefault(); finish(); };
  const isSettings=selection.kind==='settings',isEvent=selection.kind==='event';
  const legend=legendSettings(value.document.meta);
  const updateLegend=(patch:Record<string,unknown>)=>meta('legend',{...value.document.meta.legend,...patch});
  const updateLegendStatus=(key:string,patch:Record<string,unknown>)=>{
    const raw=value.document.meta.legend||{},statuses=raw.statuses&&typeof raw.statuses==='object'?raw.statuses as Record<string,Record<string,unknown>>:{};
    updateLegend({statuses:{...statuses,[key]:{...statuses[key],...patch}}});
  };
  const selectedEvent=value.document.events.find(e=>e.id===eventId),component=value.document.components.find(c=>c.id===componentId),activity=value.document.activities.find(a=>a.id===activityId&&a.componentId===componentId);
  const components=orderedBuilderComponents(value),activities=orderedBuilderActivities(value,componentId),componentIndex=components.findIndex(c=>c.id===componentId),activityIndex=activities.findIndex(a=>a.id===activityId);
  const reposition=(kind:'componente'|'atividade',direction:-1|1)=>{if(!editable)return;setValue(old=>kind==='componente'?moveBuilderComponent(old,componentId,direction):moveBuilderActivity(old,activityId,direction));setError('');};
  const eventPatch = (patch: Partial<TimelineEvent>) => {
    if (!editable) return;
    try { setValue(editPlanMilestone(value, eventId, patch)); setError(''); }
    catch (cause) { setError(t(cause instanceof Error ? cause.message : 'Revise a seleção de milestones padrão.')); }
  };
  const componentPatch = (patch: Partial<Component>) => mutate(next=>{const found=next.document.components.find(c=>c.id===componentId);if(found)Object.assign(found,patch);});
  const activityPatch = (patch: Partial<Activity>) => mutate(next=>{const found=next.document.activities.find(a=>a.id===activityId);if(found)Object.assign(found,patch);});
  const addEvent = () => { const id=makeId();mutate(next=>next.document.events.push({id,label:'Novo marco',kind:'milestone',when:{kind:'absolute',date:''},showLine:true}));setEventId(id); };
  const addComponent = () => { const id=makeId();mutate(next=>next.document.components.push({id,name:'Novo componente',order:Math.max(-1,...next.document.components.map(c=>c.order))+1}));setComponentId(id);setActivityId(''); };
  const addActivity = () => { if(!component)return;const id=makeId();mutate(next=>next.document.activities.push({id,componentId,name:'Nova atividade',start:{kind:'absolute',date:''},end:{kind:'absolute',date:''},status:'planned',lane:Math.min(100,Math.max(-1,...next.document.activities.filter(a=>a.componentId===componentId).map(a=>a.lane))+1),markers:[],delays:[]}));setActivityId(id); };
  useEffect(()=>{if(createdRef.current||!editable||!('create' in selection)||!selection.create)return;createdRef.current=true;if(selection.kind==='event')addEvent();else if(selection.kind==='component')addComponent();else if(selection.kind==='activity')addActivity();},[]);
  const midpoint=activity?activityMidpoint(value,activity):null;
  const dateChanges=isEvent?milestoneDateChanges(baseline.current,value):[];
  const title=isSettings?'Configurações do PDP':isEvent?'Marcos e eventos':'Componentes e atividades';
  return <><FloatingEditor title={t(title)} subtitle={t("Arraste este painel pelo cabeçalho e acompanhe o cronograma.")} onClose={close}>
    <form onSubmit={submit} className="pdp-builder-form">
      <div className={`builder-live-note ${!editable?'builder-readonly':''}`} role="status"><i/><div><strong>{editable ? t("Prévia ao vivo") : t("Modo de consulta")}</strong><p>{editable ? t("Cada alteração aparece no cronograma. Concluir mantém o rascunho; Salvar alterações registra o plano.") : t("Você pode consultar os campos. Edição requer permissão e reserva ativa.")}</p></div></div>
      {!editable&&changed&&<ErrorBox error={t("Sua reserva terminou. O rascunho está preservado; retome a edição do plano para continuar.")}/>}
      <fieldset className="builder-fields">
      {isSettings ? <>
        <Section number={1} title={t("Identificação")} hint={t("Nome e informações exibidas no plano.")}>
          <Field label={t("Nome do plano")} full><input disabled={!editable} required maxLength={250} value={value.name} onChange={e=>mutate(next=>{next.name=e.target.value;})}/></Field>
          <Field label={t("Update")} full><input disabled={!editable} maxLength={200} value={value.document.meta.lastUpdate||''} onChange={e=>meta('lastUpdate',e.target.value)}/></Field>
          <Field label={t("Responsável")} full><input disabled={!editable} maxLength={500} value={value.document.meta.responsible||''} onChange={e=>meta('responsible',e.target.value)}/></Field>
        </Section>
        <Section number={2} title={t("Janela do cronograma")} hint={t("Período, escala e referência Today.")}>
          <Field label={t("Início do cronograma")}><DateInput label={t("Início do cronograma")} disabled={!editable} required value={value.document.meta.chartStart} onChange={date=>meta('chartStart',date)}/></Field>
          <Field label={t("Fim do cronograma")}><DateInput label={t("Fim do cronograma")} disabled={!editable} required value={value.document.meta.chartEnd} onChange={date=>meta('chartEnd',date)}/></Field>
          <DurationInfo label={t("Duração do cronograma")} start={value.document.meta.chartStart} end={value.document.meta.chartEnd}/>
          <Field label={t("Modelo do eixo")}><select disabled={!editable} value={value.document.meta.axisMode} onChange={e=>meta('axisMode',e.target.value)}><option value="month">{t("Ano → Mês")}</option><option value="quarter">{t("Ano → Q")}</option><option value="week">{t("Ano → Semana")}</option></select></Field>
          <Field label={t("Hoje")} hint={t("Vazio acompanha a data atual.")}><DateInput label={t("Hoje")} disabled={!editable} value={value.document.meta.todayDate||''} onChange={date=>meta('todayDate',date||undefined)}/></Field>
          <Field label={t("Linha Today")} full><select disabled={!editable} value={value.document.meta.showTodayLine?'show':'hide'} onChange={e=>meta('showTodayLine',e.target.value==='show')}><option value="show">{t("Mostrar")}</option><option value="hide">{t("Ocultar")}</option></select></Field>
        </Section>
        <Section number={3} title={t("Legenda e status")} hint={t("Personalize os nomes; as cores seguem o padrão do programa.")}>
          <Field label={t("Título da legenda")} full><input disabled={!editable} maxLength={30} value={typeof value.document.meta.legend?.title==='string'?value.document.meta.legend.title:legend.title} onChange={e=>updateLegend({title:e.target.value})}/></Field>
          <div className="builder-legend-tools field-full"><label className="builder-check"><input disabled={!editable} type="checkbox" checked={legend.hidden} onChange={e=>updateLegend({hidden:e.target.checked})}/>{t("Ocultar a legenda inteira")}</label><button disabled={!editable} type="button" className="small-button" onClick={()=>meta('legend',defaultLegend())}>{t("Restaurar padrão")}</button></div>
          {legend.statuses.map(status=><div className="builder-subsection field-full" key={status.key}><Field label={t("Nome exibido")}><input disabled={!editable} aria-label={t("Nome exibido: {0}", [status.key])} maxLength={40} value={String((value.document.meta.legend?.statuses as Record<string,Record<string,unknown>>|undefined)?.[status.key]?.label??status.label)} onChange={e=>updateLegendStatus(status.key,{label:e.target.value})}/></Field><label className="builder-check"><input disabled={!editable} aria-label={t("Mostrar na legenda: {0}", [status.key])} type="checkbox" checked={!status.hidden} onChange={e=>updateLegendStatus(status.key,{hidden:!e.target.checked})}/><i style={{background:status.fill,borderColor:status.stroke}}/>{t("Mostrar na legenda")}</label></div>)}
        </Section>
        <Section number={4} title={t("Dimensões do gráfico")} hint={t("Ajuste o espaço usado por painéis, linhas e barras.")}>
          {(Object.entries(DIMENSIONS) as [DimensionKey,(typeof DIMENSIONS)[DimensionKey]][]).map(([key,spec])=><Field key={key} label={t(spec.label)}><input disabled={!editable} required type="number" min={spec.min} max={spec.max} step={spec.step} value={value.document.meta.layout?.[key]==null?dimension(value.document.meta,key):String(value.document.meta.layout[key])} onChange={e=>meta('layout',{...value.document.meta.layout,[key]:e.target.value===''?'':Number(e.target.value)})}/></Field>)}
          <div className="builder-presets field-full"><small>{t("PREDEFINIÇÕES")}</small><div className="button-row">{Object.entries(DIMENSION_PRESETS).map(([key,preset])=><button disabled={!editable} type="button" className="small-button" key={key} onClick={()=>meta('layout',{...value.document.meta.layout,...preset})}>{key==='compacto' ? t("Compacto") : key==='padrao' ? t("Padrão") : t("Amplo")}</button>)}</div></div>
        </Section>
        <Section number={5} title={t("Imagem do plano")} hint={t("Escolha modelo e versão, uma ilustração ou envie sua imagem.")}><div className="field-full"><PlanCoverEditor value={value.document.meta.coverImage} editable={editable} onChange={image=>mutate(next=>{if(image)next.document.meta.coverImage=image;else delete next.document.meta.coverImage;})}/></div></Section>
      </> : isEvent ? <>
        <div className="builder-selector builder-milestone-selector"><Field label={t("Marco selecionado")}><select value={eventId} onChange={e=>setEventId(e.target.value)}><option value="">{t("Selecione um marco")}</option>{value.document.events.map(event=><option key={event.id} value={event.id}>{event.label || (t("Sem nome"))} · {eventDate(event,value)}</option>)}</select></Field><button disabled={!editable} type="button" className="primary-button small" onClick={addEvent}><Icon name="plus" size={15}/>{t("Novo")}</button><button disabled={!editable} type="button" className="secondary-button small milestone-preset-trigger" onClick={()=>setPresetOpen(true)}><Icon name="milestone" size={15}/>{t('Milestones padrão')}</button></div>
        {selectedEvent ? <>
          <Section key={`event-identity-${eventId}`} number={1} title={t("Identificação")} hint={t("Use um nome curto para localizar o marco no cronograma.")}>
            <Field label={t("Nome do milestone")} full><input disabled={!editable} required maxLength={300} value={selectedEvent.label} onChange={e=>eventPatch({label:e.target.value})}/></Field>
            <Field label={t("Tipo do evento")} full><select disabled={!editable} value={selectedEvent.kind} onChange={e=>eventPatch({kind:e.target.value as TimelineEvent['kind']})}><option value="milestone">{t("Milestone")}</option><option value="review">{t("Review")}</option><option value="focus">{t("Focus")}</option><option value="style_event">{t("Evento de estilo")}</option><option value="custom">{t("Outro evento")}</option></select></Field>
          </Section>
          <Section key={`event-date-${eventId}`} number={2} title={t("Quando acontece")} hint={t("Datas fixas ou referências a eventos reais do PDP.")}>
            <Field label={t("Data do marco")} full><fieldset className="builder-anchor" disabled={!editable}>{isSopMilestone(selectedEvent) ? <DateInput label={t('Data do SOP')} disabled={!editable} required value={resolvedDate(selectedEvent.when,value)} onChange={date=>eventPatch({when:{kind:'absolute',date}})}/> : <AnchorField plan={value} exclude={selectedEvent.id} value={selectedEvent.when} onChange={when=>eventPatch({when})}/>}</fieldset></Field>
            <div className="builder-calculated field-full"><span>{t("Data calculada: ")}{eventDate(selectedEvent,value)}</span><strong>{calculatedWeek(selectedEvent,value)}</strong></div>
          </Section>
          <Section key={`event-style-${eventId}`} number={3} title={t("Aparência no gráfico")} hint={t("A linha pontilhada começa abaixo do texto do milestone.")}>
            <Field label={t("Cor do milestone")} hint={t("Nome, marcador, data e linha usam a mesma cor.")} full><select disabled={!editable} value={milestoneLineColor(selectedEvent.lineColor)} onChange={e=>eventPatch({lineColor:e.target.value})}>{!MILESTONE_LINE_COLORS.some(color=>color.value===milestoneLineColor(selectedEvent.lineColor))&&<option value={selectedEvent.lineColor}>{t("Cor personalizada existente")}</option>}{MILESTONE_LINE_COLORS.map(color=><option key={color.value} value={color.value}>{t(color.label)}</option>)}</select></Field>
            <label className="checkbox-field field-full"><input disabled={!editable} type="checkbox" checked={selectedEvent.showLine!==false} onChange={e=>eventPatch({showLine:e.target.checked})}/>{t("Mostrar linha do milestone")}</label>
            <button disabled={!editable} type="button" className="danger-button" onClick={()=>{const dependents=eventDependents(value,eventId);if(dependents.length){setError(t('Este marco é referência de: ')+dependents.join(', ')+t('. Revise essas referências antes de excluir.'));return;}if(!window.confirm(t("Remover o marco {0}? Referências dependentes precisarão ser revisadas.", [selectedEvent.label])))return;mutate(next=>{next.document.events=next.document.events.filter(e=>e.id!==eventId);});setEventId(value.document.events.find(e=>e.id!==eventId)?.id||'');}}>{t("Excluir milestone")}</button>
          </Section>
        </>:<div className="builder-empty">{t("Crie um marco para preencher a data e acompanhar a prévia.")}</div>}
      </> : <>
        <div className="builder-selector"><Field label={t("Componente")}><select value={componentId} onChange={e=>{setComponentId(e.target.value);setActivityId(orderedBuilderActivities(value,e.target.value)[0]?.id||'');}}><option value="">{t("Selecione um componente")}</option>{components.map(c=><option key={c.id} value={c.id}>{c.name || (t("Sem nome"))} · {value.document.activities.filter(a=>a.componentId===c.id).length}{t(" atividade(s)")}</option>)}</select></Field><button disabled={!editable} type="button" className="primary-button small" onClick={addComponent}><Icon name="plus" size={15}/>{t("Novo")}</button></div>
        {component&&<Section key={`component-${componentId}`} number={1} title={t("Informações do componente")}>
          <Field label={t("Nome do componente")} full><input disabled={!editable} required maxLength={300} value={component.name} onChange={e=>componentPatch({name:e.target.value})}/></Field>
          <Field label={t("Grupo")}><select disabled={!editable} value={component.groupId||''} onChange={e=>componentPatch({groupId:e.target.value||undefined})}><option value="">{t("Sem grupo")}</option>{value.document.groups.map(g=><option value={g.id} key={g.id}>{g.label}</option>)}</select></Field>
          <Field label={t("Fornecedor")}><input disabled={!editable} value={component.supplier||''} onChange={e=>componentPatch({supplier:e.target.value})}/></Field>
          <div className="builder-position-field"><span>{t("Posição do componente")}</span><PositionArrows kind="componente" disabled={!editable} canUp={componentIndex>0} canDown={componentIndex>=0&&componentIndex<components.length-1} move={direction=>reposition('componente',direction)}/></div>
          <button disabled={!editable} type="button" className="danger-button" onClick={()=>{if(!window.confirm(t("Remover {0} e suas atividades deste rascunho?", [component.name])))return;setValue(old=>removeBuilderComponent(old,componentId));setComponentId(value.document.components.find(c=>c.id!==componentId)?.id||'');setActivityId('');}}>{t("Excluir componente")}</button>
        </Section>}
        {component&&<div className="builder-selector"><Field label={t("Atividade selecionada")}><select value={activity?.id||''} onChange={e=>setActivityId(e.target.value)}><option value="">{t("Nenhuma atividade")}</option>{activities.map(a=><option value={a.id} key={a.id}>{a.name || (t("Sem nome"))}</option>)}</select></Field><button disabled={!editable} type="button" className="primary-button small" onClick={addActivity}><Icon name="plus" size={15}/>{t("Nova")}</button></div>}
        {activity ? <>
          <Section key={`activity-${activityId}`} number={2} title={t("Atividade e datas")}>
            <Field label={t("Nome da atividade")} full><input disabled={!editable} required maxLength={300} value={activity.name} onChange={e=>activityPatch({name:e.target.value})}/></Field>
            <Field label={t("Responsável")}><input disabled={!editable} value={activity.owner||''} onChange={e=>activityPatch({owner:e.target.value})}/></Field>
            <Field label={t("Situação")} hint={t("A barra acompanha a cor deste estado na legenda.")}><select disabled={!editable} value={activity.status} onChange={e=>activityPatch({status:e.target.value as Activity['status']})}>{Object.entries(statuses).map(([id,label])=>{const look=activityPresentation(value.document.meta,id as Activity['status']),base=activityPresentation({...value.document.meta,legend:undefined},id as Activity['status']);return <option value={id} key={id} style={{color:look.stroke}}>{look.label===base.label?t(label):`${look.label} (${t(label)})`}</option>;})}</select></Field>
            <Field label={t("Início da atividade")} full><fieldset className="builder-anchor" disabled={!editable}><AnchorField plan={value} value={activity.start} onChange={start=>activityPatch({start})}/></fieldset></Field>
            <Field label={t("Fim da atividade")} full><fieldset className="builder-anchor" disabled={!editable}><AnchorField plan={value} value={activity.end} onChange={end=>activityPatch({end})}/></fieldset></Field>
            <DurationInfo label={t("Duração da atividade")} start={resolvedDate(activity.start,value)} end={resolvedDate(activity.end,value)}/>
            <div className="builder-position-field field-full"><span>{t("Posição da atividade")}</span><PositionArrows kind="atividade" disabled={!editable||activities.length>101} canUp={activityIndex>0} canDown={activityIndex>=0&&activityIndex<activities.length-1} move={direction=>reposition('atividade',direction)}/>{activities.length>101&&<small>{t("O componente excede o limite de posições únicas. Reorganize suas atividades em componentes menores.")}</small>}</div>
            <Field label={t("Descrição")} full><textarea disabled={!editable} maxLength={5000} rows={2} value={activity.description||''} onChange={e=>activityPatch({description:e.target.value})}/></Field>
            <button disabled={!editable} type="button" className="danger-button" onClick={()=>{if(!window.confirm(t("Remover a atividade {0} deste rascunho?", [activity.name])))return;mutate(next=>{next.document.activities=next.document.activities.filter(a=>a.id!==activityId);removeReportActivityReferences(next.document,activityId);});setActivityId('');}}>{t("Excluir atividade")}</button>
          </Section>
          <Section key={`activity-markers-${activityId}`} number={3} title={t("Marcadores")} hint={t("Nome e data aparecem acima da atividade, com uma seta na data escolhida.")}>
            {activity.markers.map((marker,index)=><div className="builder-subsection field-full" key={marker.id}>
              <Field label={t("Nome do marcador")}><input disabled={!editable} required value={marker.label} onChange={e=>activityPatch({markers:activity.markers.map((m,i)=>i===index?{...m,label:e.target.value}:m)})}/></Field>
              <div className="builder-marker-date">
                <Field label={t("Data do marcador")}><fieldset className="builder-anchor" disabled={!editable}><AnchorField plan={value} value={marker.when||{kind:'absolute',date:''}} onChange={when=>activityPatch({markers:activity.markers.map((m,i)=>i===index?{...m,when}:m)})} dateAction={<button disabled={!editable||!midpoint} type="button" className="small-button marker-center" aria-label={t("Centralizar marcador na atividade")} title={midpoint ? t("Centralizar em {0}", [fmtDate(midpoint)]) : t("Defina início e fim válidos da atividade para centralizar.")} onClick={()=>{if(midpoint)activityPatch({markers:activity.markers.map((m,i)=>i===index?{...m,when:{kind:'absolute',date:midpoint}}:m)});}}><Icon name="changes" size={17}/></button>}/></fieldset></Field>
              </div>
              <Field label={t("Cor do marcador")}><select disabled={!editable} value={marker.color||'#243782'} onChange={e=>activityPatch({markers:activity.markers.map((m,i)=>i===index?{...m,color:e.target.value}:m)})}>{marker.color&&!MARKER_COLORS.some(c=>c.value===marker.color)&&<option value={marker.color}>{t("Cor personalizada existente")}</option>}{MARKER_COLORS.map(c=><option key={c.value} value={c.value}>{t(c.label)}</option>)}</select></Field>
              <button disabled={!editable} type="button" className="text-link danger" onClick={()=>activityPatch({markers:activity.markers.filter((_,i)=>i!==index)})}>{t("Remover marcador")}</button>
            </div>)}
            <button disabled={!editable} type="button" className="small-button" onClick={()=>activityPatch({markers:[...activity.markers,{id:makeId(),label:'Novo marcador',when:{kind:'absolute',date:''},color:'#243782'}]})}>{t("Adicionar marcador")}</button>
          </Section>
          <Section key={`activity-delays-${activityId}`} number={4} title={t("Atrasos")} hint={t("Defina início e fim para desenhar o contorno vermelho pontilhado no período afetado.")}>
            {activity.delays.map((delay,index)=><div className="builder-subsection field-full" key={index}><div className="form-grid"><Field label={t("Início do atraso")}><DateInput label={t("Início do atraso")} disabled={!editable} required value={delay.start} onChange={date=>activityPatch({delays:activity.delays.map((d,i)=>i===index?{...d,start:date}:d)})}/></Field><Field label={t("Fim do atraso")}><DateInput label={t("Fim do atraso")} disabled={!editable} required value={delay.end} onChange={date=>activityPatch({delays:activity.delays.map((d,i)=>i===index?{...d,end:date}:d)})}/></Field></div><DurationInfo label={t("Duração do atraso")} start={delay.start} end={delay.end}/><button disabled={!editable} type="button" className="text-link danger" onClick={()=>activityPatch({delays:activity.delays.filter((_,i)=>i!==index)})}>{t("Remover atraso")}</button></div>)}
              <button disabled={!editable} type="button" className="small-button" onClick={()=>activityPatch({delays:[...activity.delays,defaultDelay(value,activity)]})}>{t("Adicionar período de atraso")}</button>
              <small className="field-full">{t("O início sugerido é o dia após o fim da atividade. Você pode alterar livremente as duas datas.")}</small>
            </Section>
            <Section key={`activity-icons-${activityId}`} number={5} title={t("Ícones da atividade")} hint={t("Adicione símbolos e arraste-os no cronograma após concluir este painel.")}>
              <div className="builder-icon-palette field-full">{ICON_OPTIONS.map(option=><button type="button" className="small-button" key={option.kind} disabled={!editable||(activity.icons?.length||0)>=100} onClick={()=>activityPatch({icons:[...(activity.icons||[]),{id:makeId(),kind:option.kind,when:{kind:'absolute',date:midpoint||''},color:option.color,offsetY:-18}]})}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d={ICON_PATHS[option.kind]} fill={option.color} fillRule="evenodd"/></svg>{t(option.label)}</button>)}</div>
              {(activity.icons||[]).map((icon,index)=><div className="builder-subsection field-full" key={icon.id}>
                <Field label={t("Tipo do ícone")}><select disabled={!editable} value={icon.kind} onChange={e=>activityPatch({icons:activity.icons!.map((item,i)=>i===index?{...item,kind:e.target.value as typeof icon.kind}:item)})}>{ICON_OPTIONS.map(option=><option key={option.kind} value={option.kind}>{t(option.label)}</option>)}</select></Field>
                <Field label={t("Data do ícone")}><fieldset className="builder-anchor" disabled={!editable}><AnchorField plan={value} value={icon.when} onChange={when=>activityPatch({icons:activity.icons!.map((item,i)=>i===index?{...item,when}:item)})}/></fieldset></Field>
                <Field label={t("Cor do ícone")}><div className="builder-icon-color"><select aria-label={t("Cor do ícone")} disabled={!editable} value={icon.color||ICON_OPTIONS.find(option=>option.kind===icon.kind)!.color} onChange={e=>activityPatch({icons:activity.icons!.map((item,i)=>i===index?{...item,color:e.target.value}:item)})}>{!iconColors.some(option=>option.value===(icon.color||ICON_OPTIONS.find(option=>option.kind===icon.kind)!.color))&&<option value={icon.color||ICON_OPTIONS.find(option=>option.kind===icon.kind)!.color}>{t("Cor personalizada")}</option>}{iconColors.map(option=><option key={option.value} value={option.value}>{t(option.label)}</option>)}</select><input aria-label={t("Escolher cor personalizada do ícone")} title={t("Escolher cor personalizada")} disabled={!editable} type="color" value={icon.color||ICON_OPTIONS.find(option=>option.kind===icon.kind)!.color} onChange={e=>activityPatch({icons:activity.icons!.map((item,i)=>i===index?{...item,color:e.target.value}:item)})}/></div></Field>
                <Field label={t("Informação opcional")}><input disabled={!editable} maxLength={200} value={icon.label||''} placeholder={icon.kind==='pin' ? t("A semana é calculada pela data") : t("Texto curto junto ao ícone")} onChange={e=>activityPatch({icons:activity.icons!.map((item,i)=>i===index?{...item,label:e.target.value}:item)})}/></Field>
                <button disabled={!editable} type="button" className="text-link danger" onClick={()=>activityPatch({icons:activity.icons!.filter((_,i)=>i!==index)})}>{t("Remover ícone")}</button>
              </div>)}
          </Section>
        </>:<div className="builder-empty">{component ? t("Crie ou selecione uma atividade para preencher as datas e acompanhar sua barra no cronograma.") : t("Adicione um componente para começar a construir o plano.")}</div>}
      </>}
      </fieldset>
      {dateChanges.length>0&&<details className="builder-sop-impacts" open><summary>{t('Impactos nas datas existentes: {0}',[dateChanges.length])}</summary><ul>{dateChanges.map(change=><li key={`${change.kind}:${change.id}`}>{change.label} · {t(change.kind==='activity-start'?'Início da atividade':change.kind==='activity-end'?'Fim da atividade':change.kind==='event'?'Marco':change.kind==='marker'?'Marcador':'Ícone')}: {change.before?fmtDate(change.before):t('Data pendente')} → {change.after?fmtDate(change.after):t('Data pendente')}</li>)}</ul></details>}
      <ErrorBox error={error}/>
      <footer className="dialog-actions">{changed&&<button className="secondary-button" type="button" onClick={cancel}>{t("Cancelar mudanças do painel")}</button>}<button className="primary-button" type={editable?'submit':'button'} onClick={editable?undefined:finish}>{editable ? t("Concluir") : t("Fechar")}</button></footer>
    </form>
  </FloatingEditor>{presetOpen&&<MilestonePresetDialog plan={value} editable={editable} onClose={()=>setPresetOpen(false)} onApply={next=>{if(!editable)return;setValue(next);setEventId(next.document.events.find(isSopMilestone)?.id||eventId);setPresetOpen(false);setError('');}}/>}</>;
}
