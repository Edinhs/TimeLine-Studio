import type { Deliverable, Rag, Risk } from './types.js';
import type { SlideEdit } from './slide-types.js';

export type ReportTopic = 'schedule' | 'sourcing' | 'mechanical' | 'software' | 'hardware' | 'validation' | 'requirements' | 'custom';
export interface ReportSection {
  id: string;
  topic: ReportTopic;
  title: string;
  mode: 'automatic' | 'manual';
  text: string;
  notes?: string;
  status: 'auto' | Rag;
  visible: boolean;
  /** Undefined selects by topic; an empty array explicitly selects no activities. */
  activityIds?: string[];
  riskIds?: string[];
  deliverableIds?: string[];
  /** Local PNG/JPEG data URI, never a remote URL. */
  image?: string;
}
export interface ComponentReport {
  componentId: string;
  title?: string;
  subtitle?: string;
  showTimeline: boolean;
  sections: ReportSection[];
}
export interface PlanPresentation {
  title?: string;
  accentColor?: string;
  fontScale?: number;
  includeCover?: boolean;
  includeOverview?: boolean;
  slideEdits?: SlideEdit[];
  reports: ComponentReport[];
}
export const REPORT_MAX_SECTIONS = 12;
export interface PresentationSources { risks?: Risk[]; deliverables?: Deliverable[]; locale?: import('./locale.js').Locale; responsibleName?: string }
