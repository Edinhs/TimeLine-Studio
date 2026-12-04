import type { Activity, Plan } from './types.js';
import { addDays, isIsoDate, resolveAnchor } from './time.js';

const clampDate=(value:string,start:string,end:string)=>value<start?start:value>end?end:value;
function activityPeriod(plan:Plan,activity:Activity):[string,string]|null {
 try {const start=resolveAnchor(activity.start,plan.document,plan.sopDate),end=resolveAnchor(activity.end,plan.document,plan.sopDate);return isIsoDate(start)&&isIsoDate(end)&&start<=end?[start,end]:null;}catch{return null;}
}

/** A suggestion only: changing either delay date remains allowed. */
export function defaultDelay(plan:Plan,activity:Activity):{start:string;end:string} {
 try {const end=resolveAnchor(activity.end,plan.document,plan.sopDate),start=addDays(end,1);return {start:isIsoDate(start)?start:'',end:''};}catch{return {start:'',end:''};}
}

/** Insert at the target's visible position; keep grouping and data untouched. */
export function setComponentPosition(plan:Plan,id:string,targetId:string):Plan {
 const next=structuredClone(plan),ordered=next.document.components.map((component,index)=>({component,index})).sort((a,b)=>a.component.order-b.component.order||a.index-b.index).map(item=>item.component);
 const from=ordered.findIndex(component=>component.id===id),to=ordered.findIndex(component=>component.id===targetId);
 if(from<0||to<0||from===to)return next;
 const [moved]=ordered.splice(from,1);ordered.splice(to,0,moved);
 const positions=new Map(ordered.map((component,index)=>[component.id,index]));
 next.document.components.forEach(component=>{component.order=positions.get(component.id)!;});return next;
}

/** Direct edits intentionally replace the affected anchors with fixed dates. */
export function editActivityDates(plan:Plan,id:string,mode:'move'|'start'|'end',date:string):Plan {
 const next=structuredClone(plan),activity=next.document.activities.find(item=>item.id===id);
 if(!activity||!isIsoDate(date))return next;
 const period=activityPeriod(plan,activity);if(!period)return next;
 const [start,end]=period;
 if(mode==='move'){
  const days=Math.round((+new Date(`${end}T00:00:00Z`)-+new Date(`${start}T00:00:00Z`))/86400000);
  const movedEnd=addDays(date,days);if(!isIsoDate(movedEnd))return next;
  activity.start={kind:'absolute',date};activity.end={kind:'absolute',date:movedEnd};
 }else if(mode==='start')activity.start={kind:'absolute',date:date>end?end:date};
 else if(mode==='end')activity.end={kind:'absolute',date:date<start?start:date};
 return next;
}

export function moveMarker(plan:Plan,activityId:string,markerId:string,date:string):Plan {
 const next=structuredClone(plan),marker=next.document.activities.find(activity=>activity.id===activityId)?.markers.find(item=>item.id===markerId),{chartStart,chartEnd}=next.document.meta;
 if(marker&&isIsoDate(date)&&isIsoDate(chartStart)&&isIsoDate(chartEnd)&&chartStart<=chartEnd)marker.when={kind:'absolute',date:clampDate(date,chartStart,chartEnd)};
 return next;
}

export function moveIcon(plan:Plan,activityId:string,iconId:string,date:string,offsetY:number):Plan {
 const next=structuredClone(plan),activity=next.document.activities.find(item=>item.id===activityId),icon=activity?.icons?.find(item=>item.id===iconId);
 if(!activity||!icon||!isIsoDate(date)||!Number.isFinite(offsetY))return next;
 icon.when={kind:'absolute',date};icon.offsetY=offsetY;return next;
}
