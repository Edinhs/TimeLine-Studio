import { describe, expect, it } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { activityMidpoint, builderError, durationBetween, eventDependents, moveBuilderActivity, moveBuilderComponent, orderedBuilderActivities, orderedBuilderComponents, removeBuilderComponent } from '../../web/pdp-builder-state';
const fixture=()=>structuredClone(demoSeed().plans[0]);
describe('rascunho dos editores do PDP',()=>{
 it('identifica dependências diretas, transitivas e de marcadores antes de excluir marco',()=>{const plan=fixture(),[first,second,third]=plan.document.events;second.when={kind:'event',eventId:first.id,weeks:1};third.when={kind:'event',eventId:second.id,weeks:2};const activity=plan.document.activities[0];activity.start={kind:'absolute',date:'2026-01-01'};activity.end={kind:'absolute',date:'2026-02-01'};activity.markers=[{id:'marker-test',label:'Teste',when:{kind:'event',eventId:third.id,weeks:0}}];expect(eventDependents(plan,first.id)).toEqual(expect.arrayContaining([second.label,third.label,activity.name]));expect(eventDependents(plan,first.id)).not.toContain(first.label);});
 it('protege âncoras SOP apenas quando o plano depende do milestone real',()=>{const plan=fixture();plan.sopDate='';const event=plan.document.events[0];event.code='SOP';event.when={kind:'absolute',date:'2027-10-04'};const activity=plan.document.activities[0];activity.start={kind:'sop',weeks:-1};activity.end={kind:'sop',weeks:0};expect(eventDependents(plan,event.id)).toContain(activity.name);plan.sopDate='2027-10-04';expect(eventDependents(plan,event.id)).not.toContain(activity.name);});
 it('percorre referências cíclicas sem travar a exclusão de marco independente',()=>{const plan=fixture(),[first,second,third]=plan.document.events;first.when={kind:'event',eventId:second.id,weeks:0};second.when={kind:'event',eventId:first.id,weeks:0};expect(eventDependents(plan,third.id)).not.toContain(first.label);expect(eventDependents(plan,first.id)).toContain(second.label);});
 it('aceita o documento legado válido sem mudar datas ou dados',()=>{const plan=fixture(),before=JSON.stringify(plan);expect(builderError(plan)).toBe('');expect(JSON.stringify(plan)).toBe(before);});
 it('mantém SOP opcional quando só há âncoras absolutas',()=>{const plan=fixture();plan.sopDate='';plan.document.events=[];plan.document.activities=[];expect(builderError(plan)).toBe('');});
 it('bloqueia janela incompleta ou invertida sem transformar a entrada',()=>{const plan=fixture();plan.document.meta.chartStart='';expect(builderError(plan)).toContain('datas válidas');expect(plan.document.meta.chartStart).toBe('');plan.document.meta.chartStart='2030-01-01';expect(builderError(plan)).toContain('posterior');});
 it('bloqueia nomes vazios e dimensões fora dos limites',()=>{const plan=fixture();plan.document.components[0].name=' ';expect(builderError(plan)).toContain('componente');plan.document.components[0].name='Teste';plan.document.meta.layout={row_h:0};expect(builderError(plan)).toContain('dimensões');});
 it('bloqueia marcos sem data e referências cíclicas',()=>{const plan=fixture();plan.document.events[0].when={kind:'absolute',date:''};expect(builderError(plan)).not.toBe('');plan.document.events[0].when={kind:'event',eventId:plan.document.events[1].id,weeks:0};plan.document.events[1].when={kind:'event',eventId:plan.document.events[0].id,weeks:0};expect(builderError(plan)).not.toBe('');});
 it('bloqueia atividade invertida, sublinha fracionada e atraso incompleto',()=>{const plan=fixture(),a=plan.document.activities[0];a.start={kind:'absolute',date:'2027-12-31'};a.end={kind:'absolute',date:'2027-01-01'};expect(builderError(plan)).toContain('termina antes');a.end={kind:'absolute',date:'2027-12-31'};a.lane=.5;expect(builderError(plan)).toContain('inteiro');a.lane=0;a.delays=[{start:'2027-12-01',end:''}];expect(builderError(plan)).toContain('atraso');});
 it('detecta referências dependentes de marco removido em vez de inventar outra data',()=>{const plan=fixture();plan.document.events=plan.document.events.filter(e=>e.id!=='SHRM');expect(builderError(plan)).not.toBe('');});
 it('remove componente e suas atividades, mantendo os sete cards OPR e outras frentes',()=>{const plan=fixture(),id=plan.document.components[0].id;plan.document.oprCards[0].componentId=id;const before=JSON.stringify(plan),next=removeBuilderComponent(plan,id);expect(next.document.components.some(c=>c.id===id)).toBe(false);expect(next.document.activities.some(a=>a.componentId===id)).toBe(false);expect(next.document.oprCards).toHaveLength(7);expect(next.document.oprCards[0].componentId).toBeUndefined();expect(next.document.activities).toHaveLength(plan.document.activities.filter(a=>a.componentId!==id).length);expect(JSON.stringify(plan)).toBe(before);expect(builderError(next)).toBe('');});
});

describe('reposicionamento explícito na construção do PDP', () => {
 const componentFixture=()=>{const plan=fixture();plan.document.components=Array.from({length:3},(_,index)=>({id:`component-${index}`,name:`Componente ${index}`,order:index}));return plan;};
 const activityFixture=(count=3)=>{const plan=componentFixture(),template=plan.document.activities[0];plan.document.activities=Array.from({length:count},(_,index)=>({...structuredClone(template),id:`activity-${index}`,componentId:'component-0',lane:index}));plan.document.activities.push({...structuredClone(template),id:'other-component-activity',componentId:'component-1',lane:17});return plan;};

 it('troca posições adjacentes reciprocamente, incluindo componentes de grupos diferentes',()=>{
   const plan=componentFixture();plan.document.components[0].groupId='group-a';plan.document.components[1].groupId='group-b';
   const before=structuredClone(plan),next=moveBuilderComponent(plan,'component-1',-1);
   expect(orderedBuilderComponents(next).map(item=>item.id)).toEqual(['component-1','component-0','component-2']);
   expect(next.document.components.map(item=>item.order)).toEqual([1,0,2]);expect(plan).toEqual(before);
   expect(next.document.events).toEqual(plan.document.events);expect(next.document.activities).toEqual(plan.document.activities);expect(next.document.oprCards).toEqual(plan.document.oprCards);
   expect(next.document.components.map(item=>item.groupId)).toEqual(plan.document.components.map(item=>item.groupId));
   expect(moveBuilderComponent(next,'component-1',1)).toEqual(plan);
 });

 it('mantém a ordem estável dos empates e normaliza lacunas somente ao mover',()=>{
   const plan=componentFixture();plan.document.components[0].order=8;plan.document.components[1].order=8;plan.document.components[2].order=40;
   expect(orderedBuilderComponents(plan).map(item=>item.id)).toEqual(['component-0','component-1','component-2']);
   expect(plan.document.components.map(item=>item.order)).toEqual([8,8,40]);
   const next=moveBuilderComponent(plan,'component-1',1);
   expect(orderedBuilderComponents(next).map(item=>item.id)).toEqual(['component-0','component-2','component-1']);
   expect(next.document.components.map(item=>item.order)).toEqual([0,2,1]);
 });

 it('limites e identificadores ausentes devolvem um clone sem normalização incidental',()=>{
   const plan=componentFixture();plan.document.components[0].order=4;plan.document.components[1].order=8;plan.document.components[2].order=40;
   for(const [id,direction] of [['component-0',-1],['component-2',1],['missing',-1]] as const){const next=moveBuilderComponent(plan,id,direction);expect(next).toEqual(plan);expect(next).not.toBe(plan);expect(next.document).not.toBe(plan.document);}
 });

 it('troca a atividade com sua vizinha e preserva âncoras, marcadores, atrasos e demais componentes',()=>{
   const plan=activityFixture();plan.document.activities[1].start={kind:'event',eventId:plan.document.events[0].id,weeks:-2};
   plan.document.activities[1].markers=[{id:'preserved-marker',label:'Entrega',when:{kind:'event',eventId:plan.document.events[0].id,weeks:0},color:'#abc123'}];
   plan.document.activities[1].delays=[{start:'2026-10-10',end:'2026-10-17'}];plan.document.oprCards[0].componentId='component-0';
   const before=structuredClone(plan),next=moveBuilderActivity(plan,'activity-1',-1);
   expect(orderedBuilderActivities(next,'component-0').map(item=>item.id)).toEqual(['activity-1','activity-0','activity-2']);
   expect(next.document.activities.map(item=>item.lane)).toEqual([1,0,2,17]);
   expect(next.document.activities.map(({lane,...item})=>item)).toEqual(plan.document.activities.map(({lane,...item})=>item));
   expect(next.document.components).toEqual(plan.document.components);expect(next.document.events).toEqual(plan.document.events);expect(next.document.oprCards).toEqual(plan.document.oprCards);expect(plan).toEqual(before);
 });

 it('ordena atividades empatadas por posição original e remove lacunas apenas no componente movido',()=>{
   const plan=activityFixture();plan.document.activities[0].lane=30;plan.document.activities[1].lane=30;plan.document.activities[2].lane=90;
   expect(orderedBuilderActivities(plan,'component-0').map(item=>item.id)).toEqual(['activity-0','activity-1','activity-2']);
   const next=moveBuilderActivity(plan,'activity-1',1);
   expect(orderedBuilderActivities(next,'component-0').map(item=>item.id)).toEqual(['activity-0','activity-2','activity-1']);
   expect(next.document.activities.map(item=>item.lane)).toEqual([0,2,1,17]);expect(plan.document.activities.map(item=>item.lane)).toEqual([30,30,90,17]);
 });

 it('respeita limites de posição, ausência de atividade e máximo de 101 sublinhas',()=>{
   const plan=activityFixture();for(const [id,direction] of [['activity-0',-1],['activity-2',1],['missing',1]] as const){const next=moveBuilderActivity(plan,id,direction);expect(next).toEqual(plan);expect(next).not.toBe(plan);}
   const full=activityFixture(101),moved=moveBuilderActivity(full,'activity-99',1);
   expect(orderedBuilderActivities(moved,'component-0').at(-1)?.id).toBe('activity-99');expect(Math.max(...orderedBuilderActivities(moved,'component-0').map(item=>item.lane))).toBe(100);
   const oversized=activityFixture(102);oversized.document.activities[101].lane=100;
   const unchanged=moveBuilderActivity(oversized,'activity-1',-1);expect(unchanged).toEqual(oversized);expect(unchanged).not.toBe(oversized);
 });
});

describe('duração de intervalos em semanas',()=>{
 it('mostra semanas completas e dias restantes sem contar o início duas vezes',()=>{
   expect(durationBetween('2026-10-13','2027-01-20')).toEqual({days:99,weeks:14,remainderDays:1});
   expect(durationBetween('2026-10-13','2026-10-20')).toEqual({days:7,weeks:1,remainderDays:0});
   expect(durationBetween('2026-10-13','2026-10-13')).toEqual({days:0,weeks:0,remainderDays:0});
   expect(durationBetween('2026-10-13','2026-10-16')).toEqual({days:3,weeks:0,remainderDays:3});
 });
 it('calcula por dias UTC em ano bissexto e datas que cruzam horário de verão',()=>{
   expect(durationBetween('2024-02-28','2024-03-01')).toEqual({days:2,weeks:0,remainderDays:2});
   expect(durationBetween('2024-03-09','2024-03-11')).toEqual({days:2,weeks:0,remainderDays:2});
   expect(durationBetween('0099-12-31','0100-01-01')).toEqual({days:1,weeks:0,remainderDays:1});
 });
 it('não inventa duração para valores incompletos, dias impossíveis ou intervalos invertidos',()=>{
   for(const [start,end] of [['','2026-10-20'],['2026-10-13',''],['2026-02-29','2026-03-01'],['2026-02-30','2026-03-01'],['2026-1-01','2026-02-01'],['2026-10-20','2026-10-13'],['2026-10-13T00:00:00Z','2026-10-20']])expect(durationBetween(start,end)).toBeNull();
 });
});

describe('centralização explícita do marcador na atividade',()=>{
 it('calcula o dia central de intervalos pares, ímpares e de um único dia sem modificar o plano',()=>{
  const plan=fixture(),activity=plan.document.activities[0];
  for(const [start,end,expected] of [['2026-10-10','2026-10-20','2026-10-15'],['2026-10-10','2026-10-15','2026-10-13'],['2026-10-10','2026-10-10','2026-10-10']]){
   activity.start={kind:'absolute',date:start};activity.end={kind:'absolute',date:end};const before=structuredClone(plan);
   expect(activityMidpoint(plan,activity)).toBe(expected);expect(plan).toEqual(before);
  }
 });
 it('usa dias UTC em ano bissexto e ao cruzar horário de verão',()=>{
  const plan=fixture(),activity=plan.document.activities[0];
  for(const [start,end,expected] of [['2024-02-28','2024-03-01','2024-02-29'],['2024-03-09','2024-03-11','2024-03-10']]){
   activity.start={kind:'absolute',date:start};activity.end={kind:'absolute',date:end};expect(activityMidpoint(plan,activity)).toBe(expected);
  }
 });
 it('resolve datas relativas ao SOP legado, ao milestone SOP e a outros eventos reais',()=>{
  const plan=fixture(),activity=plan.document.activities[0],event=plan.document.events[0];
  plan.sopDate='2026-10-20';activity.start={kind:'sop',weeks:-2};activity.end={kind:'sop',weeks:0};expect(activityMidpoint(plan,activity)).toBe('2026-10-13');
  plan.sopDate='';plan.document.events=[event];event.code='SOP';event.when={kind:'absolute',date:'2026-10-20'};expect(activityMidpoint(plan,activity)).toBe('2026-10-13');
  activity.start={kind:'event',eventId:event.id,weeks:-1};activity.end={kind:'event',eventId:event.id,weeks:1};const before=structuredClone(plan);
  expect(activityMidpoint(plan,activity)).toBe('2026-10-20');expect(plan).toEqual(before);
 });
 it('não inventa ponto central para datas incompletas, impossíveis ou invertidas',()=>{
  const plan=fixture(),activity=plan.document.activities[0];
  for(const [start,end] of [['','2026-10-20'],['2026-10-20',''],['2026-02-29','2026-03-01'],['2026-10-20','2026-10-10']]){
   activity.start={kind:'absolute',date:start};activity.end={kind:'absolute',date:end};const before=structuredClone(plan);
   expect(activityMidpoint(plan,activity)).toBeNull();expect(plan).toEqual(before);
  }
 });
 it('retorna ausência para eventos removidos, referências cíclicas e SOP indisponível',()=>{
  const plan=fixture(),activity=plan.document.activities[0],[first,second]=plan.document.events;
  activity.end={kind:'absolute',date:'2027-01-01'};activity.start={kind:'event',eventId:'missing',weeks:0};expect(activityMidpoint(plan,activity)).toBeNull();
  activity.start={kind:'event',eventId:first.id,weeks:0};first.when={kind:'event',eventId:second.id,weeks:0};second.when={kind:'event',eventId:first.id,weeks:0};expect(activityMidpoint(plan,activity)).toBeNull();
  plan.sopDate='';plan.document.events=[];activity.start={kind:'sop',weeks:0};const before=structuredClone(plan);expect(activityMidpoint(plan,activity)).toBeNull();expect(plan).toEqual(before);
 });
});
