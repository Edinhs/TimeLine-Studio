import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent } from 'react';
import { Maximize2, Minimize2, PanelRightOpen } from 'lucide-react';
import type {
  Activity,
  Anchor,
  Plan,
  Program,
  TimelineEvent,
  User,
} from '../../shared/types';
import {
  addStudioAnnotation,
  addStudioDependency,
  addStudioImage,
  addStudioShape,
  addStudioTable,
  addStudioTableCol,
  addStudioTableRow,
  addSubordinateActivity,
  createStudioHistory,
  DEFAULT_STUDIO_LAYERS,
  duplicateActivity,
  duplicateEvent,
  duplicateStudioShape,
  jumpStudioHistory,
  moveMultiSelection,
  pushStudioHistory,
  redoStudioHistory,
  removeStudioAnnotation,
  removeStudioDependency,
  removeStudioImage,
  removeStudioShape,
  removeStudioTable,
  reorderLayers,
  setActivityDurationDays,
  toggleLayerLock,
  toggleLayerVisibility,
  undoStudioHistory,
  updateStudioAnnotation,
  updateStudioBackground,
  updateStudioDependency,
  updateStudioImage,
  updateStudioShape,
  updateStudioTable,
  updateStudioTableCell,
  type MultiSelectionRef,
  type StudioHistoryState,
} from '../../shared/studio-editor';
import { activityLegendColorPatch, activityPresentation } from '../../shared/presentation';
import { editPlanMilestone, isSopMilestone } from '../../shared/milestone-presets';
import { addDays } from '../../shared/time';
import { lineGeometryFromEndpoints } from '../../shared/studio-line';
import { removeReportActivityReferences } from '../../shared/opr';
import { makeId } from '../api';
import { t, type Locale } from '../i18n';
import { Modal } from '../ui';
import { PlanCoverEditor } from '../plan-cover';
import { MilestonePresetDialog } from '../milestone-presets';
import type { ExportFormat } from '../../lib/export';
import type { BuilderSelection } from '../pdp-builder';
import {
  eventDependents,
  moveBuilderActivity,
  moveBuilderComponent,
  orderedBuilderComponents,
  removeBuilderComponent,
} from '../pdp-builder-state';
import { StudioHeader } from './StudioHeader';
import { StudioToolbar } from './StudioToolbar';
import { isLineTool } from './studio-types';
import { StudioCanvas } from './StudioCanvas';
import { ToolbarLayout } from './StudioToolbarLayout';
import { ACTIVITY_TOOLS, ACTIVITY_TOOL_IDS, DEFAULT_ACTIVITY_TOOLS, type ActivityField } from './studio-activity-tools';
import { COMPONENT_TOOLS, COMPONENT_TOOL_IDS, DEFAULT_COMPONENT_TOOLS } from './studio-component-tools';
import { MILESTONE_TOOLS, MILESTONE_TOOL_IDS, DEFAULT_MILESTONE_TOOLS } from './studio-milestone-tools';
import { StudioRightPanel } from './StudioRightPanel';
import { StudioBottomDock } from './StudioBottomDock';
import {
  ActivityEditorModal,
  ComponentEditorModal,
  CustomizeWorkspaceModal,
  LegendModal,
  PlanCatalogModal,
  ShortcutsModal,
} from './StudioPopups';
import { clampStudioPrefs, contrastTextColor, loadStudioPrefs, saveStudioPrefs, type StudioPreferences } from './studio-prefs';
import type {
  StudioAutosaveState,
  StudioResolvedSelection,
  StudioRightTab,
  StudioSelectionItem,
  StudioTool,
  StudioViewportState,
} from './studio-types';

type AnchorFieldProps = { value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string };

export interface PdpStudioEditorProps {
  plan: Plan;
  locale?: Locale;
  plans: Plan[];
  programs?: Program[];
  users?: User[];
  canEdit: boolean;
  editing: boolean;
  lockedByName?: string;
  dirty: boolean;
  busy: boolean;
  exporting: boolean;
  autosaveState: StudioAutosaveState;
  autosaveTime: string;
  initialSelection?: BuilderSelection;
  AnchorField: ComponentType<AnchorFieldProps>;
  onDraftChange: (next: Plan) => void;
  onStartEdit: () => Promise<void>;
  onEndEdit: () => Promise<void>;
  onOpenSaveModal: () => void;
  onBack: () => void;
  onSelectPlan: (planId: string) => void;
  onCreatePlan?: () => void;
  onImportFile?: () => void;
  onExport: (format: ExportFormat | 'opr') => void;
  onNavigateTab: (tab: 'presentation' | 'versions' | 'access') => void;
  onOpenRisks: () => void;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function PdpStudioEditor(props: PdpStudioEditorProps) {
  const {
    plan,
    plans,
    programs = [],
    users = [],
    canEdit,
    editing,
    lockedByName,
    dirty,
    busy,
    exporting,
    autosaveState,
    autosaveTime,
    initialSelection,
    AnchorField,
    onDraftChange,
    onStartEdit,
    onEndEdit,
    onOpenSaveModal,
    onBack,
    onSelectPlan,
    onCreatePlan,
    onImportFile,
    onExport,
    onNavigateTab,
    onOpenRisks,
    onNotify,
  } = props;

  const studioRootRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === studioRootRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullscreen = async () => {
    const root = studioRootRef.current;
    if (!root) return;
    try {
      if (document.fullscreenElement === root) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      onNotify(t('Não foi possível alternar a tela cheia.'), 'error');
    }
  };
  const [prefs, setPrefs] = useState<StudioPreferences>(() => loadStudioPrefs());
  const [viewOnly, setViewOnly] = useState(false);
  const [activeTool, setActiveTool] = useState<StudioTool>('select');
  const [zoom, setZoom] = useState(1);
  const manualZoomRef = useRef(false);
  const setManualZoom = useCallback((nextZoom: number) => {
    manualZoomRef.current = true;
    setZoom(nextZoom);
  }, []);
  const [rightTab, setRightTab] = useState<StudioRightTab>(
    initialSelection?.kind === 'activity' || initialSelection?.kind === 'component' ? 'activities' : 'milestones',
  );
  const [groupMenuOverrides, setGroupMenuOverrides] = useState<Record<string, boolean>>({});
  const isGroupCollapsed = (id: string) => groupMenuOverrides[id] ??
    Boolean(plan.document.components.find(component => component.id === id)?.collapsed);
  const toggleGroupInMenu = (id: string) => {
    const saved = Boolean(plan.document.components.find(component => component.id === id)?.collapsed);
    setGroupMenuOverrides(previous => ({ ...previous, [id]: !(previous[id] ?? saved) }));
    setRightTab('activities');
  };
  const [selection, setSelection] = useState<StudioSelectionItem[]>(() => {
    if (initialSelection?.kind === 'event' && initialSelection.value) return [{ kind: 'event', id: initialSelection.value.id }];
    if (initialSelection?.kind === 'activity' && initialSelection.value) return [{ kind: 'activity', id: initialSelection.value.id }];
    if (initialSelection?.kind === 'component' && initialSelection.value) return [{ kind: 'component', id: initialSelection.value.id }];
    return plan.document.events[0] ? [{ kind: 'event', id: plan.document.events[0].id }] : [];
  });
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<StudioViewportState>({
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: 960,
    clientHeight: 500,
    scrollWidth: 1200,
    scrollHeight: 640,
  });
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 640 });
  const [scrollTarget, setScrollTarget] = useState<{ fx: number; fy: number; seq: number } | null>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [popupEditor, setPopupEditor] = useState<StudioSelectionItem | null>(null);
  const [activityToolbarOpen, setActivityToolbarOpen] = useState(false);
  const [componentToolbarOpen, setComponentToolbarOpen] = useState(false);
  const [milestoneToolbarOpen, setMilestoneToolbarOpen] = useState(false);
  const [activityFieldRequest, setActivityFieldRequest] = useState<{ activityId: string; field: ActivityField }>();
  const [history, setHistory] = useState<StudioHistoryState>(() => createStudioHistory(plan, t('Estado inicial')));
  const planIdRef = useRef(plan.id);
  const autoEditStartedRef = useRef<string>('');
  const splitDragRef = useRef<{ axis: 'width' | 'height'; start: number; origin: number } | null>(null);

  const editable = editing && !viewOnly;

  const updatePrefs = useCallback((next: StudioPreferences) => {
    const clamped = clampStudioPrefs(next);
    setPrefs(clamped);
    saveStudioPrefs(clamped);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.add('argus-studio-active');
    return () => {
      document.body.classList.remove('argus-studio-active');
    };
  }, []);

  useEffect(() => {
    if (planIdRef.current !== plan.id) {
      planIdRef.current = plan.id;
      manualZoomRef.current = false;
      setHistory(createStudioHistory(plan, t('Estado inicial')));
      setSelection(plan.document.events[0] ? [{ kind: 'event', id: plan.document.events[0].id }] : []);
      setPopupEditor(null);
    }
  }, [plan.id]);

  useEffect(() => {
    if (manualZoomRef.current || !viewport.clientWidth || !canvasSize.width) return;
    const fit = Math.max(0.45, Math.min(1.1, Math.floor(((viewport.clientWidth - 28) / canvasSize.width) * 100) / 100));
    setZoom(current => (Math.abs(fit - current) >= 0.02 ? fit : current));
  }, [viewport.clientWidth, canvasSize.width]);

  // Auto-enable editing when opening an available plan so user can manipulate immediately.
  useEffect(() => {
    if (canEdit && !editing && !lockedByName && !busy && !viewOnly && autoEditStartedRef.current !== plan.id) {
      autoEditStartedRef.current = plan.id;
      onStartEdit().catch(() => {});
    }
  }, [plan.id, canEdit, editing, lockedByName, busy, viewOnly]);

  const commitChange = useCallback(
    (next: Plan, label: string) => {
      if (!editable) return;
      setHistory(prev => pushStudioHistory(prev, next, label, makeId()));
      onDraftChange(next);
    },
    [editable, onDraftChange],
  );

  const handleUndo = useCallback(() => {
    if (!editable || !history.past.length) return;
    const nextHist = undoStudioHistory(history);
    setHistory(nextHist);
    onDraftChange(structuredClone(nextHist.present.snapshot));
  }, [editable, history, onDraftChange]);

  const handleRedo = useCallback(() => {
    if (!editable || !history.future.length) return;
    const nextHist = redoStudioHistory(history);
    setHistory(nextHist);
    onDraftChange(structuredClone(nextHist.present.snapshot));
  }, [editable, history, onDraftChange]);

  const handleJumpHistory = (entryId: string) => {
    if (!editable) return;
    const nextHist = jumpStudioHistory(history, entryId);
    setHistory(nextHist);
    onDraftChange(structuredClone(nextHist.present.snapshot));
  };

  const resolvedSelection: StudioResolvedSelection = useMemo(() => {
    const primary = selection[0] ?? null;
    const doc = plan.document;
    return {
      items: selection,
      primary,
      event: primary?.kind === 'event' ? doc.events.find(e => e.id === primary.id) : undefined,
      activity: primary?.kind === 'activity' ? doc.activities.find(a => a.id === primary.id) : undefined,
      component: primary?.kind === 'component' ? doc.components.find(c => c.id === primary.id) : undefined,
      dependency: primary?.kind === 'dependency' ? doc.studio?.dependencies?.find(d => d.id === primary.id) : undefined,
      shape: primary?.kind === 'shape' ? doc.studio?.shapes?.find(s => s.id === primary.id) : undefined,
      text: primary?.kind === 'text' ? doc.annotations?.find(n => n.id === primary.id) : undefined,
      image: primary?.kind === 'image' ? doc.studio?.images?.find(i => i.id === primary.id) : undefined,
      table: primary?.kind === 'table' ? doc.studio?.tables?.find(tbl => tbl.id === primary.id) : undefined,
    };
  }, [selection, plan]);

  const deleteSelection = useCallback(() => {
    if (!editable || !selection.length) return;
    let next = structuredClone(plan);
    for (const item of selection) {
      if (item.kind === 'event') {
        const deps = eventDependents(next, item.id);
        if (deps.length) {
          onNotify(t('Este marco é referência de: ') + deps.join(', '), 'error');
          return;
        }
        next.document.events = next.document.events.filter(e => e.id !== item.id);
      } else if (item.kind === 'activity') {
        next.document.activities = next.document.activities.filter(a => a.id !== item.id);
        removeReportActivityReferences(next.document, item.id);
      } else if (item.kind === 'component') {
        next = removeBuilderComponent(next, item.id);
      } else if (item.kind === 'dependency') {
        next = removeStudioDependency(next, item.id);
      } else if (item.kind === 'shape') {
        next = removeStudioShape(next, item.id);
      } else if (item.kind === 'text') {
        next = removeStudioAnnotation(next, item.id);
      } else if (item.kind === 'image') {
        next = removeStudioImage(next, item.id);
      } else if (item.kind === 'table') {
        next = removeStudioTable(next, item.id);
      }
    }
    setSelection([]);
    commitChange(next, selection.length > 1 ? 'Elementos excluídos' : 'Elemento excluído');
  }, [editable, selection, plan, commitChange, onNotify]);

  const duplicateSelection = useCallback(() => {
    if (!editable || !selection.length) return;
    let next = structuredClone(plan);
    const created: StudioSelectionItem[] = [];
    for (const item of selection) {
      const id = makeId();
      if (item.kind === 'event') {
        next = duplicateEvent(next, item.id, id);
        created.push({ kind: 'event', id });
      } else if (item.kind === 'activity') {
        next = duplicateActivity(next, item.id, id);
        created.push({ kind: 'activity', id });
      } else if (item.kind === 'shape') {
        next = duplicateStudioShape(next, item.id, id);
        created.push({ kind: 'shape', id });
      }
    }
    if (created.length) {
      setSelection(created);
      commitChange(next, 'Elemento duplicado');
    }
  }, [editable, selection, plan, commitChange]);

  const anyModalOpen = presetsOpen || legendOpen || coverOpen || catalogOpen || customizeOpen || shortcutsOpen || activityToolbarOpen || componentToolbarOpen || milestoneToolbarOpen || !!popupEditor;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (anyModalOpen) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (editing) onOpenSaveModal();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelection();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selection.length && editable) {
          event.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (event.key === 'Escape') {
        setConnectFromId(null);
        setActiveTool('select');
        setSelection([]);
        return;
      }
      const keyMap: Record<string, StudioTool> = {
        v: 'select',
        m: 'marquee',
        t: 'text',
        r: 'rect',
        o: 'ellipse',
        l: 'line',
        c: 'connect',
        h: 'pan',
      };
      const tool = keyMap[event.key.toLowerCase()];
      if (tool && !event.ctrlKey && !event.metaKey) {
        setActiveTool(tool);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, duplicateSelection, deleteSelection, selection.length, editable, editing, anyModalOpen, onOpenSaveModal]);

  const handleToggleEditMode = async (edit: boolean) => {
    if (!edit) {
      setViewOnly(true);
      setActiveTool('select');
      setConnectFromId(null);
      return;
    }
    setViewOnly(false);
    if (!editing && canEdit) {
      await onStartEdit();
    }
  };

  const handleFitToScreen = () => {
    manualZoomRef.current = false;
    if (!viewport.clientWidth || !canvasSize.width) {
      setZoom(1);
      return;
    }
    const fit = Math.max(0.45, Math.min(1.1, Math.floor(((viewport.clientWidth - 28) / canvasSize.width) * 100) / 100));
    setZoom(fit);
  };

  const handleInsertAt = (tool: StudioTool, x: number, y: number, date: string, fractionY: number) => {
    if (!editable) return;
    const id = makeId();
    let next = plan;
    let newSel: StudioSelectionItem | null = null;
    if (tool === 'text') {
      next = addStudioAnnotation(plan, { id, text: 'Anotação', date, y: fractionY, color: '#1E293B', fontSize: 13, fontFamily: 'Segoe UI', backgroundColor: '#FFFFFF', borderColor: '#CBD5E1', borderWidth: 1 });
      newSel = { kind: 'text', id };
    } else if (isLineTool(tool)) {
      const left = Math.max(0, Math.min(x - 60, canvasSize.width - 120));
      next = addStudioShape(plan, {
        id,
        kind: tool === 'arrow' ? 'arrow' : 'line',
        ...lineGeometryFromEndpoints({ x: left, y }, { x: left + 120, y }),
        stroke: '#2563EB',
        strokeWidth: 2,
        lineStyle: tool === 'dotted' ? 'dotted' : 'solid',
      });
      newSel = { kind: 'shape', id };
    } else if (tool === 'rect' || tool === 'ellipse' || tool === 'diamond') {
      next = addStudioShape(plan, {
        id,
        kind: tool === 'rect' ? 'roundRect' : tool,
        x: Math.max(20, x - 60),
        y: Math.max(20, y - 24),
        w: 120,
        h: 52,
        fill: '#EFF6FF',
        stroke: '#2563EB',
        strokeWidth: 1.5,
        opacity: 1,
        label: 'Etapa',
      });
      newSel = { kind: 'shape', id };
    } else if (tool === 'table') {
      next = addStudioTable(plan, {
        id,
        title: 'Resumo técnico',
        x: Math.max(40, x - 140),
        y: Math.max(60, y - 50),
        w: 280,
        h: 112,
        headers: ['Item', 'Responsável', 'Status'],
        rows: [['Calibração', 'Engenharia', 'Em dia'], ['Validação', 'Qualidade', 'Planejada']],
        headerBg: '#1B3584',
        borderColor: '#CBD5E1',
        fontSize: 11,
      });
      newSel = { kind: 'table', id };
    }
    if (newSel) {
      setSelection([newSel]);
      commitChange(next, 'Elemento adicionado');
      setActiveTool('select');
    }
  };

  const applyMeta = (patch: Partial<Plan['document']['meta']>, name?: string) => {
    if (!editable) return;
    const next = structuredClone(plan);
    if (name !== undefined) next.name = name;
    Object.assign(next.document.meta, patch);
    commitChange(next, 'Configuração alterada');
  };

  const previewLayout = (layout: Record<string, number> | undefined) => {
    if (!editable) return;
    const next = structuredClone(plan);
    if (layout && Object.keys(layout).length > 0) {
      next.document.meta.layout = layout;
    } else {
      delete next.document.meta.layout;
    }
    onDraftChange(next);
  };

  const commitLayout = (layout: Record<string, number> | undefined, label?: string) => {
    if (!editable) return;
    const next = structuredClone(plan);
    if (layout && Object.keys(layout).length > 0) {
      next.document.meta.layout = layout;
    } else {
      delete next.document.meta.layout;
    }
    commitChange(next, label || 'Dimensões do gráfico alteradas');
  };

  const batchColor = (color: string) => {
    if (!editable || !selection.length) return;
    const next = structuredClone(plan);
    const activityColors = activityLegendColorPatch(color);
    for (const item of selection) {
      if (item.kind === 'activity') {
        const act = next.document.activities.find(a => a.id === item.id);
        if (act && activityColors) Object.assign(act, activityColors);
      } else if (item.kind === 'event') {
        const ev = next.document.events.find(e => e.id === item.id);
        if (ev) ev.lineColor = color;
      } else if (item.kind === 'shape') {
        const sh = next.document.studio?.shapes?.find(s => s.id === item.id);
        if (sh) sh.fill = color;
      } else if (item.kind === 'text') {
        const txt = next.document.annotations?.find(n => n.id === item.id);
        if (txt) txt.color = color;
      } else if (item.kind === 'component') {
        const comp = next.document.components.find(c => c.id === item.id);
        if (comp) comp.color = color;
      }
    }
    commitChange(next, 'Cor alterada');
  };

  const batchOpacity = (opacity: number) => {
    if (!editable || !selection.length) return;
    const next = structuredClone(plan);
    for (const item of selection) {
      if (item.kind === 'activity') {
        const act = next.document.activities.find(a => a.id === item.id);
        if (act) act.opacity = opacity;
      } else if (item.kind === 'event') {
        const ev = next.document.events.find(e => e.id === item.id);
        if (ev) ev.opacity = opacity;
      } else if (item.kind === 'shape') {
        const sh = next.document.studio?.shapes?.find(s => s.id === item.id);
        if (sh) sh.opacity = opacity;
      } else if (item.kind === 'text') {
        const txt = next.document.annotations?.find(n => n.id === item.id);
        if (txt) txt.opacity = opacity;
      } else if (item.kind === 'image') {
        const img = next.document.studio?.images?.find(i => i.id === item.id);
        if (img) img.opacity = opacity;
      } else if (item.kind === 'table') {
        const tbl = next.document.studio?.tables?.find(t => t.id === item.id);
        if (tbl) tbl.opacity = opacity;
      }
    }
    commitChange(next, 'Opacidade ajustada');
  };

  const updateActivity = (id: string, patch: Partial<Activity>, label = 'Atividade atualizada') => {
    const next = structuredClone(plan);
    const activity = next.document.activities.find(item => item.id === id);
    if (activity) {
      Object.assign(activity, patch);
      commitChange(next, label);
    }
  };

  const addActivity = (componentId?: string, date?: string) => {
    if (!editable) return;
    const id = makeId();
    const component = componentId || orderedBuilderComponents(plan)[0]?.id;
    if (!component) return;
    const next = structuredClone(plan);
    const lane = Math.min(100, Math.max(-1, ...next.document.activities.filter(item => item.componentId === component).map(item => item.lane)) + 1);
    const start = date ?? plan.document.meta.chartStart;
    const end = date ? [addDays(date, 7), plan.document.meta.chartEnd].sort()[0] : start;
    next.document.activities.push({
      id, componentId: component, name: 'Nova atividade',
      start: { kind: 'absolute', date: start }, end: { kind: 'absolute', date: end },
      status: 'planned', lane, progress: 0, markers: [], delays: [],
    });
    setSelection([{ kind: 'activity', id }]);
    commitChange(next, 'Atividade criada');
    if (!date) setPopupEditor({ kind: 'activity', id });
  };

  const toolbarActivity = selection.length === 1 ? resolvedSelection.activity : undefined;
  const toolbarText = selection.length === 1 ? resolvedSelection.text : undefined;
  const toolbarShape = selection.length === 1 ? resolvedSelection.shape : undefined;
  const toolbarFont = toolbarActivity
    ? toolbarActivity.textColor ?? contrastTextColor(toolbarActivity.fillColor ?? activityPresentation(plan.document.meta, toolbarActivity.status).fill)
    : toolbarText ? toolbarText.color ?? '#1E293B'
    : toolbarShape?.label ? toolbarShape.textColor ?? '#1E293B' : undefined;

  const updateToolbarFont = (color?: string) => {
    if (toolbarActivity) updateActivity(toolbarActivity.id, { textColor: color }, 'Cor alterada');
    else if (toolbarText) commitChange(updateStudioAnnotation(plan, toolbarText.id, { color }), 'Cor alterada');
    else if (toolbarShape) commitChange(updateStudioShape(plan, toolbarShape.id, { textColor: color }), 'Cor alterada');
  };

  const beginSplitDrag = (axis: 'width' | 'height', event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    splitDragRef.current = {
      axis,
      start: axis === 'width' ? event.clientX : event.clientY,
      origin: axis === 'width' ? prefs.rightPanelWidth : prefs.dockHeight,
    };
  };

  const moveSplitDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = splitDragRef.current;
    if (!drag) return;
    if (drag.axis === 'width') {
      const delta = prefs.rightPanelSide === 'right' ? drag.start - event.clientX : event.clientX - drag.start;
      updatePrefs({ ...prefs, rightPanelWidth: drag.origin + delta });
    } else {
      const delta = drag.start - event.clientY;
      updatePrefs({ ...prefs, dockHeight: drag.origin + delta });
    }
  };

  const endSplitDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!splitDragRef.current) return;
    splitDragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const updateMilestone = (id: string, patch: Partial<TimelineEvent>, label?: string) => {
    try {
      const next = editPlanMilestone(plan, id, patch);
      commitChange(next, label || 'Marco atualizado');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t('Revise a seleção de milestones padrão.'), 'error');
    }
  };

  const deleteMilestone = (id: string) => {
    const deps = eventDependents(plan, id);
    if (deps.length) {
      onNotify(t('Este marco é referência de: ') + deps.join(', '), 'error');
      return;
    }
    const next = structuredClone(plan);
    next.document.events = next.document.events.filter(e => e.id !== id);
    setSelection([]);
    commitChange(next, 'Marco excluído');
  };

  const deleteActivity = (id: string) => {
    const next = structuredClone(plan);
    next.document.activities = next.document.activities.filter(a => a.id !== id);
    removeReportActivityReferences(next.document, id);
    setSelection([]);
    commitChange(next, 'Atividade excluída');
  };

  const sideLeft = prefs.rightPanelSide === 'left';
  const gridTemplateColumns = !prefs.showRightPanel
    ? 'minmax(0, 1fr)'
    : sideLeft
      ? `min(${prefs.rightPanelWidth}px, 32vw) 10px minmax(0, 1fr)`
      : `minmax(0, 1fr) 10px min(${prefs.rightPanelWidth}px, 32vw)`;

  const toggleDockPanel = (panel: keyof StudioPreferences['dockPanels']) => {
    if (!prefs.showBottomDock) {
      updatePrefs({
        ...prefs,
        showBottomDock: true,
        dockPanels: { ...prefs.dockPanels, [panel]: true },
      });
      return;
    }
    const nextDockPanels = { ...prefs.dockPanels, [panel]: !prefs.dockPanels[panel] };
    const anyVisible = nextDockPanels.minimap || nextDockPanels.layers || nextDockPanels.history;
    if (!anyVisible) {
      updatePrefs({ ...prefs, showBottomDock: false });
    } else {
      updatePrefs({ ...prefs, dockPanels: nextDockPanels });
    }
  };

  const popupActivity = popupEditor?.kind === 'activity' ? plan.document.activities.find(a => a.id === popupEditor.id) : undefined;
  const popupComponent = popupEditor?.kind === 'component' ? plan.document.components.find(c => c.id === popupEditor.id) : undefined;

  return (
    <div
      ref={studioRootRef}
      className={`pdp-studio-root studio-theme-${prefs.theme} studio-density-${prefs.density} ${sideLeft ? 'studio-panel-left' : ''}`}
    >
      <StudioHeader
        plan={plan}
        plans={plans}
        canEdit={canEdit}
        editing={editing}
        viewOnly={viewOnly}
        lockedByName={lockedByName}
        dirty={dirty}
        busy={busy}
        exporting={exporting}
        onBack={onBack}
        onOpenCatalog={() => setCatalogOpen(true)}
        onCreatePlan={() => onCreatePlan?.()}
        onOpenCustomize={() => setCustomizeOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onUpdateMeta={applyMeta}
        onToggleEditMode={handleToggleEditMode}
        onEndEdit={onEndEdit}
        onSave={onOpenSaveModal}
        onOpenLegendModal={() => setLegendOpen(true)}
        onOpenCover={() => setCoverOpen(true)}
        onExport={onExport}
        onNavigateTab={onNavigateTab}
        onOpenRisks={onOpenRisks}
      />

      <div className="studio-main-grid" style={{ gridTemplateColumns }}>
        <div className="studio-workspace-col">
          {prefs.showToolbar && (
            <StudioToolbar
              editable={editable}
              activeTool={activeTool}
              zoom={zoom}
              canUndo={history.past.length > 0}
              canRedo={history.future.length > 0}
              hasSelection={selection.length > 0}
              showGrid={plan.document.studio?.background?.showGrid !== false}
              showTodayLine={plan.document.meta.showTodayLine}
              meta={plan.document.meta}
              toolbarItems={prefs.toolbarItems}
              onChangeToolbar={toolbarItems => updatePrefs({ ...prefs, toolbarItems })}
              fontColor={toolbarFont}
              activity={toolbarActivity}
              onChangeFontColor={updateToolbarFont}
              onChangeActivity={patch => { if (toolbarActivity) updateActivity(toolbarActivity.id, patch, 'Cor alterada'); }}
              onSelectTool={tool => {
                setActiveTool(tool);
                if (tool !== 'connect') setConnectFromId(null);
              }}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onZoomChange={setManualZoom}
              onFitToScreen={handleFitToScreen}
              onUploadImage={(name, data) => {
                const id = makeId();
                const next = addStudioImage(plan, { id, name, data, x: 280, y: 140, w: 180, h: 120, opacity: 1 });
                setSelection([{ kind: 'image', id }]);
                commitChange(next, 'Imagem inserida');
              }}
              onUploadError={msg => onNotify(msg, 'error')}
              onToggleGrid={() => commitChange(updateStudioBackground(plan, { showGrid: plan.document.studio?.background?.showGrid === false }), 'Grade alternada')}
              onToggleTodayLine={() => applyMeta({ showTodayLine: !plan.document.meta.showTodayLine })}
              onOpenLegendModal={() => setLegendOpen(true)}
              onPreviewLayout={previewLayout}
              onCommitLayout={commitLayout}
              onDuplicateSelection={duplicateSelection}
              onDeleteSelection={deleteSelection}
            />
          )}

          <div className="studio-canvas-shell">
            {!prefs.showRightPanel && (
              <button
                type="button"
                className="studio-restore-panel-btn"
                onClick={() => updatePrefs({ ...prefs, showRightPanel: true })}
                title={t('Exibir painel lateral')}
              >
                <PanelRightOpen size={14} />
                <span>{t('Exibir painel lateral')}</span>
              </button>
            )}

            <StudioCanvas
              plan={plan}
              locale={props.locale}
              onUpdateActivity={updateActivity}
              onAddActivityAt={(id, date) => addActivity(id, date)}
              editable={editable}
              activeTool={activeTool}
              zoom={zoom}
              selection={selection}
              connectFromId={connectFromId}
              scrollTarget={scrollTarget}
              onViewportChange={setViewport}
              onCanvasSizeChange={setCanvasSize}
              onSelect={items => {
                setSelection(items);
                if (items[0]?.kind === 'event') setRightTab('milestones');
                else if (items[0]?.kind === 'activity' || items[0]?.kind === 'component') setRightTab('activities');
              }}
              onPreviewPlan={onDraftChange}
              onCommitPlan={commitChange}
              onInsertAt={handleInsertAt}
              onConnectComplete={(fromId, toId) => {
                const id = makeId();
                const next = addStudioDependency(plan, fromId, toId, 'FS', id);
                setConnectFromId(null);
                setActiveTool('select');
                setSelection([{ kind: 'dependency', id }]);
                commitChange(next, 'Dependência conectada');
              }}
              onStartConnectFrom={id => {
                setActiveTool('connect');
                setConnectFromId(id);
              }}
              onEditSelected={() => {
                if (selection[0] && selection[0].kind !== 'event') setPopupEditor(selection[0]);
              }}
              onDuplicateSelected={duplicateSelection}
              onDeleteSelected={deleteSelection}
              activityToolbarItems={prefs.activityToolbarItems}
              onChangeActivityToolbar={activityToolbarItems => updatePrefs({ ...prefs, activityToolbarItems })}
              onConfigureActivityToolbar={() => setActivityToolbarOpen(true)}
              componentToolbarItems={prefs.componentToolbarItems}
              onChangeComponentToolbar={componentToolbarItems => updatePrefs({ ...prefs, componentToolbarItems })}
              onConfigureComponentToolbar={() => setComponentToolbarOpen(true)}
              milestoneToolbarItems={prefs.milestoneToolbarItems}
              onChangeMilestoneToolbar={milestoneToolbarItems => updatePrefs({ ...prefs, milestoneToolbarItems })}
              onConfigureMilestoneToolbar={() => setMilestoneToolbarOpen(true)}
              onUpdateMilestone={updateMilestone}
              onAddMilestoneAt={date => {
                if (!editable || plan.document.events.length >= 500) return;
                const id = makeId();
                const next = structuredClone(plan);
                next.document.events.push({
                  id,
                  label: 'Novo marco',
                  kind: 'milestone',
                  when: { kind: 'absolute', date },
                  showLine: true,
                  lineColor: '#152D83',
                  shape: 'diamond',
                  size: 16,
                });
                setSelection([{ kind: 'event', id }]);
                setRightTab('milestones');
                commitChange(next, 'Novo marco adicionado');
              }}
              onUpdateComponent={(id, patch, label) => {
                const next = structuredClone(plan);
                const comp = next.document.components.find(c => c.id === id);
                if (comp) {
                  Object.assign(comp, patch);
                  commitChange(next, label || 'Grupo atualizado');
                }
              }}
              onMoveComponent={(id, dir) => commitChange(moveBuilderComponent(plan, id, dir), 'Grupo reordenado')}
              onAddComponent={() => {
                if (!editable || plan.document.components.length >= 500) return;
                const id = makeId();
                const next = structuredClone(plan);
                next.document.components.push({
                  id,
                  name: 'Novo grupo',
                  order: Math.max(-1, ...next.document.components.map(c => c.order)) + 1,
                  color: '#1B3584',
                });
                setSelection([{ kind: 'component', id }]);
                commitChange(next, 'Grupo adicionado');
              }}
              onActivityField={(activityId, field) => {
                if (!prefs.showRightPanel) updatePrefs({ ...prefs, showRightPanel: true });
                setRightTab('activities');
                setActivityFieldRequest({ activityId, field });
              }}
              AnchorField={AnchorField}
              onSetActivityDuration={(id, days) => commitChange(setActivityDurationDays(plan, id, days), 'Duração alterada')}
              onAddDependency={(fromId, toId, type) => commitChange(addStudioDependency(plan, fromId, toId, type, makeId()), 'Dependência adicionada')}
              onDeleteDependency={depId => commitChange(removeStudioDependency(plan, depId), 'Dependência removida')}
              onMoveActivity={(id, dir) => commitChange(moveBuilderActivity(plan, id, dir), 'Atividade reordenada')}
              onAddActivity={id => addActivity(id)}
              onAddSubordinate={actId => {
                const id = makeId();
                const next = addSubordinateActivity(plan, actId, id);
                setSelection([{ kind: 'activity', id }]);
                commitChange(next, 'Subatividade criada');
              }}
              onUpdateTableCell={(tableId, row, col, value) => {
                commitChange(updateStudioTableCell(plan, tableId, row, col, value), 'Célula editada');
              }}
              onLockedLayerNotice={layerKey => {
                const label = DEFAULT_STUDIO_LAYERS.find(l => l.key === layerKey)?.label || layerKey;
                onNotify(t('A camada {0} está bloqueada. Desbloqueie no painel Camadas para editar.', [t(label)]), 'error');
              }}
              onSetTool={setActiveTool}
              onOpenLegend={() => setLegendOpen(true)}
            />
          </div>

          {prefs.showBottomDock && (
            <>
              <div
                className="studio-splitter-h"
                role="separator"
                aria-orientation="horizontal"
                aria-label={t('Ajustar altura do painel inferior')}
                onPointerDown={e => beginSplitDrag('height', e)}
                onPointerMove={moveSplitDrag}
                onPointerUp={endSplitDrag}
                onPointerCancel={endSplitDrag}
              />
              <StudioBottomDock
                plan={plan}
                editable={editable}
                collapsed={false}
                dockHeight={prefs.dockHeight}
                dockPanels={prefs.dockPanels}
                zoom={zoom}
                viewport={viewport}
                canvasSize={canvasSize}
                history={history}
                onToggleCollapse={() => updatePrefs({ ...prefs, showBottomDock: false })}
                onZoomChange={setManualZoom}
                onNavigateViewport={(fx, fy) => setScrollTarget(prev => ({ fx, fy, seq: (prev?.seq ?? 0) + 1 }))}
                onToggleLayerVisible={key => onDraftChange(toggleLayerVisibility(plan, key))}
                onToggleLayerLock={key => onDraftChange(toggleLayerLock(plan, key))}
                onReorderLayers={(from, to) => commitChange(reorderLayers(plan, from, to), 'Camadas reorganizadas')}
                onSelectElement={item => setSelection([item])}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onJumpHistory={handleJumpHistory}
              />
            </>
          )}
        </div>

        {prefs.showRightPanel && (
          <>
            <div
              className="studio-splitter-v"
              role="separator"
              aria-orientation="vertical"
              aria-label={t('Ajustar largura do painel')}
              aria-valuemin={240}
              aria-valuemax={560}
              aria-valuenow={prefs.rightPanelWidth}
              tabIndex={0}
              title={t('Arraste para ajustar a largura')}
              onPointerDown={e => beginSplitDrag('width', e)}
              onPointerMove={moveSplitDrag}
              onPointerUp={endSplitDrag}
              onPointerCancel={endSplitDrag}
              onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const sign = event.key === 'ArrowRight' ? 1 : -1;
                updatePrefs({ ...prefs, rightPanelWidth: prefs.rightPanelWidth + sign * (sideLeft ? 16 : -16) });
              }}
            />
            <StudioRightPanel
              plan={plan}
              isGroupCollapsed={isGroupCollapsed}
              onToggleGroupInMenu={toggleGroupInMenu}
              editable={editable}
              rightTab={rightTab}
              selection={resolvedSelection}
              activityFieldRequest={activityFieldRequest}
              panelSplit={prefs.rightPanelSplit}
              AnchorField={AnchorField}
              onChangeRightTab={setRightTab}
              onResizeSplit={rightPanelSplit => updatePrefs({ ...prefs, rightPanelSplit })}
              onSelect={item => setSelection(item ? [item] : [])}
              onOpenPopupEditor={item => setPopupEditor(item)}
              onCollapsePanel={() => updatePrefs({ ...prefs, showRightPanel: false })}
              onAddMilestone={() => {
                const id = makeId();
                const next = structuredClone(plan);
                next.document.events.push({ id, label: 'Novo marco', kind: 'milestone', when: { kind: 'absolute', date: plan.document.meta.chartStart }, showLine: true, lineColor: '#152D83', shape: 'diamond', size: 16 });
                setSelection([{ kind: 'event', id }]);
                commitChange(next, 'Novo marco adicionado');
              }}
              onOpenPresets={() => setPresetsOpen(true)}
              onDuplicateMilestone={id => {
                const newId = makeId();
                const next = duplicateEvent(plan, id, newId);
                setSelection([{ kind: 'event', id: newId }]);
                commitChange(next, 'Marco duplicado');
              }}
              onDeleteMilestone={deleteMilestone}
              onUpdateMilestone={updateMilestone}
              onAddComponent={() => {
                const id = makeId();
                const next = structuredClone(plan);
                next.document.components.push({ id, name: 'Novo grupo', order: Math.max(-1, ...next.document.components.map(c => c.order)) + 1, color: '#1B3584' });
                setSelection([{ kind: 'component', id }]);
                commitChange(next, 'Grupo adicionado');
                setPopupEditor({ kind: 'component', id });
              }}
              onUpdateComponent={(id, patch, label) => {
                const next = structuredClone(plan);
                const comp = next.document.components.find(c => c.id === id);
                if (comp) Object.assign(comp, patch);
                commitChange(next, label || 'Grupo atualizado');
              }}
              onMoveComponent={(id, dir) => commitChange(moveBuilderComponent(plan, id, dir), 'Grupo reordenado')}
              onDeleteComponent={id => {
                const next = removeBuilderComponent(plan, id);
                setSelection([]);
                commitChange(next, 'Grupo excluído');
              }}
              onAddActivity={id => addActivity(id)}
              onAddSubordinate={parentId => {
                const id = makeId();
                const next = addSubordinateActivity(plan, parentId, id);
                setSelection([{ kind: 'activity', id }]);
                commitChange(next, 'Subatividade criada');
              }}
              onUpdateActivity={updateActivity}
              onSetActivityDuration={(id, days) => commitChange(setActivityDurationDays(plan, id, days), 'Duração alterada')}
              onMoveActivity={(id, dir) => commitChange(moveBuilderActivity(plan, id, dir), 'Atividade reordenada')}
              onDuplicateActivity={id => {
                const newId = makeId();
                const next = duplicateActivity(plan, id, newId);
                setSelection([{ kind: 'activity', id: newId }]);
                commitChange(next, 'Atividade duplicada');
              }}
              onDeleteActivity={deleteActivity}
              onStartConnectFrom={id => {
                setActiveTool('connect');
                setConnectFromId(id);
              }}
              onAddDependency={(fromId, toId, type) => {
                const id = makeId();
                commitChange(addStudioDependency(plan, fromId, toId, type, id), 'Dependência adicionada');
              }}
              onUpdateDependency={(id, patch) => commitChange(updateStudioDependency(plan, id, patch), 'Dependência atualizada')}
              onDeleteDependency={id => {
                setSelection([]);
                commitChange(removeStudioDependency(plan, id), 'Dependência removida');
              }}
              onUpdateText={(id, patch) => commitChange(updateStudioAnnotation(plan, id, patch), 'Texto atualizado')}
              onDeleteText={id => {
                setSelection([]);
                commitChange(removeStudioAnnotation(plan, id), 'Texto removido');
              }}
              onUpdateShape={(id, patch) => commitChange(updateStudioShape(plan, id, patch), 'Forma atualizada')}
              onDuplicateShape={id => {
                const newId = makeId();
                setSelection([{ kind: 'shape', id: newId }]);
                commitChange(duplicateStudioShape(plan, id, newId), 'Forma duplicada');
              }}
              onDeleteShape={id => {
                setSelection([]);
                commitChange(removeStudioShape(plan, id), 'Forma removida');
              }}
              onUpdateImage={(id, patch) => commitChange(updateStudioImage(plan, id, patch), 'Imagem atualizada')}
              onDeleteImage={id => {
                setSelection([]);
                commitChange(removeStudioImage(plan, id), 'Imagem removida');
              }}
              onUpdateTable={(id, patch) => commitChange(updateStudioTable(plan, id, patch), 'Tabela atualizada')}
              onAddTableRow={id => commitChange(addStudioTableRow(plan, id), 'Linha adicionada')}
              onAddTableCol={id => commitChange(addStudioTableCol(plan, id), 'Coluna adicionada')}
              onDeleteTable={id => {
                setSelection([]);
                commitChange(removeStudioTable(plan, id), 'Tabela removida');
              }}
              onUpdateMeta={applyMeta}
              onUpdateBackground={patch => commitChange(updateStudioBackground(plan, patch), 'Plano de fundo alterado')}
              onBatchColor={batchColor}
              onBatchOpacity={batchOpacity}
              onBatchShiftDays={days => {
                const refs = selection.filter((s): s is MultiSelectionRef =>
                  ['event', 'activity', 'shape', 'text', 'image', 'table'].includes(s.kind),
                );
                commitChange(moveMultiSelection(plan, refs, days, 0, 0), 'Datas deslocadas');
              }}
              onDuplicateSelection={duplicateSelection}
              onDeleteSelection={deleteSelection}
            />
          </>
        )}
      </div>

      {prefs.showStatusBar && (
        <footer className="studio-status-bar">
          <div className="studio-status-left">
            <span className={`studio-status-dot status-${autosaveState}`} />
            <span>
              {!editable
                ? t('Modo de visualização (somente leitura)')
                : autosaveState === 'saving'
                  ? t('Salvando alterações automaticamente…')
                  : autosaveState === 'error'
                    ? t('Falha no salvamento automático. Use Salvar alterações.')
                    : autosaveTime
                      ? t('Salvamento automático realizado em {0}', [autosaveTime])
                      : dirty
                        ? t('Alterações pendentes de salvamento')
                        : t('Atualização em tempo real')}
            </span>
          </div>

          <div className="studio-status-right">
            <div className="studio-dock-toggles" role="group" aria-label={t('Dock inferior')}>
              {([
                ['minimap', 'Mini Mapa'],
                ['layers', 'Camadas'],
                ['history', 'Histórico'],
              ] as const).map(([key, label]) => {
                const active = prefs.showBottomDock && prefs.dockPanels[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    className={`studio-status-chip ${active ? 'is-active' : ''}`}
                    onClick={() => toggleDockPanel(key)}
                  >
                    {t(label)}
                  </button>
                );
              })}
            </div>
            <input
              type="range"
              className="studio-status-zoom"
              min={45}
              max={200}
              value={Math.round(zoom * 100)}
              aria-label={t('Aumentar zoom')}
              onChange={e => setManualZoom(Number(e.target.value) / 100)}
            />
            <span className="studio-zoom-readout">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="studio-fullscreen-btn"
              onClick={toggleFullscreen}
              title={t(fullscreen ? 'Sair da tela cheia' : 'Tela cheia')}
              aria-label={t(fullscreen ? 'Sair da tela cheia' : 'Tela cheia')}
              aria-pressed={fullscreen}
            >
              {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </footer>
      )}

      {catalogOpen && (
        <PlanCatalogModal
          currentPlanId={plan.id}
          plans={plans}
          programs={programs}
          users={users}
          onSelectPlan={onSelectPlan}
          onCreatePlan={() => onCreatePlan?.()}
          onImportFile={() => onImportFile?.()}
          onClose={() => setCatalogOpen(false)}
        />
      )}

      {popupActivity && (
        <ActivityEditorModal
          plan={plan}
          activity={popupActivity}
          editable={editable}
          AnchorField={AnchorField}
          onUpdate={patch => {
            const next = structuredClone(plan);
            const act = next.document.activities.find(a => a.id === popupActivity.id);
            if (act) Object.assign(act, patch);
            commitChange(next, 'Atividade atualizada');
          }}
          onSetDuration={days => commitChange(setActivityDurationDays(plan, popupActivity.id, days), 'Duração alterada')}
          onAddDependency={(toId, type) => {
            commitChange(addStudioDependency(plan, popupActivity.id, toId, type, makeId()), 'Dependência adicionada');
          }}
          onDeleteDependency={depId => commitChange(removeStudioDependency(plan, depId), 'Dependência removida')}
          onAddSubordinate={() => {
            const id = makeId();
            const next = addSubordinateActivity(plan, popupActivity.id, id);
            setSelection([{ kind: 'activity', id }]);
            commitChange(next, 'Subatividade criada');
          }}
          onDuplicate={() => {
            const newId = makeId();
            const next = duplicateActivity(plan, popupActivity.id, newId);
            setSelection([{ kind: 'activity', id: newId }]);
            commitChange(next, 'Atividade duplicada');
          }}
          onDelete={() => deleteActivity(popupActivity.id)}
          onClose={() => setPopupEditor(null)}
        />
      )}

      {popupComponent && (
        <ComponentEditorModal
          plan={plan}
          component={popupComponent}
          editable={editable}
          onUpdate={patch => {
            const next = structuredClone(plan);
            const comp = next.document.components.find(c => c.id === popupComponent.id);
            if (comp) Object.assign(comp, patch);
            commitChange(next, 'Grupo atualizado');
          }}
          onDelete={() => {
            const next = removeBuilderComponent(plan, popupComponent.id);
            setSelection([]);
            commitChange(next, 'Grupo excluído');
          }}
          onClose={() => setPopupEditor(null)}
        />
      )}

      {customizeOpen && (
        <CustomizeWorkspaceModal
          prefs={prefs}
          onChangePrefs={updatePrefs}
          onClose={() => setCustomizeOpen(false)}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {activityToolbarOpen && <Modal title={t('Personalizar barra da atividade')} onClose={() => setActivityToolbarOpen(false)}>
        <ToolbarLayout items={prefs.activityToolbarItems} toolIds={ACTIVITY_TOOL_IDS} definition={id => ACTIVITY_TOOLS[id]}
          onChange={activityToolbarItems => updatePrefs({ ...prefs, activityToolbarItems })}/>
        <footer className="dialog-actions">
          <button type="button" className="secondary-button" onClick={() => updatePrefs({ ...prefs, activityToolbarItems: [...DEFAULT_ACTIVITY_TOOLS] })}>{t('Restaurar padrão')}</button>
          <button type="button" className="primary-button" onClick={() => setActivityToolbarOpen(false)}>{t('Concluir')}</button>
        </footer>
      </Modal>}

      {componentToolbarOpen && <Modal title={t('Personalizar barra do componente')} onClose={() => setComponentToolbarOpen(false)}>
        <ToolbarLayout items={prefs.componentToolbarItems} toolIds={COMPONENT_TOOL_IDS} definition={id => COMPONENT_TOOLS[id]}
          onChange={componentToolbarItems => updatePrefs({ ...prefs, componentToolbarItems })}/>
        <footer className="dialog-actions">
          <button type="button" className="secondary-button" onClick={() => updatePrefs({ ...prefs, componentToolbarItems: [...DEFAULT_COMPONENT_TOOLS] })}>{t('Restaurar padrão')}</button>
          <button type="button" className="primary-button" onClick={() => setComponentToolbarOpen(false)}>{t('Concluir')}</button>
        </footer>
      </Modal>}

      {milestoneToolbarOpen && <Modal title={t('Personalizar barra do marco')} onClose={() => setMilestoneToolbarOpen(false)}>
        <ToolbarLayout items={prefs.milestoneToolbarItems} toolIds={MILESTONE_TOOL_IDS} definition={id => MILESTONE_TOOLS[id]}
          onChange={milestoneToolbarItems => updatePrefs({ ...prefs, milestoneToolbarItems })}/>
        <footer className="dialog-actions">
          <button type="button" className="secondary-button" onClick={() => updatePrefs({ ...prefs, milestoneToolbarItems: [...DEFAULT_MILESTONE_TOOLS] })}>{t('Restaurar padrão')}</button>
          <button type="button" className="primary-button" onClick={() => setMilestoneToolbarOpen(false)}>{t('Concluir')}</button>
        </footer>
      </Modal>}

      {presetsOpen && (
        <MilestonePresetDialog
          plan={plan}
          editable={editable}
          onClose={() => setPresetsOpen(false)}
          onApply={next => {
            if (!editable) return;
            const sop = next.document.events.find(isSopMilestone);
            if (sop) setSelection([{ kind: 'event', id: sop.id }]);
            commitChange(next, 'Milestones padrão aplicados');
            setPresetsOpen(false);
          }}
        />
      )}

      {legendOpen && (
        <LegendModal
          plan={plan}
          editable={editable}
          onUpdateMeta={applyMeta}
          onClose={() => setLegendOpen(false)}
        />
      )}

      {coverOpen && (
        <Modal title={t('Imagem do plano')} onClose={() => setCoverOpen(false)}>
          <PlanCoverEditor value={plan.document.meta.coverImage} editable={editable}
            onChange={coverImage => applyMeta({ coverImage })} />
        </Modal>
      )}
    </div>
  );
}
