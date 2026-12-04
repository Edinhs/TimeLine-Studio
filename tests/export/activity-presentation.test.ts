import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildCompactDisplayList, buildDisplayList, toSVG } from '../../lib/legacy-engine.mjs';
import { createExportBytes, createOPRBytes, toLegacyPlan } from '../../lib/export';
import { LEGEND_STATUSES } from '../../shared/presentation';
import { blankDocument } from '../../server/domain';
import { legacyJson } from '../../server/imports';
import type { Activity, Plan } from '../../shared/types';

function fixture():Plan {
 const document=blankDocument();document.meta.chartStart='2026-01-01';document.meta.chartEnd='2026-12-31';document.meta.showTodayLine=false;
 document.components=[{id:'component',name:'Component',order:0}];document.events=[];
 document.activities=[{id:'activity',componentId:'component',name:'Atividade principal',status:'planned',lane:0,
  start:{kind:'absolute',date:'2026-03-01'},end:{kind:'absolute',date:'2026-10-01'},markers:[],delays:[]}];
 return {id:'activity-presentation',name:'PDP',ownerId:'owner',type:'Module',region:'LATAM',classification:'C2',status:'on_track',sopDate:'',version:1,illustrative:true,programIds:[],folderIds:[],createdAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z',document};
}
const variants=[['full',buildDisplayList],['compact',buildCompactDisplayList]] as const;
const prims=(dl:any):any[]=>dl.prims;

describe('atividades com estado, marcadores e atrasos nas exportações',()=>{
 it.each(['planned','ongoing','attention','delayed','concluded','concluded_delay'] as Activity['status'][])(
  '%s acompanha a cor e o nome personalizados da legenda, sem mudar dados',status=>{
   const plan=fixture();plan.document.activities[0].status=status;
   const key=status==='planned'?'ontime':status==='ongoing'?'attention':status;
   plan.document.meta.legend={statuses:{[key]:{label:'Estado personalizado'}}};
   const before=structuredClone(plan),legacy=toLegacyPlan(plan),palette=LEGEND_STATUSES.find(s=>s.key===key)!;
   for(const[,build]of variants){
    const dl=build(legacy),bar=prims(dl).find(p=>p.id==='activity');
    expect(bar).toMatchObject({fill:palette.fill,stroke:palette.stroke});
    expect(prims(dl).find(p=>p.k==='text'&&p.s.startsWith('Atividade')).fill).toBe('#28364A');
   }
   expect(prims(buildDisplayList(legacy)).some(p=>p.s==='Estado personalizado')).toBe(true);
   expect(plan).toEqual(before);
  });

 it.each(variants)('%s reduz somente barra e fonte, preservando as dimensões armazenadas',(_variant,build)=>{
  const plan=fixture();plan.document.meta.layout={bar_h:28,row_h:38,font_scale:1};
  const legacy=toLegacyPlan(plan),before=structuredClone(legacy),dl=build(legacy);
  const bar=prims(dl).find(p=>p.id==='activity'),label=prims(dl).find(p=>p.k==='text'&&p.s.startsWith('Atividade'));
  expect(bar.h).toBeCloseTo(_variant==='full'?28*.9:9*.9);
  expect(label.size).toBeCloseTo((_variant==='full'?6.5:5.5)*.9);
  expect(legacy).toEqual(before);
 });

 it.each(variants)('%s coloca marcadores coincidentes com nome e data acima da atividade, sem sobreposição',(_variant,build)=>{
  const plan=fixture();plan.document.activities[0].markers=[
   {id:'one',label:'PV de validação',when:{kind:'absolute',date:'2026-06-01'},color:'#243782'},
   {id:'two',label:'Entrega de validação',when:{kind:'absolute',date:'2026-06-01'},color:'#C79B17'},
   {id:'empty',label:'Sem data'},
   {id:'outside',label:'Fora da janela',when:{kind:'absolute',date:'2027-01-01'}}];
  const dl=build(toLegacyPlan(plan)),bar=prims(dl).find(p=>p.id==='activity');
  const names=prims(dl).filter(p=>p.role==='activity-marker-name'),dates=prims(dl).filter(p=>p.role==='activity-marker-date'),arrows=prims(dl).filter(p=>p.role==='activity-marker');
  expect(names.map(p=>p.s)).toEqual(['PV de validação','Entrega de validação']);
  expect(dates.map(p=>p.s)).toEqual(['01/Jun/2026','01/Jun/2026']);
  expect(arrows.map(p=>p.fill)).toEqual(['#243782','#C79B17']);
  expect(names[0].y-names[0].size).toBeGreaterThan(dates[1].y+dates[1].size*.3);
  for(const p of names.concat(dates))expect(p.y+p.size*.3).toBeLessThan(bar.y);
  expect(arrows[0].pts.at(-1)[1]).toBeCloseTo(bar.y-.5);
  expect(prims(dl).filter(p=>p.role==='activity-marker-guide')).toHaveLength(1);
 });

 it.each(variants)('%s desenha cada atraso como quatro bordas vermelhas tracejadas à altura da barra',(_variant,build)=>{
  const plan=fixture();plan.document.activities[0].delays=[{start:'2026-10-01',end:'2026-11-01'},{start:'2026-04-01',end:'2026-05-01'}];
  const before=structuredClone(plan),dl=build(toLegacyPlan(plan)),bar=prims(dl).find(p=>p.id==='activity');
  const outlines=prims(dl).filter(p=>p.role==='activity-delay');expect(outlines).toHaveLength(8);
  for(const line of outlines){expect(line).toMatchObject({k:'line',stroke:'#D83D48',dash:'6 4'});expect([bar.y,bar.y+bar.h]).toContain(line.y1);expect([bar.y,bar.y+bar.h]).toContain(line.y2);}
  expect(outlines[0].x1).toBeCloseTo(bar.x+bar.w);expect(outlines[0].x2).toBeGreaterThan(outlines[0].x1);
  expect(toSVG(dl)).toContain('stroke="#D83D48" stroke-width="1.1" stroke-dasharray="6 4"');expect(plan).toEqual(before);
 });

 it('SVG, PDF, PowerPoint e OPR conservam marcadores e atraso tracejado; JSON preserva seus dados',async()=>{
  const plan=fixture();plan.document.activities[0].markers=[{id:'pv',label:'PV confirmado',when:{kind:'absolute',date:'2026-06-01'}}];
  plan.document.activities[0].delays=[{start:'2026-10-01',end:'2026-11-01'}];
  const svg=new TextDecoder().decode(createExportBytes(plan,'svg'));expect(svg).toContain('PV confirmado');expect(svg).toContain('01/Jun/2026');expect(svg).toContain('stroke-dasharray="6 4"');
  const pdf=new TextDecoder().decode(createExportBytes(plan,'pdf'));expect(pdf).toContain('PV confirmado');expect(pdf).toMatch(/\[[\d.]+ [\d.]+\] 0 d/);
  for(const bytes of[createExportBytes(plan,'pptx'),createOPRBytes(plan)]){
   const deck=await JSZip.loadAsync(bytes),slide=await deck.file('ppt/slides/slide1.xml')!.async('string');
   expect(slide).toContain('PV confirmado');expect(slide).toContain('01/Jun/2026');expect(slide).toContain('<a:srgbClr val="D83D48"/></a:solidFill><a:prstDash val="dash"/>');
  }
  const imported=legacyJson(JSON.parse(new TextDecoder().decode(createExportBytes(plan,'json'))),'roundtrip');
  expect(imported.document.activities[0]).toEqual(plan.document.activities[0]);
 });
});
