import { ImagePlus, PanelRight, RotateCcw, Scan, Square, SquarePlus } from 'lucide-react';
import { TOOLBAR_TOOLS } from './studio/studio-toolbar-config';

const { undo, redo, zoomOut, zoom, zoomIn, fit, pan, select, marquee, text, rect, ellipse, line, image,
  connect, table, fontColor, activityColor, legend, dimensions, duplicate, delete: remove } = TOOLBAR_TOOLS;

export const SLIDE_TOOLS = {
  undo, redo, zoomOut, zoom, zoomIn, fit, pan, select, marquee, text, rect, ellipse, line, image,
  connect, table, fontColor, activityColor: { ...activityColor, label: 'Cor da caixa' }, legend, dimensions,
  roundedRect: { label: 'Retângulo arredondado', Icon: Square },
  box: { label: 'Adicionar caixa livre', Icon: SquarePlus },
  replaceImage: { label: 'Substituir imagem selecionada', Icon: ImagePlus },
  duplicate, remove,
  fitTimeline: { label: 'Ajustar cronograma', Icon: Scan },
  reset: { label: 'Restaurar slide', Icon: RotateCcw },
  properties: { label: 'Painel lateral', Icon: PanelRight },
};
export type SlideTool = keyof typeof SLIDE_TOOLS;
export const SLIDE_TOOL_IDS = Object.keys(SLIDE_TOOLS) as SlideTool[];
export const DEFAULT_SLIDE_TOOLS: readonly SlideTool[] = [
  'undo', 'redo', 'zoomOut', 'zoom', 'zoomIn', 'fit', 'pan', 'select', 'marquee', 'text',
  'rect', 'ellipse', 'line', 'image', 'connect', 'table', 'fontColor', 'activityColor',
  'legend', 'dimensions', 'properties',
];
const STORAGE_KEY = 'timeline-studio-slide-toolbar';

export function loadSlideToolbar(): SlideTool[] {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(saved)) return [...new Set(saved.filter((id): id is SlideTool =>
      typeof id === 'string' && Object.hasOwn(SLIDE_TOOLS, id)))];
  } catch {
    // Use the default toolbar when storage is unavailable.
  }
  return [...DEFAULT_SLIDE_TOOLS];
}

export function saveSlideToolbar(items: SlideTool[]) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // The toolbar state still applies to the current editor.
  }
}
