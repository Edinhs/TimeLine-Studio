import type { Plan } from './types.js';
import type { PlanPresentation, PresentationSources } from './opr-types.js';
import type { SlideScene, SlideElement } from './slide-types.js';
import { presentationText as copy, presentationClassification, presentationFooter } from './presentation-language.js';
import { presentationPages, reportFor } from './opr.js';
import { PRESENTATION_STYLE as S, presentationSettings, presentationResponsible, reportPanelLayout, coverTitleFontSize, presentationStepRows, presentationNextSteps } from './presentation-layout.js';

export function defaultSlideScene(plan: Plan, slideId: string, sources: PresentationSources = {}): SlideScene {
  const locale = sources.locale;
  const settings = presentationSettings(plan, locale), accent = settings.accentColor, scale = settings.fontScale;
  const classification = presentationClassification(plan, locale);
  const footer = presentationFooter(plan, locale);
  const text = (id: string, box: {x:number;y:number;w:number;h:number}, value: string, size: number, color = accent, bold = false): SlideElement => ({id,type:'text',...box,text:value,size,font:S.font,color,bold});
  if (slideId === 'cover') return {id:slideId,background:S.coverBackground,elements:[
    {id:'cover-background',type:'image',x:0,y:0,w:960,h:540,asset:'cover-background'},
    {id:'cover-brand',type:'image',...S.cover.brand,asset:'wordmark'},
    {id:'cover-signature',type:'image',...S.cover.signature,asset:'wordmark'},
    text('cover-title',S.cover.title,settings.title,coverTitleFontSize(plan, locale),'#FFFFFF',true),
    text('cover-subtitle',S.cover.subtitle,presentationResponsible(plan, locale, sources.responsibleName),16*scale,'#FFFFFF'),
    {...text('cover-footer',S.cover.footer,`${classification} · ${footer}`,8*scale,'#FFFFFF'),locked:true},
  ]};
  if (slideId === 'overview') {
    const excess = Math.max(0,presentationNextSteps(plan).length-4);
    return {id:slideId,background:'#FFFFFF',elements:[
      text('overview-title',S.overview.title,copy('overview', locale),26*scale,accent,true),
      {id:'overview-timeline',type:'timeline',...S.overview.timeline},
      {id:'overview-next-steps',type:'table',...S.overview.table,rows:presentationStepRows(plan, locale),size:10,font:S.font,color:'#131821',fill:accent},
      {...text('overview-footer',{x:48,y:510,w:864,h:27},`${footer} · ${classification}${excess ? `\n+ ${excess} ${copy('excess', locale)}` : ''}`,7*scale,'#64748B'),locked:true},
    ]};
  }
  const componentId = slideId.startsWith('component:') ? slideId.slice(10) : '';
  const pages = presentationPages(plan,sources), page = pages.find(p=>p.componentId===componentId);
  if (!page) throw new Error('Componente não encontrado na apresentação.');
  const report = reportFor(plan,componentId);
  const elements:SlideElement[] = [
    {...text('classification',S.report.classification,classification,7,'#64748B'),align:'r',locked:true},
    {id:'brand',type:'image',...S.report.brand,asset:'brand'},
    text('title',S.report.title,page.title,20*scale,accent,true),
    text('subtitle',S.report.subtitle,page.subtitle,8*scale,'#64748B'),
    {...text('footer',{x:36,y:524,w:850,h:12},footer,6,'#64748B'),locked:true},
    {...text('page',{x:894,y:524,w:42,h:12},`${pages.indexOf(page)+1}/${pages.length}`,6,'#64748B'),align:'r',locked:true},
  ];
  const sections = page.sections.filter(s=>s.visible), boxes=reportPanelLayout(sections.length,report.showTimeline);
  if(report.showTimeline)elements.push({id:`section-${report.sections[0]?.id || 'schedule'}-timeline`,type:'timeline',...S.report.timeline,componentId});
  sections.forEach((section,index)=>{
    const box=boxes[index];
    const prefix=`section-${section.id}`;
    elements.push({id:prefix+'-box',type:'shape',shape:'rect',...box,fill:'#FFFFFF',stroke:'#C9CCD6'},
      {id:prefix+'-rail',type:'shape',shape:'rect',x:box.x,y:box.y,w:6,h:box.h,fill:accent},
      text(prefix+'-title',{x:box.x+16,y:box.y+9,w:box.w-112,h:20},section.title,11.5*scale,accent,true),
      {id:prefix+'-status',type:'status',x:box.x+box.w-89,y:box.y+7,w:80,h:20,label:copy('risk', locale),level:section.resolvedStatus==='none'?-1:section.resolvedStatus==='green'?0:section.resolvedStatus==='orange'?1:2});
    const body={x:box.x+16,y:box.y+34,w:box.w-30,h:box.h-42};
    if(section.image){
      elements.push({id:prefix+'-image',type:'image',x:body.x+body.w*.62,y:body.y,w:body.w*.38,h:body.h,src:section.image});
      body.w*=.6;
    }
    elements.push(text(prefix+'-content',body,section.content,9*scale,'#475569'));
  });
  return {id:slideId,background:'#FFFFFF',elements};
}

export function resolveSlideScene(base:SlideScene,presentation?:PlanPresentation, referenceBases: SlideScene[] = []):SlideScene {
  const edit=presentation?.slideEdits?.find(e=>e.slideId===base.id);
  if(!edit)return base;
  const originals=new Map(base.elements.map(e=>[e.id,e]));
  const replacements=new Map(edit.elements.filter(e=>!originals.get(e.id)?.locked).map(e=>{
    const original = originals.get(e.id);
    if (!original) return [e.id, e] as const;
    const patch = { ...e };
    // Older versions saved whole objects for a spatial edit. Only recognize a
    // generated payload when the entire content matches a known automatic base
    // and a spatial/style property actually changed. Custom text stays verbatim.
    const spatial = referenceBases.some(scene => {
      const candidate = scene.elements.find(item => item.id === e.id);
      return candidate && ['x','y','w','h','rotation','font','size','color','bold','italic','underline','align','fill','stroke'].some(key => e[key as keyof SlideElement] !== candidate[key as keyof SlideElement]);
    });
    if (spatial) for (const key of ['text','rows','label'] as const) {
      if (patch[key] !== undefined && referenceBases.some(scene => {
        const candidate = scene.elements.find(item => item.id === e.id);
        return candidate && JSON.stringify(candidate[key]) === JSON.stringify(patch[key]);
      })) delete patch[key];
    }
    return [e.id, { ...original, ...patch }] as const;
  }));
  const elements=base.elements.filter(e=>e.locked||!edit.removedIds.includes(e.id)).map(e=>replacements.get(e.id)||e);
  for (const e of edit.elements) {
    if (!originals.has(e.id) && !(base.id.startsWith('component:') && e.id.startsWith('section-'))) elements.push(e);
  }
  const positions=new Map(edit.order.map((id,i)=>[id,i]));
  elements.sort((a,b)=>(positions.get(a.id)??10000)-(positions.get(b.id)??10000));
  const hidden = new Set(edit.hiddenIds);
  // Protected provenance stays visible above user-created layers.
  return {id:base.id,background:edit.background||base.background,elements:[
    ...elements.filter(e=>!e.locked).map(e => hidden.has(e.id) ? { ...e, hidden: true } : e),
    ...elements.filter(e=>e.locked),
  ]};
}

export function saveSlideScene(presentation:PlanPresentation,base:SlideScene,next:SlideScene):PlanPresentation {
  const byId=new Map(base.elements.map(e=>[e.id,e])), nextIds=new Set(next.elements.map(e=>e.id));
  const previous = presentation.slideEdits?.find(edit => edit.slideId === base.id);
  const detached = (id: string) => base.id.startsWith('component:') && id.startsWith('section-') && !byId.has(id);
  const hiddenIds = [...new Set([
    ...next.elements.filter(e => e.hidden && !e.locked && !byId.get(e.id)?.locked).map(e => e.id),
    ...(previous?.hiddenIds?.filter(detached) ?? []),
  ])];
  const elementChanges = next.elements
    .filter(e => !byId.get(e.id)?.locked)
    .map(({ hidden: _hidden, ...element }) => element)
    .filter(element => JSON.stringify(element) !== JSON.stringify(byId.get(element.id)));
  const edit={slideId:base.id,background:next.background===base.background?undefined:next.background,
    // The persisted schema requires complete text/table objects. Resolution
    // recognizes their unchanged generated payload against locale bases.
    elements:[...elementChanges,
      ...(previous?.elements.filter(e => detached(e.id)) ?? [])],
    ...(hiddenIds.length ? { hiddenIds } : {}),
    removedIds:[...base.elements.filter(e=>!e.locked&&!nextIds.has(e.id)).map(e=>e.id),
      ...(previous?.removedIds.filter(detached) ?? [])],
    order:[...next.elements.map(e=>e.id), ...(previous?.order.filter(detached) ?? [])]};
  const edits=(presentation.slideEdits||[]).filter(e=>e.slideId!==base.id);
  if(edit.background||edit.elements.length||edit.removedIds.length||hiddenIds.length||edit.order.some((id,i)=>base.elements[i]?.id!==id))edits.push(edit);
  return {...presentation,slideEdits:edits};
}

/** Locale affects generation only; persisted edits always take precedence. */
export function presentationSlideScene(plan: Plan, slideId: string, sources: PresentationSources = {}): SlideScene {
  const base = defaultSlideScene(plan, slideId, sources);
  const references = sources.locale === undefined ? [] : [undefined, 'pt-BR', 'en', 'it'].map(locale =>
    defaultSlideScene(plan, slideId, { ...sources, locale: locale as PresentationSources['locale'] }));
  const scene = resolveSlideScene(base, plan.document.presentation, references);
  if (slideId !== 'cover') return scene;
  const oldTitles = [undefined, 'pt-BR', 'en', 'it'].map(locale =>
    `${plan.name} – ${copy('projectStatus', locale as PresentationSources['locale'])}`);
  return { ...scene, elements: scene.elements.map(element => {
    if (element.id === 'cover-title' && oldTitles.includes(element.text ?? '')) return { ...element, text: plan.name };
    if (element.id === 'cover-subtitle' && /^One Page Report · \d+ /.test(element.text ?? '')) {
      return { ...element, text: presentationResponsible(plan, sources.locale, sources.responsibleName) };
    }
    return element;
  }) };
}

export const slideAssetPath=(asset:SlideElement['asset'])=>asset==='cover-background'?'/assets/presentation/cover-background.jpeg':asset==='wordmark'?'/assets/presentation/stellantis-white.png':'/assets/logo-stellantis.png';

export const isSlideElementVisible = (element: SlideElement) => element.locked || !element.hidden;
