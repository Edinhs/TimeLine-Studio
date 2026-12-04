import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { emptyState, SqliteStore } from '../../server/store';
import { blankDocument } from '../../server/domain';
import { CLASSIFICATIONS, classificationRank } from '../../shared/classification';
import type { Classification } from '../../shared/types';

let server:Server,store:SqliteStore,base:string;
beforeEach(async()=>{
 const initial=emptyState();initial.users=[
  {id:'u-owner',name:'Responsável',email:'owner@example.invalid',department:'Teste',groups:[],admin:true,c3:true},
  {id:'member',name:'Participante',email:'member@example.invalid',department:'Teste',groups:[],admin:false,c3:true},
  {id:'reader',name:'Consulta',email:'reader@example.invalid',department:'Teste',groups:[],admin:false,c3:false}
 ];
 store=new SqliteStore(':memory:',initial);server=createApp(store,readConfig({})).listen(0,'127.0.0.1');
 await new Promise<void>(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterEach(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await store.close();});
async function signIn(userId:string){let cookie='';const request=async(path:string,method='GET',body?:unknown)=>{
 const response=await fetch(base+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
 const cookies=response.headers.getSetCookie();if(cookies.length)cookie=cookies.at(-1)!.split(';')[0];return {status:response.status,value:response.status===204?null:await response.json()};
 };await request('/demo/session','POST',{userId});return request;
}
const window={chartStart:'2026-04-04',chartEnd:'2028-09-20',axisMode:'month' as const,todayDate:'2026-10-01'};
const input={name:'Novo PDP',type:'vehicle',region:'LATAM',classification:'C2',timeline:window};
async function sharedProgram(level:Classification='C2'){
 const owner=await signIn('u-owner'),created=await owner('/programs','POST',{name:'Programa compartilhado',classification:level});expect(created.status).toBe(201);
 await owner(`/programs/${created.value.id}`,'PATCH',{memberIds:['u-owner','member','reader'],adminIds:['u-owner']});return created.value;
}

describe('Novo PDP, programas e janela do cronograma',()=>{
 it('assistente não inventa SOP em plano sem milestone cadastrado',async()=>{
  const member=await signIn('member'),created=await member('/plans','POST',input);
  const proposed=await member('/assistant','POST',{planId:created.value.id,query:'Mover SOP para 2028-09-01'});
  expect(proposed.status).toBe(422);expect(await store.read(s=>s.proposals.length)).toBe(0);
 });
 it('assistente altera o milestone SOP real em proposta revisável mantendo a base legada vazia',async()=>{
  const member=await signIn('member'),doc=blankDocument();doc.events=[{id:'production',label:'Produção',code:'SOP',kind:'milestone',when:{kind:'absolute',date:'2028-08-01'}}];
  const created=await member('/plans','POST',{...input,document:doc});
  const proposed=await member('/assistant','POST',{planId:created.value.id,query:'Mover SOP para 2028-09-01'});
  expect(proposed.status).toBe(200);expect(proposed.value.proposal.sopDate).toBe('');expect(proposed.value.proposal.document.events[0].when.date).toBe('2028-09-01');
  expect((await member(`/plans/${created.value.id}`)).value.plan.document.events[0].when.date).toBe('2028-08-01');
 });
 it('participante sem administração global cria programa próprio e não aceita membros enviados pelo cliente',async()=>{
  const member=await signIn('member'),result=await member('/programs','POST',{name:'Programa próprio',classification:'C2',memberIds:['reader'],adminIds:['reader']});
  expect(result.status).toBe(201);expect(result.value).toMatchObject({memberIds:['member'],adminIds:['member']});
  expect((await (await signIn('reader'))(`/programs/${result.value.id}`,'PATCH',{name:'Invadido'})).status).toBe(404);
 });
 it('cria programa e PDP com histórico/auditoria na mesma transação, sem data SOP fabricada',async()=>{
  const member=await signIn('member'),result=await member('/plans','POST',{...input,newProgram:{name:'Meu novo programa',description:'Descrição',classification:'C2'}});
  expect(result.status).toBe(201);expect(result.value).toMatchObject({ownerId:'member',sopDate:'',version:1,document:{meta:{...window,showTodayLine:true},events:[]}});
  const state=await store.read(s=>s);expect(state.programs).toHaveLength(1);expect(result.value.programIds).toEqual([state.programs[0].id]);
  expect(state.programs[0]).toMatchObject({memberIds:['member'],adminIds:['member']});expect(state.versions).toHaveLength(1);
  expect(state.audit.map(a=>a.action)).toEqual(['program.create','plan.create']);expect(state.grants).toHaveLength(0);
 });
 it('membro vincula seu PDP a programa compartilhado sem divulgar seu conteúdo',async()=>{
  const program=await sharedProgram(),member=await signIn('member'),reader=await signIn('reader');
  const result=await member('/plans','POST',{...input,programIds:[program.id,program.id],newProgram:{name:'Segundo programa',classification:'C2'}});
  expect(result.status).toBe(201);expect(result.value.programIds).toHaveLength(2);expect(result.value.programIds[0]).toBe(program.id);
  expect((await reader(`/plans/${result.value.id}`)).status).toBe(404);expect((await reader('/bootstrap')).value.incompleteCoverage).toBe(true);
  const unrelated=(await (await signIn('u-owner'))('/plans','POST',{...input,classification:'C1'})).value;
  expect((await member(`/programs/${program.id}/links`,'POST',{planId:unrelated.id})).status).toBe(403);
  const own=(await member('/plans','POST',input)).value;expect((await member(`/programs/${program.id}/links`,'POST',{planId:own.id})).status).toBe(200);
  const owner=await signIn('u-owner');await member(`/plans/${own.id}/grants`,'POST',{subjectId:'u-owner',role:'reader'});
  expect((await owner(`/programs/${program.id}/links`,'POST',{planId:own.id})).status).toBe(200);
  expect((await member(`/programs/${program.id}/links/${own.id}`,'DELETE')).status).toBe(403);
  expect((await member(`/programs/${program.id}`,'PATCH',{name:'Alterado'})).status).toBe(403);
 });
 it('revalida associação e elegibilidade C3 atuais, sem programa órfão em caso de rejeição',async()=>{
  const program=await sharedProgram('C3'),member=await signIn('member');
  expect((await member('/plans','POST',{...input,classification:'C3',programIds:[program.id]})).status).toBe(201);
  await store.transact(s=>{s.users.find(u=>u.id==='member')!.c3=false;});
  expect((await member('/plans','POST',{...input,programIds:[program.id],newProgram:{name:'Não persistir',classification:'C2'}})).status).toBe(404);
  await store.transact(s=>{s.users.find(u=>u.id==='member')!.c3=true;s.programs[0].memberIds=['u-owner'];});
  expect((await member('/plans','POST',{...input,programIds:[program.id]})).status).toBe(404);
  expect(await store.read(s=>s.programs.length)).toBe(1);expect(await store.read(s=>s.plans.length)).toBe(1);
  expect((await (await signIn('reader'))('/plans','POST',{...input,newProgram:{name:'C3 indisponível',classification:'C3'}})).status).toBe(403);
 });
 for(const programLevel of CLASSIFICATIONS)for(const planLevel of CLASSIFICATIONS)it(`preserva hierarquia ${programLevel} / ${planLevel} na criação atômica`,async()=>{
  const member=await signIn('member'),allowed=classificationRank(programLevel)>=classificationRank(planLevel);
  const result=await member('/plans','POST',{...input,classification:planLevel,newProgram:{name:'Programa',classification:programLevel}});
  expect(result.status).toBe(allowed?201:422);const state=await store.read(s=>s);
  expect(state.programs.length).toBe(allowed?1:0);expect(state.plans.length).toBe(allowed?1:0);expect(state.versions.length).toBe(allowed?1:0);expect(state.audit.length).toBe(allowed?2:0);
 });
 it('rejeita datas, eixo, Today e listas inválidas sem gravar plano/programa/auditoria',async()=>{
  const member=await signIn('member');const invalid=[
   {...input,timeline:{...window,chartStart:'2026-02-30'}}, {...input,timeline:{...window,chartEnd:'2026-04-03'}},
   {...input,timeline:{...window,axisMode:'year'}}, {...input,timeline:{...window,todayDate:'2026-13-01'}},
   {...input,timeline:{...window,todayDate:''}}, {...input,timeline:null}, {...input,programIds:'program'},
   {...input,programIds:[12]}, {...input,programIds:['']}, {...input,sopDate:null}, {...input,name:''}, {...input,timeline:undefined}
  ];for(const value of invalid)expect((await member('/plans','POST',{...value,newProgram:{name:'Não persistir',classification:'C2'}})).status).toBe(422);
  const state=await store.read(s=>s);expect(state.programs).toEqual([]);expect(state.plans).toEqual([]);expect(state.versions).toEqual([]);expect(state.audit).toEqual([]);
 });
 it('salva, cria baseline/cenário, promove, restaura e exporta documento sem SOP sob reserva e revisão',async()=>{
  const member=await signIn('member'),created=await member('/plans','POST',{...input,timeline:{...window,axisMode:'week'}});expect(created.status).toBe(201);
  const plan=created.value,doc=structuredClone(plan.document);doc.events.push({id:'launch',label:'Marco real',kind:'milestone',when:{kind:'absolute',date:'2028-08-01'}});
  expect((await member(`/plans/${plan.id}`,'PUT',{document:doc,expectedVersion:1})).status).toBe(423);
  await member(`/plans/${plan.id}/lock`,'POST',{});
  const saved=await member(`/plans/${plan.id}`,'PUT',{document:doc,expectedVersion:1});expect(saved.status).toBe(200);expect(saved.value.sopDate).toBe('');expect(saved.value.document.meta.todayDate).toBe(window.todayDate);
  expect((await member(`/plans/${plan.id}`,'PUT',{document:doc,expectedVersion:1})).status).toBe(409);
  const baseline=await member(`/plans/${plan.id}/baselines`,'POST',{name:'Referência',expectedVersion:2});expect(baseline.status).toBe(201);expect(baseline.value.sopDate).toBe('');
  const scenario=await member(`/plans/${plan.id}/scenarios`,'POST',{name:'Alternativa',expectedVersion:2});expect(scenario.status).toBe(201);expect(scenario.value.sopDate).toBe('');
  const promoted=await member(`/scenarios/${scenario.value.id}/promote`,'POST',{expectedVersion:2});expect(promoted.status).toBe(200);expect(promoted.value.version).toBe(3);
  const restored=await member(`/plans/${plan.id}/restore`,'POST',{version:1,expectedVersion:3});expect(restored.status).toBe(200);expect(restored.value.version).toBe(4);expect(restored.value.document.events).toEqual([]);
  const exported=await member(`/plans/${plan.id}/export-data`);expect(exported.status).toBe(200);expect(exported.value.document.meta).toEqual(plan.document.meta);
  expect((await member(`/plans/${plan.id}`)).value.baselines[0].document.events).toHaveLength(1);
 });
 it('aceita documento absoluto e requisição legada; exige SOP somente quando uma âncora relativa o usa',async()=>{
  const member=await signIn('member'),doc=blankDocument();doc.meta={...doc.meta,...window};
  expect((await member('/plans','POST',{...input,timeline:undefined,document:doc})).status).toBe(201);
  expect((await member('/plans','POST',{...input,timeline:undefined,sopDate:'2027-12-01'})).status).toBe(201);
  doc.events.push({id:'relative',label:'Marco dependente',kind:'milestone',when:{kind:'sop',weeks:-1}});
  expect((await member('/plans','POST',{...input,document:doc})).status).toBe(422);
  doc.events.push({id:'sop-milestone',code:'SOP',label:'Início de produção',kind:'milestone',when:{kind:'absolute',date:'2028-08-01'}});
  expect((await member('/plans','POST',{...input,document:doc})).status).toBe(201);
 });
 it('milestone SOP é a referência relativa; mudar sua data preserva âncoras fixas e versões anteriores',async()=>{
  const member=await signIn('member'),doc=blankDocument();doc.meta={...doc.meta,...window};
  doc.events=[{id:'sop',code:'SOP',label:'SOP',kind:'milestone',when:{kind:'absolute',date:'2028-08-01'}},{id:'relative',label:'Marco relativo',kind:'review',when:{kind:'sop',weeks:-2}},{id:'fixed',label:'Marco fixo',kind:'milestone',when:{kind:'absolute',date:'2028-05-01'}}];
  doc.components=[{id:'component',name:'Módulo',order:0}];doc.activities=[{id:'activity',componentId:'component',name:'Desenvolvimento',start:{kind:'sop',weeks:-10},end:{kind:'sop',weeks:-5},status:'planned',lane:0,markers:[],delays:[]}];
  const created=await member('/plans','POST',{...input,document:doc});expect(created.status).toBe(201);const plan=created.value;
  await member(`/plans/${plan.id}/lock`,'POST',{});doc.events[0].when={kind:'absolute',date:'2028-09-01'};
  const saved=await member(`/plans/${plan.id}`,'PUT',{document:doc,expectedVersion:1});expect(saved.status).toBe(200);expect(saved.value.sopDate).toBe('');
  expect(saved.value.document.events[2].when.date).toBe('2028-05-01');expect((await member(`/plans/${plan.id}/export-data`)).status).toBe(200);
  expect((await member(`/plans/${plan.id}`)).value.versions[0].document.events[0].when.date).toBe('2028-08-01');
  doc.meta.todayDate='2026-02-30';expect((await member(`/plans/${plan.id}`,'PUT',{document:doc,expectedVersion:2})).status).toBe(422);
  expect((await member(`/plans/${plan.id}`)).value.plan.version).toBe(2);
 });
});
