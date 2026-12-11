import { afterEach, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app';
import { readConfig } from '../../server/config';
import { SqliteStore } from '../../server/store';
import { demoSeed } from '../fixtures/demo-seed';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
let server:Server|undefined,store:SqliteStore|undefined;
afterEach(async()=>{vi.unstubAllGlobals();if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));if(store)await store.close();server=undefined;store=undefined;});
async function productionApp(trustProxy=false){store=new SqliteStore(':memory:',demoSeed());const app=createApp(store,readConfig({NODE_ENV:'production',ARGUS_AUTH_MODE:'databricks',DATABASE_URL:'postgresql://not-contacted',DATABRICKS_HOST:'https://workspace.example.invalid',ARGUS_UPLOAD_VOLUME:'/Volumes/main/argus/uploads',ARGUS_ADMIN_GROUP:'ArgusAdmins',ARGUS_C3_GROUP:'ArgusC3',ARGUS_APP_ORIGIN:'https://argus.example.invalid',ARGUS_TRUST_DATABRICKS_ACCOUNT_PROXY:String(trustProxy)}));server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server!.once('listening',resolve));return `http://127.0.0.1:${(server.address()as AddressInfo).port}`;}
it('produção rejeita origem de desenvolvimento mesmo com sessão corporativa',async()=>{const base=await productionApp();const response=await fetch(base+'/api/plans/plan-csuv/lock',{method:'POST',headers:{Origin:'http://127.0.0.1:5173','Content-Type':'application/json'},body:'{}'});expect(response.status).toBe(403);});
it('produção recusa headers de usuário e cookies demo sem token validado',async()=>{const base=await productionApp();for(const path of ['/api/bootstrap','/api/demo/session']){const response=await fetch(base+path,{headers:{'x-forwarded-user':'u-owner','x-argus-user-id':'u-owner',Cookie:'argus_demo=u-owner'}});expect(response.status).toBe(401);}});
it('perfil SCIM invalidado impede autenticação e não revela detalhe do token',async()=>{const realFetch=fetch;vi.stubGlobal('fetch',((input:any,init:any)=>String(input).startsWith('https://workspace.example.invalid')?Promise.resolve(new Response('{}',{status:401})):realFetch(input,init))as typeof fetch);const base=await productionApp(),response=await realFetch(base+'/api/bootstrap',{headers:{'x-forwarded-access-token':'secret-test-token'}});expect(response.status).toBe(401);expect(await response.text()).not.toContain('secret-test-token');});
it('aceita conta sem acesso ao SCIM somente com proxy habilitado',async()=>{const realFetch=fetch;vi.stubGlobal('fetch',((input:any,init:any)=>String(input).startsWith('https://workspace.example.invalid')?Promise.resolve(new Response('{}',{status:403})):realFetch(input,init))as typeof fetch);const base=await productionApp(true),response=await realFetch(base+'/api/bootstrap',{headers:{'x-forwarded-access-token':'valid-account-token','x-forwarded-user':'account-user-1','x-forwarded-email':'account.user@example.invalid','x-forwarded-preferred-username':'Account User'}});expect(response.status).toBe(200);const body=await response.json();expect(body.user).toMatchObject({id:'account-user-1',email:'account.user@example.invalid',name:'Account User',c3:false,admin:false});});
it.each([[true,401,401],[false,403,401],[true,503,503]])('aplica a política SCIM com confiança no proxy %s e retorno SCIM %s', async (trust, scimStatus, expected) => {
  const realFetch = fetch;
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => input.startsWith('https://workspace.example.invalid')
    ? Promise.resolve(new Response('{}', { status: scimStatus }))
    : realFetch(input, init));
  const base = await productionApp(trust);
  const response = await realFetch(base + '/api/bootstrap', { headers: {
    'x-forwarded-access-token': 'test-token',
    'x-forwarded-user': 'u-owner',
    'x-forwarded-email': 'owner@example.invalid',
  } });
  expect(response.status).toBe(expected);
});
it('identidade e C3 vêm do perfil validado, sem delegação por header do cliente',async()=>{const realFetch=fetch;let c3=true;vi.stubGlobal('fetch',((input:any,init:any)=>String(input).startsWith('https://workspace.example.invalid')?Promise.resolve(Response.json({id:'u-owner',userName:'corporate@example.invalid',displayName:'Corporate User',active:true,groups:c3?[{display:'ArgusC3'},{display:'ArgusAdmins'}]:[]})):realFetch(input,init))as typeof fetch);const base=await productionApp();const get=()=>realFetch(base+'/api/bootstrap',{headers:{'x-forwarded-access-token':'valid-test-token','x-forwarded-user':'u-reader','x-argus-c3':'true'}});const allowed=await(await get()).json();expect(allowed.user.id).toBe('u-owner');expect(allowed.user.email).toBe('corporate@example.invalid');expect(allowed.plans.some((p:any)=>p.id==='plan-ev')).toBe(true);c3=false;const denied=await(await get()).json();expect(denied.user.c3).toBe(false);expect(denied.plans.some((p:any)=>p.id==='plan-ev')).toBe(false);const route=await realFetch(base+'/api/demo/session',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-access-token':'valid-test-token'},body:JSON.stringify({userId:'u-reader'})});expect(route.status).toBe(404);});
