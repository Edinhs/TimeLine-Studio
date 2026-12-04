import { describe,it,expect } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { validateDocument } from '../../server/domain';
import { defaultSlideScene, resolveSlideScene, saveSlideScene } from '../../shared/slide-scene';
import { slideEditsError, slideEditsSchema, validSlideImage } from '../../shared/slide-validation';
import { removeBuilderComponent } from '../../web/pdp-builder-state';
import { createExportBytes } from '../../lib/export';
const fixture=()=>structuredClone(demoSeed().plans.find(p=>p.document.components.length>1)!);

describe('cenas editáveis e personalização esparsa',()=>{
  it('gera os três tipos sem alterar os dados e isola o cronograma do componente',()=>{
    const p=fixture(),before=structuredClone(p),id=p.document.components[0].id;
    expect(defaultSlideScene(p,'cover').elements.some(e=>e.asset==='wordmark')).toBe(true);
    expect(defaultSlideScene(p,'overview').elements.find(e=>e.type==='table')?.rows?.[0][0]).toBe('Next Steps');
    const scene=defaultSlideScene(p,`component:${id}`);
    expect(scene.elements.filter(e=>e.type==='status')).toHaveLength(7);
    expect(scene.elements.find(e=>e.type==='timeline')?.componentId).toBe(id);
    expect(p).toEqual(before);
  });
  it('somente texto modificado fica fixo enquanto objetos intactos atualizam',()=>{
    const p=fixture(),base=defaultSlideScene(p,'cover'),next=structuredClone(base);
    next.elements.find(e=>e.id==='cover-title')!.text='Título editorial';
    p.document.presentation=saveSlideScene({reports:[]},base,next);
    expect(p.document.presentation.slideEdits![0].elements.map(e=>e.id)).toEqual(['cover-title']);
    p.document.components.push({id:'new',name:'Novo componente',order:50});
    const scene=resolveSlideScene(defaultSlideScene(p,'cover'),p.document.presentation);
    expect(scene.elements.find(e=>e.id==='cover-title')?.text).toBe('Título editorial');
    expect(scene.elements.find(e=>e.id==='cover-subtitle')?.text).toContain(`${p.document.components.length} componente(s)`);
  });
  it('persiste posição/cor/camadas/remoção sem alterar componentes vizinhos e roundtrip JSON',()=>{
    const p=fixture(),id=p.document.components[0].id,other=p.document.components[1].id;
    const base=defaultSlideScene(p,`component:${id}`),next=structuredClone(base);
    next.elements=next.elements.filter(e=>e.id!=='brand');
    next.elements.find(e=>e.id==='title')!.x=80;
    next.elements.push({id:'new-text',type:'text',x:200,y:450,w:200,h:40,text:'Nota livre',size:20,color:'#FF0000',rotation:15});
    next.background='#EEF1FA';
    p.document.presentation=saveSlideScene({reports:[]},base,next);
    const saved=validateDocument(p.document,p.sopDate);
    expect(saved.presentation).toEqual(p.document.presentation);
    expect(resolveSlideScene(base,saved.presentation)).toMatchObject({background:'#EEF1FA'});
    expect(resolveSlideScene(base,saved.presentation).elements.some(e=>e.id==='brand')).toBe(false);
    expect(resolveSlideScene(defaultSlideScene(p,`component:${other}`),saved.presentation).elements.some(e=>e.text==='Nota livre')).toBe(false);
    expect(JSON.parse(new TextDecoder().decode(createExportBytes(p,'json'))).argus.document.presentation).toEqual(saved.presentation);
  });
  it('não aceita substituir/apagar metadados protegidos e deixa classificação no topo',()=>{
    const p=fixture(),base=defaultSlideScene(p,'cover');
    const scene=resolveSlideScene(base,{reports:[],slideEdits:[{slideId:'cover',removedIds:['cover-footer'],order:[],elements:[{...base.elements.find(e=>e.id==='cover-footer')!,text:'Falso'}]}]});
    expect(scene.elements.at(-1)?.text).not.toBe('Falso');
    expect(scene.elements.at(-1)?.id).toBe('cover-footer');
  });
  it('remover componente limpa somente sua edição de slide',()=>{
    const p=fixture(),id=p.document.components[0].id;
    p.document.presentation={reports:[],slideEdits:[{slideId:`component:${id}`,elements:[],removedIds:[],order:[]},{slideId:'cover',elements:[],removedIds:[],order:[]}]};
    const result=removeBuilderComponent(p,id);
    expect(result.document.presentation?.slideEdits?.map(e=>e.slideId)).toEqual(['cover']);
    expect(p.document.components.some(c=>c.id===id)).toBe(true);
  });
});

describe('validação compartilhada de slides',()=>{
  const edit=(patch:object={})=>[{slideId:'cover',removedIds:[],order:[],elements:[{id:'text',type:'text',x:10,y:10,w:100,h:50,text:'Texto',...patch}]}];
  it.each([{x:Infinity},{y:-1},{w:0},{x:950},{rotation:361},{font:'<script>'},{text:'a'.repeat(15001)},{src:'https://example.com/x.png'},{rows:[['a'],['b','c']],type:'table'},{type:'timeline',rotation:20}])('rejeita geometria/conteúdo inválido %j',patch=>{
    expect(slideEditsSchema.safeParse(edit(patch)).success).toBe(false);
  });
  it('rejeita IDs duplicados, cronograma de outro componente e slide inexistente',()=>{
    const p=fixture(),id=p.document.components[0].id,other=p.document.components[1].id;
    const e={slideId:`component:${id}`,removedIds:[],order:[],elements:[{id:'tl',type:'timeline' as const,x:10,y:10,w:100,h:50,componentId:other}]};
    p.document.presentation={reports:[],slideEdits:[e]};
    expect(slideEditsError(p.document)).toContain('próprio slide');
    expect(()=>validateDocument(p.document,p.sopDate)).toThrow();
    expect(slideEditsSchema.safeParse([e,e]).success).toBe(false);
    p.document.presentation.slideEdits=[{...e,slideId:'component:missing',elements:[]}];
    expect(slideEditsError(p.document)).toContain('disponível');
  });
  it('aceita somente imagem raster local com assinatura, base64 canônico e limite',()=>{
    const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1cAAAAASUVORK5CYII=';
    expect(validSlideImage(png)).toBe(true);
    expect(validSlideImage('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(validSlideImage('data:image/png;base64,aGVsbG8=')).toBe(false);
    expect(validSlideImage(png+'AAAA')).toBe(false);
    expect(slideEditsSchema.safeParse(edit({type:'image',src:png,text:undefined})).success).toBe(true);
  });
});
