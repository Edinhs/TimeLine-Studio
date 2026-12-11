import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  Folder,
  Palette,
  Pencil,
  Plus,
  Settings,
  Tag,
  Trash2,
  Type,
} from 'lucide-react';

export const COMPONENT_TOOLS = {
  edit: { Icon: Pencil, label: 'Abrir edição detalhada' },
  addActivity: { Icon: Plus, label: 'Nova atividade' },
  name: { Icon: Type, label: 'Nome do componente' },
  color: { Icon: Palette, label: 'Cor do componente' },
  icon: { Icon: Settings, label: 'Ícone do componente' },
  supplier: { Icon: Tag, label: 'Fornecedor' },
  group: { Icon: Folder, label: 'Grupo' },
  up: { Icon: ArrowUp, label: 'Mover para cima' },
  down: { Icon: ArrowDown, label: 'Mover para baixo' },
  hide: { Icon: EyeOff, label: 'Ocultar grupo no plano' },
  delete: { Icon: Trash2, label: 'Excluir componente' },
} as const;

export type ComponentTool = keyof typeof COMPONENT_TOOLS;
export type ComponentQuickEdit = 'name' | 'color' | 'icon' | 'supplier' | 'group';

const COMPONENT_QUICK_EDIT_SET = new Set<ComponentTool>(['name', 'color', 'icon', 'supplier', 'group']);

export const COMPONENT_TOOL_IDS = Object.keys(COMPONENT_TOOLS) as ComponentTool[];
export const DEFAULT_COMPONENT_TOOLS: readonly ComponentTool[] = [
  'edit',
  'addActivity',
  'name',
  'color',
  'icon',
  'up',
  'down',
  'delete',
];

export const isComponentTool = (value: unknown): value is ComponentTool =>
  typeof value === 'string' && Object.hasOwn(COMPONENT_TOOLS, value);

export const isComponentQuickEdit = (value: ComponentTool): value is ComponentQuickEdit =>
  COMPONENT_QUICK_EDIT_SET.has(value);
