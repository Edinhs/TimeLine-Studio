import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blankDocument, validateDocument } from '../../server/domain';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import { VEHICLE_PRESET_IDS } from '../../shared/vehicle-images';
import { VEHICLE_CATALOG_IMAGES } from '../../shared/vehicle-catalog';
import { toLegacyPlan } from '../../lib/export';

vi.mock('../../shared/vehicle-catalog', () => import('../fixtures/vehicle-catalog'));

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYaQAAAAASUVORK5CYII=';
describe('Imagens por plano: contrato e validação',()=>{
 it.each(VEHICLE_PRESET_IDS)('conserva preset permitido %s e JSON legado',presetId=>{const doc=blankDocument();doc.meta.coverImage={kind:'preset',presetId};expect(validateDocument(doc,'').meta.coverImage).toEqual(doc.meta.coverImage);const plan=structuredClone(demoSeed().plans[0]);plan.document=doc;expect(toLegacyPlan(plan).argus.document.meta.coverImage).toEqual(doc.meta.coverImage);});
 it('conserva raster PNG local real',()=>{const doc=blankDocument();doc.meta.coverImage={kind:'upload',name:'Veículo.png',data:png};expect(validateDocument(doc,'').meta.coverImage).toEqual(doc.meta.coverImage);});
 it('documento antigo continua sem imagem inventada',()=>{expect(validateDocument(blankDocument(),'').meta.coverImage).toBeUndefined();});
 it.each([
  {kind:'preset',presetId:'fiat-outro'}, {kind:'upload',name:'x',data:'https://example.com/car.png'},
  {kind:'upload',name:'x',data:'data:image/svg+xml;base64,PHN2Zz4='}, {kind:'upload',name:'x',data:'data:image/png;base64,aGVsbG8='},
  {kind:'upload',name:'x',data:'data:image/jpeg;base64,iVBORw0KGgo='}, {kind:'upload',name:'',data:png},
  {kind:'upload',name:'x',data:png+'==='}, {kind:'preset',presetId:'fiat-argo',url:'https://example.com'},
 ])('rejeita imagem inválida %#',coverImage=>{const doc=blankDocument() as any;doc.meta.coverImage=coverImage;expect(()=>validateDocument(doc,'')).toThrow();});
 it('rejeita bytes decodificados acima de 450 KB',()=>{const doc=blankDocument();const bytes=Buffer.alloc(450001);Buffer.from([255,216,255]).copy(bytes);doc.meta.coverImage={kind:'upload',name:'grande.jpg',data:'data:image/jpeg;base64,'+bytes.toString('base64')};expect(()=>validateDocument(doc,'')).toThrow();});
});

let server:Server,store:SqliteStore,base:string,directory:string;
beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'argus-images-'));store=new SqliteStore(':memory:',demoSeed());server=createApp(store,readConfig({ARGUS_ROOT:directory})).listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;});
afterEach(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await store.close();await rm(directory,{recursive:true,force:true});});
async function signIn(userId:string){let cookie='';async function request(path:string,method='GET',body?:unknown){const response=await fetch(base+path,{method,headers:{Cookie:cookie,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body!==undefined?JSON.stringify(body):undefined});const cookies=response.headers.getSetCookie();if(cookies.length)cookie=cookies.at(-1)!.split(';')[0];return {status:response.status,value:response.status===204?null:await response.json()};}await request('/api/demo/session','POST',{userId});return request;}
describe('Imagem segue autorização, reserva e versões',()=>{
 it('imagem do catálogo exige reserva e confirma versão, auditoria e restauração',async()=>{const request=await signIn('u-owner'),plan=(await request('/api/plans/plan-csuv')).value.plan;plan.document.meta.coverImage={kind:'catalog',imageId:VEHICLE_CATALOG_IMAGES[0].id};expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(423);await request('/api/plans/plan-csuv/lock','POST',{});const result=await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document});expect(result.status).toBe(200);expect(result.value.version).toBe(2);expect(result.value.document.meta.coverImage).toEqual(plan.document.meta.coverImage);expect(await store.read(s=>s.audit.filter(a=>a.action==='plan.save').length)).toBe(1);expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(409);const restore=await request('/api/plans/plan-csuv/restore','POST',{version:1,expectedVersion:2});expect(restore.status).toBe(200);expect(restore.value.document.meta.coverImage).toBeUndefined();});
 it('leitor não altera imagem do catálogo nem registra versão',async()=>{const request=await signIn('u-reader'),plan=(await request('/api/plans/plan-csuv')).value.plan;plan.document.meta.coverImage={kind:'catalog',imageId:VEHICLE_CATALOG_IMAGES[0].id};expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(403);expect(await store.read(s=>s.plans.find(p=>p.id==='plan-csuv')!.version)).toBe(1);});
 it('grava preset em versão auditada, restaura e rejeita conflito',async()=>{const request=await signIn('u-owner'),plan=(await request('/api/plans/plan-csuv')).value.plan;plan.document.meta.coverImage={kind:'preset',presetId:'jeep-compass'};expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(423);await request('/api/plans/plan-csuv/lock','POST',{});const result=await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document});expect(result.status).toBe(200);expect(result.value.version).toBe(2);expect(result.value.document.meta.coverImage).toEqual(plan.document.meta.coverImage);expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(409);const detail=(await request('/api/plans/plan-csuv')).value;expect(detail.versions.find((v:any)=>v.version===2).document.meta.coverImage).toEqual(plan.document.meta.coverImage);expect(await store.read(s=>s.audit.filter(a=>a.action==='plan.save').length)).toBe(1);const restore=await request('/api/plans/plan-csuv/restore','POST',{version:1,expectedVersion:2});expect(restore.status).toBe(200);expect(restore.value.document.meta.coverImage).toBeUndefined();});
 it('leitor visualiza mas não grava imagem, dados permanecem intactos',async()=>{const request=await signIn('u-reader'),plan=(await request('/api/plans/plan-csuv')).value.plan;plan.document.meta.coverImage={kind:'upload',name:'Carro.png',data:png};expect((await request('/api/plans/plan-csuv','PUT',{expectedVersion:1,document:plan.document})).status).toBe(403);expect(await store.read(s=>s.plans.find(p=>p.id==='plan-csuv')!.document.meta.coverImage)).toBeUndefined();});
});
