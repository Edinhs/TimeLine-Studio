import { t, localeTag } from './i18n';
import { useEffect,useId,useRef,useState,type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { isoWeek,monthGrid,monthShift } from '../shared/calendar';
import { addDays,isIsoDate } from '../shared/time';
import { today } from './api';
import { Icon } from './ui';
import './date-input.css';

export function DateInput({value,onChange,disabled=false,required=false,label='Data',min,max,ariaInvalid}:{value:string;onChange:(date:string)=>void;disabled?:boolean;required?:boolean;label?:string;min?:string;max?:string;ariaInvalid?:boolean}) {
 const months=Array.from({length:12},(_,month)=>new Date(Date.UTC(2026,month,1)).toLocaleDateString(localeTag(),{month:'long',timeZone:'UTC'}));
 const weekdays=Array.from({length:7},(_,day)=>new Date(Date.UTC(2026,0,5+day)).toLocaleDateString(localeTag(),{weekday:'short',timeZone:'UTC'}));
 const displayLabel=label==='Data'?t('Data'):label;
 const id=useId(),root=useRef<HTMLDivElement>(null),popup=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[view,setView]=useState(()=>{const date=isIsoDate(value)?value:today();return {year:Number(date.slice(0,4)),month:Number(date.slice(5,7))-1};}),[position,setPosition]=useState({left:12,top:12,width:320});
 const info=isoWeek(value);
 const close=(restore=false)=>{setOpen(false);if(restore)trigger.current?.focus({preventScroll:true});};
 const show=()=>{if(disabled||trigger.current?.matches(':disabled'))return;const date=isIsoDate(value)?value:today();setView({year:Number(date.slice(0,4)),month:Number(date.slice(5,7))-1});setOpen(old=>!old);};
 useEffect(()=>{
  if(!open)return;
  const locate=()=>{const rect=root.current?.getBoundingClientRect();if(!rect)return;const width=Math.min(320,window.innerWidth-24),height=popup.current?.getBoundingClientRect().height||360;setPosition({width,left:Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),top:Math.max(12,rect.bottom+8+height>window.innerHeight?rect.top-height-8:rect.bottom+8)});};
  locate();const resize=new ResizeObserver(locate);if(popup.current)resize.observe(popup.current);
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node)&&!popup.current?.contains(event.target as Node))close();};
  const focusOutside=(event:FocusEvent)=>{if(!root.current?.contains(event.target as Node)&&!popup.current?.contains(event.target as Node))close();};
  const escape=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}};
  const scroll=(event:Event)=>{if(!popup.current?.contains(event.target as Node))close();};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',focusOutside,true);document.addEventListener('keydown',escape,true);document.addEventListener('scroll',scroll,true);window.addEventListener('resize',locate);
  const focusFrame=requestAnimationFrame(()=>popup.current?.querySelector<HTMLButtonElement>(`button[data-date="${isIsoDate(value)?value:today()}"]`)?.focus({preventScroll:true}));
  return()=>{cancelAnimationFrame(focusFrame);resize.disconnect();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',focusOutside,true);document.removeEventListener('keydown',escape,true);document.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',locate);};
 },[open]);
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 const allowed=(date:string)=>!!isoWeek(date)&&!(min&&date<min)&&!(max&&date>max);
 const choose=(date:string)=>{if(date&&!allowed(date))return;onChange(date);close(true);};
 const shift=(delta:number)=>setView(old=>monthShift(old.year,old.month,delta)||old);
 const navigateDay=(event:KeyboardEvent<HTMLButtonElement>,date:string)=>{
  const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
  if(delta===undefined)return;event.preventDefault();const next=addDays(date,delta);if(!allowed(next))return;
  setView({year:Number(next.slice(0,4)),month:Number(next.slice(5,7))-1});requestAnimationFrame(()=>popup.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`)?.focus({preventScroll:true}));
 };
 return <div className="week-date-field" ref={root}><div className="week-date-control"><input type="date" aria-label={displayLabel} required={required} disabled={disabled} min={min} max={max} aria-invalid={ariaInvalid} value={value} onChange={e=>onChange(e.target.value)} onClick={show} onKeyDown={e=>{if(e.key==='ArrowDown'&&e.altKey){e.preventDefault();show();}}}/><button type="button" className="week-date-trigger" ref={trigger} disabled={disabled} aria-label={t("Abrir calendário: {0}", [displayLabel])} aria-expanded={open} aria-controls={open?id:undefined} onClick={e=>{e.preventDefault();show();}}><Icon name="calendar" size={17}/></button></div>{info&&<small className="week-date-info">{t("Semana ")}{info.week}{info.year!==Number(value.slice(0,4))?` · ${info.year}`:''}</small>}
 {open&&createPortal(<div id={id} ref={popup} className="week-calendar" role="dialog" aria-modal="false" aria-label={t("Calendário: {0}", [displayLabel])} style={position} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}}}>
 <header><button type="button" aria-label={t("Mês anterior")} onClick={()=>shift(-1)}><Icon name="chevron" className="calendar-prev" size={16}/></button><select aria-label={t("Mês do calendário")} value={view.month} onChange={e=>setView(old=>({...old,month:Number(e.target.value)}))}>{months.map((name,index)=><option key={name} value={index}>{name}</option>)}</select><input type="number" aria-label={t("Ano do calendário")} min={1} max={9999} value={view.year} onChange={e=>{const year=Number(e.target.value);if(Number.isInteger(year)&&year>=1&&year<=9999)setView(old=>({...old,year}));}}/><button type="button" aria-label={t("Próximo mês")} onClick={()=>shift(1)}><Icon name="chevron" size={16}/></button></header>
 <table aria-label={t("{0} de {1}", [months[view.month], view.year])}><thead><tr><th scope="col"><abbr title={t("Número da semana ISO")}>{t("Nº")}</abbr></th>{weekdays.map((day,index)=><th key={index} scope="col">{day}</th>)}</tr></thead><tbody>{monthGrid(view.year,view.month).map(row=><tr key={row.start}><th scope="row"><abbr title={t("Semana {0} de {1}", [row.week, row.year])}>{row.week}</abbr></th>{row.days.map(day=><td key={day.date}><button type="button" data-date={day.date} disabled={!isoWeek(day.date)||!!(min&&day.date<min)||!!(max&&day.date>max)} className={`${day.inMonth?'':'calendar-other-month'} ${day.date===today()?'calendar-today':''}`} aria-label={t("{0} de {1} de {2} · Semana {3}", [day.day, months[Number(day.date.slice(5,7))-1], day.date.slice(0,4), row.week])} aria-pressed={day.date===value} onKeyDown={e=>navigateDay(e,day.date)} onClick={()=>choose(day.date)}>{day.day}</button></td>)}</tr>)}</tbody></table>
 <footer><button type="button" onClick={()=>choose('')}>{t("Limpar")}</button><span>{t("Semanas ISO · segunda a domingo")}</span><button type="button" disabled={!allowed(today())} onClick={()=>choose(today())}>{t("Hoje")}</button></footer>
 </div>,document.body)}</div>;
}
