import { useEffect, useId, useRef, useState, type ComponentType, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronRight,
  Copy,
  Diamond,
  EllipsisVertical,
  Eye,
  EyeOff,
  FolderPlus,
  GitBranch,
  Link2,
  Minus,
  PanelRightClose,
  Pencil,
  Plus,
  Search,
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
  StudioShape,
  StudioTable,
  TimelineAnnotation,
  TimelineEvent,
} from '../../shared/types';
import { resolveAnchor } from '../../shared/time';
import { isoWeek } from '../../shared/calendar';
import { activityPresentation, legendSettings } from '../../shared/presentation';
import { ActivityIconsEditor, ActivityLegendColor } from './StudioActivityAppearance';
import type { ActivityField } from './studio-activity-tools';
import { contrastTextColor } from './studio-prefs';
import { defaultDelay } from '../../shared/timeline-edit';
import {
  orderedBuilderActivities,
  orderedBuilderComponents,
  durationBetween,
  activityMidpoint,
} from '../pdp-builder-state';
import {
  STUDIO_COLOR_PALETTE,
  STUDIO_FONT_FAMILIES,
} from '../../shared/studio-editor';
import { makeId } from '../api';
import { t } from '../i18n';
import type {
  StudioResolvedSelection,
  StudioRightTab,
  StudioSelectionItem,
} from './studio-types';

type AnchorFieldProps = { value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string };

export interface StudioRightPanelProps {
  plan: Plan;
  isGroupCollapsed: (id: string) => boolean;
  onToggleGroupInMenu: (id: string) => void;
  editable: boolean;
  rightTab: StudioRightTab;
  selection: StudioResolvedSelection;
  activityFieldRequest?: { activityId: string; field: ActivityField };
  panelSplit?: number;
  AnchorField: ComponentType<AnchorFieldProps>;
  onChangeRightTab: (tab: StudioRightTab) => void;
  onResizeSplit?: (percent: number) => void;
  onSelect: (item: StudioSelectionItem | null) => void;
  onOpenPopupEditor: (item: StudioSelectionItem) => void;
  onCollapsePanel: () => void;
  onAddMilestone: () => void;
  onOpenPresets: () => void;
  onDuplicateMilestone: (id: string) => void;
  onDeleteMilestone: (id: string) => void;
  onUpdateMilestone: (id: string, patch: Partial<TimelineEvent>, label?: string) => void;
  onAddComponent: () => void;
  onUpdateComponent: (id: string, patch: Partial<Component>, label?: string) => void;
  onMoveComponent: (id: string, direction: -1 | 1) => void;
  onDeleteComponent: (id: string) => void;
  onAddActivity: (componentId?: string) => void;
  onAddSubordinate: (parentId: string) => void;
  onUpdateActivity: (id: string, patch: Partial<Activity>, label?: string) => void;
  onSetActivityDuration: (id: string, days: number) => void;
  onMoveActivity: (id: string, direction: -1 | 1) => void;
  onDuplicateActivity: (id: string) => void;
  onDeleteActivity: (id: string) => void;
  onStartConnectFrom: (id: string) => void;
  onAddDependency: (fromId: string, toId: string, type: StudioDependencyType) => void;
  onUpdateDependency: (id: string, patch: Partial<StudioDependency>) => void;
  onDeleteDependency: (id: string) => void;
  onUpdateText: (id: string, patch: Partial<TimelineAnnotation>) => void;
  onDeleteText: (id: string) => void;
  onUpdateShape: (id: string, patch: Partial<StudioShape>) => void;
  onDuplicateShape: (id: string) => void;
  onDeleteShape: (id: string) => void;
  onUpdateImage: (id: string, patch: Partial<StudioImage>) => void;
  onDeleteImage: (id: string) => void;
  onUpdateTable: (id: string, patch: Partial<StudioTable>) => void;
  onAddTableRow: (id: string) => void;
  onAddTableCol: (id: string) => void;
  onDeleteTable: (id: string) => void;
  onUpdateMeta: (patch: Partial<Plan['document']['meta']>, name?: string) => void;
  onUpdateBackground: (patch: NonNullable<NonNullable<Plan['document']['studio']>['background']>) => void;
  onBatchColor: (color: string) => void;
  onBatchOpacity: (opacity: number) => void;
  onBatchShiftDays: (days: number) => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
}

const STATUS_LABELS: Record<Activity['status'], string> = {
  planned: 'Planejada',
  ongoing: 'Em andamento',
  delayed: 'Atrasada',
  concluded: 'Concluída',
  concluded_delay: 'Concluída com atraso',
  attention: 'Atenção',
};

function safeResolve(anchor: Anchor, plan: Plan): string {
  try {
    return resolveAnchor(anchor, plan.document, plan.sopDate);
  } catch {
    return '';
  }
}

function numericDate(iso: string): string {
  if (!iso || iso.length < 10) return '—';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function StudioRightPanel(props: StudioRightPanelProps) {
  const {
    plan,
    editable,
    rightTab,
    selection,
    AnchorField,
    onChangeRightTab,
    onSelect,
  } = props;
  const hasActivitySelection = selection.items.some(item => item.kind === 'activity');
  const palette = hasActivitySelection
    ? legendSettings(plan.document.meta).statuses.map(item => ({ color: item.fill, label: t(item.label) }))
    : STUDIO_COLOR_PALETTE.map(color => ({ color, label: color }));

  const [listQuery, setListQuery] = useState('');
  const [listMinimized, setListMinimized] = useState(false);
  const [inspectorMinimized, setInspectorMinimized] = useState(false);
  const listId = useId();
  const inspectorId = useId();
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [newDepTarget, setNewDepTarget] = useState('');
  const [newDepType, setNewDepType] = useState<StudioDependencyType>('FS');
  const asideRef = useRef<HTMLElement>(null);
  const lastFieldRequest = useRef<StudioRightPanelProps['activityFieldRequest']>(undefined);
  const fieldRequest = props.activityFieldRequest;
  useEffect(() => {
    if (!fieldRequest || lastFieldRequest.current === fieldRequest || fieldRequest.activityId !== selection.activity?.id) return;
    if (inspectorMinimized) { setInspectorMinimized(false); return; }
    const targetField = fieldRequest.field === 'dates' ? 'start' : fieldRequest.field;
    const target = asideRef.current?.querySelector<HTMLElement>(`[data-activity-field="${targetField}"]`);
    if (!target) return;
    lastFieldRequest.current = fieldRequest;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    (target.querySelector<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled)') ?? target).focus({ preventScroll: true });
  }, [fieldRequest, inspectorMinimized, selection.activity?.id]);
  const innerDragRef = useRef<{ pointerId: number; startY: number; split: number; height: number } | null>(null);
  const panelSplit = Math.max(22, Math.min(76, props.panelSplit ?? 40));

  const beginInnerSplitDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !asideRef.current) return;
    event.preventDefault();
    innerDragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      split: panelSplit,
      height: Math.max(200, asideRef.current.getBoundingClientRect().height),
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveInnerSplitDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = innerDragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    const split = drag.split + (event.clientY - drag.startY) / drag.height * 100;
    props.onResizeSplit?.(Math.max(22, Math.min(76, Math.round(split))));
  };

  const endInnerSplitDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (innerDragRef.current?.pointerId !== event.pointerId) return;
    innerDragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const doc = plan.document;
  const components = orderedBuilderComponents(plan);
  const normalizedQuery = listQuery.trim().toLowerCase();

  const filteredEvents = doc.events.filter(
    ev => !normalizedQuery || ev.label.toLowerCase().includes(normalizedQuery) || (ev.code || '').toLowerCase().includes(normalizedQuery),
  );

  const selectedId = selection.primary?.id;
  const selectedKind = selection.primary?.kind;

  const renderShapeGlyph = (shape: TimelineEvent['shape'], color: string) => {
    if (shape === 'circle') return <span className="studio-glyph-circle" style={{ background: color }} />;
    if (shape === 'flag') return <span className="studio-glyph-flag" style={{ borderLeftColor: color }} />;
    return <Diamond size={13} fill={color} color={color} />;
  };

  const handleDragStart = (event: DragEvent, kind: 'milestone' | 'activity', id: string) => {
    if (!editable) return;
    event.dataTransfer.setData(kind === 'milestone' ? 'application/argus-milestone' : 'application/argus-activity', id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const renderInspectorProperties = () => {
    if (selection.items.length > 1) {
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{t('Múltiplos elementos ({0})', [selection.items.length])}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={props.onDeleteSelection} title={t('Excluir seleção')}>
              <Trash2 size={14} />
            </button>
          </div>
          <div className="studio-prop-row">
            <span>{t(hasActivitySelection ? 'Cores da legenda' : 'Cor de preenchimento')}</span>
            <div className="studio-swatches">
              {palette.slice(0, 8).map(({ color, label }) => (
                <button key={color} type="button" disabled={!editable} style={{ background: color }} onClick={() => props.onBatchColor(color)} aria-label={label} title={label} />
              ))}
            </div>
          </div>
          <div className="studio-prop-row">
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} defaultValue={100} disabled={!editable} onChange={e => props.onBatchOpacity(Number(e.target.value) / 100)} />
          </div>
          <div className="studio-prop-row studio-prop-col">
            <span>{t('Deslocar datas')}</span>
            <div className="studio-chip-row">
              {([-7, -1, 1, 7] as const).map(days => (
                <button key={days} type="button" disabled={!editable} onClick={() => props.onBatchShiftDays(days)}>
                  {t(days === -7 ? '-7 dias' : days === -1 ? '-1 dia' : days === 1 ? '+1 dia' : '+7 dias')}
                </button>
              ))}
            </div>
          </div>
          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={props.onDuplicateSelection}>
              <Copy size={13} />
              {t('Duplicar seleção')}
            </button>
            <button type="button" className="studio-btn-danger" disabled={!editable} onClick={props.onDeleteSelection}>
              <Trash2 size={13} />
              {t('Excluir seleção')}
            </button>
          </div>
        </div>
      );
    }

    if (selection.event) {
      const ev = selection.event;
      const iso = safeResolve(ev.when, plan);
      const week = iso ? isoWeek(iso) : null;
      const color = ev.lineColor || '#152D83';
      return (
        <div className="studio-inspector-stack studio-event-inspector">
          <div className="studio-selected-banner">
            <div className="studio-event-summary">
              <span className="studio-selected-title">
                {renderShapeGlyph(ev.shape, color)}
                <strong>{ev.label || t('Novo marco')}</strong>
              </span>
              <span className="studio-event-date">
                {iso ? numericDate(iso) : t('Data pendente')}
                {week && <span>{t('Semana')} {week.week}</span>}
              </span>
            </div>
            <div className="studio-banner-btns">
              <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteMilestone(ev.id)} title={t('Excluir marco')}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          <section className="studio-inspector-panel">
            <h4>{t('Identificação e data')}</h4>
          <label className="studio-prop-row">
            <span>{t('Nome do milestone')}</span>
            <input disabled={!editable} maxLength={300} value={ev.label} onChange={e => props.onUpdateMilestone(ev.id, { label: e.target.value })} />
          </label>

          <label className="studio-prop-row">
            <span>{t('Tipo do evento')}</span>
            <select disabled={!editable} value={ev.kind} onChange={e => props.onUpdateMilestone(ev.id, { kind: e.target.value as TimelineEvent['kind'] })}>
              <option value="milestone">{t('Milestone')}</option>
              <option value="review">{t('Review')}</option>
              <option value="focus">{t('Focus')}</option>
              <option value="style_event">{t('Evento de estilo')}</option>
              <option value="custom">{t('Outro evento')}</option>
            </select>
          </label>

          <div className="studio-prop-col">
            <span className="studio-prop-label">{t('Data do marco')}</span>
            <fieldset className="studio-anchor-box" disabled={!editable}>
              <AnchorField plan={plan} exclude={ev.id} value={ev.when} onChange={when => props.onUpdateMilestone(ev.id, { when })} />
            </fieldset>
          </div>
          </section>

          <section className="studio-inspector-panel">
            <h4>{t('Aparência')}</h4>
          <div className="studio-prop-row">
            <span>{t('Cor do milestone')}</span>
            <div className="studio-color-input">
              <input type="color" disabled={!editable} value={color} onChange={e => props.onUpdateMilestone(ev.id, { lineColor: e.target.value })} />
              <span>{color.toUpperCase()}</span>
            </div>
          </div>

          <label className="studio-prop-row">
            <span>{t('Formato')}</span>
            <select disabled={!editable} value={ev.shape || 'diamond'} onChange={e => props.onUpdateMilestone(ev.id, { shape: e.target.value as TimelineEvent['shape'] })}>
              <option value="diamond">{t('Diamante')}</option>
              <option value="circle">{t('Círculo')}</option>
              <option value="flag">{t('Bandeira')}</option>
              <option value="triangle">{t('Triângulo')}</option>
              <option value="star">{t('Estrela')}</option>
            </select>
          </label>

          <label className="studio-prop-row">
            <span>{t('Tamanho')}</span>
            <select disabled={!editable} value={String(ev.size || 16)} onChange={e => props.onUpdateMilestone(ev.id, { size: Number(e.target.value) })}>
              {[12, 14, 16, 18, 22, 26].map(sz => (
                <option key={sz} value={String(sz)}>{sz} px</option>
              ))}
            </select>
          </label>

          <div className="studio-prop-row">
            <span>{t('Borda')}</span>
            <label className="studio-switch">
              <input type="checkbox" disabled={!editable} checked={ev.showBorder !== false} onChange={e => props.onUpdateMilestone(ev.id, { showBorder: e.target.checked })} />
              <span />
            </label>
          </div>

          {ev.showBorder !== false && (
            <div className="studio-prop-row">
              <span>{t('Cor da borda')}</span>
              <input type="color" disabled={!editable} value={ev.borderColor || '#FFFFFF'} onChange={e => props.onUpdateMilestone(ev.id, { borderColor: e.target.value })} />
            </div>
          )}
          </section>

          <section className="studio-inspector-panel">
            <h4>{t('Texto e linha do marco')}</h4>
          <div className="studio-prop-row">
            <span>{t('Mostrar linha do milestone')}</span>
            <label className="studio-switch">
              <input type="checkbox" disabled={!editable} checked={ev.showLine !== false} onChange={e => props.onUpdateMilestone(ev.id, { showLine: e.target.checked })} />
              <span />
            </label>
          </div>

          <label className="studio-prop-row">
            <span>{t('Estilo da linha')}</span>
            <select
              disabled={!editable || ev.showLine === false}
              value={ev.lineStyle || 'dashed'}
              onChange={e => props.onUpdateMilestone(ev.id, { lineStyle: e.target.value as 'dashed' | 'solid' })}
            >
              <option value="dashed">{t('Linha pontilhada')}</option>
              <option value="solid">{t('Linha contínua')}</option>
            </select>
          </label>

          <div className="studio-prop-row">
            <span>{t('Alinhamento')}</span>
            <div className="studio-seg-btns">
              {(['left', 'center', 'right'] as const).map(al => (
                <button key={al} type="button" disabled={!editable} className={(ev.align || 'center') === al ? 'active' : ''} onClick={() => props.onUpdateMilestone(ev.id, { align: al })}>
                  {al === 'left' ? <AlignLeft size={13} /> : al === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
                </button>
              ))}
            </div>
          </div>

          <label className="studio-prop-row">
            <span>{t('Posição do texto')}</span>
            <select disabled={!editable} value={ev.labelPosition || 'above'} onChange={e => props.onUpdateMilestone(ev.id, { labelPosition: e.target.value as TimelineEvent['labelPosition'] })}>
              <option value="above">{t('Acima')}</option>
              <option value="on_line">{t('Sobre a linha')}</option>
              <option value="below">{t('Abaixo')}</option>
            </select>
          </label>

          <label className="studio-prop-row">
            <span>{t('Tipografia')}</span>
            <select disabled={!editable} value={ev.fontFamily || 'Segoe UI'} onChange={e => props.onUpdateMilestone(ev.id, { fontFamily: e.target.value })}>
              {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>

          <label className="studio-prop-row">
            <span>{t('Tamanho da fonte')}</span>
            <input type="number" min={8} max={36} disabled={!editable} value={ev.fontSize || 11} onChange={e => props.onUpdateMilestone(ev.id, { fontSize: Math.max(8, Math.min(36, Number(e.target.value) || 11)) })} />
          </label>

          <label className="studio-prop-row">
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} disabled={!editable} value={Math.round((ev.opacity ?? 1) * 100)} onChange={e => props.onUpdateMilestone(ev.id, { opacity: Number(e.target.value) / 100 })} />
          </label>
          </section>

          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onDuplicateMilestone(ev.id)}>
              <Copy size={13} />
              {t('Duplicar')}
            </button>
          </div>
        </div>
      );
    }

    if (selection.activity) {
      const act = selection.activity;
      const startIso = safeResolve(act.start, plan);
      const endIso = safeResolve(act.end, plan);
      const duration = startIso && endIso ? durationBetween(startIso, endIso) : null;
      const look = activityPresentation(doc.meta, act.status);
      const fill = act.fillColor || look.fill;
      const stroke = act.borderColor || look.stroke;
      const deps = (doc.studio?.dependencies ?? []).filter(d => d.fromId === act.id || d.toId === act.id);
      const candidates = [
        ...doc.activities.filter(a => a.id !== act.id).map(a => ({ id: a.id, label: a.name })),
        ...doc.events.map(e => ({ id: e.id, label: `◆ ${e.label}` })),
      ];
      const midpoint = activityMidpoint(plan, act);

      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <span className="studio-selected-title">
              <span className="studio-color-dot" style={{ background: fill, borderColor: stroke }} />
              <strong>{act.name}</strong>
            </span>
            <div className="studio-banner-btns">
              <button type="button" className="studio-icon-mini" onClick={() => props.onOpenPopupEditor({ kind: 'activity', id: act.id })} title={t('Abrir edição detalhada')}>
                <Pencil size={13} />
              </button>
              <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteActivity(act.id)} title={t('Excluir atividade')}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          <label className="studio-prop-row" data-activity-field="name" tabIndex={-1}>
            <span>{t('Nome da atividade')}</span>
            <input disabled={!editable} maxLength={300} value={act.name} onChange={e => props.onUpdateActivity(act.id, { name: e.target.value })} />
          </label>

          <label className="studio-prop-row" data-activity-field="component" tabIndex={-1}>
            <span>{t('Componente')}</span>
            <select disabled={!editable} value={act.componentId} onChange={e => props.onUpdateActivity(act.id, { componentId: e.target.value, parentId: undefined })}>
              {components.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>

          <label className="studio-prop-row" data-activity-field="parent" tabIndex={-1}>
            <span>{t('Atividade principal')}</span>
            <select disabled={!editable} value={act.parentId || ''} onChange={e => props.onUpdateActivity(act.id, { parentId: e.target.value || undefined })}>
              <option value="">{t('Sem atividade principal')}</option>
              {doc.activities.filter(a => a.componentId === act.componentId && a.id !== act.id).map(a => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>

          <label className="studio-prop-row" data-activity-field="owner" tabIndex={-1}>
            <span>{t('Responsável')}</span>
            <input disabled={!editable} value={act.owner || ''} onChange={e => props.onUpdateActivity(act.id, { owner: e.target.value })} />
          </label>

          <label className="studio-prop-row" data-activity-field="category" tabIndex={-1}>
            <span>{t('Categoria')}</span>
            <input disabled={!editable} maxLength={120} value={act.category || ''} onChange={e => props.onUpdateActivity(act.id, { category: e.target.value || undefined })} />
          </label>

          <label className="studio-prop-row" data-activity-field="status" tabIndex={-1}>
            <span>{t('Situação')}</span>
            <select disabled={!editable} value={act.status} onChange={e => props.onUpdateActivity(act.id, { status: e.target.value as Activity['status'] })}>
              {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
            </select>
          </label>

          <div className="studio-prop-col" data-activity-field="start" tabIndex={-1}>
            <span className="studio-prop-label">{t('Início da atividade')}</span>
            <fieldset className="studio-anchor-box" disabled={!editable}>
              <AnchorField plan={plan} value={act.start} onChange={start => props.onUpdateActivity(act.id, { start })} />
            </fieldset>
          </div>

          <div className="studio-prop-col" data-activity-field="end" tabIndex={-1}>
            <span className="studio-prop-label">{t('Fim da atividade')}</span>
            <fieldset className="studio-anchor-box" disabled={!editable}>
              <AnchorField plan={plan} value={act.end} onChange={end => props.onUpdateActivity(act.id, { end })} />
            </fieldset>
          </div>

          {(() => {
            const primaryDelay = act.delays[0];
            const delayEnd = primaryDelay?.end || '';
            const delayDays =
              endIso && delayEnd && delayEnd >= endIso ? durationBetween(endIso, delayEnd)?.days ?? 0 : 0;
            return (
              <div className="studio-prop-col">
                <div className="studio-prop-row" data-activity-field="delayDate" tabIndex={-1}>
                  <span>{t('Data de atraso')}</span>
                  <div className="studio-color-input">
                    <input
                      type="date"
                      disabled={!editable}
                      min={endIso || startIso || undefined}
                      value={delayEnd}
                      onChange={e => {
                        const val = e.target.value;
                        if (!val) {
                          props.onUpdateActivity(act.id, { delays: [] }, 'Atraso removido');
                          return;
                        }
                        const dStart = endIso && val >= endIso ? endIso : startIso && val >= startIso ? startIso : val;
                        props.onUpdateActivity(act.id, { delays: [{ start: dStart, end: val }] }, 'Data de atraso definida');
                      }}
                    />
                    {delayEnd && (
                      <button
                        type="button"
                        className="studio-link-mini"
                        disabled={!editable}
                        aria-label={t('Limpar data de atraso')}
                        title={t('Limpar data de atraso')}
                        onClick={() => props.onUpdateActivity(act.id, { delays: [] }, 'Atraso removido')}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
                <small className="studio-prop-hint">
                  {delayEnd
                    ? `${delayDays > 0 ? `+${delayDays}d · ` : ''}${t('Destaque em vermelho pontilhado após o término.')}`
                    : t('Destaque em vermelho pontilhado após o término.')}
                </small>
              </div>
            );
          })()}

          <label className="studio-prop-row" data-activity-field="duration" tabIndex={-1}>
            <span>{t('Duração (dias)')}</span>
            <input
              type="number"
              min={0}
              max={3650}
              disabled={!editable || !startIso}
              value={duration ? duration.days : 0}
              onChange={e => props.onSetActivityDuration(act.id, Math.max(0, Number(e.target.value) || 0))}
            />
          </label>

          <label className="studio-prop-row">
            <span>{t('Progresso (%)')}</span>
            <div className="studio-range-pair">
              <input type="range" min={0} max={100} disabled={!editable} value={act.progress ?? 0} onChange={e => props.onUpdateActivity(act.id, { progress: Number(e.target.value) })} />
              <small>{Math.round(act.progress ?? 0)}%</small>
            </div>
          </label>

          <div className="studio-prop-row">
            <span>{t('Cores da legenda')}</span>
            <ActivityLegendColor activity={act} meta={doc.meta} editable={editable} onUpdate={patch => props.onUpdateActivity(act.id, patch)} />
          </div>

          <label className="studio-prop-row" data-activity-field="border" tabIndex={-1}>
            <span>{t('Espessura da borda')}</span>
            <input type="number" min={0} max={8} step={0.5} disabled={!editable} value={act.borderWidth ?? 1.2} onChange={e => props.onUpdateActivity(act.id, { borderWidth: Number(e.target.value) || 0 })} />
          </label>

          <label className="studio-prop-row" data-activity-field="corners" tabIndex={-1}>
            <span>{t('Raio dos cantos')}</span>
            <input type="number" min={0} max={24} disabled={!editable} value={act.cornerRadius ?? 5} onChange={e => props.onUpdateActivity(act.id, { cornerRadius: Number(e.target.value) || 0 })} />
          </label>

          <label className="studio-prop-row" data-activity-field="typography" tabIndex={-1}>
            <span>{t('Tipografia')}</span>
            <select disabled={!editable} value={act.fontFamily || 'Segoe UI'} onChange={e => props.onUpdateActivity(act.id, { fontFamily: e.target.value })}>
              {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>

          <div className="studio-prop-row" data-activity-field="textColor" tabIndex={-1}>
            <span>{t('Cor da fonte')}</span>
            <div className="studio-color-input">
              <input type="color" aria-label={t('Cor da fonte')} disabled={!editable}
                value={act.textColor ?? contrastTextColor(fill)}
                onChange={event => props.onUpdateActivity(act.id, { textColor: event.target.value })} />
              {act.textColor && (
                <button type="button" className="studio-link-mini" title={t('Cor automática')} aria-label={t('Cor automática')}
                  disabled={!editable} onClick={() => props.onUpdateActivity(act.id, { textColor: undefined })}>×</button>
              )}
            </div>
          </div>

          <div className="studio-prop-row" data-activity-field="alignment" tabIndex={-1}>
            <span>{t('Alinhamento')}</span>
            <div className="studio-seg-btns">
              {(['left', 'center', 'right'] as const).map(al => (
                <button key={al} type="button" disabled={!editable} className={(act.textAlign || 'center') === al ? 'active' : ''} onClick={() => props.onUpdateActivity(act.id, { textAlign: al })}>
                  {al === 'left' ? <AlignLeft size={13} /> : al === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
                </button>
              ))}
            </div>
          </div>

          <label className="studio-prop-row" data-activity-field="opacity" tabIndex={-1}>
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} disabled={!editable} value={Math.round((act.opacity ?? 1) * 100)} onChange={e => props.onUpdateActivity(act.id, { opacity: Number(e.target.value) / 100 })} />
          </label>

          <div className="studio-prop-col" data-activity-field="dependencies" tabIndex={-1}>
            <div className="studio-prop-subhead">
              <span>{t('Dependências')} ({deps.length})</span>
              <button type="button" className="studio-link-mini" disabled={!editable} onClick={() => props.onStartConnectFrom(act.id)}>
                <Link2 size={11} /> {t('Conectar')}
              </button>
            </div>
            {deps.map(dep => {
              const peerId = dep.fromId === act.id ? dep.toId : dep.fromId;
              const peerName = doc.activities.find(a => a.id === peerId)?.name || doc.events.find(e => e.id === peerId)?.label || peerId;
              return (
                <div key={dep.id} className="studio-mini-chip-item">
                  <span>{dep.fromId === act.id ? '→' : '←'} {peerName} ({dep.type})</span>
                  <button type="button" disabled={!editable} onClick={() => props.onDeleteDependency(dep.id)}>×</button>
                </div>
              );
            })}
            <div className="studio-inline-add">
              <select disabled={!editable} value={newDepTarget} onChange={e => setNewDepTarget(e.target.value)}>
                <option value="">{t('Adicionar dependência')}…</option>
                {candidates.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select disabled={!editable} value={newDepType} onChange={e => setNewDepType(e.target.value as StudioDependencyType)}>
                <option value="FS">FS</option>
                <option value="SS">SS</option>
                <option value="FF">FF</option>
                <option value="SF">SF</option>
              </select>
              <button
                type="button"
                disabled={!editable || !newDepTarget}
                onClick={() => {
                  if (newDepTarget) {
                    props.onAddDependency(act.id, newDepTarget, newDepType);
                    setNewDepTarget('');
                  }
                }}
              >
                +
              </button>
            </div>
          </div>

          <div className="studio-prop-col" data-activity-field="markers" tabIndex={-1}>
            <div className="studio-prop-subhead">
              <span>{t('Marcadores')} ({act.markers.length})</span>
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => props.onUpdateActivity(act.id, { markers: [...act.markers, { id: makeId(), label: 'Entrega', when: { kind: 'absolute', date: midpoint || startIso || '' }, color: '#243782' }] })}
              >
                + {t('Novo')}
              </button>
            </div>
            {act.markers.map((marker, idx) => (
              <div key={marker.id} className="studio-mini-card">
                <input
                  disabled={!editable}
                  value={marker.label}
                  onChange={e => props.onUpdateActivity(act.id, { markers: act.markers.map((m, i) => i === idx ? { ...m, label: e.target.value } : m) })}
                />
                <input
                  type="date"
                  disabled={!editable}
                  value={marker.when ? safeResolve(marker.when, plan) : ''}
                  onChange={e => props.onUpdateActivity(act.id, { markers: act.markers.map((m, i) => i === idx ? { ...m, when: { kind: 'absolute', date: e.target.value } } : m) })}
                />
                <button type="button" disabled={!editable} onClick={() => props.onUpdateActivity(act.id, { markers: act.markers.filter((_, i) => i !== idx) })}>×</button>
              </div>
            ))}
          </div>

          <div className="studio-prop-col" data-activity-field="delays" tabIndex={-1}>
            <div className="studio-prop-subhead">
              <span>{t('Atrasos')} ({act.delays.length})</span>
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => props.onUpdateActivity(act.id, { delays: [...act.delays, defaultDelay(plan, act)] })}
              >
                + {t('Novo')}
              </button>
            </div>
            {act.delays.map((delay, idx) => (
              <div key={idx} className="studio-mini-card">
                <input
                  type="date"
                  disabled={!editable}
                  value={delay.start}
                  onChange={e => props.onUpdateActivity(act.id, { delays: act.delays.map((d, i) => i === idx ? { ...d, start: e.target.value } : d) })}
                />
                <input
                  type="date"
                  disabled={!editable}
                  value={delay.end}
                  onChange={e => props.onUpdateActivity(act.id, { delays: act.delays.map((d, i) => i === idx ? { ...d, end: e.target.value } : d) })}
                />
                <button type="button" disabled={!editable} onClick={() => props.onUpdateActivity(act.id, { delays: act.delays.filter((_, i) => i !== idx) })}>×</button>
              </div>
            ))}
          </div>

          <div className="studio-prop-col" data-activity-field="icons" tabIndex={-1}>
            <div className="studio-prop-subhead">
              <span>{t('Ícones da atividade')} ({act.icons?.length || 0})</span>
            </div>
            <ActivityIconsEditor activity={act} date={midpoint || startIso} editable={editable} onUpdate={patch => props.onUpdateActivity(act.id, patch)} />
          </div>

          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onAddSubordinate(act.id)}>
              <GitBranch size={13} />
              {t('Subordinada')}
            </button>
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onDuplicateActivity(act.id)}>
              <Copy size={13} />
              {t('Duplicar')}
            </button>
          </div>
        </div>
      );
    }

    if (selection.component) {
      const comp = selection.component;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{comp.name}</strong>
            <div className="studio-banner-btns">
              <button type="button" className="studio-icon-mini" onClick={() => props.onOpenPopupEditor({ kind: 'component', id: comp.id })} title={t('Abrir edição detalhada')}>
                <Pencil size={13} />
              </button>
              <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteComponent(comp.id)} title={t('Excluir componente')}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          <label className="studio-prop-row">
            <span>{t('Nome do componente')}</span>
            <input disabled={!editable} maxLength={300} value={comp.name} onChange={e => props.onUpdateComponent(comp.id, { name: e.target.value })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Fornecedor')}</span>
            <input disabled={!editable} value={comp.supplier || ''} onChange={e => props.onUpdateComponent(comp.id, { supplier: e.target.value })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Grupo')}</span>
            <select disabled={!editable} value={comp.groupId || ''} onChange={e => props.onUpdateComponent(comp.id, { groupId: e.target.value || undefined })}>
              <option value="">{t('Sem grupo')}</option>
              {doc.groups.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
          <div className="studio-prop-row">
            <span>{t('Cor do componente')}</span>
            <input type="color" disabled={!editable} value={comp.color || '#1B3584'} onChange={e => props.onUpdateComponent(comp.id, { color: e.target.value })} />
          </div>
          <label className="studio-prop-row">
            <span>{t('Ícone do componente')}</span>
            <select disabled={!editable} value={comp.icon || 'settings'} onChange={e => props.onUpdateComponent(comp.id, { icon: e.target.value })}>
              <option value="settings">{t('Engrenagem')}</option>
              <option value="cpu">Hardware / CPU</option>
              <option value="wrench">{t('Testes / Engenharia')}</option>
              <option value="shield">{t('Homologação')}</option>
              <option value="rocket">{t('Lançamento')}</option>
              <option value="flag">{t('Marco')}</option>
            </select>
          </label>
          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onAddActivity(comp.id)}>
              <Plus size={13} />
              {t('Nova atividade')}
            </button>
          </div>
        </div>
      );
    }

    if (selection.dependency) {
      const dep = selection.dependency;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{t('Dependências')} · {dep.type}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteDependency(dep.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          <label className="studio-prop-row">
            <span>{t('Tipo de dependência')}</span>
            <select disabled={!editable} value={dep.type} onChange={e => props.onUpdateDependency(dep.id, { type: e.target.value as StudioDependencyType })}>
              <option value="FS">{t('Término → Início (FS)')}</option>
              <option value="SS">{t('Início → Início (SS)')}</option>
              <option value="FF">{t('Término → Término (FF)')}</option>
              <option value="SF">{t('Início → Término (SF)')}</option>
            </select>
          </label>
          <div className="studio-prop-row">
            <span>{t('Cor')}</span>
            <input type="color" disabled={!editable} value={dep.color || '#64748B'} onChange={e => props.onUpdateDependency(dep.id, { color: e.target.value })} />
          </div>
          <label className="studio-prop-row">
            <span>{t('Espessura')}</span>
            <input type="number" min={0.5} max={8} step={0.5} disabled={!editable} value={dep.strokeWidth ?? 1.5} onChange={e => props.onUpdateDependency(dep.id, { strokeWidth: Number(e.target.value) || 1.5 })} />
          </label>
          <div className="studio-prop-row">
            <span>{t('Linha tracejada')}</span>
            <label className="studio-switch">
              <input type="checkbox" disabled={!editable} checked={!!dep.dashed} onChange={e => props.onUpdateDependency(dep.id, { dashed: e.target.checked })} />
              <span />
            </label>
          </div>
          <label className="studio-prop-row">
            <span>{t('Texto exibido')}</span>
            <input disabled={!editable} maxLength={120} value={dep.label || ''} onChange={e => props.onUpdateDependency(dep.id, { label: e.target.value || undefined })} />
          </label>
        </div>
      );
    }

    if (selection.text) {
      const note = selection.text;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{t('Texto')}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteText(note.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          <label className="studio-prop-col">
            <span className="studio-prop-label">{t('Texto exibido')}</span>
            <textarea rows={3} maxLength={500} disabled={!editable} value={note.text} onChange={e => props.onUpdateText(note.id, { text: e.target.value })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Tipografia')}</span>
            <select disabled={!editable} value={note.fontFamily || 'Segoe UI'} onChange={e => props.onUpdateText(note.id, { fontFamily: e.target.value })}>
              {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label className="studio-prop-row">
            <span>{t('Tamanho da fonte')}</span>
            <input type="number" min={8} max={30} disabled={!editable} value={note.fontSize || 12} onChange={e => props.onUpdateText(note.id, { fontSize: Math.max(8, Math.min(30, Number(e.target.value) || 12)) })} />
          </label>
          <div className="studio-prop-row">
            <span>{t('Negrito')} / {t('Alinhamento')}</span>
            <div className="studio-seg-btns">
              <button type="button" disabled={!editable} className={note.fontWeight === 'bold' ? 'active' : ''} onClick={() => props.onUpdateText(note.id, { fontWeight: note.fontWeight === 'bold' ? 'normal' : 'bold' })}>
                <Bold size={13} />
              </button>
              {(['left', 'center', 'right'] as const).map(al => (
                <button key={al} type="button" disabled={!editable} className={(note.align || 'left') === al ? 'active' : ''} onClick={() => props.onUpdateText(note.id, { align: al })}>
                  {al === 'left' ? <AlignLeft size={13} /> : al === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
                </button>
              ))}
            </div>
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor do texto')}</span>
            <input type="color" disabled={!editable} value={note.color || '#1E293B'} onChange={e => props.onUpdateText(note.id, { color: e.target.value })} />
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor do fundo')}</span>
            <div className="studio-color-input">
              <input type="color" disabled={!editable} value={note.backgroundColor && note.backgroundColor !== 'transparent' ? note.backgroundColor : '#FFFFFF'} onChange={e => props.onUpdateText(note.id, { backgroundColor: e.target.value })} />
              <button type="button" className="studio-link-mini" disabled={!editable} onClick={() => props.onUpdateText(note.id, { backgroundColor: 'transparent' })}>
                ∅
              </button>
            </div>
          </div>
          <label className="studio-prop-row">
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} disabled={!editable} value={Math.round((note.opacity ?? 1) * 100)} onChange={e => props.onUpdateText(note.id, { opacity: Number(e.target.value) / 100 })} />
          </label>
        </div>
      );
    }

    if (selection.shape) {
      const shape = selection.shape;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{t('Elementos gráficos')}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteShape(shape.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          <label className="studio-prop-row">
            <span>{t('Texto exibido')}</span>
            <input disabled={!editable} maxLength={500} value={shape.label || ''} onChange={e => props.onUpdateShape(shape.id, { label: e.target.value })} />
          </label>
          <div className="studio-prop-grid2">
            <label className="studio-prop-col"><span>X</span><input type="number" disabled={!editable} value={Math.round(shape.x)} onChange={e => props.onUpdateShape(shape.id, { x: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>Y</span><input type="number" disabled={!editable} value={Math.round(shape.y)} onChange={e => props.onUpdateShape(shape.id, { y: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>{t('Largura (px)')}</span><input type="number" min={10} disabled={!editable} value={Math.round(shape.w)} onChange={e => props.onUpdateShape(shape.id, { w: Math.max(10, Number(e.target.value) || 10) })} /></label>
            <label className="studio-prop-col"><span>{t('Altura (px)')}</span><input type="number" min={4} disabled={!editable} value={Math.round(shape.h)} onChange={e => props.onUpdateShape(shape.id, { h: Math.max(4, Number(e.target.value) || 4) })} /></label>
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor de preenchimento')}</span>
            <div className="studio-color-input">
              <input type="color" disabled={!editable} value={shape.fill && shape.fill !== 'transparent' ? shape.fill : '#EFF6FF'} onChange={e => props.onUpdateShape(shape.id, { fill: e.target.value })} />
              <button type="button" className="studio-link-mini" disabled={!editable} onClick={() => props.onUpdateShape(shape.id, { fill: 'transparent' })}>∅</button>
            </div>
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor da borda')}</span>
            <input type="color" disabled={!editable} value={shape.stroke && shape.stroke !== 'transparent' ? shape.stroke : '#2563EB'} onChange={e => props.onUpdateShape(shape.id, { stroke: e.target.value })} />
          </div>
          <label className="studio-prop-row">
            <span>{t('Espessura da borda')}</span>
            <input type="number" min={0} max={12} disabled={!editable} value={shape.strokeWidth ?? 1.5} onChange={e => props.onUpdateShape(shape.id, { strokeWidth: Number(e.target.value) || 0 })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Rotação')}</span>
            <input type="number" min={-360} max={360} disabled={!editable} value={Math.round(shape.rotation ?? 0)} onChange={e => props.onUpdateShape(shape.id, { rotation: Number(e.target.value) || 0 })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} disabled={!editable} value={Math.round((shape.opacity ?? 1) * 100)} onChange={e => props.onUpdateShape(shape.id, { opacity: Number(e.target.value) / 100 })} />
          </label>
          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onDuplicateShape(shape.id)}>
              <Copy size={13} />
              {t('Duplicar')}
            </button>
          </div>
        </div>
      );
    }

    if (selection.image) {
      const img = selection.image;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{img.name}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteImage(img.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          <div className="studio-prop-grid2">
            <label className="studio-prop-col"><span>X</span><input type="number" disabled={!editable} value={Math.round(img.x)} onChange={e => props.onUpdateImage(img.id, { x: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>Y</span><input type="number" disabled={!editable} value={Math.round(img.y)} onChange={e => props.onUpdateImage(img.id, { y: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>{t('Largura (px)')}</span><input type="number" min={20} disabled={!editable} value={Math.round(img.w)} onChange={e => props.onUpdateImage(img.id, { w: Math.max(20, Number(e.target.value) || 20) })} /></label>
            <label className="studio-prop-col"><span>{t('Altura (px)')}</span><input type="number" min={20} disabled={!editable} value={Math.round(img.h)} onChange={e => props.onUpdateImage(img.id, { h: Math.max(20, Number(e.target.value) || 20) })} /></label>
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor da borda')}</span>
            <input type="color" disabled={!editable} value={img.borderColor || '#CBD5E1'} onChange={e => props.onUpdateImage(img.id, { borderColor: e.target.value })} />
          </div>
          <label className="studio-prop-row">
            <span>{t('Espessura da borda')}</span>
            <input type="number" min={0} max={10} disabled={!editable} value={img.borderWidth ?? 0} onChange={e => props.onUpdateImage(img.id, { borderWidth: Number(e.target.value) || 0 })} />
          </label>
          <label className="studio-prop-row">
            <span>{t('Opacidade')}</span>
            <input type="range" min={15} max={100} disabled={!editable} value={Math.round((img.opacity ?? 1) * 100)} onChange={e => props.onUpdateImage(img.id, { opacity: Number(e.target.value) / 100 })} />
          </label>
        </div>
      );
    }

    if (selection.table) {
      const tbl = selection.table;
      return (
        <div className="studio-inspector-stack">
          <div className="studio-selected-banner">
            <strong>{tbl.title || t('Tabelas')}</strong>
            <button type="button" className="studio-icon-mini danger" disabled={!editable} onClick={() => props.onDeleteTable(tbl.id)}>
              <Trash2 size={14} />
            </button>
          </div>
          <label className="studio-prop-row">
            <span>{t('Texto exibido')}</span>
            <input disabled={!editable} value={tbl.title || ''} onChange={e => props.onUpdateTable(tbl.id, { title: e.target.value })} />
          </label>
          <div className="studio-prop-grid2">
            <label className="studio-prop-col"><span>X</span><input type="number" disabled={!editable} value={Math.round(tbl.x)} onChange={e => props.onUpdateTable(tbl.id, { x: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>Y</span><input type="number" disabled={!editable} value={Math.round(tbl.y)} onChange={e => props.onUpdateTable(tbl.id, { y: Number(e.target.value) || 0 })} /></label>
            <label className="studio-prop-col"><span>{t('Largura (px)')}</span><input type="number" min={80} disabled={!editable} value={Math.round(tbl.w)} onChange={e => props.onUpdateTable(tbl.id, { w: Math.max(80, Number(e.target.value) || 80) })} /></label>
            <label className="studio-prop-col"><span>{t('Altura (px)')}</span><input type="number" min={40} disabled={!editable} value={Math.round(tbl.h)} onChange={e => props.onUpdateTable(tbl.id, { h: Math.max(40, Number(e.target.value) || 40) })} /></label>
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor do cabeçalho')}</span>
            <input type="color" disabled={!editable} value={tbl.headerBg || '#1B3584'} onChange={e => props.onUpdateTable(tbl.id, { headerBg: e.target.value })} />
          </div>
          <div className="studio-prop-row">
            <span>{t('Cor da borda')}</span>
            <input type="color" disabled={!editable} value={tbl.borderColor || '#CBD5E1'} onChange={e => props.onUpdateTable(tbl.id, { borderColor: e.target.value })} />
          </div>
          <label className="studio-prop-row">
            <span>{t('Tamanho da fonte')}</span>
            <input type="number" min={8} max={24} disabled={!editable} value={tbl.fontSize ?? 11} onChange={e => props.onUpdateTable(tbl.id, { fontSize: Math.max(8, Math.min(24, Number(e.target.value) || 11)) })} />
          </label>
          <div className="studio-prop-actions">
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onAddTableRow(tbl.id)}>+ {t('Adicionar linha')}</button>
            <button type="button" className="studio-btn-ghost" disabled={!editable} onClick={() => props.onAddTableCol(tbl.id)}>+ {t('Adicionar coluna')}</button>
          </div>
        </div>
      );
    }

    const bg = doc.studio?.background ?? {};
    return (
      <div className="studio-inspector-stack">
        <div className="studio-empty-selection">
          <strong>{t('Nenhum elemento selecionado')}</strong>
          <p>{t('Clique em um elemento do cronograma ou use as ferramentas acima para criar novos objetos.')}</p>
        </div>
        <div className="studio-prop-row">
          <span>{t('Cor do cabeçalho')}</span>
          <input type="color" disabled={!editable} value={bg.headerColor || '#1B3584'} onChange={e => props.onUpdateBackground({ headerColor: e.target.value })} />
        </div>
        <div className="studio-prop-row">
          <span>{t('Cor do fundo')}</span>
          <input type="color" disabled={!editable} value={bg.color || '#FFFFFF'} onChange={e => props.onUpdateBackground({ color: e.target.value })} />
        </div>
        <div className="studio-prop-row">
          <span>{t('Cor da grade')}</span>
          <input type="color" disabled={!editable} value={bg.gridColor || '#E2E8F0'} onChange={e => props.onUpdateBackground({ gridColor: e.target.value })} />
        </div>
        <div className="studio-prop-row">
          <span>{t('Mostrar grade')}</span>
          <label className="studio-switch">
            <input type="checkbox" disabled={!editable} checked={bg.showGrid !== false} onChange={e => props.onUpdateBackground({ showGrid: e.target.checked })} />
            <span />
          </label>
        </div>
        <div className="studio-prop-row">
          <span>{t('Meses alternados')}</span>
          <label className="studio-switch">
            <input type="checkbox" disabled={!editable} checked={bg.stripedMonths !== false} onChange={e => props.onUpdateBackground({ stripedMonths: e.target.checked })} />
            <span />
          </label>
        </div>
      </div>
    );
  };

  return (
    <aside ref={asideRef} className="studio-right-panel" aria-label={t('Marcos e eventos')}>
      <section className={`studio-right-top${listMinimized ? ' is-minimized' : ''}`} style={{ flex: listMinimized ? '0 0 auto' : inspectorMinimized ? '1 1 0%' : `0 0 ${panelSplit}%` }}>
        <div className="studio-tabs-header studio-tabs-with-collapse studio-list-tabs">
          <button
            type="button"
            className={rightTab === 'milestones' ? 'active' : ''}
            onClick={() => { onChangeRightTab('milestones'); setListMinimized(false); }}
          >
            {t('Marcos e eventos')} <span className="studio-tab-badge">{doc.events.length}</span>
          </button>
          <button
            type="button"
            className={rightTab === 'activities' ? 'active' : ''}
            onClick={() => { onChangeRightTab('activities'); setListMinimized(false); }}
          >
            {t('Atividades')} <span className="studio-tab-badge">{doc.activities.length}</span>
          </button>
          <button
            type="button"
            className="studio-panel-collapse-btn"
            aria-expanded={!listMinimized}
            aria-controls={listId}
            aria-label={t(listMinimized ? 'Expandir lista' : 'Minimizar lista')}
            title={t(listMinimized ? 'Expandir lista' : 'Minimizar lista')}
            onClick={() => setListMinimized(value => !value)}
          >
            {listMinimized ? <ChevronDown size={15} /> : <Minus size={15} />}
          </button>
          <button
            type="button"
            className="studio-panel-collapse-btn"
            onClick={props.onCollapsePanel}
            title={t('Ocultar painel lateral')}
            aria-label={t('Ocultar painel lateral')}
          >
            <PanelRightClose size={14} />
          </button>
        </div>

        {rightTab === 'milestones' ? (
          <div id={listId} className="studio-tab-body" hidden={listMinimized}>
            <div className="studio-list-actions">
              <button
                type="button"
                className="studio-primary-block-btn"
                disabled={!editable}
                onClick={props.onAddMilestone}
              >
                <Plus size={15} />
                <span>{t('Adicionar Marco')}</span>
              </button>
              <button
                type="button"
                className="studio-secondary-icon-btn"
                disabled={!editable}
                onClick={props.onOpenPresets}
                title={t('Milestones padrão')}
                aria-label={t('Milestones padrão')}
              >
                <Diamond size={14} />
              </button>
            </div>
            <div className="studio-search-mini">
              <Search size={13} />
              <input
                aria-label={t('Buscar marcos e eventos')}
                placeholder={t('Buscar elementos…')}
                value={listQuery}
                onChange={e => setListQuery(e.target.value)}
              />
            </div>
            <div className="studio-list-scroll">
              {filteredEvents.length ? filteredEvents.map(ev => {
                const iso = safeResolve(ev.when, plan);
                const color = ev.lineColor || '#152D83';
                const isSelected = selectedKind === 'event' && selectedId === ev.id;
                const menuOpen = openMenuId === `ev:${ev.id}`;
                return (
                  <div
                    key={ev.id}
                    className={`studio-list-item ${isSelected ? 'is-selected' : ''}`}
                    draggable={editable}
                    onDragStart={e => handleDragStart(e, 'milestone', ev.id)}
                    onClick={() => onSelect({ kind: 'event', id: ev.id })}
                    title={editable ? t('Arraste para o cronograma para definir a data') : ev.label}
                  >
                    <span className="studio-item-glyph">{renderShapeGlyph(ev.shape, color)}</span>
                    <span className="studio-item-name">{ev.label}</span>
                    <span className="studio-item-date">{numericDate(iso)}</span>
                    <div className="studio-item-menu-wrap" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        className="studio-item-more"
                        aria-label={t('Ações')}
                        onClick={() => setOpenMenuId(menuOpen ? null : `ev:${ev.id}`)}
                      >
                        <EllipsisVertical size={14} />
                      </button>
                      {menuOpen && (
                        <div className="studio-popover studio-item-popover" role="menu">
                          <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onDuplicateMilestone(ev.id); }}>{t('Duplicar marco')}</button>
                          <button type="button" className="danger" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onDeleteMilestone(ev.id); }}>{t('Excluir marco')}</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }) : (
                <p className="studio-empty-list">{t('Nenhum marco cadastrado neste plano.')}</p>
              )}
            </div>
          </div>
        ) : (
          <div id={listId} className="studio-tab-body" hidden={listMinimized}>
            <div className="studio-list-actions">
              <button
                type="button"
                className="studio-primary-block-btn"
                disabled={!editable || !components.length}
                onClick={() => props.onAddActivity(selection.component?.id || selection.activity?.componentId || components[0]?.id)}
              >
                <Plus size={15} />
                <span>{t('Nova atividade')}</span>
              </button>
              <button
                type="button"
                className="studio-secondary-icon-btn"
                disabled={!editable}
                onClick={props.onAddComponent}
                title={t('Novo grupo')}
                aria-label={t('Novo grupo')}
              >
                <FolderPlus size={14} />
              </button>
            </div>
            <div className="studio-search-mini">
              <Search size={13} />
              <input
                aria-label={t('Buscar atividades')}
                placeholder={t('Buscar elementos…')}
                value={listQuery}
                onChange={e => setListQuery(e.target.value)}
              />
            </div>
            <div className="studio-list-scroll">
              {components.map(comp => {
                const acts = orderedBuilderActivities(plan, comp.id).filter(
                  a => !normalizedQuery || a.name.toLowerCase().includes(normalizedQuery) || comp.name.toLowerCase().includes(normalizedQuery),
                );
                const compSelected = selectedKind === 'component' && selectedId === comp.id;
                const collapsed = props.isGroupCollapsed(comp.id);
                return (
                  <div key={comp.id} className="studio-tree-group">
                    <div
                      className={`studio-tree-component ${compSelected ? 'is-selected' : ''}${comp.hidden ? ' is-hidden-in-plan' : ''}`}
                      onClick={() => onSelect({ kind: 'component', id: comp.id })}
                    >
                      <button
                        type="button"
                        className="studio-tree-chevron"
                        aria-expanded={!collapsed}
                        aria-label={t('Atividades de {0} no painel', [comp.name])}
                        onClick={e => { e.stopPropagation(); props.onToggleGroupInMenu(comp.id); }}
                      >
                        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      </button>
                      <span className="studio-comp-dot" style={{ background: comp.color || '#1B3584' }} />
                      <span className="studio-item-name">{comp.name}</span>
                      <button type="button" className="studio-item-more" disabled={!editable}
                        aria-label={t(comp.hidden ? 'Mostrar grupo no plano' : 'Ocultar grupo no plano')}
                        title={t(comp.hidden ? 'Mostrar grupo no plano' : 'Ocultar grupo no plano')}
                        onClick={event => { event.stopPropagation(); props.onUpdateComponent(comp.id, { hidden: !comp.hidden }); }}>
                        {comp.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        type="button"
                        className="studio-item-more"
                        disabled={!editable}
                        title={t('Nova atividade')}
                        onClick={e => { e.stopPropagation(); props.onAddActivity(comp.id); }}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    {!collapsed && acts.map(act => {
                      const look = activityPresentation(doc.meta, act.status);
                      const color = act.fillColor || look.stroke;
                      const isSelected = selectedKind === 'activity' && selectedId === act.id;
                      const menuOpen = openMenuId === `act:${act.id}`;
                      const sIso = safeResolve(act.start, plan);
                      const eIso = safeResolve(act.end, plan);
                      return (
                        <div
                          key={act.id}
                          className={`studio-list-item studio-activity-row ${act.parentId ? 'is-subordinate' : ''} ${isSelected ? 'is-selected' : ''}${comp.hidden || act.hidden ? ' is-hidden-in-plan' : ''}`}
                          draggable={editable && !comp.hidden && !act.hidden}
                          onDragStart={e => handleDragStart(e, 'activity', act.id)}
                          onClick={() => onSelect({ kind: 'activity', id: act.id })}
                        >
                          <span className="studio-act-pill" style={{ background: color }} />
                          <div className="studio-act-meta">
                            <span className="studio-item-name">{act.name}</span>
                            <small>{sIso ? `${sIso.slice(5, 10)}` : '—'} → {eIso ? `${eIso.slice(5, 10)}` : '—'}{act.progress ? ` · ${act.progress}%` : ''}</small>
                          </div>
                          <button type="button" className="studio-item-more" disabled={!editable}
                            aria-label={t(act.hidden ? 'Mostrar atividade no plano' : 'Ocultar atividade no plano')}
                            title={t(act.hidden ? 'Mostrar atividade no plano' : 'Ocultar atividade no plano')}
                            onClick={event => { event.stopPropagation(); props.onUpdateActivity(act.id, { hidden: !act.hidden }); }}>
                            {act.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                          <div className="studio-item-menu-wrap" onClick={e => e.stopPropagation()}>
                            <button type="button" className="studio-item-more" onClick={() => setOpenMenuId(menuOpen ? null : `act:${act.id}`)}>
                              <EllipsisVertical size={14} />
                            </button>
                            {menuOpen && (
                              <div className="studio-popover studio-item-popover" role="menu">
                                <button type="button" onClick={() => { setOpenMenuId(null); props.onOpenPopupEditor({ kind: 'activity', id: act.id }); }}>{t('Editar')}</button>
                                <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onAddSubordinate(act.id); }}>{t('Nova subatividade')}</button>
                                <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onStartConnectFrom(act.id); }}>{t('Conectar')}</button>
                                <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onDuplicateActivity(act.id); }}>{t('Duplicar')}</button>
                                <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onMoveActivity(act.id, -1); }}>{t('Mover para cima')}</button>
                                <button type="button" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onMoveActivity(act.id, 1); }}>{t('Mover para baixo')}</button>
                                <button type="button" className="danger" disabled={!editable} onClick={() => { setOpenMenuId(null); props.onDeleteActivity(act.id); }}>{t('Excluir')}</button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {!listMinimized && !inspectorMinimized && <div
        className="studio-panel-inner-splitter"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('Divisão interna')}
        aria-valuemin={22}
        aria-valuemax={76}
        aria-valuenow={panelSplit}
        tabIndex={0}
        title={t('Arraste para ajustar a altura interna')}
        onPointerDown={beginInnerSplitDrag}
        onPointerMove={moveInnerSplitDrag}
        onPointerUp={endInnerSplitDrag}
        onPointerCancel={endInnerSplitDrag}
        onLostPointerCapture={endInnerSplitDrag}
        onDoubleClick={() => props.onResizeSplit?.(40)}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          props.onResizeSplit?.(Math.max(22, Math.min(76, panelSplit + (event.key === 'ArrowDown' ? 4 : -4))));
        }}
      />}

      <section className={`studio-right-bottom${inspectorMinimized ? ' is-minimized' : ''}`}>
        <div className="studio-tabs-header studio-properties-header">
          <button type="button" className="active" aria-expanded={!inspectorMinimized} aria-controls={inspectorId}
            onClick={() => setInspectorMinimized(false)}>
            {t('Propriedades')}
          </button>
          <button
            type="button"
            className="studio-panel-collapse-btn"
            aria-expanded={!inspectorMinimized}
            aria-controls={inspectorId}
            aria-label={t(inspectorMinimized ? 'Expandir propriedades' : 'Minimizar propriedades')}
            title={t(inspectorMinimized ? 'Expandir propriedades' : 'Minimizar propriedades')}
            onClick={() => setInspectorMinimized(value => !value)}
          >
            {inspectorMinimized ? <ChevronDown size={15} /> : <Minus size={15} />}
          </button>
        </div>

        <div id={inspectorId} className="studio-inspector-scroll" hidden={inspectorMinimized}>
          {renderInspectorProperties()}
        </div>
      </section>
    </aside>
  );
}
