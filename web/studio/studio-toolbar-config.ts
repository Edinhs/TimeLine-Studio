import {
  Baseline, CalendarDays, Circle, Copy, Diamond, Grid3x3, Hand, Image, Link2, PaintBucket,
  MousePointer2, Redo2, Scan, Search, Slash, SlidersHorizontal, Square,
  SquareDashed, Table, Tag, Trash2, Type, Undo2, ZoomIn, ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import type { StudioTool } from './studio-types';

type ToolDefinition = {
  label: string;
  Icon: LucideIcon;
  mode?: StudioTool;
  shortcut?: string;
  requiresEdit?: boolean;
};

export const TOOLBAR_TOOLS = {
  undo: { label: 'Desfazer', Icon: Undo2, shortcut: 'Ctrl+Z', requiresEdit: true },
  redo: { label: 'Refazer', Icon: Redo2, shortcut: 'Ctrl+Y', requiresEdit: true },
  zoomOut: { label: 'Diminuir zoom', Icon: ZoomOut },
  zoom: { label: 'Nível de zoom', Icon: Search },
  zoomIn: { label: 'Aumentar zoom', Icon: ZoomIn },
  fit: { label: 'Ajustar à tela', Icon: Scan },
  select: { label: 'Ferramenta de seleção', Icon: MousePointer2, mode: 'select', shortcut: 'V' },
  marquee: { label: 'Seleção por área', Icon: SquareDashed, mode: 'marquee', shortcut: 'M' },
  text: { label: 'Inserir texto', Icon: Type, mode: 'text', shortcut: 'T', requiresEdit: true },
  rect: { label: 'Inserir retângulo', Icon: Square, mode: 'rect', shortcut: 'R', requiresEdit: true },
  ellipse: { label: 'Inserir elipse', Icon: Circle, mode: 'ellipse', shortcut: 'O', requiresEdit: true },
  line: { label: 'Inserir linha', Icon: Slash, requiresEdit: true },
  image: { label: 'Inserir imagem', Icon: Image, requiresEdit: true },
  connect: { label: 'Conectar dependências', Icon: Link2, mode: 'connect', shortcut: 'C', requiresEdit: true },
  table: { label: 'Inserir tabela', Icon: Table, mode: 'table', requiresEdit: true },
  fontColor: { label: 'Cor da fonte', Icon: Baseline, requiresEdit: true },
  activityColor: { label: 'Cor da caixa de atividade', Icon: PaintBucket, requiresEdit: true },
  legend: { label: 'Legenda', Icon: Tag },
  dimensions: { label: 'Dimensões do gráfico', Icon: SlidersHorizontal },
  pan: { label: 'Ferramenta Mão (Pan)', Icon: Hand, mode: 'pan', shortcut: 'H' },
  diamond: { label: 'Inserir losango', Icon: Diamond, mode: 'diamond', requiresEdit: true },
  grid: { label: 'Alternar grade', Icon: Grid3x3, requiresEdit: true },
  today: { label: 'Alternar linha Hoje', Icon: CalendarDays, requiresEdit: true },
  duplicate: { label: 'Duplicar seleção', Icon: Copy, requiresEdit: true },
  delete: { label: 'Excluir seleção', Icon: Trash2, requiresEdit: true },
} satisfies Record<string, ToolDefinition>;

export type ToolbarToolId = keyof typeof TOOLBAR_TOOLS;
export const TOOLBAR_TOOL_IDS = Object.keys(TOOLBAR_TOOLS) as ToolbarToolId[];
export const DEFAULT_TOOLBAR_ITEMS: ToolbarToolId[] = [
  'undo', 'redo', 'zoomOut', 'zoom', 'zoomIn', 'fit', 'select', 'marquee', 'text',
  'rect', 'ellipse', 'line', 'image', 'connect', 'table', 'fontColor', 'activityColor', 'legend', 'dimensions',
];

export function toolbarDefinition(id: ToolbarToolId): ToolDefinition {
  return TOOLBAR_TOOLS[id];
}

export function isToolbarTool(value: unknown): value is ToolbarToolId {
  return typeof value === 'string' && Object.hasOwn(TOOLBAR_TOOLS, value);
}
