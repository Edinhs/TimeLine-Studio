import { expect, it } from 'vitest';
import { blankDocument, validateDocument } from '../../server/domain';
import { MILESTONE_LINE_COLORS } from '../../shared/presentation';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { emptyState, SqliteStore } from '../../server/store';
import type { AddressInfo } from 'node:net';

function documentWithColor(lineColor?:string){
 const document=blankDocument();document.events=[{id:'event',label:'Marco',code:'SOP',kind:'milestone',when:{kind:'absolute',date:'2026-10-14'},lineColor}];return document;
}
it('valida cor hexadecimal opcional sem apagar código existente ou inferir cor ausente',()=>{
 for(const {value}of MILESTONE_LINE_COLORS)expect(validateDocument(documentWithColor(value),'').events[0]).toMatchObject({lineColor:value,code:'SOP'});
 expect(validateDocument(documentWithColor(),'').events[0].lineColor).toBeUndefined();
 for(const value of ['red','#FFF','#11223344','url(x)',''])expect(()=>validateDocument(documentWithColor(value),'')).toThrow('Revise os campos');
});
it('salva cores na versão com reserva e revisão e rejeita valor CSS inválido sem gravar',async()=>{
 const state=emptyState();state.users=[{id:'u-owner',name:'Owner',email:'owner@example.invalid',department:'QA',groups:[],admin:false,c3:true}];
 const store=new SqliteStore(':memory:',state),server=createApp(store,readConfig({})).listen(0,'127.0.0.1');
 await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address()as AddressInfo).port}/api`;
 let cookie='';const request=async(path:string,method='GET',body?:unknown)=>{
  const res=await fetch(base+path,{method,headers:{Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
  if(res.headers.getSetCookie().length)cookie=res.headers.getSetCookie().at(-1)!.split(';')[0];return {status:res.status,value:res.status===204?null:await res.json()};
 };
 try{
  await request('/demo/session','POST',{userId:'u-owner'});
  const created=await request('/plans','POST',{name:'Cores',type:'Module',region:'LATAM',classification:'C2',document:documentWithColor('#6C80AA')});expect(created.status).toBe(201);
  const path=`/plans/${created.value.id}`,document=documentWithColor('#243782');
  expect((await request(path,'PUT',{document,expectedVersion:1})).status).toBe(423);
  await request(path+'/lock','POST',{});
  const saved=await request(path,'PUT',{document,expectedVersion:1});expect(saved.status).toBe(200);expect(saved.value.document.events[0]).toMatchObject({lineColor:'#243782',code:'SOP'});
  expect((await request(path,'PUT',{document:documentWithColor('#C79B17'),expectedVersion:1})).status).toBe(409);
  expect((await request(path,'PUT',{document:documentWithColor('url(x)'),expectedVersion:2})).status).toBe(422);
  const stored=await store.read(s=>s);expect(stored.plans[0].version).toBe(2);expect(stored.versions).toHaveLength(2);
  expect(stored.versions.map(v=>v.document.events[0].lineColor)).toEqual(['#6C80AA','#243782']);
  expect((await request(path+'/export-data')).value.document.events[0].lineColor).toBe('#243782');
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await store.close();}
});
