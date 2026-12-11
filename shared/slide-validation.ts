import { z } from 'zod';
import type { PlanDocument } from './types.js';
const id=z.string().min(1).max(300), color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
export function validSlideImage(value:string):boolean {
  const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match||value.length>600000||match[2].length%4!==0)return false;
  try { const bytes=atob(match[2]); return bytes.length<=400*1024 && btoa(bytes)===match[2] && (match[1]==='png'?bytes.startsWith('\x89PNG\r\n\x1a\n'):bytes.startsWith('\xff\xd8\xff')); } catch {return false;}
}
const element=z.object({
  id,type:z.enum(['text','image','shape','timeline','table','status']),
  x:z.number().finite().min(0).max(960),y:z.number().finite().min(0).max(540),
  w:z.number().finite().min(1).max(960),h:z.number().finite().min(1).max(540),
  rotation:z.number().finite().min(-360).max(360).optional(),
  text:z.string().max(15000).optional(),size:z.number().finite().min(6).max(160).optional(),
  font:z.string().regex(/^[A-Za-z0-9 ._-]{1,40}$/).optional(),
  bold:z.boolean().optional(),italic:z.boolean().optional(),underline:z.boolean().optional(),align:z.enum(['l','ctr','r']).optional(),
  color:color.optional(),fill:color.optional(),stroke:color.optional(),shape:z.enum(['rect','roundRect','ellipse','line']).optional(),
  lineStyle:z.enum(['solid','dotted']).optional(),arrow:z.boolean().optional(),
  connection:z.object({from:id,to:id}).strict().optional(),
  asset:z.enum(['cover-background','wordmark','brand']).optional(),src:z.string().max(600000).refine(validSlideImage,'Use PNG/JPEG local de até 400 KB.').optional(),
  componentId:id.optional(),rows:z.array(z.array(z.string().max(3000)).min(1).max(10)).min(1).max(20).optional(),
  level:z.number().int().min(-1).max(2).optional(),label:z.string().max(100).optional(),locked:z.boolean().optional(),
}).strict().superRefine((e,ctx)=>{
  if(e.x+e.w>960.01||e.y+e.h>540.01)ctx.addIssue({code:'custom',message:'Mantenha o objeto dentro do slide.'});
  if(e.type==='image' && (!e.src&&!e.asset||!!e.src&&!!e.asset))ctx.addIssue({code:'custom',message:'Informe uma imagem local ou recurso do modelo.'});
  if(e.type==='text' && e.text===undefined)ctx.addIssue({code:'custom',message:'Informe o texto.'});
  if(e.type==='shape' && !e.shape)ctx.addIssue({code:'custom',message:'Informe a forma.'});
  if(e.connection && (e.type!=='shape'||e.shape!=='line'||e.connection.from===e.connection.to||[e.connection.from,e.connection.to].includes(e.id)))ctx.addIssue({code:'custom',message:'Informe dois objetos diferentes para a conexão.'});
  if(e.type==='table' && (!e.rows||e.rows.some(row=>row.length!==e.rows![0].length)))ctx.addIssue({code:'custom',message:'Revise as células da tabela.'});
  if(['timeline','table','status'].includes(e.type)&&e.rotation)ctx.addIssue({code:'custom',message:'Rotação disponível para textos, imagens e formas.'});
  if(e.type!=='timeline'&&e.componentId)ctx.addIssue({code:'custom',message:'Referência de componente somente no cronograma.'});
});
const unique=(values:string[])=>new Set(values).size===values.length;
export const slideEditsSchema=z.array(z.object({slideId:id,background:color.optional(),elements:z.array(element).max(200).refine(values=>unique(values.map(e=>e.id)),'Objetos duplicados.'),removedIds:z.array(id).max(200).refine(unique),hiddenIds:z.array(id).max(200).refine(unique).optional(),order:z.array(id).max(200).refine(unique)}).strict()).max(502).refine(values=>unique(values.map(e=>e.slideId)),'Slides duplicados.');

export function slideEditsError(document:PlanDocument):string|undefined {
  if(document.presentation?.slideEdits===undefined)return;
  if(!slideEditsSchema.safeParse(document.presentation.slideEdits).success)return 'Revise os objetos, imagens e posições dos slides.';
  for(const edit of document.presentation.slideEdits){
    const componentId=edit.slideId.startsWith('component:')?edit.slideId.slice(10):undefined;
    if(!['cover','overview'].includes(edit.slideId)&&(!componentId||!document.components.some(c=>c.id===componentId)))return 'O slide deve pertencer a um componente disponível.';
    for(const e of edit.elements)if(e.type==='timeline' && (edit.slideId==='cover'||e.componentId!==componentId))return 'O cronograma deve usar somente o componente do próprio slide.';
  }
}
