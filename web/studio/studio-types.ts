import type {
  Activity,
  Plan,
  StudioDependency,
  StudioImage,
  StudioLayerKey,
  StudioShape,
  StudioTable,
  TimelineAnnotation,
  TimelineEvent,
} from '../../shared/types';

export type StudioTool =
  | 'select'
  | 'marquee'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'dotted'
  | 'diamond'
  | 'image'
  | 'connect'
  | 'table'
  | 'pan';

export type StudioLineTool = 'line' | 'arrow' | 'dotted';

export const LINE_TOOLS: readonly StudioLineTool[] = ['line', 'arrow', 'dotted'];

export function isLineTool(tool: StudioTool): tool is StudioLineTool {
  return tool === 'line' || tool === 'arrow' || tool === 'dotted';
}

export type StudioRightTab = 'milestones' | 'activities';
export type StudioAutosaveState = 'idle' | 'saving' | 'saved' | 'error';

export type StudioSelectionItem =
  | { kind: 'event'; id: string }
  | { kind: 'activity'; id: string }
  | { kind: 'component'; id: string }
  | { kind: 'dependency'; id: string }
  | { kind: 'shape'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'table'; id: string };

export interface StudioResolvedSelection {
  items: StudioSelectionItem[];
  primary: StudioSelectionItem | null;
  event?: TimelineEvent;
  activity?: Activity;
  component?: Plan['document']['components'][number];
  dependency?: StudioDependency;
  shape?: StudioShape;
  text?: TimelineAnnotation;
  image?: StudioImage;
  table?: StudioTable;
}

export interface StudioViewportState {
  scrollLeft: number;
  scrollTop: number;
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
}

export interface StudioHistoryEntrySummary {
  id: string;
  label: string;
  at: string;
  isCurrent: boolean;
  isFuture: boolean;
}

export interface StudioLayerSummary {
  key: StudioLayerKey;
  label: string;
  visible: boolean;
  locked: boolean;
  count: number;
}
