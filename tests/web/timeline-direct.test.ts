import {describe,it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Timeline,TimelineSvg,svgPointer} from '../../web/timeline';
import {blankDocument} from '../../server/domain';
import {ICON_OPTIONS} from '../../shared/activity-icons';
import type {Plan} from '../../shared/types';

function fixture():Plan{
 const document=blankDocument();document.meta={chartStart:'2026-01-01',chartEnd:'2026-12-31',axisMode:'month',showTodayLine:false};document.components=[{id:'component',name:'Componente',order:0}];
 document.activities=[{id:'activity',componentId:'component',name:'Atividade',start:{kind:'absolute',date:'2026-03-01'},end:{kind:'absolute',date:'2026-09-01'},status:'planned',lane:0,markers:[],delays:[],icons:ICON_OPTIONS.map((item,index)=>({id:'icon-'+index,kind:item.kind,when:{kind:'absolute',date:'2026-06-01'},color:item.color}))}];
 document.annotations=[{id:'note',text:'<script>alert("x")</script>',date:'2026-06-15',y:.5,color:'#28364A',fontSize:14}];
 return {id:'direct-test',name:'Plano',type:'module',illustrative:false,region:'SA',ownerId:'tester',classification:'C2',status:'on_track',sopDate:'',version:1,programIds:[],folderIds:[],document,createdAt:'2026-01-01T12:00:00Z',updatedAt:'2026-01-01T12:00:00Z'};
}
describe('personalização direta do cronograma',()=>{
 it('renderiza todos os ícones vetoriais e localização com semana ISO, sem modificar o documento',()=>{
  const plan=fixture(),before=JSON.stringify(plan),html=renderToStaticMarkup(createElement(TimelineSvg,{plan}));
  expect(html.match(/data-icon-id=/g)).toHaveLength(ICON_OPTIONS.length);expect(html).toContain('>Wk 23</text>');expect(html).toContain('fill-rule="evenodd"');expect(JSON.stringify(plan)).toBe(before);
 });
 it('usa a cor configurada da estrela e mantém a data como posição horizontal',()=>{
  const plan=fixture();plan.document.activities[0].icons=[{id:'star',kind:'star',color:'#D83D48',when:{kind:'absolute',date:'2026-05-04'}}];
  const html=renderToStaticMarkup(createElement(TimelineSvg,{plan}));expect(html).toContain('data-icon-id="star"');expect(html).toContain('fill="#D83D48" fill-rule="evenodd"');expect(html).toContain('Estrela · 2026-05-04');
 });
 it('oculta ícones sem data resolvida ou fora da janela sem inventar datas',()=>{
  const plan=fixture();plan.document.activities[0].icons=[{id:'empty',kind:'star',when:{kind:'absolute',date:''}},{id:'outside',kind:'ship',when:{kind:'absolute',date:'2027-05-01'}}];expect(renderToStaticMarkup(createElement(TimelineSvg,{plan}))).not.toContain('data-icon-id=');
 });
 it('mostra ícones antes/depois da atividade, com deslocamento livre e acima das outras barras',()=>{
  const plan=fixture();plan.document.activities[0].icons=[{id:'before',kind:'star',when:{kind:'absolute',date:'2026-02-01'},offsetY:-135},{id:'after',kind:'ship',when:{kind:'absolute',date:'2026-11-01'},offsetY:145}];
  plan.document.activities.push({...plan.document.activities[0],id:'second',lane:1,icons:[]});
  const before=JSON.stringify(plan),html=renderToStaticMarkup(createElement(TimelineSvg,{plan}));
  expect(html).toContain('data-icon-id="before"');expect(html).toContain('data-icon-id="after"');
  expect(html.indexOf('class="activity-icons-layer"')).toBeGreaterThan(html.lastIndexOf('class="activity-bar"'));
  expect(html).toContain('Estrela · 2026-02-01');expect(html).toContain('Navio · 2026-11-01');expect(JSON.stringify(plan)).toBe(before);
 });
 it('texto é escapado e não cria HTML executável',()=>{
  const html=renderToStaticMarkup(createElement(TimelineSvg,{plan:fixture()}));expect(html).toContain('data-annotation-id="note"');expect(html).toContain('&lt;script&gt;');expect(html).not.toContain('<script>');
 });
 it('consulta e prévia compacta não exibem alças de mutação',()=>{
  const plan=fixture();for(const props of [{},{editable:true},{editable:true,onPlanChange:()=>{},compact:true}]){const html=renderToStaticMarkup(createElement(TimelineSvg,{plan,...props}));expect(html).not.toContain('class="timeline-handle');}
  expect(renderToStaticMarkup(createElement(Timeline,{plan}))).not.toContain('Editar com mouse');
 });
 it('modo direto autorizado oferece alças das datas, largura dos componentes e altura das linhas',()=>{
  const html=renderToStaticMarkup(createElement(TimelineSvg,{plan:fixture(),editable:true,onPlanChange:()=>{}}));for(const handle of ['activity-resize-start','activity-resize-end','panel-resize','row-resize'])expect(html).toContain(handle);
  const toolbar=renderToStaticMarkup(createElement(Timeline,{plan:fixture(),editable:true,onPlanChange:()=>{}}));expect(toolbar).toContain('Editar com mouse');expect(toolbar).toContain('aria-pressed="false"');
 });
 it('converte coordenadas pela matriz inversa real para suportar zoom e rolagem',()=>{
  const inverse={a:.5,d:.5,e:-50,f:-100},svg={getScreenCTM:()=>({inverse:()=>inverse}),createSVGPoint:()=>({x:0,y:0,matrixTransform(m:typeof inverse){return {x:this.x*m.a+m.e,y:this.y*m.d+m.f};}})} as unknown as SVGSVGElement;
  expect(svgPointer(svg,300,500)).toEqual({x:100,y:150});
 });
 it('fallback de coordenadas conserva escala e posição do SVG',()=>{
  const svg={getScreenCTM:()=>null,getBoundingClientRect:()=>({left:40,top:100,width:600,height:200}),viewBox:{baseVal:{width:1200,height:400}}} as unknown as SVGSVGElement;expect(svgPointer(svg,340,200)).toEqual({x:600,y:200});
 });
});
