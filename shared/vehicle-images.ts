import { vehicleCatalogImage } from './vehicle-catalog';
export const VEHICLE_PRESET_IDS = [
  'fiat-argo', 'fiat-argo-x', 'fiat-cronos', 'fiat-toro', 'fiat-mobi', 'fiat-fiorino', 'fiat-strada',
  'jeep-compass', 'jeep-renegade', 'jeep-avenger', 'jeep-commander',
] as const;
export type VehiclePresetId = typeof VEHICLE_PRESET_IDS[number];
export type PlanCoverImage = { kind: 'preset'; presetId: VehiclePresetId } | { kind: 'catalog'; imageId: string } | { kind: 'upload'; data: string; name: string };
export const PLAN_IMAGE_MAX_BYTES = 450_000;
export const VEHICLE_PRESETS: { id: VehiclePresetId; label: string; src: string }[] = [
  { id: 'fiat-argo', label: 'FIAT Argo', src: '/assets/vehicles/fiat-argo.png' },
  { id: 'fiat-argo-x', label: 'FIAT Novo Argo X — conceito', src: '/assets/vehicles/fiat-argo-x.png' },
  { id: 'fiat-cronos', label: 'FIAT Cronos', src: '/assets/vehicles/fiat-cronos.png' },
  { id: 'fiat-toro', label: 'FIAT Toro', src: '/assets/vehicles/fiat-toro.png' },
  { id: 'fiat-mobi', label: 'FIAT Mobi', src: '/assets/vehicles/fiat-mobi.png' },
  { id: 'fiat-fiorino', label: 'FIAT Fiorino', src: '/assets/vehicles/fiat-fiorino.png' },
  { id: 'fiat-strada', label: 'FIAT Strada', src: '/assets/vehicles/fiat-strada.png' },
  { id: 'jeep-compass', label: 'Jeep Compass', src: '/assets/vehicles/jeep-compass.png' },
  { id: 'jeep-renegade', label: 'Jeep Renegade', src: '/assets/vehicles/jeep-renegade.png' },
  { id: 'jeep-avenger', label: 'Jeep Avenger', src: '/assets/vehicles/jeep-avenger.png' },
  { id: 'jeep-commander', label: 'Jeep Commander', src: '/assets/vehicles/jeep-commander.png' },
];
/** Only known assets or validated local raster data are used; no remote URL fetching. */
export function planCoverSource(image?: PlanCoverImage): string | undefined {
  if (image?.kind === 'preset') return VEHICLE_PRESETS.find(row => row.id === image.presetId)?.src;
  if (image?.kind === 'catalog') return vehicleCatalogImage(image.imageId)?.src;
  if (image?.kind === 'upload' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.data)) return image.data;
  return undefined;
}
