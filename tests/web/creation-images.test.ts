import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { NewPlanDialog, NewProgramDialog, ProgramCard } from '../../web/App';
import { AppContext, type AppContextValue } from '../../web/context';
import { CreationCoverPicker, PlanCoverEditor } from '../../web/plan-cover';
import { setLocale } from '../../web/i18n';
import { demoSeed } from '../fixtures/demo-seed';

const seed=demoSeed();
const context={data:{...seed,user:seed.users[0]},refresh:async()=>{},navigate:()=>true,notify:()=>{},createPlan:()=>{},importFile:()=>{},ask:()=>{}} as unknown as AppContextValue;
const renderDialog=(component:typeof NewPlanDialog|typeof NewProgramDialog)=>renderToStaticMarkup(createElement(AppContext.Provider,{value:context},createElement(component,{onClose:()=>{}})));
afterEach(()=>setLocale('pt-BR'));

describe('Escolha de imagem antes de criar',()=>{
  it('PDP oferece escolha opcional no próprio formulário, preservando cronograma e programas',()=>{
    const html=renderDialog(NewPlanDialog);
    expect(html).toContain('Imagem do plano');
    expect(html).toContain('<details class="creation-cover-picker">');
    expect(html).not.toContain('<details class="creation-cover-picker" open');
    expect(html).toContain('Enviar imagem do plano');
    expect(html).toContain('Janela do cronograma');
    expect(html).toContain('Criar um novo programa');
    expect(html).not.toContain('Catálogo 2027');
    expect(html).toContain('Ilustrações');
    expect(html).toContain('Será registrada ao confirmar a criação.');
    expect(html).not.toContain('Salve as alterações do plano para registrar.');
  });
  it('programa oferece prévia, seleção e upload com identificação própria',()=>{
    const html=renderDialog(NewProgramDialog);
    expect(html).toContain('Imagem do programa');
    expect(html).toContain('Prévia da imagem do programa');
    expect(html).toContain('Enviar imagem do programa');
    expect(html).not.toContain('Enviar imagem do plano');
    expect(html).toContain('Criar programa');
  });
  it('imagem escolhida continua visível no sumário recolhido; planos e programas têm valores próprios',()=>{
    const plan=renderToStaticMarkup(createElement(CreationCoverPicker,{context:'plan',value:{kind:'preset',presetId:'fiat-toro'},disabled:false,onChange:()=>{},onBusyChange:()=>{}}));
    const program=renderToStaticMarkup(createElement(CreationCoverPicker,{context:'program',value:{kind:'preset',presetId:'jeep-compass'},disabled:false,onChange:()=>{},onBusyChange:()=>{}}));
    expect(plan).toMatch(/<summary[^>]*><img[^>]*fiat-toro\.png/);
    expect(program).toMatch(/<summary[^>]*><img[^>]*jeep-compass\.png/);
    expect(plan).toContain('Imagem selecionada');
    expect(program).toContain('Restaurar imagem padrão');
  });
  it('card de programa exibe escolha persistida e mantém imagem padrão para legado',()=>{
    const render=(coverImage?:{kind:'preset';presetId:'fiat-toro'})=>renderToStaticMarkup(createElement(AppContext.Provider,{value:context},createElement(ProgramCard,{program:{...seed.programs[0],coverImage},index:0})));
    expect(render({kind:'preset',presetId:'fiat-toro'})).toContain('/assets/vehicles/fiat-toro.png');
    expect(render()).toContain('/assets/hero.png');
  });
  it.each(['en','it'] as const)('criação de programa usa instruções e controles localizados em %s',locale=>{
    setLocale(locale);
    const html=renderToStaticMarkup(createElement(PlanCoverEditor,{context:'program',mode:'creation',editable:true,onChange:()=>{}}));
    expect(html).not.toContain('Prévia da imagem');
    expect(html).not.toContain('Enviar imagem');
    expect(html).not.toContain('confirmar a criação');
    expect(html).toContain(locale==='en'?'Program image preview':'Anteprima dell’immagine del programma');
    expect(html).toContain(locale==='en'?'Upload program image':'Carica immagine del programma');
  });
});
