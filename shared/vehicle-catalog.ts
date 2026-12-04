import catalogData from './vehicle-catalog-data.json';
import type { VehiclePresetId } from './vehicle-images';

export interface VehicleCatalogImage {
  id: string;
  label: string;
  src: string;
  sourceUrl: string;
  imageSourceUrl: string;
  imageYearConfirmed: boolean;
}
export interface VehicleCatalogVersion {
  id: string;
  label: string;
  modelYear: 2027;
  sourceUrl: string;
  image?: VehicleCatalogImage;
}
export interface VehicleCatalogModel {
  modelId: VehiclePresetId;
  modelLabel: string;
  status: 'confirmed' | 'unconfirmed';
  checkedAt: string;
  sourceUrls: string[];
  notes: string[];
  versions: VehicleCatalogVersion[];
  previewImage?: VehicleCatalogImage;
}
/** Curated snapshot, bundled with the app. The browser does not fetch third-party images. */
export const VEHICLE_CATALOG = catalogData as VehicleCatalogModel[];
export const VEHICLE_CATALOG_IMAGES: VehicleCatalogImage[] = VEHICLE_CATALOG.flatMap(model => [
  ...(model.previewImage ? [model.previewImage] : []),
  ...model.versions.flatMap(version => version.image ? [version.image] : []),
]);
export function vehicleCatalogImage(id: string): VehicleCatalogImage | undefined {
  return VEHICLE_CATALOG_IMAGES.find(image => image.id === id);
}
export function isVehicleCatalogImage(id: string): boolean { return !!vehicleCatalogImage(id); }
