import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildCompactDisplayList, buildDisplayList, toSVG } from '../../lib/legacy-engine.mjs';
import { buildStudioDisplayList, createExportBytes, createOPRBytes, toLegacyPlan } from '../../lib/export';
import { ICON_OPTIONS } from '../../shared/activity-icons';
import { blankDocument } from '../../server/domain';
import { legacyJson } from '../../server/imports';
import type { Plan } from '../../shared/types';

function fixture():Plan {
 const document=blankDocument();document.meta.chartStart='2026-01-01';document.meta.chartEnd='2026-12-31';document.meta.showTodayLine=false;
 document.components=[{id:'component',name:'Component',order:0},{id:'other',name:'Other',order:1}];document.events=[];
 document.activities=[{id:'activity',componentId:'component',name:'Activity',status:'planned',lane:0,
  start:{kind:'absolute',date:'2026-03-01'},end:{kind:'absolute',date:'2026-10-01'},markers:[],delays:[],
  icons:ICON_OPTIONS.map((option,i)=>({id:'icon-'+option.kind,kind:option.kind,when:{kind:'absolute',date:`2026-06-${String(i+1).padStart(2,'0')}`},color:i===1?'#AE37B5':option.color,offsetY:-18,label:option.kind==='star'?'Marco visual':undefined}))}];
 document.annotations=[{id:'note',text:'Nota <plano> & equipe',date:'2026-08-01',y:.6,color:'#AE37B5',fontSize:14}];
 return {id:'direct-personalization',name:'PDP',ownerId:'owner',type:'Module',region:'LATAM',classification:'C2',status:'on_track',sopDate:'',version:1,illustrative:true,programIds:[],folderIds:[],createdAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z',document};
}
const variants=[['full',buildDisplayList],['compact',buildCompactDisplayList]] as const;

describe('personalização direta nas exportações',()=>{
 it.each(variants)('%s conserva os ícones vetoriais, cor personalizada e semana ISO',(_name,build)=>{
  const plan=fixture(),before=structuredClone(plan),legacy=toLegacyPlan(plan),legacyBefore=structuredClone(legacy),dl=build(legacy);
  const icons=dl.prims.filter((p:any)=>p.role==='activity-icon');
  expect(new Set(icons.map((p:any)=>p.iconKind))).toEqual(new Set(ICON_OPTIONS.map(option=>option.kind)));
  expect(icons.find((p:any)=>p.iconKind==='star').fill).toBe('#AE37B5');
  expect(dl.prims.some((p:any)=>p.role==='activity-icon-label'&&p.s==='Wk 23')).toBe(true);
  expect(dl.prims.some((p:any)=>p.role==='activity-icon-label'&&p.s==='Marco visual')).toBe(true);
  const note=dl.prims.find((p:any)=>p.role==='timeline-annotation');
  expect(note).toMatchObject({s:'Nota <plano> & equipe',fill:'#AE37B5'});
  expect(toSVG(dl)).toContain('Nota &lt;plano&gt; &amp; equipe');
  expect(plan).toEqual(before);expect(legacy).toEqual(legacyBefore);
 });

 it('compacto por componente exclui ícones de outras atividades e mantém notas globais',()=>{
  const dl=buildCompactDisplayList(toLegacyPlan(fixture()),'other');
  expect(dl.prims.filter((p:any)=>p.role==='activity-icon')).toHaveLength(0);
  expect(dl.prims.filter((p:any)=>p.role==='timeline-annotation')).toHaveLength(1);
 });

 it('posição acompanha âncora e deslocamento vertical preservados',()=>{
  const plan=fixture();plan.document.activities[0].icons=[{id:'pin',kind:'pin',when:{kind:'absolute',date:'2026-03-01'},offsetY:12}];
  const dl=buildDisplayList(toLegacyPlan(plan)),bar:any=dl.prims.find((p:any)=>p.id==='activity'),icon:any=dl.prims.find((p:any)=>p.role==='activity-icon');
  const xs=icon.pts.map((p:number[])=>p[0]),ys=icon.pts.map((p:number[])=>p[1]);
  expect((Math.min(...xs)+Math.max(...xs))/2).toBeCloseTo(bar.x);
  expect(Math.min(...ys)).toBeCloseTo(bar.y+1);
 });

 it.each(variants)('%s conserva a geometria da raia ao deslocar ícones verticalmente',(_name,build)=>{
  const plan=fixture();plan.document.activities[0].icons=plan.document.activities[0].icons!.slice(0,1);
  const first=build(toLegacyPlan(plan));plan.document.activities[0].icons![0].offsetY=-60;
  const moved=build(toLegacyPlan(plan));
  expect(moved.height).toBe(first.height);
  expect(moved.prims.find((p:any)=>p.id==='activity')).toEqual(first.prims.find((p:any)=>p.id==='activity'));
  const original:any=first.prims.find((p:any)=>p.role==='activity-icon'),after:any=moved.prims.find((p:any)=>p.role==='activity-icon');
  expect(after.pts[0][1]-original.pts[0][1]).toBeCloseTo(-42*(_name==='full'?1:.65));
 });

 it.each(variants)('%s conserva ícones antes/depois da atividade e offsets além de 80',(_name,build)=>{
  const plan=fixture();plan.document.activities[0].icons=[
   {id:'before',kind:'star',when:{kind:'absolute',date:'2026-02-01'},offsetY:-135,color:'#AE37B5'},
   {id:'after',kind:'star',when:{kind:'absolute',date:'2026-11-01'},offsetY:145,color:'#37AE85'}];
  const before=structuredClone(plan),legacy=toLegacyPlan(plan),dl=build(legacy);
  const bar:any=dl.prims.find((p:any)=>p.id==='activity'),left:any=dl.prims.find((p:any)=>p.iconId==='before'),right:any=dl.prims.find((p:any)=>p.iconId==='after');
  const scale=_name==='full'?1:.65;
  expect(left.pts[0][0]).toBeLessThan(bar.x);expect(right.pts[0][0]).toBeGreaterThan(bar.x+bar.w);
  expect(left.pts[0][1]).toBeCloseTo(bar.y-146*scale);expect(right.pts[0][1]).toBeCloseTo(bar.y+134*scale);
  const svg=toSVG(dl);
  expect(svg).toContain(left.pts[0].map((v:number)=>v.toFixed(2)).join(','));
  expect(svg).toContain(right.pts[0].map((v:number)=>v.toFixed(2)).join(','));
  expect(plan).toEqual(before);
 });

 it.each(variants)('%s desenha ícones sobre todas as barras para não ocultar posições livres',(_name,build)=>{
  const plan=fixture(),activity=plan.document.activities[0];
  activity.icons=[{id:'free-icon',kind:'star',when:{kind:'absolute',date:'2026-06-01'},offsetY:90}];
  plan.document.activities.push({...structuredClone(activity),id:'later-activity',componentId:'other',lane:0,icons:[]});
  const dl=build(toLegacyPlan(plan)),lastBar=dl.prims.findLastIndex((p:any)=>p.id==='later-activity');
  const iconIndexes=dl.prims.flatMap((p:any,i:number)=>p.role==='activity-icon'||p.role==='activity-icon-label'?[i]:[]);
  expect(lastBar).toBeGreaterThan(-1);expect(iconIndexes.length).toBeGreaterThan(0);
  expect(iconIndexes.every((i:number)=>i>lastBar)).toBe(true);
 });

 it('PDF/PPTX/OPR e roundtrip mantêm ícones livres e offsets não limitados',async()=>{
  const plan=fixture();plan.document.activities[0].icons=[
   {id:'before',kind:'star',when:{kind:'absolute',date:'2026-02-01'},offsetY:-135,color:'#AE37B5',label:'Antes livre'},
   {id:'after',kind:'star',when:{kind:'absolute',date:'2026-11-01'},offsetY:145,color:'#37AE85',label:'Depois livre'}];
  const dl=buildStudioDisplayList(plan),after:any=dl.prims.find((p:any)=>p.iconId==='after'),left=Math.min(...after.pts.map((pt:number[])=>pt[0])),top=Math.min(...after.pts.map((pt:number[])=>pt[1]));
  const scale=Math.min(900/dl.width,425/dl.height),expectedX=Math.round((30+left*scale)*12700),expectedY=Math.round((75+top*scale)*12700);
  const pdf=new TextDecoder().decode(createExportBytes(plan,'pdf'));expect(pdf).toContain('Antes livre');expect(pdf).toContain('Depois livre');
  const pdfScale=Math.min((1190.55-2*28.35)/dl.width,(841.89-2*28.35-16)/dl.height);
  const pdfX=(1190.55-dl.width*pdfScale)/2+after.pts[0][0]*pdfScale;
  const pdfY=841.89-(28.35+16+(841.89-2*28.35-16-dl.height*pdfScale)/2)-after.pts[0][1]*pdfScale;
  const rounded=(n:number)=>(Math.round(n*100)/100).toString();
  expect(pdf).toContain(`${rounded(pdfX)} ${rounded(pdfY)} m`);
  const deck=await JSZip.loadAsync(createExportBytes(plan,'pptx')),slide=await deck.file('ppt/slides/slide1.xml')!.async('string');
  expect(slide).toContain(`<a:off x="${expectedX}" y="${expectedY}"/>`);expect(slide).toContain('37AE85');
  const opr=await JSZip.loadAsync(createOPRBytes(plan)),compact=await opr.file('ppt/slides/slide1.xml')!.async('string');
  expect(compact).toContain('Antes livre');expect(compact).toContain('Depois livre');expect(compact).toContain('37AE85');
  const imported=legacyJson(JSON.parse(new TextDecoder().decode(createExportBytes(plan,'json'))),'free-icons');
  expect(imported.document.activities[0].icons).toEqual(plan.document.activities[0].icons);
 });

 it('datas fora da janela não inventam ícones ou notas nas bordas',()=>{
  const plan=fixture();plan.document.activities[0].icons![0].when={kind:'absolute',date:'2027-01-01'};plan.document.annotations![0].date='2027-01-01';
  const dl=buildDisplayList(toLegacyPlan(plan));
  expect(dl.prims.some((p:any)=>p.iconKind==='snowflake')).toBe(false);
  expect(dl.prims.some((p:any)=>p.role==='timeline-annotation')).toBe(false);
 });

 it('SVG, PDF, PPTX e OPR incluem notas e ícones em cores; JSON faz roundtrip sem perder dados',async()=>{
  const plan=fixture();
  const svg=new TextDecoder().decode(createExportBytes(plan,'svg'));expect(svg).toContain('Wk 23');expect(svg).toContain('#AE37B5');
  const pdf=new TextDecoder().decode(createExportBytes(plan,'pdf'));expect(pdf).toContain('Wk 23');expect(pdf).toContain('Marco visual');expect(pdf).toContain('Nota <plano> & equipe');
  for(const bytes of[createExportBytes(plan,'pptx'),createOPRBytes(plan)]){
   const deck=await JSZip.loadAsync(bytes),slide=await deck.file('ppt/slides/slide1.xml')!.async('string');
   expect(slide).toContain('Wk 23');expect(slide).toContain('Marco visual');expect(slide).toContain('Nota &lt;plano&gt; &amp; equipe');expect(slide).toContain('AE37B5');expect(slide).toContain('<a:custGeom>');
  }
  const imported=legacyJson(JSON.parse(new TextDecoder().decode(createExportBytes(plan,'json'))),'roundtrip');
  expect(imported.document.activities[0].icons).toEqual(plan.document.activities[0].icons);
  expect(imported.document.annotations).toEqual(plan.document.annotations);
 });
});
