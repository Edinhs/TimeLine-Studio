import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { User } from '../shared/types.js';
import { userLocale } from '../shared/locale.js';
import type { Config } from './config.js';
import type { Store } from './store.js';
import { AppError } from './domain.js';
export interface Identity { user:User; token?:string }
export const identity=(req:Request)=> {
 const result=(req as Request&{identity?:Identity}).identity;
 if(!result?.user||typeof result.user.id!=='string'||!result.user.id)throw new AppError(401,'unauthenticated','Identidade autenticada não foi fornecida.');
 return result;
};
export function authMiddleware(config:Config,store:Store){
 const secret=randomBytes(32), sign=(id:string)=>`${id}.${createHmac('sha256',secret).update(id).digest('hex')}`;
 const cookie=(value:string)=>{const [id,signature]=value.split('.');if(!id||!signature)return null;const expected=sign(id).split('.')[1], a=Buffer.from(signature), b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b)?id:null;};
 function setCookie(res:Response,id:string){res.cookie('argus_demo',sign(id),{httpOnly:true,sameSite:'strict',secure:false,path:'/',maxAge:8*3600*1000});}
 const middleware=async(req:Request,res:Response,next:NextFunction)=>{try {
  if(config.authMode==='demo'){
   if(config.production)throw new AppError(503,'unauthenticated','Modo demonstrativo não é permitido em produção.');
   const cookies=Object.fromEntries((req.headers.cookie??'').split(';').map(x=>x.trim().split('=')));
   let userId=cookie(cookies.argus_demo??'');if(!userId){userId='u-owner';setCookie(res,userId);}
   const user=await store.read(s=>s.users.find(u=>u.id===userId));if(!user)throw new AppError(401,'unauthenticated','Sessão demonstrativa inválida.');(req as Request&{identity:Identity}).identity={user};next();return;
  }
  const token=req.get('x-forwarded-access-token');if(!token||!config.databricksHost)throw new AppError(401,'unauthenticated','Identidade corporativa não foi fornecida pelo Databricks.');
  const forwardedId=req.get('x-forwarded-user')?.trim(),forwardedEmail=(req.get('x-forwarded-email')??req.get('x-forwarded-preferred-username'))?.trim();
  const profileResponse=await fetch(`${config.databricksHost}/api/2.0/preview/scim/v2/Me`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10000)});
  if (profileResponse.status >= 500 || profileResponse.status === 429) throw new AppError(503,'unavailable','Não foi possível validar a identidade junto ao Databricks.');
  const profile=profileResponse.ok?await profileResponse.json() as {id?:string;userName?:string;displayName?:string;name?:{givenName?:string,familyName?:string};groups?:{display?:string}[];active?:boolean}:undefined;
  if(profile?.id&&profile.userName&&profile.active!==false){
   const groups=(profile.groups??[]).map(g=>g.display).filter((g):g is string=>!!g), user:User={id:profile.id,name:profile.displayName??([profile.name?.givenName,profile.name?.familyName].filter(Boolean).join(' ')||profile.userName),email:profile.userName,department:'Diretório corporativo',groups,c3:!!config.c3Group&&groups.includes(config.c3Group),admin:!!config.adminGroup&&groups.includes(config.adminGroup)};
   const persistedUser=await store.transact(s=>{
    const index=s.users.findIndex(u=>u.id===user.id),preferences=index<0?undefined:s.users[index].preferences;
    // Preferences belong to the app store, independently of the SCIM profile.
    const current:User={...user,...(preferences===undefined?{}:{preferences:{language:userLocale(preferences)}})};
    if(index<0)s.users.push(current);else s.users[index]=current;
    return current;
   });
   (req as Request&{identity:Identity}).identity={user:persistedUser,token};next();return;
  }
  // Account-level users may access an organization-shared app without workspace
  // membership. Databricks injects these headers at its reverse proxy.
  if(!config.trustDatabricksAccountProxy || ![403,404].includes(profileResponse.status) || !forwardedId || !forwardedEmail)
   throw new AppError(401,'unauthenticated','A identidade corporativa não pôde ser validada.');
  const user:User={id:forwardedId,name:req.get('x-forwarded-preferred-username')?.trim()||forwardedEmail,email:forwardedEmail,department:'Diretório corporativo',groups:[],c3:false,admin:false};
  const persistedUser=await store.transact(s=>{
   const index=s.users.findIndex(u=>u.id===user.id),preferences=index<0?undefined:s.users[index].preferences;
   // Preferences belong to the app store, independently of the SCIM profile.
   const current:User={...user,...(preferences===undefined?{}:{preferences:{language:userLocale(preferences)}})};
   if(index<0)s.users.push(current);else s.users[index]=current;
   return current;
  });
  (req as Request&{identity:Identity}).identity={user:persistedUser,token};next();
 }catch(error){next(error instanceof AppError?error:new AppError(503,'unavailable','Não foi possível validar a identidade junto ao Databricks.'));}};
 return {middleware,setCookie};
}
