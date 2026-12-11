import { REPORT_MAX_SECTIONS } from '../shared/opr-types';
import type { Activity, Component, Plan } from '../shared/types';
import { addDays, isIsoDate, resolveAnchor } from '../shared/time';
import { DIMENSIONS, dimension } from '../shared/presentation';
import { slideEditsError } from '../shared/slide-validation';

// Array position breaks ties in imported documents without changing their data.
export function orderedBuilderComponents(plan: Plan): Component[] {
  return plan.document.components.map((component, index) => ({ component, index }))
    .sort((a, b) => a.component.order - b.component.order || a.index - b.index)
    .map(({ component }) => component);
}

export function orderedBuilderActivities(plan: Plan, componentId: string): Activity[] {
  return plan.document.activities.map((activity, index) => ({ activity, index }))
    .filter(({ activity }) => activity.componentId === componentId)
    .sort((a, b) => a.activity.lane - b.activity.lane || a.index - b.index)
    .map(({ activity }) => activity);
}

export function moveBuilderComponent(plan: Plan, id: string, direction: -1 | 1): Plan {
  const next = structuredClone(plan), ordered = orderedBuilderComponents(next);
  const index = ordered.findIndex(component => component.id === id), target = index + direction;
  if (index < 0 || target < 0 || target >= ordered.length) return next;
  [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
  ordered.forEach((component, order) => { component.order = order; });
  return next;
}

export function moveBuilderActivity(plan: Plan, id: string, direction: -1 | 1): Plan {
  const next = structuredClone(plan), activity = next.document.activities.find(item => item.id === id);
  if (!activity) return next;
  const ordered = orderedBuilderActivities(next, activity.componentId);
  const index = ordered.findIndex(item => item.id === id), target = index + direction;
  if (target < 0 || target >= ordered.length) return next;
  // Larger legacy lists cannot receive unique lanes within the 0–100 contract.
  if (ordered.length > 101) return next;
  [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
  ordered.forEach((item, lane) => { item.lane = lane; });
  return next;
}

export function durationBetween(start: string, end: string): { days: number; weeks: number; remainderDays: number } | null {
  if (!isIsoDate(start) || !isIsoDate(end) || end < start) return null;
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000;
  return { days, weeks: Math.floor(days / 7), remainderDays: days % 7 };
}

export function activityMidpoint(plan:Plan,activity:Activity):string|null {
  try {
    const start=resolveAnchor(activity.start,plan.document,plan.sopDate),end=resolveAnchor(activity.end,plan.document,plan.sopDate);
    const duration=durationBetween(start,end);
    return duration?addDays(start,Math.round(duration.days/2)):null;
  } catch { return null; }
}

// Local checks protect incomplete live previews. The API remains authoritative.
export function builderError(plan: Plan): string {
  try {
    const doc = plan.document;
    if (!plan.name.trim() || plan.name.length > 250) return 'Informe o nome do plano (até 250 caracteres).';
    if (!isIsoDate(doc.meta.chartStart) || !isIsoDate(doc.meta.chartEnd)) return 'Preencha o início e o fim do cronograma com datas válidas.';
    if (doc.meta.chartEnd < doc.meta.chartStart) return 'O fim do cronograma deve ser igual ou posterior ao início.';
    if (doc.meta.todayDate && !isIsoDate(doc.meta.todayDate)) return 'Informe uma data válida para Hoje.';
    if (plan.sopDate && !isIsoDate(plan.sopDate)) return 'Revise a referência SOP legada.';
    for (const [key,{min,max}] of Object.entries(DIMENSIONS)) {
      const input=doc.meta.layout?.[key];
      if (input!==undefined && (!Number.isFinite(Number(input)) || Number(input)<min || Number(input)>max)) return 'Revise as dimensões de apresentação do cronograma.';
    }
    if (doc.meta.layout?.bar_h!==undefined && Number(doc.meta.layout.bar_h)>dimension(doc.meta,'row_h')-2) return 'A altura da barra deve caber na linha, com pelo menos 2 px de margem.';
    for (const group of doc.groups) if (!group.label.trim()) return 'Informe o nome de cada grupo.';
    for (const component of doc.components) {
      if (!component.name.trim() || component.name.length > 300) return 'Informe o nome de cada componente (até 300 caracteres).';
      if (!Number.isInteger(component.order) || component.order < 0) return 'A ordem do componente deve ser um inteiro maior ou igual a zero.';
      if (component.groupId && !doc.groups.some(g => g.id === component.groupId)) return 'O grupo do componente não está disponível.';
    }
    for (const event of doc.events) {
      if (!event.label.trim() || event.label.length > 300) return 'Informe o nome de cada marco (até 300 caracteres).';
      resolveAnchor(event.when, doc, plan.sopDate, new Set([event.id]));
    }
    for (const activity of doc.activities) {
      if (!activity.name.trim() || activity.name.length > 300) return 'Informe o nome de cada atividade (até 300 caracteres).';
      if (!doc.components.some(c => c.id === activity.componentId)) return 'Selecione um componente válido para a atividade.';
      if (!Number.isInteger(activity.lane) || activity.lane < 0 || activity.lane > 100) return 'A sublinha deve ser um inteiro entre 0 e 100.';
      if (resolveAnchor(activity.start, doc, plan.sopDate) > resolveAnchor(activity.end, doc, plan.sopDate)) return `A atividade ${activity.name} termina antes de começar.`;
      for (const marker of activity.markers) { if (!marker.label.trim()) return 'Informe o nome de cada marcador.'; if (marker.when) resolveAnchor(marker.when, doc, plan.sopDate); }
      for (const icon of activity.icons||[]) {resolveAnchor(icon.when,doc,plan.sopDate);if(icon.label&&icon.label.length>200)return 'A informação do ícone deve ter até 200 caracteres.';}
      for (const delay of activity.delays) if (!isIsoDate(delay.start) || !isIsoDate(delay.end) || delay.end < delay.start) return 'Revise as datas do período de atraso.';
    }
    for(const note of doc.annotations||[])if(!note.text.trim()||note.text.length>500||!isIsoDate(note.date)||!Number.isFinite(note.y)||note.y<0||note.y>1)return 'Revise o texto e a posição da anotação.';
    for (const card of doc.oprCards) if (card.componentId && !doc.components.some(c => c.id === card.componentId)) return 'O componente selecionado na OPR não está disponível.';
    if(doc.presentation){
      const slidesError=slideEditsError(doc);if(slidesError)return slidesError;
      const presentation=doc.presentation, text=(value:unknown,max:number,optional=false)=>optional&&value===undefined||typeof value==='string'&&value.length<=max;
      if(!text(presentation.title,300,true)||presentation.accentColor!==undefined&&!/^#[0-9a-fA-F]{6}$/.test(presentation.accentColor)||presentation.fontScale!==undefined&&(!Number.isFinite(presentation.fontScale)||presentation.fontScale<.8||presentation.fontScale>1.2)||presentation.includeCover!==undefined&&typeof presentation.includeCover!=='boolean'||presentation.includeOverview!==undefined&&typeof presentation.includeOverview!=='boolean')return 'Revise o título, a cor e a escala da apresentação.';
      if(!Array.isArray(presentation.reports)||presentation.reports.length>500||new Set(presentation.reports.map(report=>report.componentId)).size!==presentation.reports.length)return 'Cada componente deve possuir somente um relatório na apresentação.';
      for(const report of presentation.reports){
        if(!doc.components.some(component=>component.id===report.componentId))return 'O componente selecionado na apresentação não está disponível.';
        if(!text(report.title,300,true)||!text(report.subtitle,500,true)||typeof report.showTimeline!=='boolean')return 'Revise a identificação do relatório por componente.';
        if(!Array.isArray(report.sections)||report.sections.length<1||report.sections.length>REPORT_MAX_SECTIONS||new Set(report.sections.map(section=>section.id)).size!==report.sections.length||report.sections[0].topic!=='schedule')return 'Mantenha o cronograma como primeira seção e até doze seções por relatório.';
        for(const section of report.sections){
          if(!section.id||section.id.length>300||!text(section.title,300)||!section.title.trim()||!text(section.text,15000)||!text(section.notes,5000,true)||!['schedule','sourcing','mechanical','software','hardware','validation','requirements','custom'].includes(section.topic)||!['automatic','manual'].includes(section.mode)||!['auto','green','orange','red','none'].includes(section.status)||typeof section.visible!=='boolean')return 'Revise os campos das seções da apresentação.';
          for(const [key,max] of [['activityIds',3000],['riskIds',500],['deliverableIds',500]] as const){const ids=section[key];if(ids!==undefined&&(!Array.isArray(ids)||ids.length>max||ids.some(id=>typeof id!=='string'||!id||id.length>300)||new Set(ids).size!==ids.length))return 'Revise as referências selecionadas na apresentação.';}
          for(const id of section.activityIds??[])if(!doc.activities.some(activity=>activity.id===id&&activity.componentId===report.componentId))return 'As atividades da apresentação devem pertencer ao componente do relatório.';
          if(section.image!==undefined){
            const match=typeof section.image==='string'&&/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(section.image);
            if(!match||section.image.length>600000||match[2].length%4!==0)return 'Use somente uma imagem PNG ou JPEG local válida na apresentação.';
            const bytes=atob(match[2]);if(btoa(bytes)!==match[2]||(match[1]==='png'?!bytes.startsWith('\x89PNG\r\n\x1a\n'):!bytes.startsWith('\xff\xd8\xff')))return 'Use somente uma imagem PNG ou JPEG local válida na apresentação.';
          }
        }
      }
    }
    return '';
  } catch (error) { return error instanceof Error ? error.message : 'Revise as datas e referências do plano.'; }
}

export function eventDependents(plan: Plan, id: string): string[] {
  const removed=plan.document.events.find(e=>e.id===id);
  const isSop=!plan.sopDate&&[removed?.code,removed?.label].some(label=>['SOP','SOPM'].includes(label?.trim().toUpperCase()||''));
  const depends=(anchor: import('../shared/types').Anchor, seen=new Set<string>()):boolean=>{
    if(anchor.kind==='absolute')return false;
    if(anchor.kind==='sop')return isSop;
    if(anchor.eventId===id)return true;if(seen.has(anchor.eventId))return false;seen.add(anchor.eventId);
    const event=plan.document.events.find(e=>e.id===anchor.eventId);return !!event&&depends(event.when,seen);
  };
  return [...plan.document.events.filter(e=>e.id!==id&&depends(e.when)).map(e=>e.label),...plan.document.activities.filter(a=>depends(a.start)||depends(a.end)||a.markers.some(m=>m.when&&depends(m.when))||(a.icons||[]).some(icon=>depends(icon.when))).map(a=>a.name)];
}

export function removeBuilderComponent(plan: Plan, id: string): Plan {
  const next = structuredClone(plan);
  next.document.components = next.document.components.filter(c => c.id !== id);
  next.document.activities = next.document.activities.filter(a => a.componentId !== id);
  // Keep all seven OPR cards; only clear the component link being removed.
  next.document.oprCards = next.document.oprCards.map(c => c.componentId === id ? { ...c, componentId: undefined } : c);
  if(next.document.presentation){next.document.presentation.reports=next.document.presentation.reports.filter(report=>report.componentId!==id);next.document.presentation.slideEdits=next.document.presentation.slideEdits?.filter(edit=>edit.slideId!==`component:${id}`);}
  return next;
}
