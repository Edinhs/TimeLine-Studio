import { describe, expect, it, vi } from 'vitest';
import { VEHICLE_CATALOG_IMAGES } from '../../shared/vehicle-catalog';
import { blankDocument, validateDocument } from '../../server/domain';
import { demoSeed } from '../fixtures/demo-seed';
import { toLegacyPlan } from '../../lib/export';

vi.mock('../../shared/vehicle-catalog', () => import('../fixtures/vehicle-catalog'));

it('distribui o código com catálogo vazio', async () => {
  const actual = await vi.importActual<typeof import('../../shared/vehicle-catalog')>('../../shared/vehicle-catalog');
  expect(actual.VEHICLE_CATALOG).toEqual([]);
  expect(actual.VEHICLE_CATALOG_IMAGES).toEqual([]);
});

describe('Imagem de catálogo valida e conserva identidade sem URL arbitrária',()=>{
  it.each(VEHICLE_CATALOG_IMAGES)('conserva $id no documento e JSON legado',image=>{
    const doc=blankDocument();doc.meta.coverImage={kind:'catalog',imageId:image.id};
    expect(validateDocument(doc,'').meta.coverImage).toEqual(doc.meta.coverImage);
    const plan=structuredClone(demoSeed().plans[0]);plan.document=doc;
    expect(toLegacyPlan(plan).argus.document.meta.coverImage).toEqual(doc.meta.coverImage);
  });
  it.each([
    {kind:'catalog',imageId:'nao-publicado'},
    {kind:'catalog',imageId:'https://www.fiat.com.br/car.webp'},
    {kind:'catalog',imageId:'../../assets/image.png'},
    {kind:'catalog',imageId:''},
    {kind:'catalog',imageId:VEHICLE_CATALOG_IMAGES[0]?.id,url:'https://www.fiat.com.br/car.webp'},
  ])('rejeita referência não curada %#',coverImage=>{
    const doc=blankDocument() as any;doc.meta.coverImage=coverImage;
    expect(()=>validateDocument(doc,'')).toThrow();
  });
});
