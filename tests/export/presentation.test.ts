import { describe, expect, it } from 'vitest';
import { buildDisplayList, resolveTokens } from '../../lib/legacy-engine.mjs';
import { createExportBytes, timelineSVG, toLegacyPlan } from '../../lib/export';
import { DIMENSIONS, DIMENSION_PRESETS, LEGEND_STATUSES } from '../../shared/presentation';
import { extractImport } from '../../server/imports';
import { readConfig } from '../../server/config';
import type { Plan } from '../../shared/types';

const fixture = (): Plan => ({ id:'presentation', name:'Apresentação', ownerId:'owner', type:'Module', region:'LATAM',
 classification:'C2', status:'on_track', sopDate:'', version:1, programIds:[], folderIds:[], illustrative:true,
 createdAt:'2026-10-01T00:00:00Z', updatedAt:'2026-10-01T00:00:00Z',
 document:{schemaVersion:'argus-1',meta:{chartStart:'2026-01-01',chartEnd:'2026-12-31',axisMode:'month',showTodayLine:false},
 groups:[],components:[{id:'c',name:'Componente',order:0}],events:[],
 activities:[{id:'a',componentId:'c',name:'Atividade',start:{kind:'absolute',date:'2026-02-01'},end:{kind:'absolute',date:'2026-11-01'},status:'planned',lane:0,markers:[],delays:[]}],oprCards:[]}});
const samples = (dl:any) => dl.prims.filter((p:any) => p.k === 'rect' && p.w === 11 && p.h === 8);

describe('apresentação personalizada nas exportações', () => {
 it('personaliza título, nomes e visibilidade com cores fixas e barras independentes', () => {
  const plan=fixture();plan.document.meta.legend={title:'Legenda <PDP>',statuses:{attention:{label:'Em desenvolvimento',hidden:false},concluded:{hidden:true},ontime:{label:'Planejada',fill:'#123456',stroke:'#234567',text:'#FEDCBA'}}};
  const legacy=toLegacyPlan(plan),dl:any=buildDisplayList(legacy);
  expect(samples(dl).map((p:any)=>p.fill)).toEqual(LEGEND_STATUSES.filter(s=>s.key!=='concluded').map(s=>s.fill));
  expect(dl.prims.some((p:any)=>p.s==='Legenda <PDP>')).toBe(true);
  expect(dl.prims.some((p:any)=>p.s==='Em desenvolvimento')).toBe(true);
  expect(dl.prims.some((p:any)=>p.s==='Concluded')).toBe(false);
  expect(dl.prims.find((p:any)=>p.id==='a').fill).toBe('#123456');
  expect(timelineSVG(plan)).toContain('Legenda &lt;PDP&gt;');
  expect(legacy.project.legend.statuses.ontime.fill).toBe('#123456');
  expect(legacy.project.legend.samples.ontime.fill).toBe('#C5D2F2');
 });
 it('mostra os cinco estados mesmo quando o plano usa apenas um deles, com chanfrado da cor do estado', () => {
  const plan=fixture(),dl:any=buildDisplayList(toLegacyPlan(plan));
  expect(samples(dl).map((p:any)=>p.fill)).toEqual(LEGEND_STATUSES.map(s=>s.fill));
  for(const s of LEGEND_STATUSES)expect(dl.prims.some((p:any)=>p.s===s.label)).toBe(true);
  expect(dl.prims.find((p:any)=>p.id==='a').fill).toBe('#C5D2F2');
  expect(dl.prims.filter((p:any)=>p.role==='activity-bevel')).toHaveLength(4);
 });
 it.each(['whole','all-statuses'] as const)('oculta a caixa e o título quando %s está oculto', variant => {
  const plan=fixture();plan.document.meta.legend={title:'Legenda exclusiva',hidden:variant==='whole',statuses:Object.fromEntries(LEGEND_STATUSES.map(s=>[s.key,{hidden:variant==='all-statuses'}]))};
  const dl:any=buildDisplayList(toLegacyPlan(plan));expect(samples(dl)).toHaveLength(0);
  expect(dl.prims.some((p:any)=>p.s==='Legenda exclusiva')).toBe(false);
  expect(dl.prims.some((p:any)=>p.id==='a')).toBe(true);
 });
 it('usa todas as dimensões explícitas sem truncar os antigos máximos menores', () => {
  const plan=fixture();plan.document.meta.layout={month_w:110,week_w:78,row_h:90,bar_h:55,panel_w:400,band_h:460,font_scale:1.8};
  const legacy=toLegacyPlan(plan),tokens=resolveTokens(legacy);
  expect(tokens).toMatchObject({MONTH_W:110,WEEK_W:78,ROW_H:90,BAR_H:55,PANEL_W:400,BAND_H:460,FONT_SCALE:1.8});
  const dl:any=buildDisplayList(legacy);expect(dl.prims.find((p:any)=>p.id==='a').h).toBe(55*.9);
  expect(dl.width).toBeGreaterThan(12*110+400);
  const week=structuredClone(legacy);week.project.axis_mode='week';expect(buildDisplayList(week).width).toBeGreaterThan(dl.width);
 });
 it('limites exportados seguem o contrato e a barra cabe na linha', () => {
  const plan=fixture();plan.document.meta.layout=Object.fromEntries(Object.entries(DIMENSIONS).map(([key,spec])=>[key,spec.max+100]));
  const tokenKeys:Record<string,string>={month_w:'MONTH_W',week_w:'WEEK_W',row_h:'ROW_H',bar_h:'BAR_H',panel_w:'PANEL_W',band_h:'BAND_H',font_scale:'FONT_SCALE'};
  const tokens:Record<string,unknown>=resolveTokens(toLegacyPlan(plan));for(const[key,spec]of Object.entries(DIMENSIONS))expect(tokens[tokenKeys[key]]).toBe(spec.max);
  plan.document.meta.layout={row_h:10,bar_h:60};expect(resolveTokens(toLegacyPlan(plan)).BAR_H).toBe(8);
 });
 it.each(Object.entries(DIMENSION_PRESETS))('preserva o preset %s nas primitivas', (_name,layout) => {
  const plan=fixture();plan.document.meta.layout={...layout};const dl:any=buildDisplayList(toLegacyPlan(plan));
  expect(dl.prims.find((p:any)=>p.id==='a').h).toBe(layout.bar_h*.9);
  expect(toLegacyPlan(plan).project.layout).toEqual(layout);
 });
 it('JSON reimportado preserva as sete dimensões e preferências sem mudar o documento original', async () => {
  const plan=fixture();plan.document.meta.layout={month_w:110,week_w:78,row_h:90,bar_h:55,panel_w:400,band_h:460,font_scale:1.8};
  plan.document.meta.legend={title:'Status do programa',hidden:false,statuses:{attention:{label:'Em andamento'},delayed:{hidden:true}}};
  const snapshot=structuredClone(plan);
  const imported=await extractImport(readConfig({ARGUS_ROOT:process.cwd()}),Buffer.from(createExportBytes(plan,'json')),'presentation.json','test');
  expect(imported.document.meta.layout).toEqual(plan.document.meta.layout);
  expect(imported.document.meta.legend).toEqual(plan.document.meta.legend);expect(plan).toEqual(snapshot);
 });
 it('escala 2 mantém os cinco nomes dentro da legenda e reserva espaço antes dos componentes', () => {
  const plan=fixture();plan.document.meta.layout={font_scale:2,band_h:60};
  plan.document.events=[{id:'m',label:'Marco protegido',kind:'milestone',when:{kind:'absolute',date:'2026-06-01'}}];
  plan.document.meta.todayDate='2026-05-01';plan.document.meta.showTodayLine=true;
  const dl:any=buildDisplayList(toLegacyPlan(plan));
  const title=dl.prims.find((p:any)=>p.s==='Components');
  const box=dl.prims.find((p:any)=>p.k==='rect'&&p.rx===2&&p.fill==='#FFFFFF'&&p.x<title.x&&p.y<title.y);
  const labels=LEGEND_STATUSES.map(s=>dl.prims.find((p:any)=>p.s===s.label));
  expect(title.size).toBe(14);expect(box.h).toBe(146);
  for(const label of labels){expect(label.size).toBe(13);expect(label.y-label.size).toBeGreaterThan(box.y);expect(label.y+label.size*.3).toBeLessThan(box.y+box.h);}
  for(let i=1;i<labels.length;i++)expect(labels[i].y-labels[i].size).toBeGreaterThan(labels[i-1].y+labels[i-1].size*.3);
  const component=dl.prims.find((p:any)=>p.k==='rect'&&p.rx===2&&p.fill==='#243782');
  expect(component.y).toBeGreaterThan(box.y+box.h);
  const milestone=dl.prims.find((p:any)=>p.s==='Marco protegido'),today=dl.prims.find((p:any)=>p.s==='Today');
  const bodyLines=dl.prims.filter((p:any)=>p.k==='line'&&p.x1===p.x2&&p.y2>dl.height-1);
  expect(bodyLines.length).toBeGreaterThan(3);
  for(const line of bodyLines)expect(line.y1).toBeGreaterThan(Math.max(milestone.y+milestone.size*.3,today.y+today.size*.3));
 });
});
