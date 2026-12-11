import { t, getLocale, translate, type Locale } from './i18n';
import { languageTag } from '../shared/locale';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { PRODUCT_NAME } from '../shared/brand';
import type { Anchor, Plan, Activity, Component, TimelineEvent, TimelineAnnotation } from '../shared/types';
import { Icon, Modal } from './ui';
import { today } from './api';
import { quarterTicks } from '../shared/calendar';
import { addDays, resolveAnchor as resolveTimeAnchor } from '../shared/time';
import { editActivityDates, moveIcon, moveMarker, setComponentPosition } from '../shared/timeline-edit';
import { ICON_OPTIONS, ICON_PATHS } from '../shared/activity-icons';
import './timeline-edit.css';
import { dimension, legendSettings, milestoneLineColor, activityPresentation, shadeColor } from '../shared/presentation';

const DAY = 86400000;
const time = (value: string) => Date.parse(`${value.slice(0, 10)}T12:00:00Z`);
export function resolveAnchor(anchor: Anchor, plan: Pick<Plan, 'sopDate' | 'document'>, visited = new Set<string>()): string {
  return resolveTimeAnchor(anchor, plan.document, plan.sopDate, visited);
}
export const activityStyles: Record<Activity['status'], { fill: string; stroke: string; label: string }> = {
  planned: { fill: '#C5D2F2', stroke: '#5D76B8', label: 'Planned' },
  ongoing: { fill: '#FFE79A', stroke: '#C79B17', label: 'Ongoing' },
  concluded: { fill: '#BCE0BE', stroke: '#4E985B', label: 'Concluded' },
  concluded_delay: { fill: '#F8D294', stroke: '#D39038', label: 'Concluded w/ Delay' },
  delayed: { fill: '#FAC4C6', stroke: '#D83D48', label: 'Delayed' },
  attention: { fill: '#FFE79A', stroke: '#C79B17', label: 'Ongoing' },
};
function ActivityBar({ activity, look, x, y, width, height, fontScale, compact, drawingId }: { activity: Activity; look: {fill:string;stroke:string}; x: number; y: number; width: number; height: number; fontScale: number; compact: boolean; drawingId: string }) {
  const fill = activity.fillColor || look.fill;
  const stroke = activity.borderColor || look.stroke;
  const fontSize = Math.min(Math.min(compact ? 11 : 16, height * .7) * fontScale, height * .9) * .9;
  const bevel = Math.min(compact ? 4 : 7, width / 3, height * .3);
  const room = Math.max(0, Math.floor((width - bevel * 2 - 8) / (fontSize * .56)));
  const label = activity.name.length > room ? (room > 1 ? activity.name.slice(0, room - 1) + '…' : '') : activity.name;
  return <g className="activity-relief">
    <rect className="activity-bar" data-status-fill={look.fill} x={x} y={y} width={width} height={height} fill={activity.fillColor || `url(#${drawingId}-activity-${activity.status})`} stroke={stroke} strokeWidth="1.2" filter={`url(#${drawingId}-bar-shadow)`}/>
    <polygon className="activity-bevel-left" points={`${x},${y} ${x + bevel},${y + bevel / 2} ${x + bevel},${y + height - bevel / 2} ${x},${y + height}`} fill={shadeColor(fill,.35)}/>
    <polygon className="activity-bevel-right" points={`${x + width},${y} ${x + width - bevel},${y + bevel / 2} ${x + width - bevel},${y + height - bevel / 2} ${x + width},${y + height}`} fill={shadeColor(fill,-.2)}/>
    <path className="activity-highlight" d={`M${x + 1} ${y + 1}H${x + width - 1}`} stroke={shadeColor(fill,.5)} strokeWidth="1.5"/>
    <path d={`M${x + 1} ${y + height - 1}H${x + width - 1}`} stroke={stroke} strokeWidth="1"/>
    <text className="activity-bar-label" x={x + width / 2} y={y + height / 2} dominantBaseline="central" textAnchor="middle" fill={activity.textColor || "#28364A"} fontFamily="Arial, sans-serif" fontSize={fontSize} fontWeight="700">{label}</text>
  </g>;
}
type DragKind='component'|'move'|'start'|'end'|'marker'|'icon'|'annotation'|'row-size'|'panel-size';
type Drag={kind:DragKind;id:string;child?:string;plan:Plan;x:number;y:number;date:string;vertical:number;changed:boolean;toPoint:(x:number,y:number)=>{x:number;y:number};componentTargets?:{id:string;y:number}[]};
export function svgPointer(svg:SVGSVGElement,clientX:number,clientY:number){
  const matrix=svg.getScreenCTM?.();
  if(matrix){const point=svg.createSVGPoint();point.x=clientX;point.y=clientY;return point.matrixTransform(matrix.inverse());}
  const rect=svg.getBoundingClientRect(),box=svg.viewBox.baseVal;
  return {x:(clientX-rect.left)*box.width/Math.max(1,rect.width),y:(clientY-rect.top)*box.height/Math.max(1,rect.height)};
}
export function TimelineSvg({ plan:sourcePlan, locale = getLocale(), compact = false, componentId, onActivity, onEvent, editable=false, onPlanChange, textTool=false, onTextPoint, onAnnotationEdit }: { plan: Plan; locale?: Locale; compact?: boolean; componentId?: string; onActivity?: (item: Activity) => void; onEvent?: (event: TimelineEvent) => void; editable?:boolean; onPlanChange?:(plan:Plan)=>void; textTool?:boolean; onTextPoint?:(date:string,y:number)=>void; onAnnotationEdit?:(item:TimelineAnnotation)=>void }) {
  const t = (source: string, params?: readonly unknown[]) => translate(locale, source, params);
  const [preview,setPreview]=useState<Plan|null>(null),svgRef=useRef<SVGSVGElement>(null),drag=useRef<Drag|null>(null),previewRef=useRef<Plan|null>(null),suppressClick=useRef(false);
  const canEdit=editable&&!!onPlanChange&&!compact;
  const abort=()=>{drag.current=null;previewRef.current=null;setPreview(null);};
  useEffect(()=>{if(!canEdit)abort();},[canEdit]);
  useEffect(()=>{const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')abort();};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[]);
  const plan=preview||sourcePlan;
  const doc = plan.document;
  const drawingId = 'pdp-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const chartStart = Number.isFinite(time(doc.meta.chartStart)) ? time(doc.meta.chartStart) : time(today());
  const chartEnd = Number.isFinite(time(doc.meta.chartEnd)) ? Math.max(chartStart + DAY, time(doc.meta.chartEnd)) : chartStart + 365 * DAY;
  const rows = doc.components.filter(c => !c.hidden && (!componentId || c.id === componentId)).sort((a, b) => a.order - b.order).flatMap<{ component: Component; activity?: Activity; first: boolean }>(c => {
    const activities = doc.activities.filter(a => !a.hidden && a.componentId === c.id).sort((a, b) => a.lane - b.lane);
    return activities.length ? activities.map((activity, index) => ({ component: c, activity, first: index === 0 })) : [{ component: c, activity: undefined, first: true }];
  });
  const explicit = (key: string) => doc.meta.layout?.[key] !== undefined;
  const fontScale = dimension(doc.meta, 'font_scale'), font = (size: number) => size * fontScale;
  const panel = compact && !explicit('panel_w') ? 145 : dimension(doc.meta, 'panel_w');
  const axisWidth = doc.meta.axisMode === 'week' ? dimension(doc.meta, 'week_w') : dimension(doc.meta, 'month_w');
  const chartWidth = compact && !explicit(doc.meta.axisMode === 'week' ? 'week_w' : 'month_w') ? 800 : doc.meta.axisMode === 'week' ? Math.min(5000, Math.max(explicit('week_w') ? axisWidth : 1160, Math.ceil((chartEnd - chartStart) / (7 * DAY)) * axisWidth)) : explicit('month_w') ? Math.max(axisWidth, Math.ceil((chartEnd - chartStart) / (30.44 * DAY)) * axisWidth) : 1160;
  const headerScale = Math.max(1, fontScale), titleHeight = (compact ? 28 : 38) * headerScale, yearHeight = 29 * headerScale, tickHeight = 20 * headerScale, axisBottom = titleHeight + yearHeight + tickHeight;
  const width = panel + chartWidth, rowHeight = compact && !explicit('row_h') ? 27 : dimension(doc.meta, 'row_h');
  const barHeight = Math.min(compact && !explicit('bar_h') ? 19 : dimension(doc.meta, 'bar_h'), rowHeight - 2) * .9;
  const barOffset = Math.min(rowHeight >= 35 ? 6 : rowHeight >= 25 ? 2 : 1, rowHeight - barHeight - 1);
  const legend = legendSettings(doc.meta), storedLegend = doc.meta.legend || {};
  const storedStatuses = storedLegend.statuses && typeof storedLegend.statuses === 'object' ? storedLegend.statuses as Record<string, Record<string, unknown>> : {};
  // Only built-in fallback labels are UI copy; persisted legend text remains authored content.
  const legendLabel = (item: { key: string; label: string }) => typeof storedStatuses[item.key]?.label === 'string' && String(storedStatuses[item.key].label).trim() ? item.label : t(item.label);
  const legendTitle = typeof storedLegend.title === 'string' && storedLegend.title.trim() ? legend.title : t(legend.title);
  const legendItems = legend.statuses.filter(item => !item.hidden).map(item => ({ ...item, label: legendLabel(item) }));
  const logoY = 15, logoWidth = Math.max(24, Math.min(210, panel - 28)), logoHeight = logoWidth / (210 / 58);
  const updateY = logoY + logoHeight + font(13), responsibleY = updateY + font(13);
  const legendY = responsibleY + font(13), legendRowHeight = font(20), legendHeight = font(31) + legendItems.length * legendRowHeight;
  const legendLabelX = 24 + font(22), legendLabelWidth = Math.max(8, panel - legendLabelX - 22);
  const legendFontSize = Math.min(font(11), Math.max(4, legendLabelWidth / (Math.max(1, ...legendItems.map(item => Math.min(item.label.length, 18))) * .56)));
  const panelText = (value: string, size: number) => { const room = Math.max(1, Math.floor((panel - 28) / font(size * .56))); return value.length > room ? value.slice(0, room - 1) + '…' : value; };
  const xPos = (date: string) => panel + Math.max(0, Math.min(chartWidth, (time(date) - chartStart) / (chartEnd - chartStart) * chartWidth));
  const months: { date: number; next: number; label: string; year: string }[] = [];
  const startMonth = new Date(chartStart); startMonth.setUTCDate(1);
  if (doc.meta.axisMode === 'quarter') months.push(...quarterTicks(chartStart, chartEnd));
  for (let date = startMonth.getTime(), count = 0; doc.meta.axisMode === 'month' && date < chartEnd && count < 120; count++) {
    const d = new Date(date), next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12);
    months.push({ date: Math.max(chartStart, date), next: Math.min(chartEnd, next), label: d.toLocaleDateString(languageTag(locale), { month: 'short', timeZone: 'UTC' }).replace('.', ''), year: String(d.getUTCFullYear()) }); date = next;
  }
  if (doc.meta.axisMode === 'week') {
    months.length = 0;
    const start = new Date(chartStart); start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
    for (let date = start.getTime(), count = 0; date < chartEnd && count < 520; date += 7 * DAY, count++) {
      const d = new Date(date), thursday = new Date(date); thursday.setUTCDate(d.getUTCDate() + 3);
      const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4, 12)); jan4.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() + 6) % 7);
      const week = 1 + Math.round((date - jan4.getTime()) / (7 * DAY));
      months.push({ date: Math.max(chartStart, date), next: Math.min(chartEnd, date + 7 * DAY), label: `W${String(week).padStart(2, '0')}`, year: String(thursday.getUTCFullYear()) });
    }
  }
  const years = [...new Set(months.map(m => m.year))].map(year => ({ year, dates: months.filter(m => m.year === year) }));
  const safe = (anchor: Anchor) => { try { const value = resolveAnchor(anchor, plan); return Number.isFinite(time(value)) ? value : null; } catch { return null; } };
  const markerFont=font(compact?9:11), markerRowHeight=font(compact?32:39);
  const markerRows=rows.map(({activity})=>{
    const occupied:number[]=[];
    return (activity?.markers||[]).map(marker=>({marker,date:marker.when?safe(marker.when):null})).filter((item):item is {marker:Activity['markers'][number];date:string}=>!!item.date&&time(item.date)>=chartStart&&time(item.date)<=chartEnd).sort((a,b)=>time(a.date)-time(b.date)).map(({marker,date})=>{
      const x=xPos(date),room=Math.max(1,Math.floor((chartWidth-16)/(markerFont*.56)));
      const label=marker.label.length>room?marker.label.slice(0,room-1)+'…':marker.label;
      const labelWidth=Math.min(chartWidth-16,Math.max(label.length*markerFont*.56,11*font(compact?8:10)*.56));
      const labelX=Math.max(panel+labelWidth/2+8,Math.min(width-labelWidth/2-8,x));
      let level=occupied.findIndex(end=>end+10<labelX-labelWidth/2);
      if(level===-1)level=occupied.length;
      occupied[level]=labelX+labelWidth/2;
      return {marker,date,x,label,labelX,level};
    });
  });
  const markerBands=markerRows.map((items,index)=>Math.max(items.length?(Math.max(...items.map(item=>item.level))+1)*markerRowHeight:0,(rows[index].activity?.icons||[]).some(icon=>{const date=safe(icon.when);return date&&time(date)>=chartStart&&time(date)<=chartEnd;})?48:0));
  const rowHeights=rows.map((_,index)=>rowHeight+markerBands[index]);
  const rowOffsets=rowHeights.map((_,index)=>rowHeights.slice(0,index).reduce((total,value)=>total+value,0));
  // Keep labels in their own band; every body guide starts below that band.
  const eventLabelY = axisBottom + font(compact ? 24 : 39), eventLabelGap = font(compact ? 15 : 20);
  const todayLabelY = axisBottom + font(compact ? 10 : 16);
  const occupied: number[] = [];
  const labeledEvents = doc.events.map(event => ({ event, date: safe(event.when) })).filter((item): item is { event: TimelineEvent; date: string } => !!item.date && time(item.date) >= chartStart && time(item.date) <= chartEnd).sort((a, b) => time(a.date) - time(b.date)).map(({ event, date }) => {
    const x = xPos(date), fontSize = font(compact ? 9 : 12);
    const availableLabelWidth = Math.max(4, chartWidth - 16);
    const maxCharacters = Math.max(1, Math.floor(availableLabelWidth / (fontSize * .56)));
    const label = event.label.length > maxCharacters ? event.label.slice(0, maxCharacters - 1) + '…' : event.label;
    const labelWidth = Math.min(availableLabelWidth, Math.max(4, label.length * fontSize * .56));
    const labelX = Math.max(panel + labelWidth / 2 + 8, Math.min(width - labelWidth / 2 - 8, x));
    let row = occupied.findIndex(end => end + 12 < labelX - labelWidth / 2);
    if (row === -1) row = occupied.length;
    occupied[row] = labelX + labelWidth / 2;
    return { event, date, x, row, label, labelX, y: eventLabelY + row * eventLabelGap };
  });
  const currentDate = doc.meta.todayDate || today(), currentX = xPos(currentDate);
  const showToday = doc.meta.showTodayLine && time(currentDate) >= chartStart && time(currentDate) <= chartEnd;
  const referenceLineStart = Math.max(axisBottom + 4, showToday ? todayLabelY + font(7) : 0, ...labeledEvents.map(item => item.y + font(16)));
  const top = Math.max(compact && !explicit('band_h') ? 105 : dimension(doc.meta, 'band_h'), referenceLineStart + 12, !compact && !legend.hidden ? legendY + legendHeight + 8 : !compact ? responsibleY + 12 : 0);
  const height = top + rowHeights.reduce((total, value) => total + value, 0) + Math.max(0, (compact ? 2 : 4) - rows.length) * rowHeight + 28;
  const componentHeights = new Map(doc.components.map(component => [component.id, rows.reduce((total, row, index) => total + (row.component.id === component.id ? rowHeights[index] : 0), 0) || rowHeight]));
  const dateAt=(x:number)=>new Date(chartStart+Math.round(Math.max(0,Math.min(chartWidth,x-panel))/chartWidth*(chartEnd-chartStart)/DAY)*DAY).toISOString().slice(0,10);
  const fractionAt=(y:number)=>Math.max(0,Math.min(1,(y-top)/Math.max(1,height-top-28)));
  const begin=(event:React.PointerEvent<SVGElement>,kind:DragKind,id:string,child?:string,date='',vertical=0)=>{
    if(!canEdit||event.button!==0||textTool)return;
    event.preventDefault();event.stopPropagation();suppressClick.current=false;
    const svg=svgRef.current!;const point=svgPointer(svg,event.clientX,event.clientY),inverse=svg.getScreenCTM?.()?.inverse(),rect=svg.getBoundingClientRect(),box={width,height};
    const toPoint=(x:number,y:number)=>{if(inverse){const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(inverse);}return {x:(x-rect.left)*box.width/Math.max(1,rect.width),y:(y-rect.top)*box.height/Math.max(1,rect.height)};};
    drag.current={kind,id,child,date,vertical,plan:sourcePlan,x:point.x,y:point.y,changed:false,toPoint,componentTargets:rows.filter(row=>row.first).map(row=>({id:row.component.id,y:top+rowOffsets[rows.indexOf(row)]+componentHeights.get(row.component.id)!/2}))};
    svg.setPointerCapture?.(event.pointerId);
  };
  const move=(event:React.PointerEvent<SVGSVGElement>)=>{
    const gesture=drag.current;if(!gesture||!canEdit)return;
    const point=gesture.toPoint(event.clientX,event.clientY),dx=point.x-gesture.x,dy=point.y-gesture.y;
    if(!gesture.changed&&Math.hypot(dx,dy)<3)return;
    gesture.changed=true;suppressClick.current=true;
    const delta=Math.round(dx/chartWidth*(chartEnd-chartStart)/DAY),date=gesture.date?addDays(gesture.date,delta):'';
    let next=gesture.plan;
    if(gesture.kind==='component'){
      const target=gesture.componentTargets!.reduce((best,item)=>Math.abs(item.y-point.y)<Math.abs(best.y-point.y)?item:best);
      next=setComponentPosition(next,gesture.id,target.id);
    }else if(gesture.kind==='marker')next=moveMarker(next,gesture.id,gesture.child!,date);
    else if(gesture.kind==='icon'){
      const index=rows.findIndex(row=>row.activity?.id===gesture.id),baseY=top+rowOffsets[index]+markerBands[index]+barOffset;
      next=moveIcon(next,gesture.id,gesture.child!,dateAt(xPos(gesture.date)+dx),Math.max(18-baseY,Math.min(height-18-baseY,gesture.vertical+dy)));
    }
    else if(gesture.kind==='annotation')next={...next,document:{...next.document,annotations:next.document.annotations?.map(item=>item.id===gesture.id?{...item,date:dateAt(xPos(gesture.date)+dx),y:Math.max(0,Math.min(1,gesture.vertical+dy/Math.max(1,height-top-28)))}:item)}};
    else if(gesture.kind==='row-size'||gesture.kind==='panel-size'){
      const row=gesture.kind==='row-size',key=row?'row_h':'panel_w',value=Math.round(Math.max(row?10:80,Math.min(row?100:420,gesture.vertical+(row?dy:dx))));
      const layout={...next.document.meta.layout,[key]:value,...(row?{bar_h:Math.min(dimension(next.document.meta,'bar_h'),value-2)}:{})};
      next={...next,document:{...next.document,meta:{...next.document.meta,layout}}};
    }else next=editActivityDates(next,gesture.id,gesture.kind,date);
    previewRef.current=next;setPreview(next);
  };
  const finish=(event:React.PointerEvent<SVGSVGElement>)=>{
    const gesture=drag.current,next=previewRef.current;
    if(event.currentTarget.hasPointerCapture?.(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
    abort();if(canEdit&&gesture?.changed&&next&&JSON.stringify(next.document)!==JSON.stringify(gesture.plan.document))onPlanChange?.(next);
    setTimeout(()=>{suppressClick.current=false;},0);
  };
  const interact = (callback: (() => void) | undefined) => callback ? { role: 'button', tabIndex: 0, onClick: (event:React.MouseEvent)=>{event.stopPropagation();if(!suppressClick.current&&!textTool)callback();}, onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); callback(); } } } : {};
  return <svg ref={svgRef} className={`pdp-svg${canEdit?' timeline-direct':''}${textTool?' timeline-text-tool':''}`} viewBox={`0 0 ${width} ${height}`} xmlns="http://www.w3.org/2000/svg" role={onActivity || onEvent || canEdit ? 'group' : 'img'} aria-label={t("Cronograma padronizado do plano {0}", [plan.name])} onPointerMove={move} onPointerUp={finish} onPointerCancel={abort} onClick={event=>{
    if(!canEdit||!textTool||suppressClick.current||(event.target as Element).closest('.component-label,.svg-interactive,.activity-icon,.timeline-note,.timeline-handle'))return;
    const point=svgPointer(event.currentTarget,event.clientX,event.clientY);if(point.x>=panel&&point.y>=top&&point.y<=height-28)onTextPoint?.(dateAt(point.x),fractionAt(point.y));
  }}>
    <defs>
      <filter id={`${drawingId}-bar-shadow`} x="-25%" y="-50%" width="150%" height="300%"><feDropShadow dx="0" dy={Math.min(compact ? 7 : 10, rowHeight / 4)} stdDeviation={Math.min(compact ? 4 : 6, rowHeight / 6)} floodColor="#000000" floodOpacity=".24"/></filter>
      {Object.keys(activityStyles).map(status=>{const look=activityPresentation(doc.meta,status as Activity['status']);return <linearGradient key={status} id={`${drawingId}-activity-${status}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={shadeColor(look.fill,.2)}/><stop offset=".2" stopColor={look.fill}/><stop offset=".85" stopColor={look.fill}/><stop offset="1" stopColor={shadeColor(look.fill,-.08)}/></linearGradient>;})}
    </defs>
    <rect width={width} height={height} fill="white"/>
    {!compact && <image href="/assets/logo-stellantis.png" x="14" y={logoY} width={logoWidth} height={logoHeight} preserveAspectRatio="xMidYMid meet"/>}
    {!compact && <text className="schedule-update" x="14" y={updateY} fill="#526078" fontSize={font(9)}>{panelText(t('Update:') + ' ' + (doc.meta.lastUpdate || '—'), 9)}</text>}
    {!compact && <text className="schedule-responsible" x="14" y={responsibleY} fill="#526078" fontSize={font(9)}>{panelText(t('Responsável:') + ' ' + (doc.meta.responsible || '—'), 9)}</text>}
    {compact && <text x="12" y="26" fill="#243782" fontSize={font(13)} fontWeight="700">{doc.components.find(c => c.id === componentId)?.name || (t("Development Schedule"))}</text>}
    <rect x={panel} y="0" width={chartWidth} height={titleHeight} fill="#243782"/>
    <text x={panel + chartWidth / 2} y={titleHeight * (compact ? 19 / 28 : 26 / 38)} textAnchor="middle" fill="white" fontSize={font(compact ? 14 : 20)} fontWeight="700">{plan.name}</text>
    <text x={width - 8} y={height - 9} textAnchor="end" fill="#657698" fontSize={font(9)}>{plan.classification} · {PRODUCT_NAME} · {plan.id.startsWith('integrated-') ? t("Origens autorizadas · visão consolidada") : t("Versão {0}", [plan.version])}</text>
    {years.map(({ year, dates }) => {
      const left = panel + (dates[0].date - chartStart) / (chartEnd - chartStart) * chartWidth;
      const right = panel + (dates[dates.length - 1].next - chartStart) / (chartEnd - chartStart) * chartWidth;
      return <g key={year}><rect x={left} y={titleHeight} width={right - left} height={yearHeight} fill="#EDF0F5" stroke="#667BAF" strokeWidth="1"/><text x={(left + right) / 2} y={titleHeight + yearHeight * (compact ? 19 / 29 : 20 / 29)} textAnchor="middle" fill="#243782" fontWeight="700" fontSize={font(13)}>{year}</text></g>;
    })}
    {months.map((m, index) => {
      const left = panel + (m.date - chartStart) / (chartEnd - chartStart) * chartWidth, right = panel + (m.next - chartStart) / (chartEnd - chartStart) * chartWidth;
      return <g key={m.date}><rect x={left} y={titleHeight + yearHeight} width={right - left} height={height - axisBottom} fill={index % 2 ? '#F4F4F4' : '#FFFFFF'}/><rect x={left} y={titleHeight + yearHeight} width={right - left} height={tickHeight} fill="none" stroke="#DDDFE4" strokeWidth=".7"/><line className="month-body-grid" x1={left} y1={referenceLineStart} x2={left} y2={height - 20} stroke="#DDDFE4" strokeWidth=".7"/><text x={(left + right) / 2} y={titleHeight + yearHeight + tickHeight * .7} textAnchor="middle" fill="#4A5262" fontSize={font(compact ? 8 : 11)}>{m.label}</text></g>;
    })}
    <path d={`M${panel} ${axisBottom}H${width}`} stroke="#243782" strokeWidth="1.5"/>
    {!compact && !legend.hidden && <g className="schedule-legend"><rect x="14" y={legendY} width={Math.max(20, panel - 28)} height={legendHeight} rx="3" stroke="#243782" strokeWidth="1.2" fill="white"/><text className="legend-title" x={panel / 2} y={legendY + font(18)} textAnchor="middle" fontSize={font(11)} fontWeight="700" fill="#243782">{panelText(legendTitle, 11)}</text>{legendItems.map((item, index) => {
      const y = legendY + font(30) + index * legendRowHeight, swatch = font(14);
      const room = Math.max(1, Math.floor(legendLabelWidth / (legendFontSize * .56)));
      const label = item.label.length > room ? item.label.slice(0, Math.max(0, room - 1)) + '…' : item.label;
      return <g className="legend-status" key={item.key}><title>{item.label}</title><rect x="24" y={y - swatch + 2} width={swatch} height={swatch} fill={item.fill} stroke={item.stroke}/><text x={legendLabelX} y={y} fill="#28364A" fontSize={legendFontSize}>{label}</text></g>;
    })}</g>}
    {labeledEvents.map(({ event, date, x, label, labelX, y }) => <g key={event.id} className={onEvent ? 'svg-milestone svg-interactive' : 'svg-milestone'} {...interact(onEvent ? () => onEvent(event) : undefined)} aria-label={t("Evento {0} em {1}", [event.label, date])}><title>{t('{0} · {1}',[event.label,date])}</title>{event.showLine !== false && <line className="milestone-guide" x1={x} y1={referenceLineStart} x2={x} y2={height - 22} stroke={milestoneLineColor(event.lineColor)} strokeDasharray="4 4" strokeWidth="1"/>}<text className="milestone-label" x={labelX} y={y} textAnchor="middle" fill={event.lineColor?milestoneLineColor(event.lineColor):'#243782'} fontSize={font(compact ? 9 : 12)} fontWeight="700">{label}</text><path className="milestone-marker" d={`m${x - 4} ${y + 5} 4 6 4-6Z`} fill={event.lineColor?milestoneLineColor(event.lineColor):'#243782'}/></g>)}
    {rows.map(({ component, activity, first }, index) => {
      const y = top + rowOffsets[index], actualRowHeight = rowHeights[index];
      const start = activity && safe(activity.start), end = activity && safe(activity.end);
      const look = activity && activityPresentation(doc.meta,activity.status), statusLabel = look ? legendLabel(look) : '', barY=y+markerBands[index]+barOffset;
      return <g key={activity?.id || component.id}>
        <line x1={panel} y1={y + actualRowHeight} x2={width} y2={y + actualRowHeight} stroke="#E4E7EE" strokeWidth=".8"/>
        {first && <g className={`component-label${canEdit?' timeline-draggable':''}`} onPointerDown={event=>begin(event,'component',component.id)}><title>{canEdit?t('{0} · Arraste para reposicionar',[component.name]):component.name}</title><rect className="component-box" x={compact ? 8 : 12} y={y + Math.min(4, rowHeight * .15)} width={panel - (compact ? 16 : 24)} height={componentHeights.get(component.id)! - Math.min(8, rowHeight * .3)} rx="3" fill="#243782"/><text className="component-box-label" x={panel / 2} y={y + componentHeights.get(component.id)! / 2} dominantBaseline="central" textAnchor="middle" fill="#FFFFFF" fontSize={Math.min(font(compact ? 10 : 12), componentHeights.get(component.id)! * .6)} fontWeight="600">{component.name.length > Math.floor((panel - 40) / font(compact ? 5.6 : 6.72)) ? component.name.slice(0, Math.max(0, Math.floor((panel - 40) / font(compact ? 5.6 : 6.72)) - 1)) + '…' : component.name}</text></g>}
        {activity && start && end && look && <g className={`${onActivity?'svg-interactive':''}${canEdit?' timeline-draggable':''}`} {...interact(onActivity ? () => onActivity(activity) : undefined)} onPointerDown={event=>begin(event,'move',activity.id,undefined,start)} aria-label={t("{0}, {1} até {2}, {3}", [activity.name, start, end, statusLabel])}>
          <title>{t('{0} · {1} → {2} · {3}',[activity.name,start,end,statusLabel])}</title>
          <ActivityBar activity={activity} look={look} x={xPos(start)} y={barY} width={Math.max(4, xPos(end) - xPos(start))} height={barHeight} fontScale={fontScale} compact={compact} drawingId={drawingId}/>
          {markerRows[index].map(({marker,date,x,label,labelX,level})=>{
            const offset=level*markerRowHeight, tipY=barY-offset,size=font(compact?5:7);
            const dateParts=new Intl.DateTimeFormat(languageTag(locale),{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).formatToParts(new Date(time(date)));
            const datePart=(kind:Intl.DateTimeFormatPartTypes)=>dateParts.find(part=>part.type===kind)?.value||'';
            const monthLabel=datePart('month').replaceAll('.','');
            const dateLabel=`${datePart('day')}/${monthLabel.charAt(0).toUpperCase()+monthLabel.slice(1)}/${datePart('year')}`;
            return <g className={`activity-marker-group${canEdit?' timeline-draggable':''}`} onPointerDown={event=>begin(event,'marker',activity.id,marker.id,date)} data-marker-id={marker.id} key={marker.id} aria-label={`${marker.label} · ${date}`}><title>{t('{0} · {1}',[marker.label,date])}</title>
              <text className="activity-marker-name" x={labelX} y={tipY-font(compact?26:32)} textAnchor="middle" fill="#28364A" fontSize={markerFont} fontWeight="700">{label}</text>
              <text className="activity-marker-date" x={labelX} y={tipY-font(compact?15:19)} textAnchor="middle" fill="#28364A" fontSize={font(compact?8:10)}>{dateLabel}</text>
              {level>0&&<line x1={x} y1={tipY} x2={x} y2={barY} stroke={marker.color||'#243782'} strokeWidth="1"/>}
              <path className="activity-marker-arrow" d={`M${x-size} ${tipY-size*2}L${x} ${tipY-size}L${x+size} ${tipY-size*2}V${tipY-size}L${x} ${tipY}L${x-size} ${tipY-size}Z`} fill={marker.color||'#243782'}/>
            </g>;
          })}
          {activity.delays.map((delay,i)=>{
            const from=time(delay.start),to=time(delay.end);
            if(!Number.isFinite(from)||!Number.isFinite(to)||to<from||to<chartStart||from>chartEnd)return null;
            const x=xPos(delay.start),endX=xPos(delay.end),w=Math.min(width-x,Math.max(2,endX-x));
            return w>0?<rect className="activity-delay" key={i} x={x} y={barY} width={w} height={barHeight} fill="none" stroke="#D83D48" strokeWidth="1.8" strokeDasharray="6 4"><title>{t('Atraso · {0} → {1}',[delay.start,delay.end])}</title></rect>:null;
          })}
          {canEdit&&<><rect className="timeline-handle activity-resize-start" x={xPos(start)-4} y={barY} width={8} height={barHeight} rx={2} fill="#243782" stroke="white" onPointerDown={event=>begin(event,'start',activity.id,undefined,start)}><title>{t("Arraste para ajustar início")}</title></rect><rect className="timeline-handle activity-resize-end" x={xPos(end)-4} y={barY} width={8} height={barHeight} rx={2} fill="#243782" stroke="white" onPointerDown={event=>begin(event,'end',activity.id,undefined,end)}><title>{t("Arraste para ajustar fim")}</title></rect></>}
        </g>}
      </g>;
    })}
    {showToday && <g className="today-reference"><line className="today-guide" x1={currentX} y1={referenceLineStart} x2={currentX} y2={height - 22} stroke="#E60019" strokeWidth="1.8" strokeDasharray="8 5"/><text className="today-label" x={Math.max(panel + 20, Math.min(width - 20, currentX))} y={todayLabelY} textAnchor="middle" fill="#E60019" fontWeight="700" fontSize={font(compact ? 10 : 14)}>{t("Today")}</text></g>}
    <g className="activity-icons-layer">{rows.map(({activity},index)=>{
      if(!activity)return null;
      const barY=top+rowOffsets[index]+markerBands[index]+barOffset;
      return (activity.icons||[]).map(icon=>{const date=safe(icon.when);if(!date||time(date)<chartStart||time(date)>chartEnd)return null;
            const x=xPos(date),cy=barY+(icon.offsetY??-18),size=compact?16:24;
            const d=new Date(time(date));d.setUTCDate(d.getUTCDate()+3-(d.getUTCDay()+6)%7);const jan4=new Date(Date.UTC(d.getUTCFullYear(),0,4,12));jan4.setUTCDate(jan4.getUTCDate()-(jan4.getUTCDay()+6)%7);const monday=new Date(time(date));monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);const week=1+Math.round((+monday-+jan4)/(7*DAY));
            const option=ICON_OPTIONS.find(item=>item.kind===icon.kind), iconLabel=option?t(option.label):icon.kind;
            return <g key={icon.id} className={`activity-icon${canEdit?' timeline-draggable':''}`} data-icon-id={icon.id} onPointerDown={event=>begin(event,'icon',activity.id,icon.id,date,icon.offsetY??-18)} aria-label={`${iconLabel}${icon.label?' · '+icon.label:''} · ${date}`}><title>{t('{0} · {1}',[icon.label||iconLabel,date])}</title><rect x={x-16} y={cy-18} width={32} height={36} fill="transparent"/><path d={ICON_PATHS[icon.kind]} transform={`translate(${x-size/2} ${cy-size/2}) scale(${size/24})`} fill={icon.color||option?.color} fillRule="evenodd"/>{(icon.kind==='pin'||icon.label)&&<text x={Math.max(panel+22,Math.min(width-22,x))} y={cy-size/2-4} textAnchor="middle" fill={icon.color||'#28364A'} fontSize={font(compact?8:11)} fontWeight="700">{icon.kind==='pin' ? t("Wk {0}", [week]) : icon.label}</text>}</g>;
      });
    })}</g>
    {(doc.annotations||[]).filter(note=>Number.isFinite(time(note.date))&&time(note.date)>=chartStart&&time(note.date)<=chartEnd).map(note=><g key={note.id} className={`timeline-note${canEdit?' timeline-draggable':''}`} data-annotation-id={note.id} onPointerDown={event=>begin(event,'annotation',note.id,undefined,note.date,note.y)} onClick={event=>{event.stopPropagation();if(canEdit&&!suppressClick.current)onAnnotationEdit?.(note);}}><title>{canEdit?t('{0} · Clique para editar; arraste para mover',[note.text]):note.text}</title><text x={xPos(note.date)} y={top+Math.max(0,Math.min(1,note.y))*(height-top-28)} fill={note.color||'#28364A'} fontSize={note.fontSize||12}>{note.text.split('\n').map((line,index)=><tspan key={index} x={xPos(note.date)} dy={index?(note.fontSize||12)*1.25:0}>{line}</tspan>)}</text></g>)}
    {canEdit&&<><rect className="timeline-handle panel-resize" x={panel-4} y={top} width={8} height={Math.max(20,height-top-28)} fill="#243782" opacity=".2" onPointerDown={event=>begin(event,'panel-size','',undefined,'',panel)}><title>{t("Arraste para ajustar largura dos componentes")}</title></rect><rect className="timeline-handle row-resize" x={12} y={height-32} width={panel-24} height={8} rx={3} fill="#243782" opacity=".4" onPointerDown={event=>begin(event,'row-size','',undefined,'',rowHeight)}><title>{t("Arraste para ajustar altura das linhas")}</title></rect></>}
  </svg>;
}
export function Timeline({ plan, locale, onActivity, onEvent,editable=false,onPlanChange }: { plan: Plan; locale?: Locale; onActivity?: (item: Activity) => void; onEvent?: (event: TimelineEvent) => void; editable?:boolean; onPlanChange?:(plan:Plan)=>void }) {
  const [zoom, setZoom] = useState(1); const root = useRef<HTMLDivElement>(null);
  const [direct,setDirect]=useState(false),[textTool,setTextTool]=useState(false),[undo,setUndo]=useState<Plan[]>([]),[redo,setRedo]=useState<Plan[]>([]),[note,setNote]=useState<TimelineAnnotation|null>(null);
  const expected=useRef(plan),planId=useRef(plan.id),noteInput=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{if(planId.current!==plan.id||JSON.stringify(plan.document)!==JSON.stringify(expected.current.document)||plan.name!==expected.current.name||plan.sopDate!==expected.current.sopDate){setUndo([]);setRedo([]);}planId.current=plan.id;expected.current=plan;},[plan]);
  useEffect(()=>{if(!editable){setDirect(false);setTextTool(false);setNote(null);}},[editable]);
  useEffect(()=>{if(note)noteInput.current?.focus();},[note?.id]);
  const commit=(next:Plan)=>{if(!editable||!onPlanChange)return;setUndo(items=>[...items,plan].slice(-30));setRedo([]);expected.current=next;onPlanChange(next);};
  const restore=(direction:'undo'|'redo')=>{if(!editable||!onPlanChange)return;const list=direction==='undo'?undo:redo;if(!list.length)return;const next=list[list.length-1];if(direction==='undo'){setUndo(list.slice(0,-1));setRedo(items=>[...items,plan]);}else{setRedo(list.slice(0,-1));setUndo(items=>[...items,plan]);}expected.current=next;onPlanChange(next);};
  const count = useMemo(() => plan.document.activities.length + plan.document.events.length + plan.document.activities.reduce((total,activity)=>total+(activity.icons?.length||0),0)+(plan.document.annotations?.length||0), [plan]);
  const meta = plan.document.meta, explicitWidth = meta.layout?.[meta.axisMode === 'week' ? 'week_w' : 'month_w'] !== undefined;
  const days = Math.max(1, (time(meta.chartEnd) - time(meta.chartStart)) / DAY);
  const minimumWidth = explicitWidth ? dimension(meta, 'panel_w') + (meta.axisMode === 'week' ? Math.min(5000, Math.ceil(days / 7) * dimension(meta, 'week_w')) : Math.ceil(days / 30.44) * dimension(meta, 'month_w')) : meta.axisMode === 'week' ? dimension(meta, 'panel_w') + Math.max(1160, Math.min(5000, Math.ceil(days / 7) * dimension(meta, 'week_w'))) : 840;
  return <div className="timeline-preview" ref={root}><div className="preview-toolbar"><div className="zoom-controls"><button onClick={() => setZoom(value => Math.max(.5, value - .1))} aria-label={t("Diminuir zoom")}><Icon name="minus" size={14}/></button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom(value => Math.min(3, value + .1))} aria-label={t("Aumentar zoom")}><Icon name="plus" size={14}/></button><button onClick={() => setZoom(1)}>{t("Largura")}</button><button onClick={() => setZoom(1.5)}>150%</button></div>{editable&&onPlanChange&&<div className="timeline-edit-tools"><button className="small-button" aria-pressed={direct} onClick={()=>{setDirect(!direct);setTextTool(false);}}>{t("Editar com mouse")}</button>{direct&&<><button className="small-button" aria-pressed={textTool} onClick={()=>setTextTool(!textTool)}>{t("Texto")}</button><button className="small-button" disabled={!undo.length} aria-label={t("Desfazer edição direta")} onClick={()=>restore('undo')}>↶</button><button className="small-button" disabled={!redo.length} aria-label={t("Refazer edição direta")} onClick={()=>restore('redo')}>↷</button></>}</div>}<span className="preview-info">{count}{t(" elementos · atualização em tempo real")}</span><button className="small-button" onClick={() => root.current?.requestFullscreen()}>{t("Tela cheia")}</button></div>{direct&&editable&&<p className="timeline-edit-hint">{textTool ? t("Clique numa área livre do cronograma para inserir uma informação.") : t("Arraste componentes, barras, bordas, marcadores e ícones. Ajuste largura e altura nas alças azuis. Clique nas notas para editar.")} <span>{t("Esc cancela o arraste · Salvar registra as alterações.")}</span></p>}<div className="timeline-scroll"><div className="timeline-stage" style={{ width: `${zoom * 100}%`, minWidth: `${zoom * minimumWidth}px` }}><TimelineSvg plan={plan} locale={locale} onActivity={onActivity} onEvent={onEvent} editable={editable&&direct} onPlanChange={commit} textTool={textTool} onTextPoint={(date,y)=>{setNote({id:crypto.randomUUID(),text:'',date,y,color:'#28364A',fontSize:12});setTextTool(false);}} onAnnotationEdit={setNote}/></div></div>{note&&editable&&<Modal title={t("Informação no cronograma")} onClose={()=>setNote(null)}><form className="timeline-note-editor" onSubmit={event=>{event.preventDefault();if(!note.text.trim())return;const notes=plan.document.annotations||[],exists=notes.some(item=>item.id===note.id);commit({...plan,document:{...plan.document,annotations:exists?notes.map(item=>item.id===note.id?note:item):[...notes,note]}});setNote(null);}}><label>{t("Texto")}<textarea ref={noteInput} value={note.text} maxLength={500} required onChange={event=>setNote({...note,text:event.target.value})}/></label><div className="timeline-note-fields"><label>{t("Cor")}<input type="color" value={note.color||'#28364A'} onChange={event=>setNote({...note,color:event.target.value})}/></label><label>{t("Tamanho da fonte")}<input type="number" min={8} max={30} value={note.fontSize||12} onChange={event=>setNote({...note,fontSize:Math.max(8,Math.min(30,Number(event.target.value)||12))})}/></label></div><div className="timeline-note-actions">{plan.document.annotations?.some(item=>item.id===note.id)&&<button type="button" className="danger-button" onClick={()=>{commit({...plan,document:{...plan.document,annotations:plan.document.annotations?.filter(item=>item.id!==note.id)}});setNote(null);}}>{t("Excluir texto")}</button>}<button type="button" className="small-button" onClick={()=>setNote(null)}>{t("Cancelar")}</button><button type="submit" className="primary-button">{t("Aplicar")}</button></div></form></Modal>}</div>;
}
