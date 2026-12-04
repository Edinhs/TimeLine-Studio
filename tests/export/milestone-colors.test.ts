import { describe, expect, it } from 'vitest';
import { createExportBytes, toLegacyPlan } from '../../lib/export';
import { buildCompactDisplayList, buildDisplayList, toSVG } from '../../lib/legacy-engine.mjs';
import { legacyJson } from '../../server/imports';
import { blankDocument, validateDocument } from '../../server/domain';
import { MILESTONE_LINE_COLORS } from '../../shared/presentation';
import type { Plan } from '../../shared/types';

function fixture(lineColor?:string):Plan {
 const document=blankDocument();document.meta.showTodayLine=false;
 document.events=[{id:'event',label:'Marco de validação',code:'X0',kind:'milestone',when:{kind:'absolute',date:'2026-10-14'},lineColor}];
 document.components=[{id:'component',name:'Componente',order:0}];
 document.activities=[{id:'activity',componentId:'component',name:'Validação',start:{kind:'absolute',date:'2026-10-01'},end:{kind:'absolute',date:'2026-11-01'},status:'planned',lane:0,markers:[],delays:[]}];
 return {id:'colors',name:'Guia do milestone',ownerId:'owner',type:'Module',region:'LATAM',classification:'C2',status:'on_track',sopDate:'',version:1,illustrative:true,programIds:[],folderIds:[],createdAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z',document};
}
const dashed=(dl:any)=>dl.prims.filter((p:any)=>p.k==='line'&&p.dash);
const primitives=(dl:any):any[]=>dl.prims;

describe('cor de todos os elementos do milestone',()=>{
 it.each(MILESTONE_LINE_COLORS)('$label colore guia, nome, marcador e data em exportações e sobrevive ao JSON',({value})=>{
  const plan=fixture(value),before=structuredClone(plan),legacy=toLegacyPlan(plan),dl=buildDisplayList(legacy);
  expect(legacy.milestones[0]).toMatchObject({line_color:value,label_color:value,code:'X0'});
  expect(dashed(dl)).toHaveLength(1);expect(dashed(dl)[0].stroke).toBe(value);
  expect(primitives(dl).find(p=>p.k==='text'&&p.s==='Marco de validação').fill).toBe(value);
  expect(primitives(dl).find(p=>p.k==='poly'&&p.role!=='activity-bevel')).toMatchObject({fill:value,stroke:value});
  expect(primitives(dl).find(p=>p.id==='activity').fill).toBe('#C5D2F2');
  expect(toSVG(dl)).toContain(`stroke="${value}"`);
  const compact=buildCompactDisplayList(legacy);
  expect(dashed(compact)).toHaveLength(0);
  expect(primitives(compact).find(p=>p.k==='text'&&p.s==='Marco de validação').fill).toBe(value);
  expect(primitives(compact).find(p=>p.k==='poly'&&p.role!=='activity-bevel')).toMatchObject({fill:value,stroke:value});
  expect(primitives(compact).find(p=>p.k==='text'&&p.s==='14/Out/2026').fill).toBe(value);
  expect(primitives(compact).find(p=>p.id==='activity').fill).toBe('#C5D2F2');
  const imported=legacyJson(JSON.parse(Buffer.from(createExportBytes(plan,'json')).toString()),'roundtrip');
  expect(imported.document.events[0]).toEqual(plan.document.events[0]);
  expect(validateDocument(imported.document,'').events[0].lineColor).toBe(value);
  expect(plan).toEqual(before);
 });
 it('documento anterior mantém ausência de cor e conserva o nome padrão',()=>{
  const plan=fixture(),legacy=toLegacyPlan(plan);
  expect(plan.document.events[0].lineColor).toBeUndefined();
  expect(legacy.milestones[0].line_color).toBe('#6C80AA');
  expect(legacy.milestones[0].label_color).toBeUndefined();
  expect(dashed(buildDisplayList(legacy))[0].stroke).toBe('#6C80AA');
  for(const dl of [buildDisplayList(legacy),buildCompactDisplayList(legacy)]) {
   expect(primitives(dl).find(p=>p.k==='text'&&p.s==='Marco de validação').fill).toBe('#BF8F00');
   expect(primitives(dl).find(p=>p.k==='poly'&&p.role!=='activity-bevel')).toMatchObject({fill:'#BF8F00',stroke:'#BF8F00'});
  }
 });
 it('importação legada aceita somente hexadecimal, prioriza line_color e conserva rótulos personalizados',()=>{
  const legacy=toLegacyPlan(fixture());delete legacy.argus;
  legacy.milestones[0].color_override='#AABBCC';legacy.milestones[0].line_color='#243782';
  const imported=legacyJson(legacy,'legacy');
  expect(imported.document.events[0]).toMatchObject({lineColor:'#243782',code:'X0'});
  const exported=toLegacyPlan({...fixture(),document:imported.document});
  expect(exported.milestones[0]).toMatchObject({line_color:'#243782',label_color:'#243782',color_override:'#AABBCC'});
  const dl=buildDisplayList(exported);
  expect(primitives(dl).find(p=>p.s==='Marco de validação').fill).toBe('#243782');
  expect(primitives(dl).find(p=>p.k==='poly'&&p.role!=='activity-bevel')).toMatchObject({fill:'#243782',stroke:'#243782'});
  expect(dashed(dl)[0].stroke).toBe('#243782');
  legacy.milestones[0].line_color='red';expect(legacyJson(legacy,'fallback').document.events[0].lineColor).toBe('#AABBCC');
  legacy.milestones[0].color_override='url(script)';expect(legacyJson(legacy,'invalid').document.events[0].lineColor).toBeUndefined();
 });
 it('ausência preserva a cor legada de todos os elementos; escolha explícita conserva o override no documento',()=>{
  const plan=fixture();
  plan.document.legacyPayload={milestones:[{id:'event',color_override:'#AABBCC'}]};
  const before=structuredClone(plan);
  for(const color of [undefined,'#243782']) {
   plan.document.events[0].lineColor=color;
   const legacy=toLegacyPlan(plan);
   expect(legacy.milestones[0].color_override).toBe('#AABBCC');
   for(const dl of [buildDisplayList(legacy),buildCompactDisplayList(legacy)]) {
    expect(primitives(dl).find(p=>p.k==='text'&&p.s==='Marco de validação').fill).toBe(color||'#AABBCC');
    expect(primitives(dl).find(p=>p.k==='poly'&&p.role!=='activity-bevel')).toMatchObject({fill:color||'#AABBCC',stroke:color||'#AABBCC'});
   }
  }
  expect(plan.document.legacyPayload).toEqual(before.document.legacyPayload);
 });
 it.each(['red','url(script)','#FFF'])('engine ignora label_color inválida %s sem alterar marcador de atividade',color=>{
  const legacy=toLegacyPlan(fixture());legacy.milestones[0].label_color=color;
  legacy.activities[0].markers=[{label:'Marcador da atividade',date:'2026-10-20',color:'#123456'}];
  for(const dl of [buildDisplayList(legacy),buildCompactDisplayList(legacy)]) {
   expect(primitives(dl).find(p=>p.k==='text'&&p.s==='Marco de validação').fill).toBe('#BF8F00');
   expect(primitives(dl).find(p=>p.k==='poly'&&p.fill==='#BF8F00')).toMatchObject({stroke:'#BF8F00'});
   expect(primitives(dl).filter(p=>p.k==='poly'&&p.fill==='#123456')).toHaveLength(1);
  }
  const compact=buildCompactDisplayList(legacy);
  expect(primitives(compact).find(p=>p.k==='text'&&p.s==='Marcador da atividade').fill).toBe('#28364A');
  expect(primitives(compact).find(p=>p.k==='text'&&p.s==='14/Out/2026').fill).toBe('#BF8F00');
 });
 it('a escolha explícita do milestone não altera Today nem os marcadores de atividades',()=>{
  const plan=fixture('#C79B17');plan.document.meta.showTodayLine=true;plan.document.meta.todayDate='2026-10-15';
  const legacy=toLegacyPlan(plan);
  legacy.activities[0].markers=[{label:'Marcador da atividade',date:'2026-10-20',color:'#123456'}];
  const withoutColor=structuredClone(legacy);delete withoutColor.milestones[0].label_color;
  for(const render of [buildDisplayList,buildCompactDisplayList]) {
   const dl=render(legacy),before=render(withoutColor);
   expect(primitives(dl).find(p=>p.k==='text'&&p.s==='Today').fill).toBe(primitives(before).find(p=>p.k==='text'&&p.s==='Today').fill);
   expect(primitives(dl).filter(p=>p.k==='poly'&&p.fill==='#123456')).toHaveLength(1);
   expect(primitives(dl).find(p=>p.id==='activity').fill).toBe('#C5D2F2');
  }
 });
});
