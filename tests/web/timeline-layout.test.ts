import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TimelineSvg } from '../../web/timeline';
import { blankDocument } from '../../server/domain';
import type { Activity, Plan } from '../../shared/types';
import { DIMENSION_PRESETS, LEGEND_STATUSES } from '../../shared/presentation';

function fixture(): Plan {
 const document=blankDocument();
 document.meta={chartStart:'2026-01-01',chartEnd:'2026-12-31',axisMode:'month',showTodayLine:true,todayDate:'2026-06-01'};
 document.components=[{id:'component',name:'Novo componente',order:0},{id:'empty',name:'Componente sem atividades',order:1}];
 document.activities=[0,1].map(i=>({id:'activity-'+i,componentId:'component',name:'Desenvolvimento '+i,start:{kind:'absolute',date:'2026-03-01'},end:{kind:'absolute',date:'2026-09-01'},status:'planned',lane:i,markers:[],delays:[]}));
 document.events=[0,1,2].map(i=>({id:'milestone-'+i,label:'Milestone '+i,kind:'milestone',when:{kind:'absolute',date:'2026-06-01'},showLine:true}));
 return {id:'visual-test',name:'PDP sintético',type:'module',illustrative:false,region:'SA',ownerId:'tester',classification:'C2',status:'on_track',sopDate:'',version:1,programIds:[],folderIds:[],document,createdAt:'2026-01-01T12:00:00Z',updatedAt:'2026-01-01T12:00:00Z'};
}
const render=(plan:Plan,compact=false)=>renderToStaticMarkup(createElement(TimelineSvg,{plan,compact}));
function shapes(svg:string,tag:string,className:string){return [...svg.matchAll(new RegExp('<'+tag+'\\b[^>]*class="'+className+'"[^>]*>','g'))].map(match=>match[0]);}
function attr(shape:string,key:string){return shape.match(new RegExp('\\s'+key+'="([^"]+)"'))?.[1];}

describe('padronização visual do cronograma',()=>{
 it('mantém dimensões legadas quando o documento não configura apresentação',()=>{
  const svg=render(fixture());expect(svg).toContain('viewBox="0 0 1405 448"');
  const bar=shapes(svg,'rect','activity-bar')[0];expect(Number(attr(bar,'height'))).toBeCloseTo(25.2);
  const box=shapes(svg,'rect','component-box')[0];expect(Number(attr(box,'width'))).toBe(221);
 });
 it('legenda padrão tem cinco estados fixos e atividades usam a cor da situação',()=>{
  const svg=render(fixture());expect(svg).toContain('>Components</text>');expect(shapes(svg,'g','legend-status')).toHaveLength(5);
  for(const item of LEGEND_STATUSES){expect(svg).toContain('fill="'+item.fill+'" stroke="'+item.stroke+'"');expect(svg).toContain('<title>'+item.label.replaceAll('&','&amp;')+'</title>');}
  expect(shapes(svg,'rect','activity-bar').every(bar=>attr(bar,'fill')?.includes('-activity-planned'))).toBe(true);
 });
 it('legenda permite título e nomes personalizados, ocultar estado ou ocultar o conjunto',()=>{
  const plan=fixture();plan.document.meta.legend={title:'Componentes',statuses:{attention:{label:'Em andamento'},delayed:{hidden:true}}};
  let svg=render(plan);expect(svg).toContain('>Componentes</text>');expect(svg).toContain('>Em andamento</text>');expect(shapes(svg,'g','legend-status')).toHaveLength(4);expect(svg).not.toContain('<title>Delayed</title>');
  plan.document.meta.legend.hidden=true;svg=render(plan);expect(shapes(svg,'g','schedule-legend')).toHaveLength(0);expect(shapes(svg,'rect','activity-bar')).toHaveLength(2);
 });
 it.each([false,true])('seis situações seguem a paleta Components mesmo com nomes personalizados e legenda oculta (compacto=%s)',compact=>{
  const statuses:Activity['status'][]=['planned','ongoing','delayed','concluded','concluded_delay','attention'];
  const keyByStatus={planned:'ontime',ongoing:'attention',delayed:'delayed',concluded:'concluded',concluded_delay:'concluded_delay',attention:'attention'};
  for(const hidden of [false,true]){
   const plan=fixture();plan.document.meta.legend={hidden,statuses:{attention:{label:'Em execução'},ontime:{label:'Planejado',hidden:true}}};
   plan.document.activities=statuses.map((status,lane)=>({...structuredClone(plan.document.activities[0]),id:status,status,lane}));
   const before=JSON.stringify(plan),svg=render(plan,compact),bars=shapes(svg,'rect','activity-bar');expect(bars).toHaveLength(6);
   statuses.forEach((status,index)=>{const palette=LEGEND_STATUSES.find(item=>item.key===keyByStatus[status])!;expect(attr(bars[index],'data-status-fill')).toBe(palette.fill);expect(attr(bars[index],'stroke')).toBe(palette.stroke);expect(attr(bars[index],'fill')).toContain('-activity-'+status);});
   expect(svg).toContain('Em execução');expect(JSON.stringify(plan)).toBe(before);
  }
 });
 it('Update e responsável aparecem consecutivamente abaixo da logo e antes da legenda',()=>{
  const plan=fixture();plan.document.meta.lastUpdate='Outubro/2026';plan.document.meta.responsible='Equipe de Produto';const svg=render(plan);
  const logo=svg.match(/<image[^>]*>/)![0],update=shapes(svg,'text','schedule-update')[0],responsible=shapes(svg,'text','schedule-responsible')[0],legend=shapes(svg,'g','schedule-legend')[0];
  expect(svg).toContain('Update: Outubro/2026');expect(svg).toContain('Responsável: Equipe de Produto');
  expect(Number(attr(update,'y'))).toBeGreaterThan(Number(attr(logo,'y'))+Number(attr(logo,'height')));expect(Number(attr(responsible,'y'))).toBeGreaterThan(Number(attr(update,'y')));expect(legend).toBeDefined();
 });
 it.each(Object.entries(DIMENSION_PRESETS))('preset %s mantém barras e atrasos dentro da linha e guias abaixo dos rótulos',(_name,layout)=>{
  const plan=fixture();plan.document.meta.layout={...layout};plan.document.activities[0].delays=[{start:'2026-08-01',end:'2026-08-15'}];const svg=render(plan),bar=shapes(svg,'rect','activity-bar')[0],delay=shapes(svg,'rect','activity-delay')[0],box=shapes(svg,'rect','component-box')[0];
  expect(Number(attr(bar,'height'))).toBeLessThanOrEqual(layout.bar_h);expect(Number(attr(bar,'height'))).toBeGreaterThan(0);expect(attr(delay,'y')).toBe(attr(bar,'y'));expect(attr(delay,'height')).toBe(attr(bar,'height'));
  expect(Number(attr(delay,'y'))+Number(attr(delay,'height'))-Number(attr(bar,'y'))).toBeLessThanOrEqual(layout.row_h);
  expect(svg).toContain('>Concluded w/ Delay</text>');expect(Number(attr(box,'width'))).toBe(layout.panel_w-24);expect(Number(attr(box,'height'))).toBeGreaterThan(0);
  const labels=shapes(svg,'text','milestone-label');expect(Number(attr(shapes(svg,'line','today-guide')[0],'y1'))).toBeGreaterThan(Math.max(...labels.map(label=>Number(attr(label,'y'))))+11);
 });
 it('linha de dez pixels permanece positiva e adapta altura da barra, texto e atraso',()=>{
  const plan=fixture();plan.document.meta.layout={row_h:10,bar_h:60,band_h:60};plan.document.activities[0].delays=[{start:'2026-08-01',end:'2026-08-15'}];const svg=render(plan);
  const bar=shapes(svg,'rect','activity-bar')[0],box=shapes(svg,'rect','component-box')[1],label=shapes(svg,'text','activity-bar-label')[0];expect(Number(attr(box,'height'))).toBe(7);expect(Number(attr(bar,'height'))).toBeCloseTo(7.2);expect(Number(attr(label,'font-size'))).toBeLessThan(8);
  const legendRect=svg.match(/<g class="schedule-legend"><rect[^>]*>/)![0].replace('<g class="schedule-legend">','');expect(Number(attr(shapes(svg,'rect','component-box')[0],'y'))).toBeGreaterThan(Number(attr(legendRect,'y'))+Number(attr(legendRect,'height')));
 });
 it('reduz levemente a barra e atraso não altera a altura nem empurra outras atividades',()=>{
  const plan=fixture();plan.document.meta.layout={row_h:16,bar_h:14};let svg=render(plan);expect(Number(attr(shapes(svg,'rect','activity-bar')[0],'height'))).toBeCloseTo(12.6);
  const baselineSecondY=Number(attr(shapes(svg,'rect','activity-bar')[1],'y'));plan.document.activities[0].delays=[{start:'2026-08-01',end:'2026-08-15'}];svg=render(plan);const bars=shapes(svg,'rect','activity-bar'),delay=shapes(svg,'rect','activity-delay')[0];
  expect(Number(attr(bars[0],'height'))).toBeCloseTo(12.6);expect(Number(attr(bars[1],'y'))).toBe(baselineSecondY);expect(Number(attr(delay,'y'))+Number(attr(delay,'height'))).toBeLessThanOrEqual(Number(attr(bars[1],'y')));
 });
 it('escala aumenta texto da barra dentro do limite de altura configurado',()=>{
  const plan=fixture();plan.document.meta.layout={...DIMENSION_PRESETS.padrao};const original=Number(attr(shapes(render(plan),'text','activity-bar-label')[0],'font-size'));
  plan.document.meta.layout.font_scale=1.3;const scaled=Number(attr(shapes(render(plan),'text','activity-bar-label')[0],'font-size'));expect(scaled).toBeGreaterThan(original);expect(scaled).toBeLessThan(11);
 });
 it('larguras do mês e semana mudam o viewBox e escala altera texto real',()=>{
  const plan=fixture();plan.document.meta.legend={hidden:true};plan.document.meta.layout={month_w:24,panel_w:150,font_scale:1.5};let svg=render(plan);expect(svg).toMatch(/viewBox="0 0 438 /);expect(attr(shapes(svg,'text','milestone-label')[0],'font-size')).toBe('18');
  plan.document.meta.axisMode='week';plan.document.meta.layout.week_w=28;svg=render(plan);expect(svg).toMatch(/viewBox="0 0 1606 /);expect(svg).toContain('>W01</text>');plan.document.meta.layout.week_w=38;expect(render(plan)).toMatch(/viewBox="0 0 2126 /);
 });

 it.each([false,true])('guias começam abaixo de toda a faixa de marcos e Today (compacto=%s)',compact=>{
  const svg=render(fixture(),compact),labels=shapes(svg,'text','milestone-label');
  const labelBottom=Math.max(...labels.map(label=>Number(attr(label,'y'))+11));
  const guides=[...shapes(svg,'line','milestone-guide'),...shapes(svg,'line','today-guide'),...shapes(svg,'line','month-body-grid')];
  expect(labels).toHaveLength(3);expect(new Set(labels.map(label=>attr(label,'y'))).size).toBe(3);
  expect(guides.length).toBeGreaterThan(3);expect(guides.every(line=>Number(attr(line,'y1'))>labelBottom)).toBe(true);
  expect(new Set(guides.map(line=>attr(line,'y1'))).size).toBe(1);
  expect(Number(attr(shapes(svg,'line','today-guide')[0],'y1'))).toBeGreaterThan(Number(attr(shapes(svg,'text','today-label')[0],'y')));
 });
 it('caixas azuis representam cada componente, incluindo vazio, com texto branco centralizado',()=>{
  const svg=render(fixture()),boxes=shapes(svg,'rect','component-box');
  expect(boxes).toHaveLength(2);expect(boxes.every(box=>attr(box,'fill')==='#243782')).toBe(true);
  expect(Number(attr(boxes[0],'height'))).toBeGreaterThan(Number(attr(boxes[1],'height')));
  expect(svg).toMatch(/text[^>]*text-anchor="middle"[^>]*fill="#FFFFFF"[^>]*>Novo componente/);
 });
 it('barras têm relevo, brilho e sombra sem mudar status ou datas',()=>{
  const plan=fixture(),before=JSON.stringify(plan),svg=render(plan),bars=shapes(svg,'rect','activity-bar');
  expect(bars).toHaveLength(2);expect(bars.every(bar=>attr(bar,'fill')?.includes('-activity-planned')&&attr(bar,'filter')?.includes('-bar-shadow'))).toBe(true);
  expect(svg).toContain('linearGradient');expect(svg).toContain('feDropShadow');expect(shapes(svg,'path','activity-highlight')).toHaveLength(2);expect(shapes(svg,'polygon','activity-bevel-left')).toHaveLength(2);expect(shapes(svg,'polygon','activity-bevel-right')).toHaveLength(2);const labels=shapes(svg,'text','activity-bar-label');expect(labels.every(label=>attr(label,'fill')==='#28364A'&&attr(label,'text-anchor')==='middle'&&attr(label,'font-weight')==='700')).toBe(true);expect(JSON.stringify(plan)).toBe(before);
 });
 it.each([false,true])('atraso desenha contorno vermelho pontilhado sobre o período sem preenchimento (compacto=%s)',compact=>{
  const plan=fixture();plan.document.activities[0].delays=[{start:'2026-08-01',end:'2026-08-15'}];
  const svg=render(plan,compact),bar=shapes(svg,'rect','activity-bar')[0],delay=shapes(svg,'rect','activity-delay')[0];
  expect(attr(delay,'y')).toBe(attr(bar,'y'));expect(attr(delay,'height')).toBe(attr(bar,'height'));expect(attr(delay,'fill')).toBe('none');expect(attr(delay,'stroke')).toBe('#D83D48');expect(attr(delay,'stroke-dasharray')).toBe('6 4');
 });
 it.each([false,true])('marcador personalizável mostra nome, data e seta acima da atividade sem alterar seu período (compacto=%s)',compact=>{
  const plan=fixture();plan.document.activities[0].markers=[{id:'review',label:'Revisão de engenharia',when:{kind:'absolute',date:'2026-03-30'},color:'#243782'}];
  const before=JSON.stringify(plan),svg=render(plan,compact),bar=shapes(svg,'rect','activity-bar')[0],name=shapes(svg,'text','activity-marker-name')[0],date=shapes(svg,'text','activity-marker-date')[0];
  expect(shapes(svg,'g','activity-marker-group')).toHaveLength(1);expect(svg).toContain('data-marker-id="review"');expect(svg).toContain('>Revisão de engenharia</text>');expect(svg).toContain('>30/Mar/2026</text>');
  expect(Number(attr(name,'y'))).toBeLessThan(Number(attr(date,'y')));expect(Number(attr(date,'y'))).toBeLessThan(Number(attr(bar,'y')));expect(shapes(svg,'path','activity-marker-arrow')).toHaveLength(1);expect(JSON.stringify(plan)).toBe(before);
 });
 it.each([false,true])('marcadores coincidentes recebem níveis próprios e somente datas válidas dentro da janela aparecem (compacto=%s)',compact=>{
  const plan=fixture();const marker=(id:string,date:string)=>({id,label:'Revisão '+id,when:{kind:'absolute' as const,date}});
  plan.document.activities[0].markers=[marker('a','2026-03-30'),marker('b','2026-03-30'),marker('c','2026-09-01'),marker('before','2025-12-31'),marker('after','2027-01-01'),marker('invalid','not-a-date'),{id:'missing',label:'Sem data'}];
  const baseline=render(fixture(),compact),before=JSON.stringify(plan),svg=render(plan,compact),groups=shapes(svg,'g','activity-marker-group'),names=shapes(svg,'text','activity-marker-name');
  expect(groups).toHaveLength(3);for(const id of ['before','after','invalid','missing'])expect(groups.some(group=>attr(group,'data-marker-id')===id)).toBe(false);
  expect(attr(names[0],'y')).not.toBe(attr(names[1],'y'));expect(Number(attr(shapes(svg,'rect','activity-bar')[0],'y'))).toBeGreaterThan(Number(attr(shapes(baseline,'rect','activity-bar')[0],'y')));
  expect(JSON.stringify(plan)).toBe(before);
 });
 it('atrasos incompletos, invertidos e fora da janela não aparecem; períodos válidos são recortados sem modificar datas',()=>{
  const plan=fixture();const baseline=render(plan),baselineBars=shapes(baseline,'rect','activity-bar');plan.document.activities[0].delays=[{start:'2025-12-01',end:'2026-01-10'},{start:'2026-12-20',end:'2027-02-01'},{start:'',end:'2026-06-01'},{start:'2026-09-01',end:'2026-08-01'},{start:'2027-01-01',end:'2027-02-01'}];
  const before=JSON.stringify(plan),svg=render(plan),bars=shapes(svg,'rect','activity-bar'),delays=shapes(svg,'rect','activity-delay'),width=Number(svg.match(/viewBox="0 0 ([\d.]+)/)![1]);
  expect(delays).toHaveLength(2);expect(Number(attr(delays[0],'x'))).toBe(245);expect(delays.every(delay=>Number(attr(delay,'x'))+Number(attr(delay,'width'))<=width)).toBe(true);
  bars.forEach((bar,index)=>{for(const key of ['x','y','width','height'])expect(attr(bar,key)).toBe(attr(baselineBars[index],key));});expect(JSON.stringify(plan)).toBe(before);
 });
 it('linhas ocultas ou fora da janela não aparecem',()=>{
  const plan=fixture();plan.document.events[0].showLine=false;
  plan.document.events.push({id:'outside',label:'Fora da janela',kind:'milestone',when:{kind:'absolute',date:'2027-01-10'}});
  plan.document.meta.showTodayLine=false;
  const svg=render(plan);expect(shapes(svg,'line','milestone-guide')).toHaveLength(2);expect(shapes(svg,'text','milestone-label')).toHaveLength(3);expect(shapes(svg,'line','today-guide')).toHaveLength(0);
  plan.document.meta.showTodayLine=true;plan.document.meta.todayDate='2027-01-10';expect(shapes(render(plan),'line','today-guide')).toHaveLength(0);
 });
 it('marcos coincidentes recebem pistas adicionais sem cortar o desenho',()=>{
  const plan=fixture();plan.document.events=Array.from({length:15},(_,i)=>({id:'m'+i,label:'Marco padronizado '+i,kind:'milestone',when:{kind:'absolute',date:'2026-06-01'}}));
  const svg=render(plan),labels=shapes(svg,'text','milestone-label'),boxes=shapes(svg,'rect','component-box');
  expect(labels).toHaveLength(15);expect(new Set(labels.map(label=>attr(label,'y'))).size).toBe(15);
  expect(Number(attr(boxes[0],'y'))).toBeGreaterThan(Math.max(...labels.map(label=>Number(attr(label,'y'))))+11);
 });
});
