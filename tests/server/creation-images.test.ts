import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { blankDocument } from '../../server/domain';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import { VEHICLE_CATALOG_IMAGES } from '../../shared/vehicle-catalog';
import type { PlanCoverImage } from '../../shared/vehicle-images';

vi.mock('../../shared/vehicle-catalog', () => import('../fixtures/vehicle-catalog'));

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYaQAAAAASUVORK5CYII=';
const jpeg=createCanvas(2,2).toDataURL('image/jpeg');
const covers:PlanCoverImage[]=[
 {kind:'catalog',imageId:VEHICLE_CATALOG_IMAGES[0].id},
 {kind:'preset',presetId:'fiat-toro'},
 {kind:'upload',name:'Carro.png',data:png},
 {kind:'upload',name:'Carro.jpg',data:jpeg},
];
const planInput=()=>({name:'Plano com imagem',type:'custom',region:'SA',classification:'C2',timeline:{chartStart:'2027-01-01',chartEnd:'2027-12-31',axisMode:'month'}});
const programInput=()=>({name:'Programa com imagem',description:'Criação validada',classification:'C2'});
const largeBytes=Buffer.alloc(450001);Buffer.from([255,216,255]).copy(largeBytes);
const invalidCovers=[
 null,{kind:'preset',presetId:'fiat-inexistente'},
 {kind:'preset',presetId:'fiat-toro',src:'https://example.invalid/image.png'},
 {kind:'catalog',imageId:'../../outside.webp'},
 {kind:'catalog',imageId:VEHICLE_CATALOG_IMAGES[0].id,url:'https://example.invalid'},
 {kind:'upload',name:'x',data:'https://example.invalid/image.png'},
 {kind:'upload',name:'x',data:'data:image/svg+xml;base64,PHN2Zz4='},
 {kind:'upload',name:'x',data:'data:image/png;base64,aGVsbG8='},
 {kind:'upload',name:'x',data:'data:image/jpeg;base64,iVBORw0KGgo='},
 {kind:'upload',name:'',data:png},
 {kind:'upload',name:'x',data:png+'==='},
 {kind:'upload',name:'grande.jpg',data:'data:image/jpeg;base64,'+largeBytes.toString('base64')},
];

let server:Server,store:SqliteStore,base:string,directory:string;
beforeEach(async()=>{
 directory=await mkdtemp(join(tmpdir(),'argus-creation-images-'));
 store=new SqliteStore(':memory:',demoSeed());
 server=createApp(store,readConfig({ARGUS_ROOT:directory})).listen(0,'127.0.0.1');
 await new Promise<void>(resolve=>server.once('listening',resolve));
 base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async()=>{
 await new Promise<void>(resolve=>server.close(()=>resolve()));
 await store.close();await rm(directory,{recursive:true,force:true});
});
async function signIn(userId='u-owner'){
 let cookie='';
 async function request(path:string,method='GET',body?:unknown){
  const response=await fetch(base+path,{method,headers:{Cookie:cookie,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body!==undefined?JSON.stringify(body):undefined});
  const cookies=response.headers.getSetCookie();if(cookies.length)cookie=cookies.at(-1)!.split(';')[0];
  return {status:response.status,value:response.status===204?null:await response.json()};
 }
 await request('/api/demo/session','POST',{userId});return request;
}
const snapshot=()=>store.read(state=>({programs:state.programs,plans:state.plans,versions:state.versions,audit:state.audit}));

describe('Escolha de imagem na criação',()=>{
 it.each(covers)('persiste imagem $kind no plano e em sua versão inicial',async coverImage=>{
  const request=await signIn(),result=await request('/api/plans','POST',{...planInput(),coverImage});
  expect(result.status).toBe(201);expect(result.value.document.meta.coverImage).toEqual(coverImage);
  const detail=(await request(`/api/plans/${result.value.id}`)).value;
  expect(detail.plan.document.meta.coverImage).toEqual(coverImage);
  expect(detail.versions).toHaveLength(1);expect(detail.versions[0].version).toBe(1);
  expect(detail.versions[0].document.meta.coverImage).toEqual(coverImage);
 });
 it.each(covers)('persiste imagem $kind no programa e no bootstrap',async coverImage=>{
  const request=await signIn(),result=await request('/api/programs','POST',{...programInput(),coverImage});
  expect(result.status).toBe(201);expect(result.value.coverImage).toEqual(coverImage);
  expect((await request('/api/bootstrap')).value.programs.find((program:any)=>program.id===result.value.id).coverImage).toEqual(coverImage);
  expect(await store.read(state=>state.programs.find(program=>program.id===result.value.id)!.coverImage)).toEqual(coverImage);
 });
 it('imagem explícita prevalece sobre a imagem do documento recebido',async()=>{
  const request=await signIn(),document=blankDocument();document.meta.coverImage=covers[0];
  const result=await request('/api/plans','POST',{...planInput(),document,coverImage:covers[1]});
  expect(result.status).toBe(201);expect(result.value.document.meta.coverImage).toEqual(covers[1]);
 });
 it('ausência de escolha conserva imagem já existente no documento',async()=>{
  const request=await signIn(),document=blankDocument();document.meta.coverImage=covers[0];
  const result=await request('/api/plans','POST',{...planInput(),document});
  expect(result.status).toBe(201);expect(result.value.document.meta.coverImage).toEqual(covers[0]);
 });
 it('payload legado continua criando plano e programa sem imagem',async()=>{
  const request=await signIn(),plan=await request('/api/plans','POST',planInput()),program=await request('/api/programs','POST',programInput());
  expect(plan.status).toBe(201);expect(plan.value.document.meta.coverImage).toBeUndefined();
  expect(program.status).toBe(201);expect(program.value.coverImage).toBeUndefined();
 });
 it('criação conjunta conserva escolhas independentes sem propagar imagens',async()=>{
  const request=await signIn(),result=await request('/api/plans','POST',{...planInput(),coverImage:covers[0],newProgram:{...programInput(),coverImage:covers[1]}});
  expect(result.status).toBe(201);expect(result.value.document.meta.coverImage).toEqual(covers[0]);
  expect(await store.read(state=>state.programs.find(program=>program.id===result.value.programIds[0])!.coverImage)).toEqual(covers[1]);
  expect(await store.read(state=>state.audit.filter(entry=>entry.action==='program.create'||entry.action==='plan.create').length)).toBe(2);
 });
 it('vincular plano novo não muda imagem do programa existente',async()=>{
  const request=await signIn(),program=(await request('/api/programs','POST',{...programInput(),coverImage:covers[0]})).value;
  expect((await request('/api/plans','POST',{...planInput(),coverImage:covers[1],programIds:[program.id]})).status).toBe(201);
  expect(await store.read(state=>state.programs.find(item=>item.id===program.id)!.coverImage)).toEqual(covers[0]);
 });
});

describe('Validação e atomicidade de imagens durante criação',()=>{
 it.each(invalidCovers.map((coverImage,index)=>({coverImage,index})))('rejeita imagem inválida $index em ambos os recursos sem persistir',async({coverImage})=>{
  const request=await signIn(),before=await snapshot();
  for(const [path,input] of [['/api/plans',planInput()],['/api/programs',programInput()]] as const){
   const result=await request(path,'POST',{...input,coverImage});
   expect(result.status).toBe(422);expect(result.value.error.code).toBe('validation');
   expect(await snapshot()).toEqual(before);
  }
 });
 it.each(['plan','program'])('imagem inválida do $0 rejeita criação conjunta inteira',async resource=>{
  const request=await signIn(),before=await snapshot();
  const result=await request('/api/plans','POST',{...planInput(),coverImage:resource==='plan'?invalidCovers[1]:covers[0],newProgram:{...programInput(),coverImage:resource==='program'?invalidCovers[1]:covers[1]}});
  expect(result.status).toBe(422);expect(await snapshot()).toEqual(before);
 });
 it('classificação incompatível desfaz programa, plano, versão e auditoria',async()=>{
  const request=await signIn(),before=await snapshot();
  const result=await request('/api/plans','POST',{...planInput(),classification:'C3',coverImage:covers[0],newProgram:{...programInput(),coverImage:covers[1]}});
  expect(result.status).toBe(422);expect(await snapshot()).toEqual(before);
 });
 it('imagens não concedem elegibilidade C3 ao perfil C2',async()=>{
  const request=await signIn('u-reader'),before=await snapshot();
  expect((await request('/api/plans','POST',{...planInput(),classification:'C3',coverImage:covers[0]})).status).toBe(403);
  expect((await request('/api/programs','POST',{...programInput(),classification:'C3',coverImage:covers[0]})).status).toBe(403);
  expect(await snapshot()).toEqual(before);
 });
 it('imagem não concede acesso a programa alheio',async()=>{
  const owner=await signIn(),program=(await owner('/api/programs','POST',{...programInput(),coverImage:covers[0]})).value;
  const reader=await signIn('u-reader'),before=await snapshot();
  expect((await reader('/api/plans','POST',{...planInput(),coverImage:covers[1],programIds:[program.id]})).status).toBe(404);
  expect(await snapshot()).toEqual(before);
  expect((await reader('/api/bootstrap')).value.programs.some((item:any)=>item.id===program.id)).toBe(false);
 });
});
