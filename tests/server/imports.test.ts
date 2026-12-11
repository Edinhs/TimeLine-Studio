import { expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { extractImport, declaredClassification, legacyJson, structuredRows, itemsOf, approveImportDocument } from '../../server/imports';
import { buildPdfPageStructure, extractStructuredSchedule, parseFlexibleDate } from '../../server/import-parser';
import { mergeReimport } from '../../server/reimport';
import { readConfig } from '../../server/config';
import { demoSeed } from '../fixtures/demo-seed';
import { blankDocument, validateDocument } from '../../server/domain';
import { askAssistant } from '../../server/assistant';
import { SqliteStore } from '../../server/store';
import { toLegacyPlan } from '../../lib/export';
import type { Classification, ImportJob } from '../../shared/types';
const config=readConfig({ARGUS_ROOT:process.cwd()});
it('XLS binário real e XLSX importam linhas e não executam fórmulas',async()=>{for(const bookType of ['xls','xlsx'] as const){const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet([{nome:'Validação',componente:'Software',inicio:'01/10/2026',fim:'10/10/2026',sop:'01/12/2027'}]),'Plano');const buffer=XLSX.write(book,{bookType,type:'buffer'});const result=await extractImport(config,buffer,`plan.${bookType}`,'fixture');expect(result.document.activities[0].name).toBe('Validação');expect(result.document.activities[0].start).toEqual({kind:'absolute',date:'2026-10-01'});expect(result.sopDate).toBe('2027-12-01');expect(result.requiresModel).toBe(false);}});
it('datas ausentes não são inventadas e semanas SOP são mantidas',()=>{const result=structuredRows([{nome:'Teste',componente:'SW',inicio:'SOP-20',fim:''}],'fixture');expect(result.document.activities[0].start).toEqual({kind:'sop',weeks:-20});expect(result.document.activities[0].end).toEqual({kind:'absolute',date:''});expect(result.sopDate).toBe('');expect(result.items.some(i=>i.issues.length)).toBe(true);});
it('PNG real sem modelo exige revisão sem criar atividade',async()=>{const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');const result=await extractImport(config,png,'image.png','fixture');expect(result.requiresModel).toBe(true);expect(result.document.activities).toHaveLength(0);expect(result.sopDate).toBe('');});
it('legado recupera até oito cards e semáforos numéricos',()=>{const plan=demoSeed().plans[0],raw=toLegacyPlan(plan);delete raw.argus;raw.activities[0].status='ontime';raw.project.deck={slides:[{layout:'opr',elements:Array.from({length:8},(_,i)=>[{role:`opr-c${i}-box`},{role:`opr-c${i}-h`,text:`Card ${i}`},{role:`opr-c${i}-b`,runs:[{text:`Ponto ${i}`} ]},{role:`opr-c${i}-risk`,type:'status',level:i%3,slots:3}]).flat()}]};const imported=legacyJson(raw,'fixture');expect(imported.document.oprCards).toHaveLength(8);expect(imported.document.oprCards[7].text).toBe('Ponto 7');expect(imported.document.oprCards[0].status).toBe('green');expect(imported.document.oprCards[1].status).toBe('orange');expect(imported.document.oprCards[2].status).toBe('red');expect(imported.document.activities[0].status).toBe('planned');});
it('workspace nativo preserva C3 e âncoras',()=>{const plan=demoSeed().plans[2],native=toLegacyPlan(plan),workspace={ws_version:'1.0',active:'p',projects:[{id:'p',doc:native}]};expect(declaredClassification(Buffer.from(JSON.stringify(workspace)),'workspace.json')).toBe('C3');const result=legacyJson(workspace,'fixture');expect(result.document.activities[0].start).toEqual(plan.document.activities[0].start);expect(result.sopDate).toBe(plan.sopDate);});
it('classificação declarada reconhece os quatro níveis nos envelopes nativo e legado',()=>{
 for(const level of ['C1','C2','C3','C4'] as const){
  const plan=demoSeed().plans[0];plan.classification=level;
  expect(declaredClassification(Buffer.from(JSON.stringify(toLegacyPlan(plan))),'plan.json')).toBe(level);
  for(const raw of [{classification:level},{argus:{classification:level}},{project:{classification:level}},{document:{legacyPayload:{project:{classification:level}}}}])expect(declaredClassification(Buffer.from(JSON.stringify(raw)),'plan.json')).toBe(level);
 }
});
it('workspace mantém o maior nível de todos os planos, incluindo payloads preservados',()=>{
 const plan=demoSeed().plans[0],active=toLegacyPlan(plan),secret=toLegacyPlan({...plan,classification:'C4'}),workspace={ws_version:'1.0',active:'active',classification:'C1',projects:[{id:'active',classification:'C1',doc:active},{id:'inactive',classification:'C2',doc:secret}]};
 expect(declaredClassification(Buffer.from(JSON.stringify(workspace)),'workspace.json')).toBe('C4');
 const imported=legacyJson(workspace,'fixture');
 expect(imported.document.activities).toEqual(plan.document.activities);
 expect(imported.document.legacyPayload).toEqual(workspace);
 expect(declaredClassification(Buffer.from(JSON.stringify({document:imported.document})),'restored.json')).toBe('C4');
});
it('declarações inválidas falham sem mascarar níveis restritos, enquanto ausência é compatível',()=>{
 for(const classification of ['C5','Internal','',null,2]){
  const raw={classification:'C4',projects:[{doc:{project:{classification}}}]};
  expect(()=>declaredClassification(Buffer.from(JSON.stringify(raw)),'plan.json')).toThrow('classificação inválida');
 }
 expect(declaredClassification(Buffer.from(JSON.stringify({activities:[{classification:'workstream'}]})),'plan.json')).toBeUndefined();
 expect(declaredClassification(Buffer.from('{}'),'plan.json')).toBeUndefined();
 expect(declaredClassification(Buffer.from('{'),'plan.json')).toBeUndefined();
 expect(declaredClassification(Buffer.from(JSON.stringify({classification:'C4'})),'plan.csv')).toBeUndefined();
});
it('assistente consulta C1/C2, exige elegibilidade C3 e nunca envia conhecimento C4 sem ACL',async()=>{
 const state=demoSeed(),levels:Classification[]=['C1','C2','C3','C4'];
 state.knowledge=levels.map(classification=>({id:`knowledge-${classification}`,title:`Referencial ${classification}`,text:`Referencial evidencia ${classification}`,source:`${classification}.pdf`,section:'1',version:'1',classification,status:'validated'}));
 const store=new SqliteStore(':memory:',state);
 try{
  for(const c3 of [false,true]){
   const user={...state.users[0],c3},reply=await askAssistant(config,store,user,'Referencial evidencia');
   expect(reply.sources.map(source=>source.source)).toEqual(c3?['C1.pdf','C2.pdf','C3.pdf']:['C1.pdf','C2.pdf']);
   expect(reply.answer).not.toContain('C4');
   if(!c3)expect(reply.answer).not.toContain('C3');
  }
 }finally{await store.close();}
});
it('reimportação distingue nomes iguais em componentes e remapeia referências de eventos',()=>{const state=demoSeed(),plan=state.plans[0],base=blankDocument();base.components=[{id:'body',name:'Body',order:0},{id:'sw',name:'Software',order:1}];base.events=[{id:'SHRM',label:'SHRM',kind:'milestone',when:{kind:'absolute',date:'2027-06-01'}}];base.activities=base.components.map((c,i)=>({id:`a-${i}`,componentId:c.id,name:'Validação',start:{kind:'event',eventId:'SHRM',weeks:0},end:{kind:'absolute',date:'2027-08-01'},status:'planned',lane:0,markers:[],delays:[]}));plan.document=structuredClone(base);plan.document.activities[0].description='Nota manual';const incoming=structuredClone(base);incoming.components[0].id='new-body';incoming.components[1].id='new-sw';incoming.events[0].id='new-shrm';for(const [i,a]of incoming.activities.entries()){a.id=`new-a-${i}`;a.componentId=i?'new-sw':'new-body';a.start={kind:'event',eventId:'new-shrm',weeks:0};}const first:ImportJob={id:'first',ownerId:'u-owner',filename:'f.csv',mimeType:'text/csv',classification:'C2',status:'committed',stage:'',document:base,sopDate:plan.sopDate,items:itemsOf(base,'first'),warnings:[],createdAt:'',updatedAt:'',committedPlanId:plan.id},next:ImportJob={...structuredClone(first),id:'second',status:'needs_review',document:incoming,items:itemsOf(incoming,'second'),reimportOf:'first',committedPlanId:undefined};next.items.find(i=>i.id==='new-a-1')!.source.ambiguous=true;next.items.find(i=>i.id==='new-a-1')!.issues=['Revisar'];state.imports=[first,next];mergeReimport(state,next);expect(next.document.activities.map(a=>a.id)).toEqual(['a-0','a-1']);expect(next.document.activities[0].description).toBe('Nota manual');expect(next.document.activities[1].start).toEqual({kind:'event',eventId:'SHRM',weeks:0});expect(next.items.find(i=>i.id==='a-1')?.accepted).toBe(false);expect(next.items.find(i=>i.id==='a-1')?.issues).toContain('Revisar');expect(()=>validateDocument(next.document,next.sopDate)).not.toThrow();});
it('reimportação distingue componentes com nome igual em grupos diferentes',()=>{const state=demoSeed(),plan=state.plans[0],base=blankDocument();base.groups=[{id:'g1',label:'Body',order:0},{id:'g2',label:'Software',order:1}];base.components=[{id:'c1',name:'Validação',groupId:'g1',order:0},{id:'c2',name:'Validação',groupId:'g2',order:1}];plan.document=structuredClone(base);const incoming=structuredClone(base);incoming.groups.forEach((g,i)=>g.id=`new-g${i}`);incoming.components.forEach((c,i)=>{c.id=`new-c${i}`;c.groupId=`new-g${i}`;});const first:ImportJob={id:'old',ownerId:'u-owner',filename:'f.json',mimeType:'application/json',classification:'C2',status:'committed',stage:'',document:base,sopDate:plan.sopDate,items:[],warnings:[],createdAt:'',updatedAt:'',committedPlanId:plan.id},next:ImportJob={...first,id:'new',document:incoming,reimportOf:'old',items:itemsOf(incoming,'new')};state.imports=[first,next];mergeReimport(state,next);expect(next.document.components.map(c=>c.id)).toEqual(['c1','c2']);expect(next.document.groups.map(g=>g.id)).toEqual(['g1','g2']);expect(next.document.components.map(c=>c.groupId)).toEqual(['g1','g2']);expect(()=>validateDocument(next.document,next.sopDate)).not.toThrow();});
it('reimportação não escolhe primeiro item quando eventos ou atividades têm nomes iguais',()=>{const state=demoSeed(),plan=state.plans[0],base=blankDocument();base.components=[{id:'c',name:'SW',order:0}];base.events=[{id:'e1',label:'Teste',kind:'custom',when:{kind:'absolute',date:'2027-01-01'}},{id:'e2',label:'Teste',kind:'custom',when:{kind:'absolute',date:'2027-02-01'}}];base.activities=[0,1].map(i=>({id:`a${i}`,componentId:'c',name:'Teste',start:{kind:'absolute',date:'2027-01-01'},end:{kind:'absolute',date:'2027-02-01'},status:'planned',lane:i,markers:[],delays:[]}));plan.document=structuredClone(base);const incoming=structuredClone(base);incoming.events.forEach((e,i)=>e.id=`new-event-${i}`);incoming.activities.forEach((a,i)=>a.id=`new-activity-${i}`);const first:ImportJob={id:'first',ownerId:'u-owner',filename:'f.json',mimeType:'application/json',classification:'C2',status:'committed',stage:'',document:base,sopDate:plan.sopDate,items:[],warnings:[],createdAt:'',updatedAt:'',committedPlanId:plan.id},next:ImportJob={...first,id:'next',document:incoming,items:itemsOf(incoming,'next'),reimportOf:'first'};state.imports=[first,next];mergeReimport(state,next);expect(new Set(next.document.activities.map(a=>a.id)).size).toBe(4);expect(new Set(next.document.events.map(e=>e.id)).size).toBe(4);expect(next.items.filter(i=>i.id.startsWith('new-')).every(i=>!i.accepted&&i.source.ambiguous)).toBe(true);expect(next.warnings.some(w=>w.includes('ambígu'))).toBe(true);expect(()=>validateDocument(next.document,next.sopDate)).not.toThrow();});

it('datas flexíveis reconhecem formatos corporativos, semanas ISO e trimestres sem inventar TBC', () => {
  expect(parseFlexibleDate('Aug 03rd, 26')).toBe('2026-08-03');
  expect(parseFlexibleDate('Jan 22th, 27')).toBe('2027-01-22');
  expect(parseFlexibleDate('Jan 25th, 2027')).toBe('2027-01-25');
  expect(parseFlexibleDate('Dec 28th, 26*')).toBe('2026-12-28');
  expect(parseFlexibleDate('15/09/2026')).toBe('2026-09-15');
  expect(parseFlexibleDate('Dez-10', 2026)).toBe('2026-12-10');
  expect(parseFlexibleDate('Dez-10')).toBe('');
  expect(parseFlexibleDate('W24/2026')).toBe('2026-06-08');
  expect(parseFlexibleDate('Q2 2027')).toBe('2027-04-01');
  expect(parseFlexibleDate('TBC')).toBe('');
  expect(parseFlexibleDate('TBD')).toBe('');
});

it('PPTX corporativo extrai marcos, SOP, atividades, status e aprova filtrando itens TBC', async () => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file('ppt/slides/slide1.xml', `
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld><p:spTree>
        <p:sp><p:spPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="8000000" cy="1200000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:rPr sz="3200"/><a:t>281 MY28 MOVER</a:t></a:r><a:br/><a:r><a:rPr sz="2400"/><a:t>IPC High 3,5"</a:t></a:r></a:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld>
    </p:sld>`);
  zip.file('ppt/slides/slide2.xml', `
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld><p:spTree>
        <p:sp><p:spPr><a:xfrm><a:off x="500000" y="300000"/><a:ext cx="8000000" cy="400000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:rPr sz="1800"/><a:t>P2810 MY28 MOVER - IPC HIGH 3,5"</a:t></a:r></a:p></p:txBody>
        </p:sp>
        <p:sp><p:spPr><a:xfrm><a:off x="7800000" y="1800000"/><a:ext cx="800000" cy="200000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>BM Jun-7</a:t></a:r></a:p></p:txBody>
        </p:sp>
        <p:graphicFrame><a:graphic><a:graphicData><a:tbl>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>Project Chief (PC): Ederson Santos</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>X1: Jan 25</a:t></a:r><a:r><a:t>th</a:t></a:r><a:r><a:t>, 2027</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>X2: Apr 12th, 2027</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>X3: May 17th, 2026</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>SOPM: Jun 28th, 2027</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
        </a:tbl></a:graphicData></a:graphic></p:graphicFrame>
        <p:graphicFrame><a:graphic><a:graphicData><a:tbl>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>Next Steps</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Start Date</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Close Date</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Lead Name</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>Bulletin 321736 ✓</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t></a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>TBC</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>STLA</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>CR 3849 ✓</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Aug 03rd, 26</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Sep 15th, 26</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>STLA</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>SW 02.00 Feature Complete Release</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Oct 05th, 26</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Nov 13th, 26</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Marelli</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
          <a:tr>
            <a:tc><a:txBody><a:p><a:r><a:t>Technical Approval</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t></a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>Jan 22th, 27</a:t></a:r></a:p></a:txBody></a:tc>
            <a:tc><a:txBody><a:p><a:r><a:t>STLA</a:t></a:r></a:p></a:txBody></a:tc>
          </a:tr>
        </a:tbl></a:graphicData></a:graphic></p:graphicFrame>
      </p:spTree></p:cSld>
    </p:sld>`);
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const res = await extractImport(config, buf, 'mover.pptx', 'fixture');
  expect(res.requiresModel).toBe(false);
  expect(res.sopDate).toBe('2027-06-28');
  expect(res.document.meta.responsible).toBe('Ederson Santos');
  expect(res.suggestedName).toBeTruthy();
  expect(res.document.events.map(e => e.code)).toEqual(expect.arrayContaining(['X1', 'X2', 'X3', 'BM', 'SOPM', 'TA']));
  expect(res.document.events.find(e => e.code === 'X1')?.when).toEqual({ kind: 'absolute', date: '2027-01-25' });
  expect(res.document.events.find(e => e.code === 'BM')?.when).toEqual({ kind: 'absolute', date: '2027-06-07' });
  const cr = res.document.activities.find(a => a.name === 'CR 3849');
  expect(cr?.status).toBe('concluded');
  expect(cr?.start).toEqual({ kind: 'absolute', date: '2026-08-03' });
  const tbcItem = res.items.find(i => i.label === 'Bulletin 321736');
  expect(tbcItem?.accepted).toBe(false);
  expect(tbcItem?.issues.length).toBeGreaterThan(0);

  // Filtering rejected items produces an immediately approvable document
  const rejected = new Set(res.items.filter(i => !i.accepted).map(i => i.id));
  const cleanDoc = structuredClone(res.document);
  cleanDoc.activities = cleanDoc.activities.filter(a => !rejected.has(a.id));
  expect(() => approveImportDocument(cleanDoc, res.sopDate)).not.toThrow();
});

it('PPTX puramente visual estima barras de Gantt pela posição no eixo temporal', async () => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  const monthLetters = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const monthShapes = monthLetters.map((m, i) => `
    <p:sp><p:spPr><a:xfrm><a:off x="${2000000 + i * 500000}" y="1400000"/><a:ext cx="500000" cy="200000"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>${m}</a:t></a:r></p:p></p:txBody>
    </p:sp>`).join('');
  zip.file('ppt/slides/slide1.xml', `
    <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:cSld><p:spTree>
        <p:sp><p:spPr><a:xfrm><a:off x="2000000" y="1200000"/><a:ext cx="6000000" cy="200000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>2026</a:t></a:r></p:p></p:txBody>
        </p:sp>
        ${monthShapes}
        <p:sp><p:spPr><a:xfrm><a:off x="1200000" y="2500000"/><a:ext cx="500000" cy="200000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>SW</a:t></a:r></p:p></p:txBody>
        </p:sp>
        <p:sp><p:spPr><a:xfrm><a:off x="3000000" y="2500000"/><a:ext cx="1500000" cy="250000"/></a:xfrm></p:spPr>
          <p:txBody><a:p><a:r><a:t>Firmware Bringup</a:t></a:r></p:p></p:txBody>
        </p:sp>
      </p:spTree></p:cSld>
    </p:sld>`);
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const res = await extractImport(config, buf, 'visual.pptx', 'fixture');
  expect(res.requiresModel).toBe(false);
  expect(res.document.activities.some(a => a.name === 'Firmware Bringup')).toBe(true);
});

it('PDF estruturado por coordenadas extrai tabela de marcos e atividades', () => {
  const page = buildPdfPageStructure(1, [
    { str: 'Atividade', x: 40, y: 700, w: 60, h: 12 },
    { str: 'Início', x: 240, y: 700, w: 40, h: 12 },
    { str: 'Fim', x: 360, y: 700, w: 40, h: 12 },
    { str: 'SOPM: 2027-06-28', x: 40, y: 740, w: 120, h: 12 },
    { str: 'SW Validation', x: 40, y: 675, w: 90, h: 11 },
    { str: '2026-10-01', x: 240, y: 675, w: 65, h: 11 },
    { str: '2026-11-15', x: 360, y: 675, w: 65, h: 11 },
  ]);
  const res = extractStructuredSchedule([page], 'fixture', page.lines.join('\n'));
  expect(res.requiresModel).toBe(false);
  expect(res.sopDate).toBe('2027-06-28');
  expect(res.document.events.some(e => e.code === 'SOPM')).toBe(true);
  expect(res.document.activities[0].name).toBe('SW Validation');
});

it('extractImport reporta progresso crescente das etapas de leitura', async () => {
  const updates: { progress: number; stage: string }[] = [];
  const csv = Buffer.from('nome,componente,inicio,fim,sop\nTeste,SW,2026-10-01,2026-10-15,2027-06-28');
  const res = await extractImport(config, csv, 'progresso.csv', 'fixture', undefined, (progress, stage) => {
    updates.push({ progress, stage });
  });
  expect(res.document.activities).toHaveLength(1);
  expect(updates.map(u => u.progress)).toEqual([35, 65, 90]);
  expect(updates[0].stage).toBe('Lendo conteúdo do arquivo');
  expect(updates[2].stage).toBe('Montando estrutura do plano');
});
