import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, ChevronDown, Ellipsis, RotateCcw, Slash, X } from 'lucide-react';
import { DIMENSIONS, DIMENSION_PRESETS, dimension, type DimensionKey } from '../../shared/presentation';
import type { Activity, Plan } from '../../shared/types';
import { t } from '../i18n';
import { isLineTool, LINE_TOOLS, type StudioTool } from './studio-types';
import { TOOLBAR_TOOL_IDS, toolbarDefinition, type ToolbarToolId } from './studio-toolbar-config';
import { StudioToolbarLayout } from './StudioToolbarLayout';
import { ActivityLegendColor } from './StudioActivityAppearance';
import { useToolbarReorder } from '../toolbar-reorder';

interface StudioToolbarProps {
  editable: boolean;
  activeTool: StudioTool;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  showGrid: boolean;
  showTodayLine: boolean;
  meta: Plan['document']['meta'];
  toolbarItems: ToolbarToolId[];
  fontColor?: string;
  activity?: Activity;
  onChangeFontColor: (color?: string) => void;
  onChangeActivity: (patch: Partial<Activity>) => void;
  onChangeToolbar: (items: ToolbarToolId[]) => void;
  onSelectTool: (tool: StudioTool) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomChange: (zoom: number) => void;
  onFitToScreen: () => void;
  onUploadImage: (name: string, dataUrl: string) => void;
  onUploadError: (message: string) => void;
  onToggleGrid: () => void;
  onToggleTodayLine: () => void;
  onOpenLegendModal: () => void;
  onPreviewLayout: (layout: Record<string, number> | undefined) => void;
  onCommitLayout: (layout: Record<string, number> | undefined, label?: string) => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
}

const ZOOM_OPTIONS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2] as const;
const LINE_OPTIONS = {
  line: { label: 'Linha contínua', Icon: Slash },
  arrow: { label: 'Linha com seta', Icon: ArrowUpRight },
  dotted: { label: 'Linha pontilhada', Icon: Ellipsis },
};
const PANELS = {
  more: { label: 'Mais ferramentas', width: 300, height: 390 },
  order: { label: 'Organizar barra', width: 350, height: 440 },
  line: { label: 'Inserir linha', width: 190, height: 106 },
  dimensions: { label: 'Dimensões do gráfico', width: 326, height: 450 },
  fontColor: { label: 'Cor da fonte', width: 234, height: 113 },
  activityColor: { label: 'Cor da caixa de atividade', width: 250, height: 113 },
};
type Panel = keyof typeof PANELS;

export function StudioToolbar({
  editable, activeTool, zoom, canUndo, canRedo, hasSelection, showGrid, showTodayLine,
  meta, toolbarItems, fontColor, activity, onChangeFontColor, onChangeActivity,
  onChangeToolbar, onSelectTool, onUndo, onRedo, onZoomChange,
  onFitToScreen, onUploadImage, onUploadError, onToggleGrid, onToggleTodayLine,
  onOpenLegendModal, onPreviewLayout, onCommitLayout, onDuplicateSelection, onDeleteSelection,
}: StudioToolbarProps) {
  const [panel, setPanel] = useState<{ name: Panel; top: number; left: number; trigger: HTMLButtonElement } | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pendingLayoutRef = useRef<Record<string, number> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuItems = TOOLBAR_TOOL_IDS.filter(id => !toolbarItems.includes(id));
  const reorder = useToolbarReorder(toolbarItems, onChangeToolbar);
  const zoomOption = ZOOM_OPTIONS.find(value => Math.abs(value - zoom) < 0.01);

  const openPanel = (name: Panel, trigger: HTMLButtonElement) => {
    const rect = trigger.getBoundingClientRect();
    const { width, height } = PANELS[name];
    setPanel({
      name,
      trigger,
      top: name === 'more' ? rect.bottom + 6 : Math.max(4, Math.min(rect.bottom + 6, window.innerHeight - height - 8)),
      left: Math.max(4, Math.min(rect.left, window.innerWidth - width - 8)),
    });
  };

  const closePanel = (restoreFocus = false) => {
    if (restoreFocus) panel?.trigger.focus();
    setPanel(null);
  };

  useLayoutEffect(() => {
    setPanel(current => {
      if (current?.name !== 'more') return current;
      const rect = current.trigger.getBoundingClientRect();
      const top = rect.bottom + 6;
      const left = Math.max(4, Math.min(rect.left, window.innerWidth - PANELS.more.width - 8));
      return top === current.top && left === current.left ? current : { ...current, top, left };
    });
  }, [toolbarItems, reorder.fromMore]);

  useEffect(() => {
    if (!panel) return;
    panelRef.current?.querySelector<HTMLElement>('button:not(:disabled), select:not(:disabled)')?.focus({ preventScroll: true });
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panel.name === 'more' && target instanceof Element && target.closest('.studio-toolbar > [data-toolbar-draggable]')) return;
      if (!panelRef.current?.contains(target) && !panel.trigger.contains(target)) setPanel(null);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      panel.trigger.focus();
      setPanel(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeEscape, true);
    };
  }, [panel]);

  const commitPendingLayout = () => {
    if (!pendingLayoutRef.current) return;
    const captured = pendingLayoutRef.current;
    pendingLayoutRef.current = null;
    onCommitLayout(captured, t('Dimensões do gráfico alteradas'));
  };

  const handleImagePick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 450 * 1024) {
      onUploadError(t('Use uma imagem PNG ou JPEG de até 450 KB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onUploadImage(file.name.slice(0, 120), reader.result);
    };
    reader.readAsDataURL(file);
  };

  const actions: Partial<Record<ToolbarToolId, () => void>> = {
    undo: onUndo,
    redo: onRedo,
    zoomOut: () => onZoomChange(Math.max(0.4, Math.round((zoom - 0.1) * 100) / 100)),
    zoomIn: () => onZoomChange(Math.min(2.5, Math.round((zoom + 0.1) * 100) / 100)),
    fit: onFitToScreen,
    image: () => fileRef.current?.click(),
    legend: onOpenLegendModal,
    grid: onToggleGrid,
    today: onToggleTodayLine,
    duplicate: onDuplicateSelection,
    delete: onDeleteSelection,
  };
  const renderTool = (id: ToolbarToolId, inMore: boolean) => {
    const { label, Icon: DefaultIcon, mode, shortcut, requiresEdit } = toolbarDefinition(id);
    const disabled = (requiresEdit && !editable) ||
      (id === 'undo' && !canUndo) || (id === 'redo' && !canRedo) ||
      (id === 'fontColor' && !fontColor) || (id === 'activityColor' && !activity) ||
      ((id === 'duplicate' || id === 'delete') && !hasSelection);
    const pressed = mode ? activeTool === mode : id === 'line' ? isLineTool(activeTool) :
      id === 'grid' ? showGrid : id === 'today' ? showTodayLine : undefined;
    const popup = id === 'line' || id === 'dimensions' || id === 'fontColor' || id === 'activityColor' ? id : undefined;
    const Icon = id === 'line' && isLineTool(activeTool) ? LINE_OPTIONS[activeTool].Icon : DefaultIcon;
    if (id === 'zoom') {
      return (
        <label key={id} className={inMore ? 'studio-more-zoom' : undefined} data-studio-tool={id}>
          {inMore && <><Icon size={15} /> <span>{t(label)}</span></>}
          <select className="studio-zoom-select" aria-label={t(label)} value={zoomOption ?? 'custom'}
            onChange={event => onZoomChange(Number(event.target.value))}>
            {ZOOM_OPTIONS.map(value => <option key={value} value={value}>{Math.round(value * 100)}%</option>)}
            {zoomOption === undefined && <option value="custom" disabled>{Math.round(zoom * 100)}%</option>}
          </select>
        </label>
      );
    }
    const showLabel = inMore || id === 'fit' || id === 'legend' || id === 'dimensions';
    return (
      <button key={id} type="button" data-studio-tool={id}
        className={`${showLabel ? 'studio-tool-pill' : 'studio-tool-btn'}${pressed || (popup && panel?.name === popup) ? ' active' : ''}`}
        disabled={disabled} aria-label={t(label)} aria-pressed={pressed}
        aria-expanded={popup ? panel?.name === popup : undefined}
        aria-haspopup={popup ? 'dialog' : undefined}
        title={shortcut ? `${t(label)} (${shortcut})` : t(label)}
        onClick={event => {
          if (popup) {
            const trigger = inMore ? moreRef.current ?? event.currentTarget : event.currentTarget;
            if (panel?.name === popup) closePanel();
            else openPanel(popup, trigger);
            return;
          }
          if (inMore) closePanel(true);
          else if (panel?.name === 'more') closePanel();
          if (mode) onSelectTool(mode);
          else actions[id]?.();
        }}>
        <Icon size={15} />
        {showLabel && <span>{t(label)}</span>}
      </button>
    );
  };

  return (
    <div className="studio-toolbar" role="toolbar" aria-label={t('Configurações do PDP')} {...reorder.zone('bar')}>
      {toolbarItems.map(id => <div key={id} {...reorder.item(id)}>{renderTool(id, false)}</div>)}
      {reorder.fromMore && !toolbarItems.length && <span className="toolbar-drop-slot">{t('Solte na barra')}</span>}
      <button ref={moreRef} type="button" className="studio-tool-pill studio-more-trigger"
        {...reorder.zone('more')}
        aria-expanded={panel?.trigger === moreRef.current && !!panel}
        aria-haspopup="dialog"
        onClick={event => {
          if (panel?.trigger === event.currentTarget) closePanel();
          else openPanel('more', event.currentTarget);
        }}>
        <span>{t('Mais')}</span><ChevronDown size={13} />
      </button>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={handleImagePick} />

      {panel && createPortal(
        <div ref={panelRef} role="dialog" aria-label={t(PANELS[panel.name].label)}
          {...(panel.name === 'more' ? reorder.zone('more') : {})}
          className={panel.name === 'dimensions' ? 'studio-dimensions-window' : `studio-more-window studio-tools-popup studio-tools-popup-${panel.name}`}
          style={{ top: panel.top, left: panel.left, width: PANELS[panel.name].width }}>
          {panel.name !== 'line' && (
            <div className="studio-more-window-head">
              {panel.name === 'order' && (
                <button type="button" className="studio-more-close" aria-label={t('Voltar para Mais')}
                  onClick={() => openPanel('more', panel.trigger)}><ArrowLeft size={15} /></button>
              )}
              <strong>{t(PANELS[panel.name].label)}</strong>
              <button type="button" className="studio-more-close" onClick={() => closePanel(true)} aria-label={t('Fechar')}><X size={15} /></button>
            </div>
          )}
          {panel.name === 'more' && (
            <>
              {menuItems.length > 0 && <div className="studio-more-scroll">{menuItems.map(id => (
                <div key={id} {...reorder.item(id, false)}>{renderTool(id, true)}</div>
              ))}</div>}
              <div className="studio-more-footer">
                <button type="button" onClick={() => openPanel('order', panel.trigger)}>{t('Organizar barra')}</button>
              </div>
            </>
          )}
          {panel.name === 'order' && (
            <div className="studio-toolbar-layout-scroll"><StudioToolbarLayout items={toolbarItems} onChange={onChangeToolbar} /></div>
          )}
          {panel.name === 'line' && (
            <div className="studio-more-scroll">
              {LINE_TOOLS.map(tool => {
                const { label, Icon } = LINE_OPTIONS[tool];
                return (
                  <button key={tool} type="button" disabled={!editable} onClick={() => { closePanel(true); onSelectTool(tool); }}>
                    <Icon size={14} />{t(label)}
                  </button>
                );
              })}
            </div>
          )}
          {panel.name === 'fontColor' && fontColor && (
            <div className="studio-toolbar-color-field">
              <input type="color" aria-label={t('Cor da fonte')} value={fontColor}
                disabled={!editable} onChange={event => onChangeFontColor(event.target.value)} />
              <button type="button" className="studio-btn-ghost" disabled={!editable}
                onClick={() => onChangeFontColor()}>{t('Cor automática')}</button>
            </div>
          )}
          {panel.name === 'activityColor' && activity && (
            <div className="studio-toolbar-color-field">
              <ActivityLegendColor activity={activity} meta={meta} editable={editable} onUpdate={onChangeActivity} />
            </div>
          )}
          {panel.name === 'dimensions' && (
            <>
              <div className="studio-dimensions-scroll">
                <div className="studio-dimensions-hint">
                  {t('Arraste as barras para ajustar as dimensões em tempo real.')}
                </div>

                <div>
                  <div className="studio-more-section-title" style={{ paddingLeft: 0, paddingRight: 0 }}>
                    {t('Predefinições')}
                  </div>
                  <div className="studio-dimensions-presets">
                    {(
                      [
                        ['compacto', 'Compacto'],
                        ['padrao', 'Padrão'],
                        ['amplo', 'Amplo'],
                      ] as const
                    ).map(([presetKey, presetLabel]) => (
                      <button
                        key={presetKey}
                        type="button"
                        className="studio-dim-preset-btn"
                        disabled={!editable}
                        onClick={() => {
                          pendingLayoutRef.current = null;
                          onCommitLayout({ ...DIMENSION_PRESETS[presetKey] }, t('Dimensões do gráfico alteradas'));
                        }}
                      >
                        {t(presetLabel)}
                      </button>
                    ))}
                  </div>
                </div>

                {(Object.entries(DIMENSIONS) as [DimensionKey, (typeof DIMENSIONS)[DimensionKey]][]).map(([key, spec]) => {
                  const current = dimension(meta, key);
                  const formatted = key === 'font_scale' ? `${current.toFixed(2)}×` : `${Math.round(current)} px`;
                  return (
                    <label key={key} className="studio-dim-row">
                      <div className="studio-dim-row-head">
                        <span>{t(spec.label)}</span>
                        <span className="studio-dim-val">{formatted}</span>
                      </div>
                      <input
                        type="range"
                        className="studio-dim-slider"
                        min={spec.min}
                        max={spec.max}
                        step={spec.step}
                        value={current}
                        disabled={!editable}
                        aria-label={t(spec.label)}
                        onChange={e => {
                          const nextVal = Number(e.target.value);
                          const nextLayout: Record<string, number> = {};
                          for (const [k, v] of Object.entries(meta.layout || {})) {
                            if (typeof v === 'number' && Number.isFinite(v)) nextLayout[k] = v;
                          }
                          nextLayout[key] = nextVal;
                          pendingLayoutRef.current = nextLayout;
                          onPreviewLayout(nextLayout);
                        }}
                        onPointerUp={commitPendingLayout}
                        onKeyUp={commitPendingLayout}
                        onBlur={commitPendingLayout}
                      />
                      <div className="studio-dim-bounds">
                        <span>{key === 'font_scale' ? `${spec.min.toFixed(2)}×` : `${spec.min} px`}</span>
                        <span>{key === 'font_scale' ? `${spec.max.toFixed(2)}×` : `${spec.max} px`}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
              <div className="studio-dimensions-foot">
                <button
                  type="button"
                  className="studio-dim-reset-btn"
                  disabled={!editable || !meta.layout || Object.keys(meta.layout).length === 0}
                  onClick={() => {
                    pendingLayoutRef.current = null;
                    onCommitLayout(undefined, t('Dimensões restauradas'));
                  }}
                >
                  <RotateCcw size={13} />
                  <span>{t('Restaurar padrão')}</span>
                </button>
              </div>
            </>
          )}
        </div>,
        document.fullscreenElement || document.body,
      )}
    </div>
  );
}
