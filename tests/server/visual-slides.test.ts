import { describe,it,expect } from 'vitest';
import type { AddressInfo } from 'node:net';
import { demoSeed } from '../fixtures/demo-seed';
import { SqliteStore } from '../../server/store';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { defaultSlideScene,saveSlideScene } from '../../shared/slide-scene';
import { extractImport } from '../../server/imports';
import { toLegacyPlan } from '../../lib/export';
describe('editor visual preservado pela API',()=>{
 it('exige reserva/autorização/CAS e conserva cena na versão e JSON importado',async()=>{
  const seed=demoSeed(),plan=seed.plans[0],baseScene=defaultSlideScene(plan,'cover'),next=structuredClone(baseScene);
  next.elements.find(e=>e.id==='cover-title')!.text='Texto editado no slide';
  const document=structuredClone(plan.document);document.presentation=saveSlideScene({reports:[]},baseScene,next);
  const store=new SqliteStore(':memory:',seed),server=createApp(store,readConfig()).listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client=()=>{let cookie='';return async(path:string,method='GET',body?:unknown)=>{const response=await fetch(base+path,{method,headers:{Cookie:cookie,...body!==undefined?{'Content-Type':'application/json'}:{}},body:body!==undefined?JSON.stringify(body):undefined});cookie=response.headers.getSetCookie().at(-1)?.split(';')[0]??cookie;return {status:response.status,value:await response.json()};};};
  try{
   const owner=client(),reader=client(),path=`/api/plans/${plan.id}`,body={expectedVersion:plan.version,document};
   await owner('/api/demo/session','POST',{userId:'u-owner'});await reader('/api/demo/session','POST',{userId:'u-reader'});
   expect((await owner(path,'PUT',body)).status).toBe(423);
   expect((await reader(path,'PUT',body)).status).toBe(403);
   await owner(path+'/lock','POST',{});
   const bad=structuredClone(body);bad.document.presentation!.slideEdits![0].elements[0].w=Infinity;
   expect((await owner(path,'PUT',bad)).status).toBe(422);
   const saved=await owner(path,'PUT',body);expect(saved.status).toBe(200);
   expect(saved.value.document.presentation).toEqual(document.presentation);
   expect((await owner(path,'PUT',body)).status).toBe(409);
   expect((await reader(path+'/export-data')).value.document.presentation).toEqual(document.presentation);
   const versions=(await owner(path)).value.versions;
   expect(versions.find((v:any)=>v.version===plan.version+1).document.presentation).toEqual(document.presentation);
   const imported=await extractImport(readConfig(),Buffer.from(JSON.stringify(toLegacyPlan({...plan,document}))),'visual.json','qa');
   expect(imported.document.presentation).toEqual(document.presentation);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await store.close();}
 });
});
