import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {demoSeed} from '../fixtures/demo-seed';
import {PdpBuilder} from '../../web/pdp-builder';
import {builderError,eventDependents} from '../../web/pdp-builder-state';
import {ICON_OPTIONS} from '../../shared/activity-icons';

describe('ícones no construtor do PDP',()=>{
 it('oferece os seis símbolos, data, cor e informação sem expandir seções',()=>{
  const plan=demoSeed().plans[0],activity=plan.document.activities[0];
  activity.icons=ICON_OPTIONS.map(option=>({id:option.kind,kind:option.kind,when:{kind:'absolute',date:'2027-01-01'},color:option.color}));
  const html=renderToStaticMarkup(createElement(PdpBuilder,{plan,selection:{kind:'activity',value:activity},editable:true,onPreview:()=>{},onDone:()=>{},AnchorField:()=>createElement('span',null,'Data')}));
  for(const option of ICON_OPTIONS){expect(html).toContain(option.label);expect(html).toContain(`value="${option.kind}"`);expect(html).toContain(`value="${option.color}"`);}
  expect(html).toContain('Data do ícone');expect(html).toContain('Informação opcional');expect(html).toContain('dia após o fim');expect(html).not.toMatch(/<details[^>]* open/);
 });
 it('protege marcos referenciados apenas por ícone e nota inválida antes da gravação',()=>{
  const plan=demoSeed().plans[0],activity=plan.document.activities[0],event=plan.document.events[0];
  plan.document.events.forEach(e=>e.when={kind:'absolute',date:'2027-01-01'});
  plan.document.activities.forEach(a=>{a.start={kind:'absolute',date:'2026-12-01'};a.end={kind:'absolute',date:'2027-02-01'};a.markers=[];});
  activity.icons=[{id:'icon',kind:'plane',when:{kind:'event',eventId:event.id,weeks:0}}];
  expect(eventDependents(plan,event.id)).toEqual([activity.name]);expect(builderError(plan)).toBe('');
  activity.icons[0].when={kind:'absolute',date:''};expect(builderError(plan)).not.toBe('');
  activity.icons=[];plan.document.annotations=[{id:'note',text:' ',date:'2027-01-01',y:.2}];expect(builderError(plan)).toContain('anotação');
 });
});
