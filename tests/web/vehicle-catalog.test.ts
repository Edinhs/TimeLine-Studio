import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanCoverEditor, VehicleCatalogGallery } from '../../web/plan-cover';
import { setLocale } from '../../web/i18n';
import type { VehicleCatalogModel } from '../../shared/vehicle-catalog';

vi.mock('../../shared/vehicle-catalog', () => {
  const image = { id:'qa-argo-drive-2027', label:'FIAT Argo Drive 1.0 2027', src:'/assets/vehicles/catalog/qa-argo.jpg', sourceUrl:'https://www.fiat.com.br/argo.html', imageSourceUrl:'https://www.fiat.com.br/qa-argo.jpg', imageYearConfirmed:true };
  const model = { modelId:'fiat-argo', modelLabel:'FIAT Argo', status:'confirmed', checkedAt:'2026-10-06', sourceUrls:[image.sourceUrl], notes:[], versions:[{id:'qa-argo-drive',label:'Drive 1.0',modelYear:2027,sourceUrl:image.sourceUrl,image}] };
  return { VEHICLE_CATALOG:[model], VEHICLE_CATALOG_IMAGES:[image], vehicleCatalogImage:(id:string)=>id===image.id?image:undefined };
});

const sourceUrl = 'https://www.jeep.com.br/avenger.html';
const model: VehicleCatalogModel = { modelId:'jeep-avenger', modelLabel:'Jeep Avenger', status:'confirmed', checkedAt:'2026-10-06', sourceUrls:[sourceUrl], notes:['Nota da fonte consultada.'], versions:[
  { id:'qa-longitude-2027',label:'Longitude',modelYear:2027,sourceUrl,image:{id:'qa-longitude-photo',label:'Jeep Avenger Longitude 2027',src:'/assets/vehicles/catalog/qa-longitude.jpg',sourceUrl,imageSourceUrl:'https://www.jeep.com.br/qa-longitude.jpg',imageYearConfirmed:true} },
  { id:'qa-altitude-2027',label:'Altitude',modelYear:2027,sourceUrl },
] };
const render = (data: VehicleCatalogModel, imageId?: string) => renderToStaticMarkup(createElement(VehicleCatalogGallery,{model:data,value:imageId?{kind:'catalog',imageId}:undefined,onSelect:()=>{throw new Error('somente render');}}));

afterEach(()=>setLocale('pt-BR'));
describe('Catálogo 2027 na imagem do plano',()=>{
  it('separa versões com imagem selecionável de versões com imagem pendente',()=>{
    const html=render(model,'qa-longitude-photo');
    expect(html).toContain('Longitude');expect(html).toContain('Altitude');expect(html).toContain('Ano-modelo 2027');
    expect(html).toContain('src="/assets/vehicles/catalog/qa-longitude.jpg"');expect(html).toContain('aria-pressed="true"');
    expect(html.match(/disabled=""/g)).toHaveLength(1);expect(html).toContain('Imagem pendente');
    expect(html).toContain('loading="lazy"');expect(html).toContain('href="https://www.jeep.com.br/avenger.html"');
    expect(html).not.toContain('src="https:');expect(html).not.toContain('/assets/hero.png');
  });
  it('modelo sem gama confirmada mostra lacuna e mantém anúncio separado do ano 2027',()=>{
    const html=render({...model,status:'unconfirmed',versions:[],previewImage:{id:'qa-preview',label:'Jeep Avenger — anúncio',src:'/assets/vehicles/catalog/qa-avenger-preview.jpg',sourceUrl,imageSourceUrl:'https://www.jeep.com.br/qa-avenger.jpg',imageYearConfirmed:false}});
    expect(html).toContain('Versões 2027 ainda não confirmadas');expect(html).toContain('Consulta em 2026-10-06');
    expect(html).toContain('Nenhuma versão 2027 confirmada');expect(html).toContain('Prévia do modelo anunciado; não confirma uma versão 2027.');
    expect(html).toContain('Imagem com ano não confirmado');expect(html).not.toContain('Ano-modelo 2027');
  });
  it('novo editor inicia no catálogo e conserva envio próprio e filtros independentes',()=>{
    const html=renderToStaticMarkup(createElement(PlanCoverEditor,{editable:true,onChange:()=>{throw new Error('somente render');}}));
    expect(html).toContain('Catálogo 2027');expect(html).toContain('Ilustrações');expect(html).toContain('Modelo do veículo');
    expect(html).toContain('<select');expect(html).toContain('value="fiat-argo"');expect(html).toContain('Drive 1.0');
    expect(html).toContain('type="file"');expect(html).not.toContain('Imagens preestabelecidas');
  });
  it('leitor recebe imagem, versão e fonte sem controles de alteração ou texto de ilustração',()=>{
    const html=renderToStaticMarkup(createElement(PlanCoverEditor,{editable:false,value:{kind:'catalog',imageId:'qa-argo-drive-2027'},onChange:()=>{throw new Error('não alterar');}}));
    expect(html).toContain('/assets/vehicles/catalog/qa-argo.jpg');expect(html).toContain('FIAT Argo Drive 1.0 2027');expect(html).toContain('Fonte oficial');expect(html).toContain('Imagem da linha 2027');
    expect(html).not.toContain('<button');expect(html).not.toContain('<select');expect(html).not.toContain('type="file"');expect(html).not.toContain('Ilustrações geradas');
  });
  it.each([['en','Confirmed 2027 versions','Model year 2027','Image pending','Official source'],['it','Versioni 2027 confermate','Anno modello 2027','Immagine in attesa','Fonte ufficiale']] as const)('localiza status e evidência em %s',(locale,status,year,pending,source)=>{
    setLocale(locale);const html=render(model);expect(html).toContain(status);expect(html).toContain(year);expect(html).toContain(pending);expect(html).toContain(source);
  });
});
