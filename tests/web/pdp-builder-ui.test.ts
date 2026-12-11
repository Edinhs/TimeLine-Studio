import { describe,it,expect } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { demoSeed } from '../fixtures/demo-seed';
import { PdpBuilder,type BuilderSelection } from '../../web/pdp-builder';
import { DurationInfo } from '../../web/duration-info';
import { TimelineSvg } from '../../web/timeline';
import { AnchorInput } from '../../web/anchor-input';
import { LEGEND_STATUSES, MARKER_COLORS, MILESTONE_LINE_COLORS } from '../../shared/presentation';

const fixture=()=>structuredClone(demoSeed().plans[0]);
function render(selection:BuilderSelection,editable=true){return renderToStaticMarkup(createElement(PdpBuilder,{plan:fixture(),selection,editable,onPreview:()=>{},onDone:()=>{},AnchorField:()=>createElement('span',null,'Data')}));}
describe('editores simplificados do PDP',()=>{
 it('inicia todas as seções dos três editores recolhidas',()=>{
  for(const selection of [{kind:'settings'},{kind:'event'},{kind:'activity',value:fixture().document.activities[0]}] as BuilderSelection[]){const html=render(selection),sections=[...html.matchAll(/<details\b[^>]*>/g)];expect(sections.length).toBeGreaterThan(0);expect(sections.every(([tag])=>!tag.includes(' open'))).toBe(true);}
 });
 it('remove Código da edição e oferece todas as cores do milestone',()=>{
  const html=render({kind:'event'});expect(html).not.toContain('>Código</span>');expect(html).toContain('Cor do milestone');for(const {label,value} of MILESTONE_LINE_COLORS){expect(html).toContain(`value="${value}"`);expect(html).toContain(`>${label}</option>`);}
 });
 it('substitui ordem e sublinha por setas com limites acessíveis',()=>{
  const plan=fixture(),html=render({kind:'activity',value:plan.document.activities[0]});expect(html).toContain('Mover componente para cima');expect(html).toContain('Mover atividade para baixo');expect(html).not.toContain('>Ordem</span>');expect(html).not.toContain('>Sub-linha</span>');expect(html).toMatch(/aria-label="Mover componente para cima"[^>]*disabled/);expect(html).toMatch(/aria-label="Mover atividade para baixo"[^>]*disabled/);
  const readonly=render({kind:'activity',value:plan.document.activities[0]},false);for(const direction of ['cima','baixo'])expect(readonly).toMatch(new RegExp(`aria-label="Mover componente para ${direction}"[^>]*disabled`));
 });
 it('Situação mantém nomes em português e identifica nomes personalizados da legenda sem criar novos estados',()=>{
  const plan=fixture(),selection:BuilderSelection={kind:'activity',value:plan.document.activities[0]};
  const renderPlan=()=>renderToStaticMarkup(createElement(PdpBuilder,{plan,selection,editable:true,onPreview:()=>{},onDone:()=>{},AnchorField:()=>createElement('span',null,'Data')}));
  const names=['Planejada','Em andamento','Atrasada','Concluída','Concluída com atraso','Atenção'];let html=renderPlan();for(const name of names)expect(html).toContain(`>${name}</option>`);
  plan.document.meta.legend={hidden:true,statuses:{attention:{label:'Em execução',hidden:true},ontime:{label:'Programado'}}};html=renderPlan();
  expect(html).toContain('>Em execução (Em andamento)</option>');expect(html).toContain('>Em execução (Atenção)</option>');expect(html).toContain('>Programado (Planejada)</option>');
  for(const item of LEGEND_STATUSES)expect(html).toContain(item.stroke);
  expect(html).toContain('value="ongoing"');expect(html).toContain('value="attention"');expect(html).not.toContain('value="Em execução"');
 });
 it('mostra semanas exatas, dias restantes e cálculo sem arredondamento inventado',()=>{
  const html=renderToStaticMarkup(createElement(DurationInfo,{start:'2026-10-13',end:'2027-01-20'}));expect(html).toContain('14 semanas e 1 dia');expect(html).toContain('99 dias corridos');expect(html).toContain('(fim − início) ÷ 7');
  expect(renderToStaticMarkup(createElement(DurationInfo,{start:'',end:'2027-01-20'}))).toContain('Defina início e fim');expect(renderToStaticMarkup(createElement(DurationInfo,{start:'2027-01-21',end:'2027-01-20'}))).toContain('igual ou posterior');
 });
 it('cores escolhidas sincronizam nome, marcador e guia nas prévias completa e compacta',()=>{
  const plan=fixture();plan.document.events.forEach((event,index)=>{event.lineColor=MILESTONE_LINE_COLORS[index%MILESTONE_LINE_COLORS.length].value;});
  for(const compact of [false,true]){const html=renderToStaticMarkup(createElement(TimelineSvg,{plan,compact})),guides=[...html.matchAll(/<line class="milestone-guide"[^>]*>/g)].map(([line])=>line),labels=[...html.matchAll(/<text class="milestone-label"[^>]*>/g)].map(([text])=>text);
   for(const {value} of MILESTONE_LINE_COLORS){expect(guides.some(line=>line.includes(`stroke="${value}"`))).toBe(true);expect(labels.some(text=>text.includes(`fill="${value}"`))).toBe(true);}
   const markers=[...html.matchAll(/<path class="milestone-marker"[^>]*>/g)].map(([marker])=>marker);for(const {value} of MILESTONE_LINE_COLORS)expect(markers.some(marker=>marker.includes(`fill="${value}"`))).toBe(true);expect(html).toMatch(/-activity-(planned|ongoing|delayed|concluded|concluded_delay|attention)/);
  }
 });
 it('mantém texto anterior quando não existe escolha explícita de cor',()=>{
  const html=renderToStaticMarkup(createElement(TimelineSvg,{plan:fixture()}));expect([...html.matchAll(/<text class="milestone-label"[^>]*>/g)].every(([label])=>label.includes('fill="#243782"'))).toBe(true);
 });
 it('oferece Verde, Azul e Vermelho para marcadores e preserva cores personalizadas existentes',()=>{
  const plan=fixture(),activity=plan.document.activities[0];activity.markers=[{id:'marker-palette',label:'Entrega',when:{kind:'absolute',date:'2026-10-15'},color:'#243782'}];
  const renderMarker=()=>renderToStaticMarkup(createElement(PdpBuilder,{plan,selection:{kind:'activity',value:activity},editable:true,onPreview:()=>{},onDone:()=>{},AnchorField:({dateAction}:{dateAction?:ReactNode})=>createElement('span',null,'Data',dateAction)}));
  const colors=(html:string)=>html.match(/Cor do marcador<\/span><select[^>]*>([\s\S]*?)<\/select>/)?.[1]||'';
  let options=colors(renderMarker());expect(options).not.toBe('');expect(MARKER_COLORS.map(item=>item.label)).toEqual(['Verde','Azul','Vermelho']);
  for(const {label,value} of MARKER_COLORS){expect(options).toContain(`value="${value}"`);expect(options).toContain(`>${label}</option>`);}
  expect(options.match(/<option /g)).toHaveLength(3);expect(options).not.toContain('Cinza');expect(options).not.toContain('Dourado');
  for(const color of ['#6C80AA','#C79B17','#abc123']){activity.markers[0].color=color;options=colors(renderMarker());expect(options).toContain(`value="${color}"`);expect(options).toContain('Cor personalizada existente');expect(options.match(/<option /g)).toHaveLength(4);expect(activity.markers[0].color).toBe(color);}
 });
 it('exibe centralização ao lado da data e permite ação apenas com edição e intervalo resolvido',()=>{
  const plan=fixture(),activity=plan.document.activities[0];activity.start={kind:'absolute',date:'2026-10-10'};activity.end={kind:'absolute',date:'2026-10-20'};activity.markers=[{id:'marker-center',label:'Entrega',when:{kind:'absolute',date:'2026-10-11'},color:'#4E985B'}];
  const renderMarker=(editable:boolean)=>renderToStaticMarkup(createElement(PdpBuilder,{plan,selection:{kind:'activity',value:activity},editable,onPreview:()=>{},onDone:()=>{},AnchorField:({dateAction}:{dateAction?:ReactNode})=>createElement('span',null,'Data',dateAction)}));
  const button=(html:string)=>html.match(/<button[^>]*aria-label="Centralizar marcador na atividade"[^>]*>/)?.[0]||'';
  const before=structuredClone(plan),html=renderMarker(true);expect(html).toContain('class="builder-marker-date"');expect(button(html)).not.toBe('');expect(button(html)).not.toContain('disabled');expect(button(renderMarker(false))).toContain('disabled');expect(plan).toEqual(before);
  activity.end={kind:'absolute',date:''};expect(button(renderMarker(true))).toContain('disabled');
  activity.end={kind:'absolute',date:'2026-10-09'};expect(button(renderMarker(true))).toContain('disabled');
  activity.start={kind:'event',eventId:'missing',weeks:0};activity.end={kind:'absolute',date:'2026-10-20'};expect(button(renderMarker(true))).toContain('disabled');
 });
 it('coloca a ação de centralizar junto ao valor da data, após o seletor de tipo',()=>{
  const html=renderToStaticMarkup(createElement(AnchorInput,{plan:fixture(),value:{kind:'absolute',date:'2026-10-15'},onChange:()=>{},dateAction:createElement('button',{'aria-label':'Centralizar marcador na atividade'},'Centralizar')}));
  const actionRow=html.slice(html.indexOf('class="anchor-value-with-action"'));
  expect(actionRow).toContain('type="date"');expect(actionRow).toContain('value="2026-10-15"');expect(actionRow).toContain('aria-label="Centralizar marcador na atividade"');expect(actionRow).not.toContain('aria-label="Tipo de data"');
  expect(actionRow.indexOf('type="date"')).toBeLessThan(actionRow.indexOf('aria-label="Centralizar marcador na atividade"'));
 });
});
