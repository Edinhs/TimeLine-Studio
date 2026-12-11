import { DEFAULT_TOOLBAR_ITEMS, isToolbarTool, type ToolbarToolId } from './studio-toolbar-config';
import { DEFAULT_ACTIVITY_TOOLS, isActivityTool, type ActivityTool } from './studio-activity-tools';
import { DEFAULT_COMPONENT_TOOLS, isComponentTool, type ComponentTool } from './studio-component-tools';
import { DEFAULT_MILESTONE_TOOLS, isMilestoneTool, type MilestoneTool } from './studio-milestone-tools';

export type StudioTheme = 'corporate' | 'dark' | 'contrast';
export type StudioDensity = 'compact' | 'comfortable' | 'spacious';

export interface StudioPreferences {
  theme: StudioTheme;
  density: StudioDensity;
  showToolbar: boolean;
  showRightPanel: boolean;
  rightPanelSide: 'right' | 'left';
  rightPanelWidth: number;
  rightPanelSplit: number;
  showBottomDock: boolean;
  dockHeight: number;
  showStatusBar: boolean;
  dockPanels: {
    minimap: boolean;
    layers: boolean;
    history: boolean;
  };
  toolbarItems: ToolbarToolId[];
  activityToolbarItems: ActivityTool[];
  componentToolbarItems: ComponentTool[];
  milestoneToolbarItems: MilestoneTool[];
}

export const STUDIO_PREFS_STORAGE_KEY = 'timeline-studio-editor-prefs-v1';

export const DEFAULT_STUDIO_PREFS: StudioPreferences = {
  theme: 'corporate',
  density: 'comfortable',
  showToolbar: true,
  showRightPanel: true,
  rightPanelSide: 'right',
  rightPanelWidth: 340,
  rightPanelSplit: 40,
  showBottomDock: true,
  dockHeight: 146,
  showStatusBar: true,
  dockPanels: {
    minimap: true,
    layers: true,
    history: true,
  },
  toolbarItems: DEFAULT_TOOLBAR_ITEMS,
  activityToolbarItems: [...DEFAULT_ACTIVITY_TOOLS],
  componentToolbarItems: [...DEFAULT_COMPONENT_TOOLS],
  milestoneToolbarItems: [...DEFAULT_MILESTONE_TOOLS],
};

const OLD_TOOLBAR_GROUPS: Record<string, ToolbarToolId[]> = {
  history: ['undo', 'redo'],
  zoom: ['zoomOut', 'zoom', 'zoomIn', 'fit'],
  selection: ['select', 'marquee'],
  text: ['text'],
  shapes: ['rect', 'ellipse', 'line'],
  image: ['image'],
  connect: ['connect'],
  table: ['table'],
};

export interface StudioWorkspacePreset {
  id: 'full' | 'focus' | 'presentation';
  label: string;
  description: string;
  patch: Partial<StudioPreferences>;
}

export const STUDIO_WORKSPACE_PRESETS: readonly StudioWorkspacePreset[] = [
  {
    id: 'full',
    label: 'Estúdio Completo',
    description: 'Todas as ferramentas, painel direito, mini mapa, camadas e histórico.',
    patch: DEFAULT_STUDIO_PREFS,
  },
  {
    id: 'focus',
    label: 'Foco no Cronograma',
    description: 'Maximiza a área central ocultando o dock inferior e mantendo edição direta.',
    patch: {
      showToolbar: true,
      showRightPanel: true,
      showBottomDock: false,
      showStatusBar: true,
      rightPanelWidth: 300,
    },
  },
  {
    id: 'presentation',
    label: 'Apresentação Limpa',
    description: 'Visualização limpa para revisão executiva sem painéis laterais.',
    patch: {
      showToolbar: false,
      showRightPanel: false,
      showBottomDock: false,
      showStatusBar: true,
    },
  },
] as const;

const LEGACY_ACTIVITY_TOOL_MAP: Record<string, ActivityTool> = {
  start: 'dates',
  end: 'dates',
  delayDate: 'dates',
};

export function clampStudioPrefs(prefs: StudioPreferences): StudioPreferences {
  return {
    ...DEFAULT_STUDIO_PREFS,
    ...prefs,
    rightPanelWidth: Math.max(240, Math.min(560, Math.round(prefs.rightPanelWidth || 340))),
    rightPanelSplit: Math.max(22, Math.min(76, Math.round(prefs.rightPanelSplit || 40))),
    dockHeight: Math.max(116, Math.min(280, Math.round(prefs.dockHeight || 146))),
    dockPanels: { ...DEFAULT_STUDIO_PREFS.dockPanels, ...(prefs.dockPanels || {}) },
    toolbarItems: Array.isArray(prefs.toolbarItems)
      ? [...new Set(prefs.toolbarItems.filter(isToolbarTool))]
      : [...DEFAULT_TOOLBAR_ITEMS],
    activityToolbarItems: Array.isArray(prefs.activityToolbarItems)
      ? [...new Set(prefs.activityToolbarItems
          .map(item => (typeof item === 'string' && Object.hasOwn(LEGACY_ACTIVITY_TOOL_MAP, item) ? LEGACY_ACTIVITY_TOOL_MAP[item] : item))
          .filter(isActivityTool))]
      : [...DEFAULT_ACTIVITY_TOOLS],
    componentToolbarItems: Array.isArray(prefs.componentToolbarItems)
      ? [...new Set(prefs.componentToolbarItems.filter(isComponentTool))]
      : [...DEFAULT_COMPONENT_TOOLS],
    milestoneToolbarItems: Array.isArray(prefs.milestoneToolbarItems)
      ? [...new Set(prefs.milestoneToolbarItems.filter(isMilestoneTool))]
      : [...DEFAULT_MILESTONE_TOOLS],
  };
}

export function loadStudioPrefs(): StudioPreferences {
  try {
    const raw = globalThis.localStorage?.getItem(STUDIO_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_STUDIO_PREFS;
    const { toolbarGroups, ...parsed } = JSON.parse(raw) as Partial<StudioPreferences> & {
      toolbarGroups?: Record<string, boolean>;
    };
    const hidden = new Set(Object.entries(OLD_TOOLBAR_GROUPS)
      .flatMap(([group, tools]) => toolbarGroups?.[group] === false ? tools : []));
    const toolbarItems = parsed.toolbarItems ?? DEFAULT_TOOLBAR_ITEMS.filter(id => !hidden.has(id));
    return clampStudioPrefs({ ...DEFAULT_STUDIO_PREFS, ...parsed, toolbarItems });
  } catch {
    return DEFAULT_STUDIO_PREFS;
  }
}

export function saveStudioPrefs(prefs: StudioPreferences): void {
  try {
    globalThis.localStorage?.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(clampStudioPrefs(prefs)));
  } catch {
    /* Storage may be unavailable in SSR or restricted browsing contexts. */
  }
}

export function contrastTextColor(hex?: string): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return '#0F172A';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.56 ? '#FFFFFF' : '#0F172A';
}
