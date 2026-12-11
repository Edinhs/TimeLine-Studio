import { placeMilestones } from '../../shared/milestone-layout';
import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type DragEvent, type MouseEvent, type PointerEvent } from 'react';
import {
  Copy,
  EyeOff,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  Activity,
  Anchor,
  Component,
  Plan,
  StudioDependency,
  StudioDependencyType,
  StudioImage,
  StudioLayerKey,
  StudioShape,
  StudioTable,
  TimelineAnnotation,
  TimelineEvent,
} from '../../shared/types';
import { addDays, isIsoDate, resolveAnchor } from '../../shared/time';
import { ICON_OPTIONS, ICON_PATHS } from '../../shared/activity-icons';
import { activityLegendColorPatch, activityPresentation, dimension, legendSettings, shadeColor } from '../../shared/presentation';
import { editActivityDates, moveIcon, moveMarker, setComponentPosition } from '../../shared/timeline-edit';
import { arrowHeadPoints, isLineShape, lineDashArray, lineEndpoints, lineGeometryFromEndpoints, MIN_LINE_LENGTH, snapLinePoint } from '../../shared/studio-line';
import {
  getLayers,
  getStudioData,
  isLayerLocked,
  isLayerVisible,
  moveEventDate,
  moveMultiSelection,
  updateStudioShape,
  type MultiSelectionRef,
} from '../../shared/studio-editor';
import { quarterTicks } from '../../shared/calendar';
import { buildStudioRows, type StudioTimelineRow } from '../../shared/studio-rows';
import { getLocale, t, translate, type Locale } from '../i18n';
import { languageTag } from '../../shared/locale';
import { today } from '../api';
import { contrastTextColor } from './studio-prefs';
import { ActivityIconEditorModal } from './StudioActivityAppearance';
import { StudioActivityQuickEdit } from './StudioActivityQuickEdit';
import { StudioActivityToolbar } from './StudioActivityToolbar';
import { DEFAULT_ACTIVITY_TOOLS, isActivityField, isActivityQuickEdit, type ActivityField, type ActivityQuickEdit, type ActivityTool } from './studio-activity-tools';
import { StudioComponentQuickEdit, StudioComponentToolbar } from './StudioComponentToolbar';
import { DEFAULT_COMPONENT_TOOLS, isComponentQuickEdit, type ComponentQuickEdit, type ComponentTool } from './studio-component-tools';
import { StudioMilestoneQuickEdit, StudioMilestoneToolbar } from './StudioMilestoneToolbar';
import { DEFAULT_MILESTONE_TOOLS, isMilestoneQuickEdit, type MilestoneQuickEdit, type MilestoneTool } from './studio-milestone-tools';
import { isLineTool, type StudioSelectionItem, type StudioTool, type StudioViewportState } from './studio-types';

const DAY = 86400000;
const parseMid = (iso: string) => Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);

export interface StudioCanvasProps {
  plan: Plan;
  locale?: Locale;
  editable: boolean;
  activeTool: StudioTool;
  zoom: number;
  selection: StudioSelectionItem[];
  connectFromId: string | null;
  scrollTarget: { fx: number; fy: number; seq: number } | null;
  onViewportChange: (viewport: StudioViewportState) => void;
  onCanvasSizeChange: (size: { width: number; height: number }) => void;
  onSelect: (items: StudioSelectionItem[]) => void;
  onPreviewPlan: (plan: Plan) => void;
  onCommitPlan: (plan: Plan, historyLabel: string) => void;
  onInsertAt: (tool: StudioTool, x: number, y: number, date: string, fractionY: number) => void;
  onConnectComplete: (fromId: string, toId: string) => void;
  onStartConnectFrom: (id: string) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onEditSelected: () => void;
  onAddSubordinate: (activityId: string) => void;
  activityToolbarItems?: readonly ActivityTool[];
  onChangeActivityToolbar?: (items: ActivityTool[]) => void;
  onConfigureActivityToolbar?: () => void;
  componentToolbarItems?: readonly ComponentTool[];
  onChangeComponentToolbar?: (items: ComponentTool[]) => void;
  onConfigureComponentToolbar?: () => void;
  onUpdateComponent?: (id: string, patch: Partial<Component>, label?: string) => void;
  onMoveComponent?: (id: string, direction: -1 | 1) => void;
  onAddComponent?: () => void;
  milestoneToolbarItems?: readonly MilestoneTool[];
  onChangeMilestoneToolbar?: (items: MilestoneTool[]) => void;
  onConfigureMilestoneToolbar?: () => void;
  onUpdateMilestone?: (id: string, patch: Partial<TimelineEvent>, label?: string) => void;
  onAddMilestoneAt?: (date: string) => void;
  onActivityField?: (activityId: string, field: ActivityField) => void;
  AnchorField?: ComponentType<{ value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string }>;
  onSetActivityDuration?: (activityId: string, days: number) => void;
  onAddDependency?: (fromId: string, toId: string, type: StudioDependencyType) => void;
  onDeleteDependency?: (depId: string) => void;
  onMoveActivity?: (activityId: string, direction: -1 | 1) => void;
  onAddActivity?: (componentId: string) => void;
  onUpdateTableCell: (tableId: string, row: number, col: number, value: string) => void;
  onLockedLayerNotice: (layerKey: StudioLayerKey) => void;
  onSetTool: (tool: StudioTool) => void;
  onUpdateActivity: (id: string, patch: Partial<Activity>, label?: string) => void;
  onAddActivityAt: (componentId: string, date: string) => void;
  onOpenLegend?: () => void;
}

type DragState =
  | { kind: 'pan'; startClientX: number; startClientY: number; scrollLeft: number; scrollTop: number }
  | { kind: 'marquee'; startX: number; startY: number; currX: number; currY: number }
  | { kind: 'panel-resize'; startX: number; baseW: number; basePlan: Plan }
  | { kind: 'component'; id: string; startY: number; basePlan: Plan; targets: { id: string; y: number }[]; changed: boolean }
  | { kind: 'event'; id: string; startX: number; baseDate: string; basePlan: Plan; changed: boolean }
  | { kind: 'activity'; mode: 'move' | 'start' | 'end'; id: string; startX: number; baseDate: string; basePlan: Plan; changed: boolean }
  | { kind: 'marker'; actId: string; markerId: string; startX: number; baseDate: string; basePlan: Plan; changed: boolean }
  | { kind: 'icon'; actId: string; iconId: string; startX: number; startY: number; baseDate: string; baseOffsetY: number; basePlan: Plan; changed: boolean; pointerId: number }
  | { kind: 'text'; id: string; startX: number; startY: number; baseDate: string; baseFracY: number; basePlan: Plan; changed: boolean }
  | { kind: 'box'; target: 'shape' | 'image' | 'table'; mode: 'move' | 'se'; id: string; startX: number; startY: number; origX: number; origY: number; origW: number; origH: number; basePlan: Plan; changed: boolean }
  | { kind: 'line'; mode: 'move' | 'start' | 'end' | 'rotate'; shape: StudioShape; startX: number; startY: number; basePlan: Plan; changed: boolean; pointerId: number }
  | { kind: 'legend'; mode: 'move' | 'se'; startX: number; startY: number; origX: number; origY: number; origW: number; origScale: number; basePlan: Plan; changed: boolean }
  | { kind: 'multi'; startX: number; startY: number; basePlan: Plan; items: MultiSelectionRef[]; changed: boolean };

function safeResolve(anchor: Anchor, plan: Plan): string | null {
  try {
    const val = resolveAnchor(anchor, plan.document, plan.sopDate);
    return Number.isFinite(parseMid(val)) ? val : null;
  } catch {
    return null;
  }
}

function renderMilestoneShape(
  shape: TimelineEvent['shape'],
  cx: number,
  cy: number,
  size: number,
  fill: string,
  stroke: string | undefined,
  strokeWidth: number,
) {
  const r = size / 2;
  if (shape === 'circle') {
    return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (shape === 'triangle') {
    return <polygon points={`${cx},${cy - r} ${cx + r},${cy + r} ${cx - r},${cy + r}`} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (shape === 'flag') {
    return (
      <g>
        <line x1={cx} y1={cy - r} x2={cx} y2={cy + r + 2} stroke={fill} strokeWidth={2} />
        <polygon points={`${cx},${cy - r} ${cx + size * 0.75},${cy - r * 0.35} ${cx},${cy + r * 0.3}`} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
      </g>
    );
  }
  if (shape === 'star') {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r * 1.1 : r * 0.45;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(`${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`);
    }
    return <polygon points={pts.join(' ')} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  return <polygon points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
}

function ActivityProgressSlider({ value, onCommit, onClose }: {
  value: number;
  onCommit: (value: number) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const commit = () => { if (draft !== value) onCommit(draft); };
  return (
    <label className="studio-floating-progress">
      <input type="range" min={0} max={100} aria-label={t('Progresso (%)')}
        aria-valuetext={`${draft}%`} value={draft} autoFocus
        onChange={event => setDraft(event.currentTarget.valueAsNumber)}
        onPointerUp={commit}
        onBlur={commit}
        onKeyUp={event => {
          if (event.key === 'Enter' || event.key.startsWith('Arrow') || ['Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) commit();
        }}
        onKeyDown={event => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          onClose();
        }} />
      <output>{draft}%</output>
    </label>
  );
}

export interface StudioLegendFloatingActionsProps {
  left: number;
  top: number;
  hasCustomBox: boolean;
  onOpenLegend?: () => void;
  onResetPosition: () => void;
  onHideLegend: () => void;
}

export function StudioLegendFloatingActions({
  left,
  top,
  hasCustomBox,
  onOpenLegend,
  onResetPosition,
  onHideLegend,
}: StudioLegendFloatingActionsProps) {
  return (
    <div
      className="studio-floating-actions"
      role="toolbar"
      aria-label={t('Legenda')}
      style={{ left, top }}
      onPointerDown={e => e.stopPropagation()}
    >
      {onOpenLegend && (
        <button type="button" onClick={onOpenLegend} title={t('Legenda')} aria-label={t('Legenda')}>
          <Pencil size={13} />
        </button>
      )}
      {hasCustomBox && (
        <button
          type="button"
          title={t('Restaurar posição')}
          aria-label={t('Restaurar posição')}
          onClick={onResetPosition}
        >
          <RotateCcw size={13} />
        </button>
      )}
      <button
        type="button"
        title={t('Ocultar legenda')}
        aria-label={t('Ocultar legenda')}
        onClick={onHideLegend}
      >
        <EyeOff size={13} />
      </button>
    </div>
  );
}

export function canvasDoubleClickAction(
  point: { x: number; y: number },
  bounds: { panelW: number; svgW: number; axisBottom?: number; bodyTop?: number; bottom: number; svgH: number },
  rows: readonly StudioTimelineRow[],
): { kind: 'component' } | { kind: 'milestone' } | { kind: 'activity'; componentId: string } | null {
  if (point.x >= 0 && point.x < bounds.panelW) {
    if (point.y < bounds.bottom || point.y > bounds.svgH) return null;
    return { kind: 'component' };
  }
  if (point.x < bounds.panelW || point.x > bounds.svgW) return null;
  if (
    typeof bounds.axisBottom === 'number' &&
    typeof bounds.bodyTop === 'number' &&
    point.y >= bounds.axisBottom &&
    point.y < bounds.bodyTop
  ) {
    return { kind: 'milestone' };
  }
  const group = rows.find(row => row.kind === 'component' && point.y >= row.y && point.y < row.y + row.h);
  return group ? { kind: 'activity', componentId: group.component.id } : null;
}

export function StudioCanvas(props: StudioCanvasProps) {
  const chartLocale = props.locale ?? getLocale();
  const {
    plan,
    editable,
    activeTool,
    zoom,
    selection,
    connectFromId,
    scrollTarget,
    onViewportChange,
    onCanvasSizeChange,
    onSelect,
    onPreviewPlan,
    onCommitPlan,
    onInsertAt,
    onConnectComplete,
    onStartConnectFrom,
    onDuplicateSelected,
    onDeleteSelected,
    onEditSelected,
    onAddSubordinate,
    onUpdateTableCell,
    onLockedLayerNotice,
    onSetTool,
    onOpenLegend,
  } = props;

  const drawingId = 'studio-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const scrollRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const previewRef = useRef<Plan | null>(null);
  const [livePlan, setLivePlan] = useState<Plan | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [hoverPointer, setHoverPointer] = useState<{ x: number; y: number } | null>(null);
  const [legendSelected, setLegendSelected] = useState(false);
  const [activityQuickEdit, setActivityQuickEdit] = useState<ActivityQuickEdit | null>(null);
  const [componentQuickEdit, setComponentQuickEdit] = useState<ComponentQuickEdit | null>(null);
  const [milestoneQuickEdit, setMilestoneQuickEdit] = useState<MilestoneQuickEdit | null>(null);
  const [iconEdit, setIconEdit] = useState<{ activityId: string; iconId: string } | null>(null);

  useEffect(() => {
    if (!activityQuickEdit && !componentQuickEdit && !milestoneQuickEdit) return;
    const closeOutside = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest('.studio-floating-actions') && !target.closest('.modal-backdrop')) {
        setActivityQuickEdit(null);
        setComponentQuickEdit(null);
        setMilestoneQuickEdit(null);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [activityQuickEdit, componentQuickEdit, milestoneQuickEdit]);

  useEffect(() => {
    if (selection.length) setLegendSelected(false);
  }, [selection.length]);
  const [inlineEdit, setInlineEdit] = useState<
    | { kind: 'component' | 'activity' | 'text' | 'event' | 'shape'; id: string; text: string; x: number; y: number; w: number; h: number }
    | { kind: 'plan'; text: string; x: number; y: number; w: number; h: number }
    | { kind: 'cell'; tableId: string; row: number; col: number; text: string; x: number; y: number; w: number; h: number }
    | null
  >(null);
  useEffect(() => {
    if (!editable) setInlineEdit(null);
  }, [editable]);

  const activePlan = livePlan || plan;
  const doc = activePlan.document;
  const studio = getStudioData(doc);
  const bg = studio.background;
  const layers = getLayers(doc);

  const chartStart = Number.isFinite(parseMid(doc.meta.chartStart)) ? parseMid(doc.meta.chartStart) : parseMid(today());
  const chartEnd = Number.isFinite(parseMid(doc.meta.chartEnd)) ? Math.max(chartStart + DAY, parseMid(doc.meta.chartEnd)) : chartStart + 365 * DAY;

  const rawLayout = doc.meta.layout;
  const panelW =
    rawLayout?.panel_w != null
      ? Math.max(80, Math.min(420, dimension(doc.meta, 'panel_w')))
      : Math.max(180, Math.min(380, dimension(doc.meta, 'panel_w')));
  const chartW = doc.meta.axisMode === 'week'
    ? rawLayout?.week_w != null
      ? Math.max(360, Math.min(4800, Math.ceil((chartEnd - chartStart) / (7 * DAY)) * dimension(doc.meta, 'week_w')))
      : Math.max(960, Math.min(4800, Math.ceil((chartEnd - chartStart) / (7 * DAY)) * Math.max(28, dimension(doc.meta, 'week_w'))))
    : rawLayout?.month_w != null
      ? Math.max(360, Math.min(4800, Math.ceil((chartEnd - chartStart) / (30.44 * DAY)) * dimension(doc.meta, 'month_w')))
      : Math.max(960, Math.ceil((chartEnd - chartStart) / (30.44 * DAY)) * Math.max(54, dimension(doc.meta, 'month_w')));
  const svgW = panelW + chartW;

  const headerH = 56;
  const yearH = 26;
  const monthH = 24;
  const axisBottom = headerH + yearH + monthH;
  const milestoneBandH =
    rawLayout?.band_h != null
      ? Math.max(56, Math.min(360, Math.round(dimension(doc.meta, 'band_h') * 0.45)))
      : 82;
  const milestoneLineY =
    rawLayout?.band_h != null
      ? axisBottom + Math.max(36, Math.round(milestoneBandH * 0.66))
      : axisBottom + 54;
  const rowH =
    rawLayout?.row_h != null
      ? Math.max(10, dimension(doc.meta, 'row_h'))
      : Math.max(32, dimension(doc.meta, 'row_h'));
  const fontScale = dimension(doc.meta, 'font_scale');
  const fs = (base: number) => Math.round(base * fontScale * 10) / 10;

  const legend = legendSettings(doc.meta);
  const storedLegend = doc.meta.legend || {};
  const storedStatuses =
    storedLegend.statuses && typeof storedLegend.statuses === 'object'
      ? (storedLegend.statuses as Record<string, Record<string, unknown>>)
      : {};
  const legendTitle =
    typeof storedLegend.title === 'string' && storedLegend.title.trim() ? legend.title : translate(chartLocale, legend.title);
  const legendItems = legend.statuses
    .filter(item => !item.hidden)
    .map(item => ({
      ...item,
      label:
        typeof storedStatuses[item.key]?.label === 'string' && String(storedStatuses[item.key].label).trim()
          ? item.label
          : translate(chartLocale, item.label),
    }));
  const showCanvasLegend = !legend.hidden && legendItems.length > 0;
  const rawLegendBox =
    storedLegend.box && typeof storedLegend.box === 'object'
      ? (storedLegend.box as { x?: unknown; y?: unknown; w?: unknown; fontScale?: unknown })
      : undefined;
  const hasCustomLegendBox =
    typeof rawLegendBox?.x === 'number' &&
    Number.isFinite(rawLegendBox.x) &&
    typeof rawLegendBox?.y === 'number' &&
    Number.isFinite(rawLegendBox.y);
  const legendScale =
    typeof rawLegendBox?.fontScale === 'number' && Number.isFinite(rawLegendBox.fontScale)
      ? Math.max(0.8, Math.min(1.25, rawLegendBox.fontScale))
      : 1;
  const legendRowH = Math.round(16 * legendScale);
  const legendHeaderH = Math.round(20 * legendScale);
  const legendPadBottom = Math.round(6 * legendScale);
  const legendBoxH = showCanvasLegend ? legendHeaderH + legendItems.length * legendRowH + legendPadBottom : 0;
  const minLegendX = 6;
  const maxLegendW = Math.max(68, panelW - 12);
  const defaultLegendW = Math.max(68, panelW - 24);
  const legendW =
    typeof rawLegendBox?.w === 'number' && Number.isFinite(rawLegendBox.w)
      ? Math.max(Math.min(120, maxLegendW), Math.min(maxLegendW, rawLegendBox.w))
      : defaultLegendW;
  const maxLegendX = Math.max(minLegendX, panelW - legendW - 6);
  const minLegendY = axisBottom + 4;
  const maxLegendY = axisBottom + 48;
  const defaultLegendX = Math.min(maxLegendX, 12);
  const defaultLegendY = minLegendY;
  const legendX = hasCustomLegendBox
    ? Math.max(minLegendX, Math.min(maxLegendX, Number(rawLegendBox!.x)))
    : defaultLegendX;
  const legendY = hasCustomLegendBox
    ? Math.max(minLegendY, Math.min(maxLegendY, Number(rawLegendBox!.y)))
    : defaultLegendY;
  const xPos = (iso: string) => {
    const ms = parseMid(iso);
    return panelW + Math.max(0, Math.min(chartW, ((ms - chartStart) / (chartEnd - chartStart)) * chartW));
  };
  const milestones = placeMilestones(isLayerVisible(doc, 'milestones') ? doc.events.flatMap(event => {
    const date = safeResolve(event.when, activePlan);
    if (!date || parseMid(date) < chartStart || parseMid(date) > chartEnd) return [];
    return [{ event, date, x: xPos(date) }];
  }) : [], panelW, svgW, axisBottom + 22, milestoneLineY, fs);
  const bodyTop = Math.max(
    milestones.bottom,
    axisBottom + milestoneBandH,
    showCanvasLegend ? legendY + legendBoxH + 12 : axisBottom + milestoneBandH,
  );

  const fitLeftText = (text: string, fontSize: number, extraPad = 24, boxWidth = panelW) => {
    const maxChars = Math.max(4, Math.floor((boxWidth - extraPad) / (fontSize * 0.56)));
    return text.length > maxChars ? `${text.slice(0, Math.max(2, maxChars - 1))}…` : text;
  };

  const { rows, bottom } = useMemo(() => buildStudioRows(doc, bodyTop, rowH), [doc, bodyTop, rowH]);
  const svgH = Math.max(bottom + 36, bodyTop + 260, showCanvasLegend ? legendY + legendBoxH + 16 : 0);

  useEffect(() => {
    onCanvasSizeChange({ width: svgW, height: svgH });
  }, [svgW, svgH]);

  const emitViewport = () => {
    const el = scrollRef.current;
    if (!el) return;
    onViewportChange({
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
    });
  };

  useEffect(() => {
    emitViewport();
  }, [zoom, svgW, svgH]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    emitViewport();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => emitViewport()) : null;
    observer?.observe(el);
    window.addEventListener('resize', emitViewport);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', emitViewport);
    };
  }, []);

  useEffect(() => {
    if (!scrollTarget || !scrollRef.current) return;
    const el = scrollRef.current;
    el.scrollLeft = Math.max(0, scrollTarget.fx * el.scrollWidth - el.clientWidth / 2);
    el.scrollTop = Math.max(0, scrollTarget.fy * el.scrollHeight - el.clientHeight / 2);
    emitViewport();
  }, [scrollTarget?.seq]);


  const dateAtX = (x: number) => {
    const ratio = Math.max(0, Math.min(1, (x - panelW) / chartW));
    const dayOffset = Math.round((ratio * (chartEnd - chartStart)) / DAY);
    return new Date(chartStart + dayOffset * DAY).toISOString().slice(0, 10);
  };

  const svgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * svgW) / Math.max(1, rect.width),
      y: ((clientY - rect.top) * svgH) / Math.max(1, rect.height),
    };
  };

  // Compute time ticks.
  const ticks = useMemo(() => {
    if (doc.meta.axisMode === 'quarter') return quarterTicks(chartStart, chartEnd);
    const items: { date: number; next: number; label: string; year: string }[] = [];
    if (doc.meta.axisMode === 'week') {
      const start = new Date(chartStart);
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
      for (let dt = start.getTime(), count = 0; dt < chartEnd && count < 520; dt += 7 * DAY, count++) {
        const d = new Date(dt);
        const thursday = new Date(dt);
        thursday.setUTCDate(d.getUTCDate() + 3);
        const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4, 12));
        jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7));
        const week = 1 + Math.round((dt - jan4.getTime()) / (7 * DAY));
        items.push({
          date: Math.max(chartStart, dt),
          next: Math.min(chartEnd, dt + 7 * DAY),
          label: `${chartLocale === 'en' ? 'W' : 'S'}${String(week).padStart(2, '0')}`,
          year: String(thursday.getUTCFullYear()),
        });
      }
    } else {
      const startMonth = new Date(chartStart);
      startMonth.setUTCDate(1);
      for (let dt = startMonth.getTime(), count = 0; dt < chartEnd && count < 120; count++) {
        const d = new Date(dt);
        const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 12);
        const label = d.toLocaleDateString(languageTag(chartLocale), { month: 'short', timeZone: 'UTC' }).replace('.', '');
        items.push({
          date: Math.max(chartStart, dt),
          next: Math.min(chartEnd, next),
          label: label.charAt(0).toUpperCase() + label.slice(1),
          year: String(d.getUTCFullYear()),
        });
        dt = next;
      }
    }
    return items;
  }, [chartStart, chartEnd, doc.meta.axisMode, chartLocale]);

  const years = useMemo(() => {
    return [...new Set(ticks.map(m => m.year))].map(year => ({
      year,
      dates: ticks.filter(m => m.year === year),
    }));
  }, [ticks]);

  // Compute item bounding boxes for connectors, marquee, and quick toolbar.
  const itemBoxes = useMemo(() => {
    const map = new Map<string, { x: number; y: number; w: number; h: number; kind: StudioSelectionItem['kind'] }>();
    for (const { event, x, y, size } of milestones.items) {
      map.set(event.id, { x: x - size / 2, y: y - size / 2, w: size, h: size, kind: 'event' });
    }
    for (const row of rows) {
      if (row.kind !== 'activity') continue;
      const s = safeResolve(row.activity.start, activePlan);
      const e = safeResolve(row.activity.end, activePlan);
      if (!s || !e) continue;
      const x1 = xPos(s);
      const x2 = xPos(e);
      map.set(row.activity.id, { x: x1, y: row.barY, w: Math.max(10, x2 - x1), h: row.barH, kind: 'activity' });
    }
    for (const sh of studio.shapes) {
      if (isLineShape(sh)) {
        const { p1, p2 } = lineEndpoints(sh);
        const pad = Math.max(2, (sh.strokeWidth ?? 2) / 2);
        map.set(sh.id, { x: Math.min(p1.x, p2.x) - pad, y: Math.min(p1.y, p2.y) - pad, w: Math.abs(p2.x - p1.x) + 2 * pad, h: Math.abs(p2.y - p1.y) + 2 * pad, kind: 'shape' });
      } else {
        map.set(sh.id, { x: sh.x, y: sh.y, w: sh.w, h: sh.h, kind: 'shape' });
      }
    }
    for (const img of studio.images) map.set(img.id, { x: img.x, y: img.y, w: img.w, h: img.h, kind: 'image' });
    for (const tbl of studio.tables) map.set(tbl.id, { x: tbl.x, y: tbl.y, w: tbl.w, h: tbl.h, kind: 'table' });
    for (const note of doc.annotations ?? []) {
      if (!isIsoDate(note.date)) continue;
      const x = xPos(note.date);
      const y = bodyTop + Math.max(0, Math.min(1, note.y)) * Math.max(100, svgH - bodyTop - 28);
      map.set(note.id, { x, y: y - 14, w: Math.max(80, note.text.length * 7), h: 24, kind: 'text' });
    }
    return map;
  }, [milestones.items, doc.annotations, studio, rows, activePlan, svgH, bodyTop, panelW, chartW]);

  const isSelected = (kind: StudioSelectionItem['kind'], id: string) => selection.some(s => s.kind === kind && s.id === id);

  const selectWithShift = (item: StudioSelectionItem, shiftKey: boolean) => {
    if (!shiftKey) {
      onSelect([item]);
      return;
    }
    const exists = isSelected(item.kind, item.id);
    onSelect(exists ? selection.filter(s => !(s.kind === item.kind && s.id === item.id)) : [...selection, item]);
  };

  const guardLayer = (layerKey: StudioLayerKey): boolean => {
    if (!editable) return false;
    if (isLayerLocked(doc, layerKey)) {
      onLockedLayerNotice(layerKey);
      return false;
    }
    return true;
  };

  const startLineDrag = (event: PointerEvent<SVGElement>, shape: StudioShape, mode: 'move' | 'start' | 'end' | 'rotate'): DragState => {
    const pt = svgCoords(event.clientX, event.clientY);
    return { kind: 'line', mode, shape, startX: pt.x, startY: pt.y, basePlan: plan, changed: false, pointerId: event.pointerId };
  };

  const handleLineInsert = (event: PointerEvent<SVGSVGElement>) => {
    if (!editable || !isLineTool(activeTool) || event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation();
    event.preventDefault();
    if (!guardLayer('shapes') || !isLayerVisible(doc, 'shapes')) return;
    const pt = svgCoords(event.clientX, event.clientY);
    onInsertAt(activeTool, Math.round(pt.x), Math.round(pt.y), dateAtX(pt.x), 0);
  };

  const handleCanvasDoubleClick = (event: MouseEvent<SVGSVGElement>) => {
    if (!editable || activeTool !== 'select' || event.button !== 0) return;
    if ((event.target as Element).closest('[data-studio-item="true"]')) return;
    const point = svgCoords(event.clientX, event.clientY);
    const action = canvasDoubleClickAction(point, { panelW, svgW, axisBottom, bodyTop, bottom, svgH }, rows);
    if (!action) return;
    if (action.kind === 'component') {
      if (!guardLayer('activities')) return;
      event.preventDefault();
      props.onAddComponent?.();
      return;
    }
    if (action.kind === 'milestone') {
      if (!isLayerVisible(doc, 'milestones') || !guardLayer('milestones')) return;
      event.preventDefault();
      props.onAddMilestoneAt?.(dateAtX(point.x));
      return;
    }
    if (!isLayerVisible(doc, 'activities') || !guardLayer('activities')) return;
    event.preventDefault();
    props.onAddActivityAt(action.componentId, dateAtX(point.x));
  };

  const handleSvgPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    if (activeTool === 'pan' && scrollRef.current) {
      event.preventDefault();
      dragRef.current = {
        kind: 'pan',
        startClientX: event.clientX,
        startClientY: event.clientY,
        scrollLeft: scrollRef.current.scrollLeft,
        scrollTop: scrollRef.current.scrollTop,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    const pt = svgCoords(event.clientX, event.clientY);

    if (activeTool === 'marquee') {
      event.preventDefault();
      dragRef.current = { kind: 'marquee', startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y };
      setMarqueeBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    if (editable && ['text', 'rect', 'ellipse', 'diamond', 'table'].includes(activeTool)) {
      event.preventDefault();
      const date = dateAtX(Math.max(panelW, pt.x));
      const fracY = Math.max(0, Math.min(1, (pt.y - bodyTop) / Math.max(100, svgH - bodyTop - 28)));
      onInsertAt(activeTool, Math.round(pt.x), Math.round(pt.y), date, fracY);
      return;
    }

    if (!(event.target as Element).closest('[data-studio-item="true"]')) {
      setLegendSelected(false);
      onSelect([]);
    }
  };

  const handleSvgPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const pt = svgCoords(event.clientX, event.clientY);
    if (connectFromId) setHoverPointer(pt);

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      if (scrollRef.current) {
        scrollRef.current.scrollLeft = drag.scrollLeft - (event.clientX - drag.startClientX);
        scrollRef.current.scrollTop = drag.scrollTop - (event.clientY - drag.startClientY);
        emitViewport();
      }
      return;
    }

    if (drag.kind === 'marquee') {
      drag.currX = pt.x;
      drag.currY = pt.y;
      setMarqueeBox({
        x: Math.min(drag.startX, pt.x),
        y: Math.min(drag.startY, pt.y),
        w: Math.abs(pt.x - drag.startX),
        h: Math.abs(pt.y - drag.startY),
      });
      return;
    }

    if (!editable) return;
    if ((drag.kind === 'line' || drag.kind === 'icon') && drag.pointerId !== event.pointerId) return;
    const startX = drag.kind === 'component' ? pt.x : drag.startX;
    const startY =
      drag.kind === 'component' || drag.kind === 'icon' || drag.kind === 'text' || drag.kind === 'box' || drag.kind === 'multi' || drag.kind === 'line'
        ? drag.startY
        : pt.y;
    const dx = pt.x - startX;
    const dy = pt.y - startY;

    if ('changed' in drag && !drag.changed && Math.hypot(dx, dy) < 3) return;
    if ('changed' in drag) drag.changed = true;

    const deltaDays = Math.round((dx / chartW) * ((chartEnd - chartStart) / DAY));
    let next: Plan = drag.basePlan;

    if (drag.kind === 'panel-resize') {
      const w = Math.round(Math.max(180, Math.min(380, drag.baseW + (pt.x - drag.startX))));
      next = { ...next, document: { ...next.document, meta: { ...next.document.meta, layout: { ...next.document.meta.layout, panel_w: w } } } };
    } else if (drag.kind === 'component') {
      const target = drag.targets.reduce((best, item) => (Math.abs(item.y - pt.y) < Math.abs(best.y - pt.y) ? item : best));
      next = setComponentPosition(next, drag.id, target.id);
    } else if (drag.kind === 'event') {
      const newDate = addDays(drag.baseDate, deltaDays);
      next = moveEventDate(next, drag.id, newDate);
      setTooltip({ x: pt.x, y: milestoneLineY - 26, text: `${newDate.slice(8, 10)}/${newDate.slice(5, 7)}/${newDate.slice(0, 4)}` });
    } else if (drag.kind === 'activity') {
      const newDate = addDays(drag.baseDate, deltaDays);
      next = editActivityDates(next, drag.id, drag.mode, newDate);
      const act = next.document.activities.find((a: Activity) => a.id === drag.id);
      if (act) {
        const s = safeResolve(act.start, next) || '';
        const e = safeResolve(act.end, next) || '';
        const days = s && e ? Math.round((parseMid(e) - parseMid(s)) / DAY) : 0;
        setTooltip({ x: pt.x, y: pt.y - 22, text: `${s.slice(8, 10)}/${s.slice(5, 7)} → ${e.slice(8, 10)}/${e.slice(5, 7)} (${days}d)` });
      }
    } else if (drag.kind === 'marker') {
      next = moveMarker(next, drag.actId, drag.markerId, addDays(drag.baseDate, deltaDays));
    } else if (drag.kind === 'icon') {
      next = moveIcon(next, drag.actId, drag.iconId, addDays(drag.baseDate, deltaDays), Math.round(drag.baseOffsetY + dy));
    } else if (drag.kind === 'text') {
      const newDate = addDays(drag.baseDate, deltaDays);
      const fracY = Math.max(0, Math.min(1, drag.baseFracY + dy / Math.max(100, svgH - bodyTop - 28)));
      next = {
        ...next,
        document: {
          ...next.document,
          annotations: (next.document.annotations ?? []).map((item: TimelineAnnotation) => (item.id === drag.id ? { ...item, date: newDate, y: fracY } : item)),
        },
      };
    } else if (drag.kind === 'line') {
      const { shape, mode } = drag;
      const { p1, p2 } = lineEndpoints(shape);
      let patch: Partial<StudioShape>;
      if (mode === 'move') {
        patch = {
          x: Math.max(-2000, Math.min(20000, shape.x + dx)),
          y: Math.max(-2000, Math.min(20000, shape.y + dy)),
        };
      } else if (mode === 'rotate') {
        const cx = shape.x + shape.w / 2;
        const cy = shape.y + shape.h / 2;
        const delta = Math.atan2(pt.y - cy, pt.x - cx) - Math.atan2(drag.startY - cy, drag.startX - cx);
        const angle = (shape.rotation ?? 0) + delta * 180 / Math.PI;
        patch = { rotation: ((angle % 360 + 540) % 360) - 180 };
      } else {
        const from = mode === 'start' ? p1 : p2;
        const anchor = mode === 'start' ? p2 : p1;
        const point = { x: Math.max(0, Math.min(svgW, from.x + dx)), y: Math.max(0, Math.min(svgH, from.y + dy)) };
        const target = event.shiftKey ? snapLinePoint(anchor, point) : point;
        const length = Math.hypot(target.x - anchor.x, target.y - anchor.y);
        const angle = length < 0.001 ? Math.atan2(from.y - anchor.y, from.x - anchor.x) : Math.atan2(target.y - anchor.y, target.x - anchor.x);
        const size = Math.max(MIN_LINE_LENGTH, Math.min(10000, length));
        const end = { x: anchor.x + size * Math.cos(angle), y: anchor.y + size * Math.sin(angle) };
        patch = mode === 'start' ? lineGeometryFromEndpoints(end, anchor) : lineGeometryFromEndpoints(anchor, end);
      }
      next = updateStudioShape(next, shape.id, patch);
    } else if (drag.kind === 'box') {
      const updateBox = <T extends { id: string; x: number; y: number; w: number; h: number }>(arr: T[] | undefined): T[] =>
        (arr ?? []).map(item =>
          item.id !== drag.id
            ? item
            : drag.mode === 'move'
              ? { ...item, x: Math.max(0, Math.round(drag.origX + dx)), y: Math.max(0, Math.round(drag.origY + dy)) }
              : { ...item, w: Math.max(24, Math.round(drag.origW + dx)), h: Math.max(16, Math.round(drag.origH + dy)) },
        );
      next = {
        ...next,
        document: {
          ...next.document,
          studio: {
            ...next.document.studio,
            ...(drag.target === 'shape' ? { shapes: updateBox(next.document.studio?.shapes) } : {}),
            ...(drag.target === 'image' ? { images: updateBox(next.document.studio?.images) } : {}),
            ...(drag.target === 'table' ? { tables: updateBox(next.document.studio?.tables) } : {}),
          },
        },
      };
    } else if (drag.kind === 'legend') {
      const nextBox =
        drag.mode === 'move'
          ? {
              x: Math.max(minLegendX, Math.min(Math.max(minLegendX, panelW - drag.origW - 6), Math.round(drag.origX + dx))),
              y: Math.max(minLegendY, Math.min(maxLegendY, Math.round(drag.origY + dy))),
              w: drag.origW,
              fontScale: drag.origScale,
            }
          : (() => {
              const nextW = Math.max(120, Math.min(maxLegendW, Math.round(drag.origW + dx)));
              return {
                x: Math.max(minLegendX, Math.min(Math.max(minLegendX, panelW - nextW - 6), drag.origX)),
                y: Math.max(minLegendY, Math.min(maxLegendY, drag.origY)),
                w: nextW,
                fontScale: Math.max(0.8, Math.min(1.25, Math.round((drag.origScale + dy / 140) * 100) / 100)),
              };
            })();
      next = {
        ...next,
        document: {
          ...next.document,
          meta: {
            ...next.document.meta,
            legend: {
              ...next.document.meta.legend,
              box: nextBox,
            },
          },
        },
      };
    } else if (drag.kind === 'multi') {
      next = moveMultiSelection(next, drag.items, deltaDays, dx, dy);
    }

    previewRef.current = next;
    setLivePlan(next);
    if (drag.kind !== 'line' && drag.kind !== 'icon') onPreviewPlan(next);
  };

  const handleSvgPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if ((drag?.kind === 'line' || drag?.kind === 'icon') && drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setTooltip(null);
    if (drag?.kind === 'icon' && !drag.changed && editable) {
      setIconEdit({ activityId: drag.actId, iconId: drag.iconId });
    }

    if (drag?.kind === 'marquee') {
      const box = {
        x: Math.min(drag.startX, drag.currX),
        y: Math.min(drag.startY, drag.currY),
        w: Math.abs(drag.currX - drag.startX),
        h: Math.abs(drag.currY - drag.startY),
      };
      setMarqueeBox(null);
      if (box.w > 6 && box.h > 6) {
        const hit: StudioSelectionItem[] = [];
        for (const [id, b] of itemBoxes.entries()) {
          const overlaps = b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
          if (overlaps) hit.push({ kind: b.kind, id });
        }
        onSelect(hit);
      }
      onSetTool('select');
      return;
    }

    const finalPlan = previewRef.current;
    previewRef.current = null;
    setLivePlan(null);

    if (drag && finalPlan && JSON.stringify(finalPlan.document) !== JSON.stringify(plan.document)) {
      const label =
        drag.kind === 'line'
          ? drag.mode === 'move' ? 'Linha movida' : drag.mode === 'rotate' ? 'Linha girada' : 'Linha redimensionada'
          : drag.kind === 'event'
          ? 'Marco movido'
          : drag.kind === 'activity'
            ? drag.mode === 'move'
              ? 'Atividade movida'
              : 'Atividade redimensionada'
            : drag.kind === 'legend'
              ? drag.mode === 'move'
                ? 'Legenda reposicionada'
                : 'Legenda redimensionada'
              : drag.kind === 'multi'
                ? 'Seleção movida'
                : 'Elemento atualizado';
      onCommitPlan(finalPlan, label);
    }
  };

  const cancelLocalDrag = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if ((drag?.kind !== 'line' && drag?.kind !== 'icon') || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    previewRef.current = null;
    setLivePlan(null);
  };

  const startMultiOrSingleDrag = (
    event: PointerEvent<SVGElement>,
    item: StudioSelectionItem,
    layerKey: StudioLayerKey,
    fallback: () => DragState | null,
  ) => {
    if (event.button !== 0 || activeTool === 'pan' || activeTool === 'marquee') return;
    event.stopPropagation();
    if (activeTool === 'connect' && (item.kind === 'activity' || item.kind === 'event')) {
      if (connectFromId && connectFromId !== item.id) {
        onConnectComplete(connectFromId, item.id);
      } else {
        onStartConnectFrom(item.id);
      }
      return;
    }

    const alreadySelected = isSelected(item.kind, item.id);
    if (!alreadySelected || event.shiftKey) {
      selectWithShift(item, event.shiftKey);
      if (event.shiftKey) return;
    }

    if (!guardLayer(layerKey)) return;
    const pt = svgCoords(event.clientX, event.clientY);

    if (alreadySelected && selection.length > 1) {
      const multiRefs = selection.filter((s): s is MultiSelectionRef =>
        ['event', 'activity', 'shape', 'text', 'image', 'table'].includes(s.kind),
      );
      if (multiRefs.length > 1) {
        dragRef.current = { kind: 'multi', startX: pt.x, startY: pt.y, basePlan: activePlan, items: multiRefs, changed: false };
        (event.target as SVGElement).setPointerCapture?.(event.pointerId);
        return;
      }
    }

    const nextDrag = fallback();
    if (nextDrag) {
      dragRef.current = nextDrag;
      (event.target as SVGElement).setPointerCapture?.(event.pointerId);
    }
  };

  const handleDropFromPanel = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!editable) return;
    const milestoneId = event.dataTransfer.getData('application/argus-milestone');
    const activityId = event.dataTransfer.getData('application/argus-activity');
    const pt = svgCoords(event.clientX, event.clientY);
    const dropDate = dateAtX(Math.max(panelW, pt.x));
    if (milestoneId) {
      if (!guardLayer('milestones')) return;
      const updated = moveEventDate(activePlan, milestoneId, dropDate);
      onCommitPlan(updated, 'Marco reposicionado');
      onSelect([{ kind: 'event', id: milestoneId }]);
    } else if (activityId) {
      if (!guardLayer('activities')) return;
      const updated = editActivityDates(activePlan, activityId, 'move', dropDate);
      onCommitPlan(updated, 'Atividade reposicionada');
      onSelect([{ kind: 'activity', id: activityId }]);
    }
  };

  const singleSelected = selection.length === 1 ? selection[0] : null;
  const singleBox = singleSelected ? itemBoxes.get(singleSelected.id) : undefined;
  const selectedActivity = singleSelected?.kind === 'activity'
    ? doc.activities.find(activity => activity.id === singleSelected.id)
    : undefined;
  const selectedComponent = singleSelected?.kind === 'component'
    ? doc.components.find(component => component.id === singleSelected.id)
    : undefined;
  const selectedEvent = singleSelected?.kind === 'event'
    ? doc.events.find(event => event.id === singleSelected.id)
    : undefined;
  const selectedComponentRow = selectedComponent
    ? rows.find((row): row is Extract<StudioTimelineRow, { kind: 'component' }> =>
        row.kind === 'component' && row.component.id === selectedComponent.id)
    : undefined;
  const floatingBox = selectedComponentRow
    ? { x: 12, y: selectedComponentRow.y + 3, w: panelW - 24, h: selectedComponentRow.h - 6, kind: 'component' as const }
    : singleBox;
  const iconRow = iconEdit ? rows.find((row): row is Extract<StudioTimelineRow, { kind: 'activity' }> =>
    row.kind === 'activity' && row.activity.id === iconEdit.activityId) : undefined;
  const editedIcon = iconRow?.activity.icons?.find(icon => icon.id === iconEdit?.iconId);
  const editedIconDate = editedIcon ? safeResolve(editedIcon.when, activePlan) : null;
  useEffect(() => {
    setActivityQuickEdit(null);
  }, [selectedActivity?.id]);
  useEffect(() => {
    setComponentQuickEdit(null);
  }, [selectedComponent?.id]);
  useEffect(() => {
    setMilestoneQuickEdit(null);
  }, [selectedEvent?.id]);
  const todayIso = doc.meta.todayDate || today();
  const showToday = doc.meta.showTodayLine && parseMid(todayIso) >= chartStart && parseMid(todayIso) <= chartEnd;
  const todayX = xPos(todayIso);

  const renderLayer = (key: StudioLayerKey) => {
    if (!isLayerVisible(doc, key)) return null;

    if (key === 'milestones') {
      return (
        <g key="layer-milestones" className="studio-layer-milestones">
          {milestones.items.filter(({ event }) => event.showLine !== false).map(({ event, x, y, size }) => (
            <line
              key={event.id}
              x1={x}
              y1={y + size / 2 + 2}
              x2={x}
              y2={svgH - 12}
              stroke={event.lineColor || '#152D83'}
              strokeWidth={isSelected('event', event.id) ? 1.8 : 1.1}
              strokeDasharray={event.lineStyle === 'solid' ? undefined : '4 4'}
              opacity={event.opacity ?? 1}
              pointerEvents="none"
            />
          ))}
          {milestones.items.map(({ event: ev, date: iso, x, y, size, font, label, labelX, labelY, anchor }) => {
            const color = ev.lineColor || '#152D83';
            const selected = isSelected('event', ev.id);

            return (
              <g
                key={ev.id}
                data-studio-item="true"
                opacity={ev.opacity ?? 1}
                className={`studio-svg-item ${editable && !isLayerLocked(doc, 'milestones') ? 'is-draggable' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'event', id: ev.id }, 'milestones', () => ({
                    kind: 'event',
                    id: ev.id,
                    startX: svgCoords(e.clientX, e.clientY).x,
                    baseDate: iso,
                    basePlan: activePlan,
                    changed: false,
                  }))
                }
              >

                {selected && (
                  <circle cx={x} cy={y} r={size / 2 + 6} fill="rgba(37,99,235,0.12)" stroke="#2563EB" strokeWidth={1.5} />
                )}
                {renderMilestoneShape(
                  ev.shape,
                  x,
                  y,
                  size,
                  color,
                  ev.showBorder !== false ? ev.borderColor || '#FFFFFF' : undefined,
                  ev.borderWidth ?? 1.5,
                )}
                <title>{ev.label}</title>
                <text
                  x={labelX}
                  y={labelY}
                  onDoubleClick={e => {
                    e.stopPropagation();
                    if (activeTool !== 'select' || !guardLayer('milestones')) return;
                    e.preventDefault();
                    setInlineEdit({ kind: 'event', id: ev.id, text: ev.label, x: Math.max(panelW, labelX - 60), y: labelY - 16, w: Math.max(120, ev.label.length * 7), h: 26 });
                  }}
                  textAnchor={anchor}
                  fill={color}
                  fontFamily={ev.fontFamily || 'Segoe UI'}
                  fontSize={font}
                  fontWeight={700}
                >
                  {label}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'activities') {
      const locked = isLayerLocked(doc, 'activities');
      return (
        <g key="layer-activities" className="studio-layer-activities">
          {rows.map(row => {
            if (row.kind !== 'activity') return null;
            const act = row.activity;
            const start = safeResolve(act.start, activePlan);
            const end = safeResolve(act.end, activePlan);
            if (!start || !end) return null;
            const x1 = xPos(start);
            const x2 = xPos(end);
            const barW = Math.max(10, x2 - x1);
            const look = activityPresentation(doc.meta, act.status);
            const fill = act.fillColor || look.fill;
            const stroke = act.borderColor || look.stroke;
            const radius = act.cornerRadius ?? 5;
            const progress = Math.max(0, Math.min(100, act.progress ?? 0));
            const selected = isSelected('activity', act.id);

            return (
              <g
                key={act.id}
                data-studio-item="true"
                opacity={act.opacity ?? 1}
                className={`studio-svg-item ${editable && !locked ? 'is-draggable' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'activity', id: act.id }, 'activities', () => ({
                    kind: 'activity',
                    mode: 'move',
                    id: act.id,
                    startX: svgCoords(e.clientX, e.clientY).x,
                    baseDate: start,
                    basePlan: activePlan,
                    changed: false,
                  }))
                }
                onDoubleClick={e => {
                  e.stopPropagation();
                  if (activeTool !== 'select' || !guardLayer('activities')) return;
                  e.preventDefault();
                  setInlineEdit({ kind: 'activity', id: act.id, text: act.name, x: x1, y: row.barY, w: Math.max(120, barW), h: row.barH });
                }}
              >
                <rect
                  x={x1}
                  y={row.barY}
                  width={barW}
                  height={row.barH}
                  rx={radius}
                  fill={fill}
                  stroke={selected ? '#2563EB' : stroke}
                  strokeWidth={selected ? 2 : act.borderWidth ?? 1.2}
                  filter={`url(#${drawingId}-shadow)`}
                />
                {progress > 0 && (
                  <rect
                    x={x1 + 1}
                    y={row.barY + row.barH - 5}
                    width={Math.max(0, ((barW - 2) * progress) / 100)}
                    height={4}
                    rx={2}
                    fill={shadeColor(stroke, -0.15)}
                  />
                )}
                <text
                  x={act.textAlign === 'left' ? x1 + 8 : act.textAlign === 'right' ? x1 + barW - 8 : x1 + barW / 2}
                  y={row.barY + row.barH / 2}
                  dominantBaseline="central"
                  textAnchor={act.textAlign === 'left' ? 'start' : act.textAlign === 'right' ? 'end' : 'middle'}
                  fill={act.textColor || contrastTextColor(fill)}
                  fontFamily={act.fontFamily || 'Segoe UI'}
                  fontSize={fs(act.fontSize || 11)}
                  fontWeight={700}
                >
                  {barW > 36 ? act.name.slice(0, Math.max(3, Math.floor(barW / Math.max(4, 7 * fontScale)))) : ''}
                </text>

                {act.delays.map((delay, idx) => {
                  const ds = parseMid(delay.start);
                  const de = parseMid(delay.end);
                  if (!Number.isFinite(ds) || !Number.isFinite(de) || de < ds) return null;
                  const dx = xPos(delay.start);
                  const dw = Math.max(6, xPos(delay.end) - dx);
                  const delayDays = Math.max(1, Math.round((de - ds) / DAY));
                  return (
                    <g key={idx}>
                      <rect
                        x={dx}
                        y={row.barY}
                        width={dw}
                        height={row.barH}
                        rx={3}
                        fill="rgba(216, 61, 72, 0.1)"
                        stroke="#D83D48"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                      />
                      {dw >= 28 && (
                        <text
                          x={dx + dw / 2}
                          y={row.barY + row.barH / 2}
                          dominantBaseline="central"
                          textAnchor="middle"
                          fill="#B91C1C"
                          fontSize={fs(9.5)}
                          fontWeight={700}
                        >
                          +{delayDays}d
                        </text>
                      )}
                    </g>
                  );
                })}

                {act.markers.map(marker => {
                  const mDate = marker.when ? safeResolve(marker.when, activePlan) : null;
                  if (!mDate) return null;
                  const mx = xPos(mDate);
                  return (
                    <g
                      key={marker.id}
                      onPointerDown={e => {
                        e.stopPropagation();
                        if (!guardLayer('activities')) return;
                        dragRef.current = { kind: 'marker', actId: act.id, markerId: marker.id, startX: svgCoords(e.clientX, e.clientY).x, baseDate: mDate, basePlan: activePlan, changed: false };
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                    >
                      <polygon points={`${mx - 5},${row.barY - 9} ${mx + 5},${row.barY - 9} ${mx},${row.barY - 1}`} fill={marker.color || '#243782'} />
                      <text x={mx} y={row.barY - 12} textAnchor="middle" fontSize={9} fontWeight={700} fill="#1E293B">{marker.label}</text>
                    </g>
                  );
                })}

                {(act.icons || []).map(icon => {
                  const iDate = safeResolve(icon.when, activePlan);
                  if (!iDate) return null;
                  const ix = xPos(iDate);
                  const iy = row.barY + (icon.offsetY ?? -18);
                  const opt = ICON_OPTIONS.find(o => o.kind === icon.kind);
                  const label = icon.label || t(opt?.label || icon.kind);
                  const canEditIcon = editable && !locked && activeTool === 'select';
                  return (
                    <g
                      key={icon.id}
                      className="studio-canvas-icon"
                      data-icon-id={icon.id}
                      role={canEditIcon ? 'button' : undefined}
                      tabIndex={canEditIcon ? 0 : undefined}
                      aria-label={canEditIcon ? t('Editar ícone {0}', [label]) : undefined}
                      aria-expanded={canEditIcon ? iconEdit?.activityId === act.id && iconEdit.iconId === icon.id : undefined}
                      onPointerDown={e => {
                        if (e.button !== 0 || !e.isPrimary || activeTool !== 'select') return;
                        e.stopPropagation();
                        if (!guardLayer('activities')) return;
                        const pt = svgCoords(e.clientX, e.clientY);
                        setIconEdit(null);
                        dragRef.current = { kind: 'icon', actId: act.id, iconId: icon.id, startX: pt.x, startY: pt.y, baseDate: iDate, baseOffsetY: icon.offsetY ?? -18, basePlan: plan, changed: false, pointerId: e.pointerId };
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                      onDoubleClick={event => {
                        event.stopPropagation();
                        if (canEditIcon) setIconEdit({ activityId: act.id, iconId: icon.id });
                      }}
                      onKeyDown={event => {
                        if (!canEditIcon || (event.key !== 'Enter' && event.key !== ' ')) return;
                        event.preventDefault(); event.stopPropagation();
                        setIconEdit({ activityId: act.id, iconId: icon.id });
                      }}
                    >
                      <title>{label}</title>
                      <rect x={ix - 11} y={iy - 11} width={22} height={22} fill="transparent" />
                      <path d={ICON_PATHS[icon.kind]} transform={`translate(${ix - 10} ${iy - 10}) scale(0.83)`} fill={icon.color || opt?.color || '#243782'} fillRule="evenodd" />
                    </g>
                  );
                })}

                {selected && editable && !locked && (
                  <>
                    <rect
                      x={x1 - 4}
                      y={row.barY + 2}
                      width={8}
                      height={Math.max(8, row.barH - 4)}
                      rx={2}
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      className="studio-resize-ew"
                      onPointerDown={e => {
                        e.stopPropagation();
                        dragRef.current = { kind: 'activity', mode: 'start', id: act.id, startX: svgCoords(e.clientX, e.clientY).x, baseDate: start, basePlan: activePlan, changed: false };
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                    />
                    <rect
                      x={x1 + barW - 4}
                      y={row.barY + 2}
                      width={8}
                      height={Math.max(8, row.barH - 4)}
                      rx={2}
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      className="studio-resize-ew"
                      onPointerDown={e => {
                        e.stopPropagation();
                        dragRef.current = { kind: 'activity', mode: 'end', id: act.id, startX: svgCoords(e.clientX, e.clientY).x, baseDate: end, basePlan: activePlan, changed: false };
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'dependencies') {
      return (
        <g key="layer-dependencies" className="studio-layer-dependencies">
          {studio.dependencies.map((dep: StudioDependency) => {
            const from = itemBoxes.get(dep.fromId);
            const to = itemBoxes.get(dep.toId);
            if (!from || !to) return null;
            const x1 = dep.type.startsWith('F') ? from.x + from.w : from.x;
            const y1 = from.y + from.h / 2;
            const x2 = dep.type.endsWith('S') ? to.x : to.x + to.w;
            const y2 = to.y + to.h / 2;
            const midX = x1 + (x2 >= x1 ? 14 : -14);
            const path = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
            const selected = isSelected('dependency', dep.id);
            const stroke = selected ? '#2563EB' : dep.color || '#64748B';
            return (
              <g
                key={dep.id}
                data-studio-item="true"
                className="studio-svg-item"
                onClick={e => {
                  e.stopPropagation();
                  selectWithShift({ kind: 'dependency', id: dep.id }, e.shiftKey);
                }}
              >
                <path d={path} fill="none" stroke="transparent" strokeWidth={10} />
                <path
                  d={path}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={selected ? (dep.strokeWidth ?? 1.5) + 1 : dep.strokeWidth ?? 1.5}
                  strokeDasharray={dep.dashed ? '5 4' : undefined}
                  markerEnd={`url(#${drawingId}-arrow)`}
                />
                {dep.label && (
                  <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} textAnchor="middle" fontSize={9} fill={stroke} fontWeight={600}>
                    {dep.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'shapes') {
      const locked = isLayerLocked(doc, 'shapes');
      return (
        <g key="layer-shapes" className="studio-layer-shapes">
          {studio.shapes.map((sh: StudioShape) => {
            const selected = isSelected('shape', sh.id);
            const fill = sh.fill || 'rgba(37,99,235,0.12)';
            const stroke = selected ? '#2563EB' : sh.stroke || '#2563EB';
            const sw = sh.strokeWidth ?? 1.5;
            const cx = sh.x + sh.w / 2;
            const cy = sh.y + sh.h / 2;
            const transform = sh.rotation ? `rotate(${sh.rotation} ${cx} ${cy})` : undefined;
            const endpoints = isLineShape(sh) ? lineEndpoints(sh) : null;
            const lineWidth = Math.max(2, sw);
            const angle = endpoints ? Math.atan2(endpoints.p2.y - endpoints.p1.y, endpoints.p2.x - endpoints.p1.x) : 0;
            const rotationHandle = { x: cx + Math.sin(angle) * 24 / zoom, y: cy - Math.cos(angle) * 24 / zoom };

            return (
              <g
                key={sh.id}
                data-studio-item="true"
                opacity={sh.opacity ?? 1}
                transform={endpoints ? undefined : transform}
                className={`studio-svg-item ${editable && !locked ? 'is-draggable' : ''}${endpoints ? ' studio-line-shape' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'shape', id: sh.id }, 'shapes', () => {
                    if (endpoints) return e.isPrimary ? startLineDrag(e, sh, 'move') : null;
                    const pt = svgCoords(e.clientX, e.clientY);
                    return { kind: 'box', target: 'shape', mode: 'move', id: sh.id, startX: pt.x, startY: pt.y, origX: sh.x, origY: sh.y, origW: sh.w, origH: sh.h, basePlan: activePlan, changed: false };
                  })
                }
              >
                {sh.kind === 'ellipse' ? (
                  <ellipse cx={cx} cy={cy} rx={sh.w / 2} ry={sh.h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />
                ) : sh.kind === 'diamond' ? (
                  <polygon points={`${cx},${sh.y} ${sh.x + sh.w},${cy} ${cx},${sh.y + sh.h} ${sh.x},${cy}`} fill={fill} stroke={stroke} strokeWidth={sw} />
                ) : endpoints ? (
                  <>
                    <line x1={endpoints.p1.x} y1={endpoints.p1.y} x2={endpoints.p2.x} y2={endpoints.p2.y} stroke="transparent" strokeWidth={Math.max(lineWidth, 14 / zoom)} />
                    <line x1={endpoints.p1.x} y1={endpoints.p1.y} x2={endpoints.p2.x} y2={endpoints.p2.y} stroke={stroke} strokeWidth={lineWidth} strokeDasharray={lineDashArray(sh.lineStyle, lineWidth)} />
                    {sh.kind === 'arrow' && <polygon points={arrowHeadPoints(endpoints.p1, endpoints.p2, lineWidth).map(p => `${p.x},${p.y}`).join(' ')} fill={stroke} />}
                    {sh.arrowStart && <polygon points={arrowHeadPoints(endpoints.p2, endpoints.p1, lineWidth).map(p => `${p.x},${p.y}`).join(' ')} fill={stroke} />}
                  </>
                ) : (
                  <rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.kind === 'roundRect' ? 8 : 0} fill={fill} stroke={stroke} strokeWidth={sw} />
                )}
                {sh.label && (
                  <text x={cx} y={cy} transform={endpoints ? transform : undefined} dominantBaseline="central" textAnchor="middle" fill={sh.textColor || '#1E293B'} fontFamily={sh.fontFamily || 'Segoe UI'} fontSize={sh.fontSize || 12} fontWeight={600}
                    onDoubleClick={e => {
                      e.stopPropagation();
                      if (activeTool !== 'select' || !guardLayer('shapes')) return;
                      e.preventDefault();
                      setInlineEdit({ kind: 'shape', id: sh.id, text: sh.label!, x: sh.x, y: cy - 13, w: sh.w, h: 26 });
                    }}>
                    {sh.label}
                  </text>
                )}
                {selected && editable && !locked && activeTool === 'select' && endpoints && (
                  <g className="studio-line-handles">
                    <line x1={cx} y1={cy} x2={rotationHandle.x} y2={rotationHandle.y} stroke="#2563EB" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                    {([
                      { mode: 'start', point: endpoints.p1, label: 'Ajustar início da linha' },
                      { mode: 'end', point: endpoints.p2, label: 'Ajustar fim da linha' },
                      { mode: 'rotate', point: rotationHandle, label: 'Girar linha' },
                    ] as const).map(({ mode, point, label }) => (
                      <circle
                        key={mode}
                        cx={point.x}
                        cy={point.y}
                        r={(mode === 'rotate' ? 5 : 4) / zoom}
                        fill="#FFFFFF"
                        stroke="#2563EB"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        className={mode === 'rotate' ? 'studio-line-rotate' : 'studio-line-end'}
                        onPointerDown={e => {
                          if (e.button !== 0 || !e.isPrimary) return;
                          e.stopPropagation();
                          e.preventDefault();
                          dragRef.current = startLineDrag(e, sh, mode);
                          svgRef.current?.setPointerCapture?.(e.pointerId);
                        }}
                      >
                        <title>{t(label)}</title>
                      </circle>
                    ))}
                  </g>
                )}
                {selected && editable && !locked && !endpoints && (
                  <rect
                    x={sh.x + sh.w - 5}
                    y={sh.y + sh.h - 5}
                    width={10}
                    height={10}
                    rx={2}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    className="studio-resize-nwse"
                    onPointerDown={e => {
                      e.stopPropagation();
                      const pt = svgCoords(e.clientX, e.clientY);
                      dragRef.current = { kind: 'box', target: 'shape', mode: 'se', id: sh.id, startX: pt.x, startY: pt.y, origX: sh.x, origY: sh.y, origW: sh.w, origH: sh.h, basePlan: activePlan, changed: false };
                      svgRef.current?.setPointerCapture?.(e.pointerId);
                    }}
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'texts') {
      const locked = isLayerLocked(doc, 'texts');
      return (
        <g key="layer-texts" className="studio-layer-texts">
          {(doc.annotations ?? []).map((note: TimelineAnnotation) => {
            if (!isIsoDate(note.date)) return null;
            const x = xPos(note.date);
            const y = bodyTop + Math.max(0, Math.min(1, note.y)) * Math.max(100, svgH - bodyTop - 28);
            const selected = isSelected('text', note.id);
            const boxW = Math.max(96, note.text.length * ((note.fontSize || 12) * 0.6) + 18);
            const boxH = Math.max(24, (note.fontSize || 12) * 1.9);

            return (
              <g
                key={note.id}
                data-studio-item="true"
                opacity={note.opacity ?? 1}
                className={`studio-svg-item ${editable && !locked ? 'is-draggable' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'text', id: note.id }, 'texts', () => {
                    const pt = svgCoords(e.clientX, e.clientY);
                    return { kind: 'text', id: note.id, startX: pt.x, startY: pt.y, baseDate: note.date, baseFracY: note.y, basePlan: activePlan, changed: false };
                  })
                }
                onDoubleClick={e => {
                  e.stopPropagation();
                  if (activeTool !== 'select' || !guardLayer('texts')) return;
                  e.preventDefault();
                  setInlineEdit({ kind: 'text', id: note.id, text: note.text, x, y: y - 16, w: boxW, h: boxH });
                }}
              >
                {(note.backgroundColor && note.backgroundColor !== 'transparent') || selected ? (
                  <rect
                    x={x - 6}
                    y={y - 16}
                    width={boxW}
                    height={boxH}
                    rx={4}
                    fill={note.backgroundColor && note.backgroundColor !== 'transparent' ? note.backgroundColor : 'rgba(255,255,255,0.86)'}
                    stroke={selected ? '#2563EB' : note.borderColor || '#CBD5E1'}
                    strokeWidth={selected ? 1.5 : note.borderWidth ?? 1}
                  />
                ) : null}
                <text
                  x={x}
                  y={y}
                  fill={note.color || '#1E293B'}
                  fontFamily={note.fontFamily || 'Segoe UI'}
                  fontSize={note.fontSize || 12}
                  fontWeight={note.fontWeight === 'bold' ? 700 : 500}
                >
                  {note.text}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'images') {
      const locked = isLayerLocked(doc, 'images');
      return (
        <g key="layer-images" className="studio-layer-images">
          {studio.images.map((img: StudioImage) => {
            const selected = isSelected('image', img.id);
            return (
              <g
                key={img.id}
                data-studio-item="true"
                opacity={img.opacity ?? 1}
                className={`studio-svg-item ${editable && !locked ? 'is-draggable' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'image', id: img.id }, 'images', () => {
                    const pt = svgCoords(e.clientX, e.clientY);
                    return { kind: 'box', target: 'image', mode: 'move', id: img.id, startX: pt.x, startY: pt.y, origX: img.x, origY: img.y, origW: img.w, origH: img.h, basePlan: activePlan, changed: false };
                  })
                }
              >
                <image href={img.data} x={img.x} y={img.y} width={img.w} height={img.h} preserveAspectRatio="xMidYMid meet" />
                {(selected || (img.borderWidth ?? 0) > 0) && (
                  <rect x={img.x} y={img.y} width={img.w} height={img.h} fill="none" stroke={selected ? '#2563EB' : img.borderColor || '#CBD5E1'} strokeWidth={selected ? 2 : img.borderWidth ?? 1} />
                )}
                {selected && editable && !locked && (
                  <rect
                    x={img.x + img.w - 5}
                    y={img.y + img.h - 5}
                    width={10}
                    height={10}
                    rx={2}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    className="studio-resize-nwse"
                    onPointerDown={e => {
                      e.stopPropagation();
                      const pt = svgCoords(e.clientX, e.clientY);
                      dragRef.current = { kind: 'box', target: 'image', mode: 'se', id: img.id, startX: pt.x, startY: pt.y, origX: img.x, origY: img.y, origW: img.w, origH: img.h, basePlan: activePlan, changed: false };
                      svgRef.current?.setPointerCapture?.(e.pointerId);
                    }}
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    }

    if (key === 'tables') {
      const locked = isLayerLocked(doc, 'tables');
      return (
        <g key="layer-tables" className="studio-layer-tables">
          {studio.tables.map((tbl: StudioTable) => {
            const selected = isSelected('table', tbl.id);
            const totalRows = 1 + tbl.rows.length;
            const colW = tbl.w / Math.max(1, tbl.headers.length);
            const cellH = tbl.h / Math.max(1, totalRows);
            const borderColor = tbl.borderColor || '#CBD5E1';
            const headerBg = tbl.headerBg || '#1B3584';
            const fs = tbl.fontSize ?? 11;

            return (
              <g
                key={tbl.id}
                data-studio-item="true"
                opacity={tbl.opacity ?? 1}
                className={`studio-svg-item ${editable && !locked ? 'is-draggable' : ''}`}
                onPointerDown={e =>
                  startMultiOrSingleDrag(e, { kind: 'table', id: tbl.id }, 'tables', () => {
                    const pt = svgCoords(e.clientX, e.clientY);
                    return { kind: 'box', target: 'table', mode: 'move', id: tbl.id, startX: pt.x, startY: pt.y, origX: tbl.x, origY: tbl.y, origW: tbl.w, origH: tbl.h, basePlan: activePlan, changed: false };
                  })
                }
              >
                <rect x={tbl.x} y={tbl.y} width={tbl.w} height={tbl.h} rx={4} fill="#FFFFFF" stroke={selected ? '#2563EB' : borderColor} strokeWidth={selected ? 2 : 1.2} />
                <rect x={tbl.x} y={tbl.y} width={tbl.w} height={cellH} rx={3} fill={headerBg} />
                {tbl.headers.map((h, ci) => (
                  <g
                    key={ci}
                    onDoubleClick={e => {
                      e.stopPropagation();
                      if (!guardLayer('tables')) return;
                      e.preventDefault();
                      setInlineEdit({ kind: 'cell', tableId: tbl.id, row: -1, col: ci, text: h, x: tbl.x + ci * colW, y: tbl.y, w: colW, h: cellH });
                    }}
                  >
                    <text x={tbl.x + ci * colW + 8} y={tbl.y + cellH / 2} dominantBaseline="central" fill="#FFFFFF" fontSize={fs} fontWeight={700}>
                      {h}
                    </text>
                  </g>
                ))}
                {tbl.rows.map((r, ri) => (
                  <g key={ri}>
                    <line x1={tbl.x} y1={tbl.y + (ri + 1) * cellH} x2={tbl.x + tbl.w} y2={tbl.y + (ri + 1) * cellH} stroke={borderColor} strokeWidth={0.8} />
                    {r.map((cell, ci) => (
                      <g
                        key={ci}
                        onDoubleClick={e => {
                          e.stopPropagation();
                          if (!guardLayer('tables')) return;
                          e.preventDefault();
                          setInlineEdit({ kind: 'cell', tableId: tbl.id, row: ri, col: ci, text: cell, x: tbl.x + ci * colW, y: tbl.y + (ri + 1) * cellH, w: colW, h: cellH });
                        }}
                      >
                        <rect x={tbl.x + ci * colW} y={tbl.y + (ri + 1) * cellH} width={colW} height={cellH} fill="transparent" />
                        <text x={tbl.x + ci * colW + 8} y={tbl.y + (ri + 1) * cellH + cellH / 2} dominantBaseline="central" fill="#1E293B" fontSize={fs}>
                          {cell}
                        </text>
                      </g>
                    ))}
                  </g>
                ))}
                {tbl.headers.slice(1).map((_, ci) => (
                  <line key={ci} x1={tbl.x + (ci + 1) * colW} y1={tbl.y} x2={tbl.x + (ci + 1) * colW} y2={tbl.y + tbl.h} stroke={borderColor} strokeWidth={0.8} />
                ))}
                {selected && editable && !locked && (
                  <rect
                    x={tbl.x + tbl.w - 5}
                    y={tbl.y + tbl.h - 5}
                    width={10}
                    height={10}
                    rx={2}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    className="studio-resize-nwse"
                    onPointerDown={e => {
                      e.stopPropagation();
                      const pt = svgCoords(e.clientX, e.clientY);
                      dragRef.current = { kind: 'box', target: 'table', mode: 'se', id: tbl.id, startX: pt.x, startY: pt.y, origX: tbl.x, origY: tbl.y, origW: tbl.w, origH: tbl.h, basePlan: activePlan, changed: false };
                      svgRef.current?.setPointerCapture?.(e.pointerId);
                    }}
                  />
                )}
              </g>
            );
          })}
        </g>
      );
    }

    return null;
  };

  const commitInlineEdit = () => {
    if (!inlineEdit || !editable) return;
    const trimmed = inlineEdit.text.trim();
    if (trimmed) {
      if (inlineEdit.kind === 'component') {
        const next = { ...activePlan, document: { ...doc, components: doc.components.map(c => (c.id === inlineEdit.id ? { ...c, name: trimmed } : c)) } };
        onCommitPlan(next, 'Componente renomeado');
      } else if (inlineEdit.kind === 'activity') {
        const next = { ...activePlan, document: { ...doc, activities: doc.activities.map(a => (a.id === inlineEdit.id ? { ...a, name: trimmed } : a)) } };
        onCommitPlan(next, 'Atividade renomeada');
      } else if (inlineEdit.kind === 'text') {
        const next = { ...activePlan, document: { ...doc, annotations: (doc.annotations ?? []).map(n => (n.id === inlineEdit.id ? { ...n, text: trimmed } : n)) } };
        onCommitPlan(next, 'Texto editado');
      } else if (inlineEdit.kind === 'event') {
        const next = { ...plan, document: { ...doc, events: doc.events.map(event => event.id === inlineEdit.id ? { ...event, label: trimmed } : event) } };
        onCommitPlan(next, 'Marco atualizado');
      } else if (inlineEdit.kind === 'shape') {
        onCommitPlan(updateStudioShape(plan, inlineEdit.id, { label: trimmed }), 'Forma atualizada');
      } else if (inlineEdit.kind === 'plan') {
        if (trimmed !== activePlan.name) {
          onCommitPlan({ ...activePlan, name: trimmed }, 'Plano renomeado');
        }
      } else if (inlineEdit.kind === 'cell') {
        onUpdateTableCell(inlineEdit.tableId, inlineEdit.row, inlineEdit.col, trimmed);
      }
    }
    setInlineEdit(null);
  };

  const backgroundVisible = isLayerVisible(doc, 'background');
  const connectBox = connectFromId ? itemBoxes.get(connectFromId) : undefined;
  const selectedLine = editable && activeTool === 'select' && selection.length === 1 &&
    isLayerVisible(doc, 'shapes') && !isLayerLocked(doc, 'shapes') &&
    studio.shapes.some(shape => shape.id === selection[0].id && selection[0].kind === 'shape' && isLineShape(shape));

  return (
    <div
      className={`studio-canvas-area tool-${activeTool}`}
      onDragOver={e => { if (editable) e.preventDefault(); }}
      onDrop={handleDropFromPanel}
    >
      <div className="studio-canvas-hint-bar">
        {connectFromId ? (
          <span>{t('Clique em outro elemento para conectar')}</span>
        ) : activeTool === 'marquee' ? (
          <span>{t('Arraste para selecionar múltiplos elementos.')}</span>
        ) : activeTool === 'pan' ? (
          <span>{t('Arraste para mover a área visualizada.')}</span>
        ) : activeTool === 'connect' ? (
          <span>{t('Clique na origem e depois no destino para criar uma dependência.')}</span>
        ) : isLineTool(activeTool) ? (
          <span>{t('Clique no plano para inserir a linha.')}</span>
        ) : selectedLine ? (
          <span>{t('Arraste a linha para mover, as pontas para ajustar e a alça central para girar.')}</span>
        ) : ['text', 'rect', 'ellipse', 'diamond', 'table'].includes(activeTool) ? (
          <span>{t('Clique no cronograma para inserir {0}.', [activeTool])}</span>
        ) : null}
      </div>

      <div
        ref={scrollRef}
        className="studio-canvas-scroll"
        onScroll={emitViewport}
        onWheel={e => {
          if (e.ctrlKey) {
            e.preventDefault();
          }
        }}
      >
        <div className="studio-canvas-stage" style={{ width: Math.round(svgW * zoom), height: Math.round(svgH * zoom) }}>
          <svg
            ref={svgRef}
            className="studio-svg"
            viewBox={`0 0 ${svgW} ${svgH}`}
            width={Math.round(svgW * zoom)}
            height={Math.round(svgH * zoom)}
            onPointerDownCapture={handleLineInsert}
            onPointerDown={handleSvgPointerDown}
            onDoubleClick={handleCanvasDoubleClick}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={cancelLocalDrag}
            onLostPointerCapture={cancelLocalDrag}
          >
            <defs>
              <linearGradient id={`${drawingId}-header-grad`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={bg.headerColor || '#152D83'} />
                <stop offset="100%" stopColor={shadeColor(bg.headerColor || '#1B3584', 0.14)} />
              </linearGradient>
              <filter id={`${drawingId}-shadow`} x="-10%" y="-20%" width="120%" height="160%">
                <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#0F172A" floodOpacity="0.12" />
              </filter>
              <marker id={`${drawingId}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
              </marker>
            </defs>

            {/* Background layer */}
            <rect width={svgW} height={svgH} fill={backgroundVisible ? bg.color || '#FFFFFF' : '#FFFFFF'} />

            {/* Top Stellantis header band + Left metadata (Logo, Responsável, Update) */}
            {(() => {
              const logoW = Math.max(60, Math.min(panelW - 16, 224));
              const logoH = Math.min(52, Math.round(logoW / 3.6));
              const logoX = Math.round((panelW - logoW) / 2);
              const logoY = 6;
              return (
                <>
                  <rect x={0} y={0} width={panelW} height={axisBottom} fill="#FFFFFF" />
                  <line x1={0} y1={axisBottom} x2={panelW} y2={axisBottom} stroke="#E2E8F0" strokeWidth={1} />
                  <image href="/assets/logo-stellantis.png" x={logoX} y={logoY} width={logoW} height={logoH} preserveAspectRatio="xMidYMid meet" />
                  <text className="studio-meta-responsible" x={12} y={logoY + logoH + 14} fill="#334155" fontSize={fs(10.5)}>
                    <tspan fontWeight={700} fill="#152D83">{translate(chartLocale, 'Responsável:')}</tspan>{' '}
                    {fitLeftText(doc.meta.responsible || '—', fs(10.5), 92)}
                  </text>
                  <text className="studio-meta-update" x={12} y={logoY + logoH + 29} fill="#334155" fontSize={fs(10.5)}>
                    <tspan fontWeight={700} fill="#152D83">{translate(chartLocale, 'Update:')}</tspan>{' '}
                    {fitLeftText(doc.meta.lastUpdate || '—', fs(10.5), 72)}
                  </text>
                </>
              );
            })()}
            <g
              className="studio-plan-title"
              style={{ cursor: editable && activeTool === 'select' ? 'text' : undefined }}
              onDoubleClick={e => {
                e.stopPropagation();
                if (!editable || activeTool !== 'select') return;
                e.preventDefault();
                const w = Math.min(Math.max(240, activePlan.name.length * fs(11) + 48), Math.max(160, chartW - 88));
                const h = Math.min(headerH - 8, 34);
                setInlineEdit({
                  kind: 'plan',
                  text: activePlan.name,
                  x: panelW + (chartW - w) / 2,
                  y: Math.max(4, (headerH - h) / 2),
                  w,
                  h,
                });
              }}
            >
              <title>{editable ? t('Duplo clique para editar o nome do programa') : activePlan.name}</title>
              <rect x={panelW} y={0} width={chartW} height={headerH} fill={`url(#${drawingId}-header-grad)`} />
              <polygon points={`${svgW - 58},0 ${svgW - 44},0 ${svgW - 62},${headerH} ${svgW - 76},${headerH}`} fill="rgba(255,255,255,0.22)" />
              <polygon points={`${svgW - 32},0 ${svgW - 18},0 ${svgW - 36},${headerH} ${svgW - 50},${headerH}`} fill="rgba(255,255,255,0.22)" />
              <text x={panelW + chartW / 2} y={headerH / 2} dominantBaseline="central" textAnchor="middle" fill="#FFFFFF" fontSize={fs(17)} fontWeight={700} letterSpacing="0.3px">
                {activePlan.name}
              </text>
            </g>

            {/* Year headers */}
            {years.map(({ year, dates }) => {
              const left = panelW + ((dates[0].date - chartStart) / (chartEnd - chartStart)) * chartW;
              const right = panelW + ((dates[dates.length - 1].next - chartStart) / (chartEnd - chartStart)) * chartW;
              return (
                <g key={year}>
                  <rect x={left} y={headerH} width={Math.max(1, right - left)} height={yearH} fill="#EEF2F8" stroke="#CBD5E1" strokeWidth={0.8} />
                  <text x={(left + right) / 2} y={headerH + yearH / 2} dominantBaseline="central" textAnchor="middle" fill="#152D83" fontSize={fs(12)} fontWeight={700}>
                    {year}
                  </text>
                </g>
              );
            })}

            {/* Month / week columns & grid */}
            {ticks.map((tick, index) => {
              const left = panelW + ((tick.date - chartStart) / (chartEnd - chartStart)) * chartW;
              const right = panelW + ((tick.next - chartStart) / (chartEnd - chartStart)) * chartW;
              const colW = Math.max(1, right - left);
              const altFill = backgroundVisible && bg.stripedMonths !== false && index % 2 === 1 ? '#F8FAFC' : 'transparent';
              return (
                <g key={tick.date}>
                  <rect x={left} y={axisBottom} width={colW} height={svgH - axisBottom} fill={altFill} />
                  <rect x={left} y={headerH + yearH} width={colW} height={monthH} fill="#FFFFFF" stroke="#E2E8F0" strokeWidth={0.7} />
                  {backgroundVisible && bg.showGrid !== false && (
                    <line x1={left} y1={axisBottom} x2={left} y2={svgH} stroke={bg.gridColor || '#E2E8F0'} strokeWidth={0.7} />
                  )}
                  <text x={(left + right) / 2} y={headerH + yearH + monthH / 2} dominantBaseline="central" textAnchor="middle" fill="#475569" fontSize={fs(11)} fontWeight={600}>
                    {tick.label}
                  </text>
                </g>
              );
            })}

            {/* Milestone band */}
            <rect x={panelW} y={axisBottom} width={chartW} height={bodyTop - axisBottom} fill="rgba(248, 250, 252, 0.55)" />
            <line x1={0} y1={bodyTop} x2={svgW} y2={bodyTop} stroke="#E2E8F0" strokeWidth={1} />
            <line x1={panelW} y1={milestoneLineY} x2={svgW} y2={milestoneLineY} stroke="#CBD5E1" strokeWidth={1} />

            {/* Today vertical indicator */}
            {showToday && (
              <g className="studio-today-line">
                <line x1={todayX} y1={axisBottom + 18} x2={todayX} y2={svgH - 8} stroke="#EF4444" strokeWidth={1.6} strokeDasharray="5 4" />
                <rect x={todayX - 24} y={axisBottom + 3} width={48} height={18} rx={9} fill="#EF4444" />
                <text x={todayX} y={axisBottom + 12} dominantBaseline="central" textAnchor="middle" fill="#FFFFFF" fontSize={10} fontWeight={700}>
                  Today
                </text>
              </g>
            )}

            {/* Group blocks and activity row guides */}
            {rows.map(row => {
              if (row.kind === 'activity') {
                return <line key={row.activity.id} x1={panelW} y1={row.y + row.h} x2={svgW} y2={row.y + row.h} stroke="#F1F5F9" strokeWidth={0.8} pointerEvents="none" />;
              }
              const comp = row.component;
              const selected = isSelected('component', comp.id);
              const fill = comp.color || '#1B3584';
              return (
                <g key={comp.id} data-studio-item="true" className="studio-group-block"
                  onPointerDown={e => {
                    if (e.button !== 0 || activeTool !== 'select') return;
                    e.stopPropagation();
                    onSelect([{ kind: 'component', id: comp.id }]);
                    if (!editable) return;
                    const targets = rows.filter((item): item is Extract<StudioTimelineRow, { kind: 'component' }> => item.kind === 'component')
                      .map(item => ({ id: item.component.id, y: item.labelY }));
                    dragRef.current = { kind: 'component', id: comp.id, startY: svgCoords(e.clientX, e.clientY).y, basePlan: activePlan, targets, changed: false };
                  }}
                  onDoubleClick={e => {
                    e.stopPropagation();
                    if (!editable || activeTool !== 'select') return;
                    e.preventDefault();
                    setInlineEdit({ kind: 'component', id: comp.id, text: comp.name, x: 12, y: row.labelY - 13, w: panelW - 24, h: 26 });
                  }}>
                  <title>{comp.name}</title>
                  <rect x={12} y={row.y + 3} width={panelW - 24} height={row.h - 6} rx={3} fill={fill} stroke={selected ? "#2563EB" : undefined} strokeWidth={selected ? 2 : 0} />
                  <text x={panelW / 2} y={row.labelY} dominantBaseline="central" textAnchor="middle" fill={contrastTextColor(fill)} fontSize={fs(12)} fontWeight={700}>
                    {fitLeftText(comp.name, fs(12), 36)}
                  </text>
                </g>
              );
            })}

            {/* Divider between left column and timeline */}
            <line x1={panelW} y1={headerH} x2={panelW} y2={svgH} stroke="#CBD5E1" strokeWidth={1.2} />
            {editable && (
              <rect
                x={panelW - 4}
                y={axisBottom}
                width={8}
                height={svgH - axisBottom}
                fill="transparent"
                className="studio-resize-ew"
                onPointerDown={e => {
                  e.stopPropagation();
                  dragRef.current = { kind: 'panel-resize', startX: svgCoords(e.clientX, e.clientY).x, baseW: panelW, basePlan: activePlan };
                  svgRef.current?.setPointerCapture?.(e.pointerId);
                }}
              />
            )}

            {/* Dynamic user-ordered layers (bottom-to-top in array order reversed so index 0 is topmost!) */}
            {[...layers].reverse().map(layer => renderLayer(layer.key))}

            {/* Top-left Legend box (draggable & resizable with mouse) */}
            {showCanvasLegend && (() => {
              const lx = legendX;
              const ly = legendY;
              const lw = legendW;
              const headerBandH = Math.round(18 * legendScale);
              const lFont = Math.round(9.8 * legendScale * 10) / 10;
              const swW = Math.round(12 * legendScale);
              const swH = Math.round(9 * legendScale);
              return (
                <g
                  data-studio-item="true"
                  className="studio-canvas-legend"
                  style={{ cursor: editable ? 'grab' : onOpenLegend ? 'pointer' : 'default' }}
                  onPointerDown={e => {
                    if (e.button !== 0 || activeTool === 'pan' || activeTool === 'marquee') return;
                    e.stopPropagation();
                    setLegendSelected(true);
                    onSelect([]);
                    if (!editable) return;
                    const pt = svgCoords(e.clientX, e.clientY);
                    dragRef.current = {
                      kind: 'legend',
                      mode: 'move',
                      startX: pt.x,
                      startY: pt.y,
                      origX: lx,
                      origY: ly,
                      origW: lw,
                      origScale: legendScale,
                      basePlan: activePlan,
                      changed: false,
                    };
                    svgRef.current?.setPointerCapture?.(e.pointerId);
                  }}
                  onDoubleClick={e => {
                    e.stopPropagation();
                    onOpenLegend?.();
                  }}
                >
                  <title>{t('Arraste para mover ou redimensionar; duplo clique para editar')}</title>
                  <rect
                    x={lx}
                    y={ly}
                    width={lw}
                    height={legendBoxH}
                    rx={6}
                    fill="#FFFFFF"
                    stroke={legendSelected && editable ? '#2563EB' : '#CBD5E1'}
                    strokeWidth={legendSelected && editable ? 1.8 : 1}
                    filter={`url(#${drawingId}-shadow)`}
                  />
                  <path d={`M ${lx} ${ly + 6} a 6 6 0 0 1 6 -6 h ${lw - 12} a 6 6 0 0 1 6 6 v ${headerBandH - 6} h -${lw} z`} fill="#EEF2F8" />
                  <line x1={lx} y1={ly + headerBandH} x2={lx + lw} y2={ly + headerBandH} stroke="#CBD5E1" strokeWidth={0.8} />
                  <text x={lx + lw / 2} y={ly + headerBandH / 2} dominantBaseline="central" textAnchor="middle" fill="#152D83" fontSize={lFont} fontWeight={700}>
                    {fitLeftText(legendTitle, lFont, 24, lw)}
                  </text>
                  {legendItems.map((item, idx) => {
                    const rowY = ly + legendHeaderH + idx * legendRowH;
                    return (
                      <g key={item.key}>
                        <rect x={lx + 8} y={rowY + Math.max(1, (legendRowH - swH) / 2)} width={swW} height={swH} rx={2.5} fill={item.fill} stroke={item.stroke} strokeWidth={1.1} />
                        <text x={lx + 14 + swW} y={rowY + legendRowH / 2} dominantBaseline="central" fill="#1E293B" fontSize={lFont} fontWeight={600}>
                          {fitLeftText(item.label, lFont, 22 + swW, lw)}
                        </text>
                      </g>
                    );
                  })}
                  {legendSelected && editable && (
                    <rect
                      x={lx + lw - 6}
                      y={ly + legendBoxH - 6}
                      width={10}
                      height={10}
                      rx={2}
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      className="studio-resize-nwse"
                      onPointerDown={e => {
                        e.stopPropagation();
                        const pt = svgCoords(e.clientX, e.clientY);
                        dragRef.current = {
                          kind: 'legend',
                          mode: 'se',
                          startX: pt.x,
                          startY: pt.y,
                          origX: lx,
                          origY: ly,
                          origW: lw,
                          origScale: legendScale,
                          basePlan: activePlan,
                          changed: false,
                        };
                        svgRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                    />
                  )}
                </g>
              );
            })()}

            {/* Live connection preview line */}
            {connectBox && hoverPointer && (
              <line
                x1={connectBox.x + connectBox.w}
                y1={connectBox.y + connectBox.h / 2}
                x2={hoverPointer.x}
                y2={hoverPointer.y}
                stroke="#2563EB"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}

            {/* Marquee selection rectangle */}
            {marqueeBox && (
              <rect
                x={marqueeBox.x}
                y={marqueeBox.y}
                width={marqueeBox.w}
                height={marqueeBox.h}
                fill="rgba(37, 99, 235, 0.12)"
                stroke="#2563EB"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}

            {/* Drag date/duration tooltip */}
            {tooltip && (
              <g className="studio-svg-tooltip">
                <rect x={tooltip.x - 62} y={tooltip.y - 14} width={124} height={22} rx={5} fill="#0F172A" />
                <text x={tooltip.x} y={tooltip.y - 3} dominantBaseline="central" textAnchor="middle" fill="#FFFFFF" fontSize={10.5} fontWeight={600}>
                  {tooltip.text}
                </text>
              </g>
            )}
          </svg>

          {/* Floating quick actions for selected Legend box */}
          {showCanvasLegend && legendSelected && editable && !inlineEdit && (
            <StudioLegendFloatingActions
              left={Math.max(8, Math.min(svgW * zoom - 136, legendX * zoom))}
              top={Math.max(8, legendY * zoom - 38)}
              hasCustomBox={hasCustomLegendBox}
              onOpenLegend={onOpenLegend}
              onResetPosition={() => {
                const nextLegend = { ...plan.document.meta.legend };
                delete (nextLegend as Record<string, unknown>).box;
                onCommitPlan(
                  { ...plan, document: { ...plan.document, meta: { ...plan.document.meta, legend: nextLegend } } },
                  'Posição da legenda restaurada',
                );
              }}
              onHideLegend={() => {
                const nextLegend = { ...(plan.document.meta.legend ?? {}), hidden: true };
                setLegendSelected(false);
                onCommitPlan(
                  { ...plan, document: { ...plan.document, meta: { ...plan.document.meta, legend: nextLegend } } },
                  'Legenda ocultada',
                );
              }}
            />
          )}

          {/* Contextual floating quick-action bar for single selected element */}
          {singleSelected && floatingBox && editable && !inlineEdit && ['event', 'activity', 'component', 'shape', 'text', 'image', 'table'].includes(singleSelected.kind) && (
            <div
              className="studio-floating-actions"
              role={selectedActivity || selectedComponent || selectedEvent ? 'toolbar' : undefined}
              aria-label={selectedActivity ? t('Barra da atividade') : selectedComponent ? t('Barra do componente') : selectedEvent ? t('Barra do marco') : undefined}
              style={{
                left: selectedComponent
                  ? Math.max(8, floatingBox.x * zoom)
                  : selectedEvent
                    ? Math.max(8, Math.min(svgW * zoom - 330, floatingBox.x * zoom - 100))
                    : Math.max(8, Math.min(svgW * zoom - (selectedActivity ? 330 : 210), floatingBox.x * zoom)),
                top: singleSelected.kind === 'activity' || singleSelected.kind === 'component'
                  ? (floatingBox.y + floatingBox.h) * zoom + 8
                  : singleSelected.kind === 'event'
                    ? (floatingBox.y + floatingBox.h) * zoom + (selectedEvent?.labelPosition === 'below' ? 28 : 10)
                    : Math.max(8, floatingBox.y * zoom - 42),
              }}
              onPointerDown={e => e.stopPropagation()}
            >
              {selectedActivity ? <StudioActivityToolbar key={selectedActivity.id}
                items={props.activityToolbarItems ?? DEFAULT_ACTIVITY_TOOLS}
                locked={isLayerLocked(doc, 'activities')}
                quickEdit={activityQuickEdit}
                onConfigure={() => { setActivityQuickEdit(null); props.onConfigureActivityToolbar?.(); }}
                onCloseQuickEdit={() => setActivityQuickEdit(null)}
                onChangeItems={props.onChangeActivityToolbar}
                onAction={tool => {
                  const { id, componentId } = selectedActivity;
                  if (isActivityQuickEdit(tool)) {
                    setActivityQuickEdit(current => current === tool ? null : tool);
                    return;
                  }
                  setActivityQuickEdit(null);
                  switch (tool) {
                    case 'edit': onEditSelected(); break;
                    case 'duplicate': onDuplicateSelected(); break;
                    case 'connect': onStartConnectFrom(id); break;
                    case 'subordinate': onAddSubordinate(id); break;
                    case 'delete': onDeleteSelected(); break;
                    case 'add': props.onAddActivity?.(componentId); break;
                    case 'hide': props.onUpdateActivity(id, { hidden: true }); break;
                    case 'up': props.onMoveActivity?.(id, -1); break;
                    case 'down': props.onMoveActivity?.(id, 1); break;
                  }
                }}/>
              : selectedComponent ? <StudioComponentToolbar key={selectedComponent.id}
                items={props.componentToolbarItems ?? DEFAULT_COMPONENT_TOOLS}
                locked={isLayerLocked(doc, 'activities')}
                quickEdit={componentQuickEdit}
                onConfigure={() => { setComponentQuickEdit(null); props.onConfigureComponentToolbar?.(); }}
                onCloseQuickEdit={() => setComponentQuickEdit(null)}
                onChangeItems={props.onChangeComponentToolbar}
                onAction={tool => {
                  const { id } = selectedComponent;
                  if (isComponentQuickEdit(tool)) {
                    setComponentQuickEdit(current => current === tool ? null : tool);
                    return;
                  }
                  setComponentQuickEdit(null);
                  switch (tool) {
                    case 'edit': onEditSelected(); break;
                    case 'addActivity': props.onAddActivity?.(id); break;
                    case 'up': props.onMoveComponent?.(id, -1); break;
                    case 'down': props.onMoveComponent?.(id, 1); break;
                    case 'hide': props.onUpdateComponent?.(id, { hidden: !selectedComponent.hidden }); break;
                    case 'delete': onDeleteSelected(); break;
                  }
                }}/>
              : selectedEvent ? <StudioMilestoneToolbar key={selectedEvent.id}
                items={props.milestoneToolbarItems ?? DEFAULT_MILESTONE_TOOLS}
                locked={isLayerLocked(doc, 'milestones')}
                quickEdit={milestoneQuickEdit}
                onConfigure={() => { setMilestoneQuickEdit(null); props.onConfigureMilestoneToolbar?.(); }}
                onCloseQuickEdit={() => setMilestoneQuickEdit(null)}
                onChangeItems={props.onChangeMilestoneToolbar}
                onAction={tool => {
                  const { id } = selectedEvent;
                  if (isMilestoneQuickEdit(tool)) {
                    setMilestoneQuickEdit(current => current === tool ? null : tool);
                    return;
                  }
                  setMilestoneQuickEdit(null);
                  switch (tool) {
                    case 'duplicate': onDuplicateSelected(); break;
                    case 'connect': onStartConnectFrom(id); break;
                    case 'delete': onDeleteSelected(); break;
                  }
                }}/>
              : <>
              <button type="button" onClick={onDuplicateSelected} title={t('Duplicar')}>
                <Copy size={13} />
              </button>
              <button type="button" className="danger" onClick={onDeleteSelected} title={t('Excluir')}>
                <Trash2 size={13} />
              </button>
              </>}
              {selectedActivity && activityQuickEdit === 'progress' && !isLayerLocked(doc, 'activities') && (
                <ActivityProgressSlider key={selectedActivity.id} value={selectedActivity.progress ?? 0}
                  onCommit={progress => props.onUpdateActivity(selectedActivity.id, { progress }, 'Progresso atualizado')}
                  onClose={() => setActivityQuickEdit(null)} />
              )}
              {selectedActivity && activityQuickEdit === 'color' && !isLayerLocked(doc, 'activities') && (
                <div className="studio-floating-palette" role="group" aria-label={t('Cores da legenda')}
                  onKeyDown={event => {
                    if (event.key !== 'Escape') return;
                    event.stopPropagation();
                    setActivityQuickEdit(null);
                  }}>
                  {[
                    { key: 'automatic', label: 'Automática pelo status', fill: '', stroke: '' },
                    ...legend.statuses,
                  ].map(option => (
                    <button type="button" key={option.key}
                      aria-pressed={option.fill ? selectedActivity.fillColor?.toUpperCase() === option.fill && selectedActivity.borderColor?.toUpperCase() === option.stroke : !selectedActivity.fillColor && !selectedActivity.borderColor}
                      onClick={() => {
                        const patch = activityLegendColorPatch(option.fill);
                        if (patch) props.onUpdateActivity(selectedActivity.id, patch, 'Cor alterada');
                        setActivityQuickEdit(null);
                      }}>
                      <span className="studio-activity-color-preview" aria-hidden="true"
                        style={{ background: option.fill || undefined, borderColor: option.stroke || undefined }} />
                      {t(option.label)}
                    </button>
                  ))}
                </div>
              )}
              {selectedActivity && activityQuickEdit && isActivityField(activityQuickEdit) && !isLayerLocked(doc, 'activities') && (
                <StudioActivityQuickEdit
                  key={`${selectedActivity.id}:${activityQuickEdit}`}
                  field={activityQuickEdit}
                  plan={activePlan}
                  activity={selectedActivity}
                  editable={editable}
                  AnchorField={props.AnchorField}
                  onUpdate={(patch, label) => props.onUpdateActivity(selectedActivity.id, patch, label)}
                  onSetDuration={days => props.onSetActivityDuration?.(selectedActivity.id, days)}
                  onStartConnect={() => onStartConnectFrom(selectedActivity.id)}
                  onAddDependency={(toId, type) => props.onAddDependency?.(selectedActivity.id, toId, type)}
                  onDeleteDependency={depId => props.onDeleteDependency?.(depId)}
                  onClose={() => setActivityQuickEdit(null)}
                />
              )}
              {selectedComponent && componentQuickEdit && !isLayerLocked(doc, 'activities') && (
                <StudioComponentQuickEdit
                  key={`${selectedComponent.id}:${componentQuickEdit}`}
                  field={componentQuickEdit}
                  plan={activePlan}
                  component={selectedComponent}
                  editable={editable}
                  onUpdate={(patch, label) => props.onUpdateComponent?.(selectedComponent.id, patch, label)}
                  onClose={() => setComponentQuickEdit(null)}
                />
              )}
              {selectedEvent && milestoneQuickEdit && !isLayerLocked(doc, 'milestones') && (
                <StudioMilestoneQuickEdit
                  key={`${selectedEvent.id}:${milestoneQuickEdit}`}
                  field={milestoneQuickEdit}
                  plan={activePlan}
                  event={selectedEvent}
                  editable={editable}
                  AnchorField={props.AnchorField}
                  onUpdate={(patch, label) => props.onUpdateMilestone?.(selectedEvent.id, patch, label)}
                  onClose={() => setMilestoneQuickEdit(null)}
                />
              )}
            </div>
          )}

          {editable && activeTool === 'select' && editedIcon && iconRow && editedIconDate &&
            isLayerVisible(doc, 'activities') && !isLayerLocked(doc, 'activities') && (
              <ActivityIconEditorModal
                icon={editedIcon}
                date={editedIconDate}
                editable={editable}
                onUpdate={patch => props.onUpdateActivity(iconRow.activity.id, {
                  icons: iconRow.activity.icons?.map(icon => icon.id === editedIcon.id ? { ...icon, ...patch } : icon),
                }, 'Ícone atualizado')}
                onDelete={() => {
                  props.onUpdateActivity(iconRow.activity.id, { icons: iconRow.activity.icons?.filter(icon => icon.id !== editedIcon.id) }, 'Ícone excluído');
                }}
                onClose={() => setIconEdit(null)}
              />
            )}

          {/* Inline text/title/table-cell editor overlay */}
          {inlineEdit && editable && (
            <input
              autoFocus
              className={`studio-inline-editor${inlineEdit.kind === 'plan' ? ' is-plan-title' : ''}`}
              aria-label={t('Editar texto no plano')}
              maxLength={inlineEdit.kind === 'plan' ? 250 : inlineEdit.kind === 'cell' ? (inlineEdit.row < 0 ? 200 : 500) : inlineEdit.kind === 'text' || inlineEdit.kind === 'shape' ? 500 : 300}
              onFocus={e => e.currentTarget.select()}
              style={{
                left: inlineEdit.x * zoom,
                top: inlineEdit.y * zoom,
                width: Math.max(110, inlineEdit.w * zoom),
                height: Math.max(26, inlineEdit.h * zoom),
              }}
              value={inlineEdit.text}
              onChange={e => setInlineEdit({ ...inlineEdit, text: e.target.value })}
              onBlur={commitInlineEdit}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === 'Enter') commitInlineEdit();
                else setInlineEdit(null);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
