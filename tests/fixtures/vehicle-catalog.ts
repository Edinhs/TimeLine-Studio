import type { VehicleCatalogImage, VehicleCatalogModel } from '../../shared/vehicle-catalog';

const sourceUrl = 'https://example.invalid/vehicles';
const image: VehicleCatalogImage = {
  id: 'qa-vehicle-image',
  label: 'Imagem sintética de teste',
  src: '/assets/vehicles/fiat-argo.png',
  sourceUrl,
  imageSourceUrl: 'https://example.invalid/vehicles/image.png',
  imageYearConfirmed: true,
};

export const VEHICLE_CATALOG_IMAGES = [image];
export const VEHICLE_CATALOG: VehicleCatalogModel[] = [{
  modelId: 'fiat-argo',
  modelLabel: 'Veículo sintético de teste',
  status: 'confirmed',
  checkedAt: '2026-01-01',
  sourceUrls: [sourceUrl],
  notes: [],
  versions: [{ id: 'qa-version', label: 'Versão de teste', modelYear: 2027, sourceUrl, image }],
}];

export function vehicleCatalogImage(id: string) {
  return VEHICLE_CATALOG_IMAGES.find(item => item.id === id);
}

export function isVehicleCatalogImage(id: string) {
  return !!vehicleCatalogImage(id);
}
