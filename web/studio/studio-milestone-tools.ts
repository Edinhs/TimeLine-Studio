import {
  AlignLeft,
  CalendarDays,
  CaseSensitive,
  Copy,
  Diamond,
  Link2,
  Maximize2,
  Minus,
  MoveVertical,
  Palette,
  SeparatorVertical,
  SlidersHorizontal,
  SquareDashed,
  Tag,
  Trash2,
  Type,
} from 'lucide-react';

export const MILESTONE_TOOLS = {
  name: { Icon: Type, label: 'Nome do milestone' },
  date: { Icon: CalendarDays, label: 'Data do marco' },
  shape: { Icon: Diamond, label: 'Formato' },
  color: { Icon: Palette, label: 'Cor do milestone' },
  labelPosition: { Icon: MoveVertical, label: 'Posição do texto' },
  size: { Icon: Maximize2, label: 'Tamanho' },
  line: { Icon: SeparatorVertical, label: 'Mostrar linha do milestone' },
  lineStyle: { Icon: Minus, label: 'Estilo da linha' },
  kind: { Icon: Tag, label: 'Tipo do evento' },
  typography: { Icon: CaseSensitive, label: 'Tipografia' },
  border: { Icon: SquareDashed, label: 'Borda' },
  align: { Icon: AlignLeft, label: 'Alinhamento' },
  opacity: { Icon: SlidersHorizontal, label: 'Opacidade' },
  duplicate: { Icon: Copy, label: 'Duplicar marco' },
  connect: { Icon: Link2, label: 'Conectar' },
  delete: { Icon: Trash2, label: 'Excluir marco' },
} as const;

export type MilestoneTool = keyof typeof MILESTONE_TOOLS;
export type MilestoneQuickEdit =
  | 'name'
  | 'date'
  | 'shape'
  | 'color'
  | 'labelPosition'
  | 'size'
  | 'line'
  | 'lineStyle'
  | 'kind'
  | 'typography'
  | 'border'
  | 'align'
  | 'opacity';

const MILESTONE_QUICK_EDIT_SET = new Set<MilestoneTool>([
  'name',
  'date',
  'shape',
  'color',
  'labelPosition',
  'size',
  'line',
  'lineStyle',
  'kind',
  'typography',
  'border',
  'align',
  'opacity',
]);

export const MILESTONE_TOOL_IDS = Object.keys(MILESTONE_TOOLS) as MilestoneTool[];
export const DEFAULT_MILESTONE_TOOLS: readonly MilestoneTool[] = [
  'name',
  'date',
  'shape',
  'color',
  'labelPosition',
  'size',
  'line',
  'lineStyle',
  'duplicate',
  'connect',
  'delete',
];

export const isMilestoneTool = (value: unknown): value is MilestoneTool =>
  typeof value === 'string' && Object.hasOwn(MILESTONE_TOOLS, value);

export const isMilestoneQuickEdit = (value: MilestoneTool): value is MilestoneQuickEdit =>
  MILESTONE_QUICK_EDIT_SET.has(value);
