import type { Anchor, PlanDocument } from './types.js';
export function isIsoDate(date:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;const d=new Date(`${date}T00:00:00Z`);return Number.isFinite(+d)&&d.toISOString().slice(0,10)===date;}
export const addDays=(date:string,days:number)=>new Date(+new Date(`${date}T00:00:00Z`)+days*86400000).toISOString().slice(0,10);
export function sopDateFor(document:PlanDocument,legacyDate:string,seen=new Set<string>()):string {
 if(isIsoDate(legacyDate))return legacyDate;
 const milestones=document.events.filter(event=>event.kind==='milestone'&&[event.code,event.label,event.id].some(value=>value&&/^SOPM?$/i.test(value.trim())));
 if(!milestones.length)throw new Error('Cadastre o milestone SOP com uma data antes de usar semanas do SOP.');
 if(milestones.length>1)throw new Error('Há mais de um milestone SOP. Use uma referência explícita ao evento.');
 return resolveAnchor({kind:'event',eventId:milestones[0].id,weeks:0},document,legacyDate,seen);
}
export function resolveAnchor(anchor:Anchor,document:PlanDocument,sopDate:string,seen=new Set<string>()):string {
 if(anchor.kind==='absolute'){if(!isIsoDate(anchor.date))throw new Error('Data absoluta inválida.');return anchor.date;}
 if(!Number.isFinite(anchor.weeks)||Math.abs(anchor.weeks)>1000)throw new Error('Deslocamento de semanas inválido.');
 if(anchor.kind==='sop')return addDays(sopDateFor(document,sopDate,seen),anchor.weeks*7);
 if(seen.has(anchor.eventId))throw new Error('Há um ciclo nas âncoras de eventos.');const event=document.events.find(e=>e.id===anchor.eventId);if(!event)throw new Error(`Evento de referência ${anchor.eventId} ausente.`);return addDays(resolveAnchor(event.when,document,sopDate,new Set([...seen,anchor.eventId])),anchor.weeks*7);
}
