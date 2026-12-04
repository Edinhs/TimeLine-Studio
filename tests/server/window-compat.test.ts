import { afterEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { createExportBytes, createOPRBytes, toLegacyPlan } from '../../lib/export';
import { approveImportDocument, legacyJson, structuredRows } from '../../server/imports';
import { blankDocument } from '../../server/domain';
import type { Plan } from '../../shared/types';

function fixture():Plan {
 const document=blankDocument();
 document.meta={chartStart:'2026-04-04',chartEnd:'2028-09-20',axisMode:'week',showTodayLine:true,todayDate:'2027-02-15'};
 document.components=[{id:'component',name:'Desenvolvimento',order:0}];
 document.events=[{id:'review',label:'Revisão',kind:'review',when:{kind:'absolute',date:'2027-04-02'}}];
 document.activities=[{id:'activity',componentId:'component',name:'Validação',start:{kind:'absolute',date:'2026-06-01'},end:{kind:'event',eventId:'review',weeks:0},status:'planned',lane:0,markers:[],delays:[]}];
 return {id:'window-plan',name:'Plano sem SOP',type:'Module',region:'LATAM',ownerId:'owner',classification:'C2',status:'on_track',sopDate:'',version:1,programIds:[],folderIds:[],document,createdAt:'2026-04-01T12:00:00Z',updatedAt:'2026-04-01T12:00:00Z',illustrative:true};
}
afterEach(()=>vi.useRealTimers());

describe('janela do cronograma e Hoje na compatibilidade',()=>{
 it('exporta e reimporta JSON nativo sem SOP, preservando janela, Hoje, âncoras e sete cards',()=>{
  const plan=fixture(),raw=JSON.parse(new TextDecoder().decode(createExportBytes(plan,'json'))),result=legacyJson(raw,'fixture.json');
  expect(raw.project).toMatchObject({chart_start:'2026-04-04',chart_end:'2028-09-20',axis_mode:'week',today:'2027-02-15'});
  expect(raw.project).not.toHaveProperty('sop_date');expect(raw.argus.sopDate).toBe('');
  expect(raw.milestones.map((event:{label:string})=>event.label)).toEqual(['Revisão']);
  expect(result.document.meta).toEqual(plan.document.meta);expect(result.sopDate).toBe('');expect(result.warnings).toEqual([]);
  expect(result.document.activities).toEqual(plan.document.activities);expect(result.document.oprCards).toHaveLength(7);
  expect(approveImportDocument(result.document,result.sopDate).meta.todayDate).toBe('2027-02-15');
 });
 it('preserva a data Hoje nos envelopes nativos sem converter ausência em data fixa',()=>{
  const plan=fixture();
  for(const input of [plan.document,{document:plan.document,sopDate:''},{argus:{document:plan.document,sopDate:''}}])expect(legacyJson(input,'fixture').document.meta.todayDate).toBe('2027-02-15');
  delete plan.document.meta.todayDate;
  const raw=toLegacyPlan(plan),result=legacyJson(raw,'fixture');expect(result.document.meta).not.toHaveProperty('todayDate');
  plan.document.meta.todayDate='';expect(legacyJson(plan.document,'fixture').document.meta).not.toHaveProperty('todayDate');
 });
 it('Hoje dinâmico usa a data de São Paulo inclusive na virada UTC e continua dinâmico no documento',()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2027-02-16T01:30:00Z'));
  const plan=fixture();delete plan.document.meta.todayDate;
  expect(toLegacyPlan(plan).project.today).toBe('2027-02-15');expect(plan.document.meta.todayDate).toBeUndefined();
  vi.setSystemTime(new Date('2027-02-16T04:00:00Z'));expect(toLegacyPlan(plan).project.today).toBe('2027-02-16');
 });
 it('legado puro preserva janela, modelo do eixo e Hoje válido sem exigir SOP',()=>{
  const raw=toLegacyPlan(fixture());delete raw.argus;
  const result=legacyJson(raw,'fixture');expect(result.document.meta).toMatchObject({chartStart:'2026-04-04',chartEnd:'2028-09-20',axisMode:'week',todayDate:'2027-02-15'});
  expect(result.sopDate).toBe('');expect(result.warnings).toEqual([]);expect(()=>approveImportDocument(result.document,'')).not.toThrow();
  delete raw.project.today;raw.meta={today:'15/02/2027'};expect(legacyJson(raw,'fixture').document.meta.todayDate).toBe('2027-02-15');
  delete raw.meta;expect(legacyJson(raw,'fixture').document.meta).not.toHaveProperty('todayDate');
  raw.project.today='2027-02-30';const invalid=legacyJson(raw,'fixture');expect(invalid.document.meta).not.toHaveProperty('todayDate');expect(invalid.warnings.some(warning=>warning.includes('Hoje'))).toBe(true);
 });
 it('não ressuscita um SOP antigo guardado no payload legado ao exportar plano sem SOP',()=>{
  const plan=fixture();plan.document.legacyPayload={project:{sop_date:'2029-01-01',custom_layout:'preservado'},milestones:[{id:'SOP',label:'SOP',date:'2029-01-01'}]};
  const raw=JSON.parse(JSON.stringify(toLegacyPlan(plan)));expect(raw.project).not.toHaveProperty('sop_date');expect(raw.project.custom_layout).toBe('preservado');expect(raw.milestones).toHaveLength(1);expect(raw.milestones[0].label).toBe('Revisão');
 });
 it('tabela absoluta sem SOP pode ser aceita; referências SOP sem milestone permanecem sinalizadas',()=>{
  const absolute=structuredRows([{nome:'Validação',inicio:'04/04/2026',fim:'20/09/2028'}],'fixture');
  expect(absolute.sopDate).toBe('');expect(absolute.warnings).toEqual([]);expect(()=>approveImportDocument(absolute.document,'')).not.toThrow();
  const relative=structuredRows([{nome:'Validação',inicio:'SOP-2',fim:'SOP'}],'fixture');expect(relative.warnings.some(warning=>warning.includes('SOP'))).toBe(true);expect(()=>approveImportDocument(relative.document,'')).toThrow();
 });
 it('referências em semanas usam o milestone SOP cadastrado sem fabricar o campo de produção',()=>{
  const plan=fixture();plan.document.events.push({id:'production',code:'SOP',label:'Marco de produção',kind:'milestone',when:{kind:'absolute',date:'2028-01-10'}});
  plan.document.activities[0].end={kind:'sop',weeks:-2};
  const raw=toLegacyPlan(plan),result=legacyJson(raw,'fixture');expect(raw.activities[0].end).toBe('2027-12-27');expect(raw.argus.sopDate).toBe('');
  expect(result.sopDate).toBe('');expect(result.warnings).toEqual([]);expect(result.document.activities[0].end).toEqual({kind:'sop',weeks:-2});expect(()=>approveImportDocument(result.document,'')).not.toThrow();
 });
 it('SVG, CSV, PDF, XLSX, PDP PPTX e OPR exportam sem criar milestone SOP',async()=>{
  const plan=fixture(),svg=new TextDecoder().decode(createExportBytes(plan,'svg')),csv=new TextDecoder().decode(createExportBytes(plan,'csv'));
  expect(svg).toContain('Revisão');expect(svg).not.toContain('>SOP<');expect(csv).toContain('2026-06-01');
  expect(new TextDecoder().decode(createExportBytes(plan,'pdf').slice(0,8))).toContain('%PDF-1.');
  const workbook=XLSX.read(createExportBytes(plan,'xlsx'),{type:'array'}),milestones=XLSX.utils.sheet_to_json(workbook.Sheets['Input Milestone'],{header:1}) as unknown[][];
  expect(JSON.stringify(milestones)).toContain('Revisão');expect(JSON.stringify(milestones)).not.toContain('SOP');
  for(const bytes of [createExportBytes(plan,'pptx'),createOPRBytes(plan)]){
   const zip=await JSZip.loadAsync(bytes),slide=await zip.file('ppt/slides/slide1.xml')!.async('string');expect(slide).toContain('Revisão');expect(slide).not.toContain('<a:t>SOP</a:t>');
  }
 });
});
