import type { Activity, PlanDocument } from './types';

export const MILESTONE_LINE_COLORS = [
 {label:'Cinza',value:'#6C80AA'},
 {label:'Azul',value:'#243782'},
 {label:'Dourado',value:'#C79B17'},
 {label:'Marrom',value:'#9C3D10'},
] as const;
export const milestoneLineColor=(color?:string)=>/^#[0-9a-f]{6}$/i.test(color||'')?color!:MILESTONE_LINE_COLORS[0].value;

export const MARKER_COLORS = [
 {label:'Verde',value:'#4E985B'},
 {label:'Azul',value:'#243782'},
 {label:'Vermelho',value:'#D83D48'},
] as const;

export const DIMENSIONS = {
 month_w:{label:'Largura do mês (px)',default:52,min:10,max:120,step:1},
 week_w:{label:'Largura da semana (px)',default:34,min:20,max:80,step:1},
 row_h:{label:'Altura da linha (px)',default:40,min:10,max:100,step:1},
 bar_h:{label:'Altura da barra (px)',default:28,min:5,max:60,step:1},
 panel_w:{label:'Painel de componentes (px)',default:245,min:80,max:420,step:5},
 band_h:{label:'Faixa de marcos (px)',default:260,min:60,max:500,step:4},
 font_scale:{label:'Escala do texto',default:1,min:.7,max:2,step:.05},
} as const;
export type DimensionKey=keyof typeof DIMENSIONS;
export const DIMENSION_PRESETS = {
 compacto:{month_w:16,week_w:22,row_h:12,bar_h:8,panel_w:120,band_h:88,font_scale:.85},
 padrao:{month_w:24,week_w:28,row_h:16,bar_h:11,panel_w:150,band_h:112,font_scale:1},
 amplo:{month_w:38,week_w:38,row_h:24,bar_h:16,panel_w:200,band_h:140,font_scale:1.3},
} as const;
export function dimension(meta: PlanDocument['meta'],key:DimensionKey):number {
 const spec=DIMENSIONS[key],raw=meta.layout?.[key];
 if(raw===undefined||raw===null)return spec.default;
 const n=Number(raw);return Number.isFinite(n)?Math.max(spec.min,Math.min(spec.max,n)):spec.default;
}
export const LEGEND_STATUSES = [
 {key:'attention',label:'Ongoing',fill:'#FFE79A',stroke:'#C79B17'},
 {key:'concluded',label:'Concluded',fill:'#BCE0BE',stroke:'#4E985B'},
 {key:'concluded_delay',label:'Concluded w/ Delay',fill:'#F8D294',stroke:'#D39038'},
 {key:'delayed',label:'Delayed',fill:'#FAC4C6',stroke:'#D83D48'},
 {key:'ontime',label:'Planned',fill:'#C5D2F2',stroke:'#5D76B8'},
] as const;
export function legendSettings(meta:PlanDocument['meta']) {
 const raw=meta.legend||{},statuses=raw.statuses&&typeof raw.statuses==='object'?raw.statuses as Record<string,Record<string,unknown>>:{};
 return {title:typeof raw.title==='string'&&raw.title.trim()?raw.title.trim().slice(0,30):'Components',hidden:raw.hidden===true,
 statuses:LEGEND_STATUSES.map(item=>({...item,label:typeof statuses[item.key]?.label==='string'&&String(statuses[item.key].label).trim()?String(statuses[item.key].label).trim().slice(0,40):item.label,hidden:statuses[item.key]?.hidden===true}))};
}
export function defaultLegend():Record<string,unknown> {
 return {title:'Components',hidden:false,statuses:Object.fromEntries(LEGEND_STATUSES.map(s=>[s.key,{label:s.label,hidden:false}]))};
}

export const ACTIVITY_LEGEND_KEYS:Record<Activity['status'],typeof LEGEND_STATUSES[number]['key']> = {
 planned:'ontime',ongoing:'attention',attention:'attention',concluded:'concluded',concluded_delay:'concluded_delay',delayed:'delayed',
};
export function activityPresentation(meta:PlanDocument['meta'],status:Activity['status']) {
 return legendSettings(meta).statuses.find(item=>item.key===ACTIVITY_LEGEND_KEYS[status])!;
}

export function activityLegendColorPatch(fill: string): Pick<Activity, 'fillColor' | 'borderColor'> | undefined {
 const palette = LEGEND_STATUSES.find(item => item.fill === fill.toUpperCase());
 if (palette) return {fillColor:palette.fill,borderColor:palette.stroke};
 if (!fill) return {fillColor:undefined,borderColor:undefined};
}
/** Tint and shade only drawing faces; status colors remain exactly the legend palette. */
export function shadeColor(color:string,amount:number) {
 const target=amount>=0?255:0,ratio=Math.min(1,Math.abs(amount));
 return '#'+[1,3,5].map(index=>Math.round(parseInt(color.slice(index,index+2),16)*(1-ratio)+target*ratio).toString(16).padStart(2,'0')).join('').toUpperCase();
}
