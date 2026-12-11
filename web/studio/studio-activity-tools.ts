import {
  AlignLeft, ArrowDown, ArrowUp, CalendarRange, CircleAlert,
  Copy, EyeOff, Flag, Folder, Gauge, GitBranch, Hourglass, Layers, Link2, ListTree,
  Palette, Pencil, Plus, SlidersHorizontal, Sparkles, Square, SquareDashed, Tag, Trash2, Type, UserRound,
} from 'lucide-react';

const activityFields = {
  name: { Icon: Type, label: 'Nome da atividade' },
  component: { Icon: Folder, label: 'Componente' },
  parent: { Icon: ListTree, label: 'Atividade principal' },
  owner: { Icon: UserRound, label: 'Responsável' },
  category: { Icon: Tag, label: 'Categoria' },
  status: { Icon: CircleAlert, label: 'Situação' },
  dates: { Icon: CalendarRange, label: 'Datas e atraso' },
  duration: { Icon: Hourglass, label: 'Duração (dias)' },
  border: { Icon: SquareDashed, label: 'Espessura da borda' },
  corners: { Icon: Square, label: 'Raio dos cantos' },
  typography: { Icon: Type, label: 'Tipografia' },
  textColor: { Icon: Palette, label: 'Cor da fonte' },
  alignment: { Icon: AlignLeft, label: 'Alinhamento' },
  opacity: { Icon: SlidersHorizontal, label: 'Opacidade' },
  dependencies: { Icon: Link2, label: 'Dependências' },
  markers: { Icon: Flag, label: 'Marcadores' },
  delays: { Icon: Layers, label: 'Atrasos' },
  icons: { Icon: Sparkles, label: 'Ícones da atividade' },
};

export const ACTIVITY_TOOLS = {
  edit: { Icon: Pencil, label: 'Abrir edição detalhada' },
  duplicate: { Icon: Copy, label: 'Duplicar' },
  connect: { Icon: Link2, label: 'Conectar' },
  subordinate: { Icon: GitBranch, label: 'Nova subatividade' },
  progress: { Icon: Gauge, label: 'Ajustar progresso' },
  color: { Icon: Palette, label: 'Cores da legenda' },
  delete: { Icon: Trash2, label: 'Excluir atividade' },
  add: { Icon: Plus, label: 'Nova atividade' },
  hide: { Icon: EyeOff, label: 'Ocultar atividade no plano' },
  up: { Icon: ArrowUp, label: 'Mover para cima' },
  down: { Icon: ArrowDown, label: 'Mover para baixo' },
  ...activityFields,
};

export type ActivityTool = keyof typeof ACTIVITY_TOOLS;
export type ActivityField = keyof typeof activityFields;
export type ActivityQuickEdit = 'progress' | 'color' | ActivityField;
export const ACTIVITY_TOOL_IDS = Object.keys(ACTIVITY_TOOLS) as ActivityTool[];
export const DEFAULT_ACTIVITY_TOOLS: readonly ActivityTool[] = ['edit', 'duplicate', 'connect', 'subordinate', 'progress', 'color', 'delete'];
export const isActivityTool = (value: unknown): value is ActivityTool => typeof value === 'string' && Object.hasOwn(ACTIVITY_TOOLS, value);
export const isActivityField = (value: ActivityTool): value is ActivityField => Object.hasOwn(activityFields, value);
export const isActivityQuickEdit = (value: ActivityTool): value is ActivityQuickEdit =>
  value === 'progress' || value === 'color' || isActivityField(value);
