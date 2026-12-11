import { useRef, useState, type PointerEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Diamond,
  Eye,
  EyeOff,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  LockOpen,
  Minus,
  PanelBottomClose,
  PanelBottomOpen,
  Plus,
  Redo2,
  Shapes,
  Table,
  Type,
  Undo2,
} from 'lucide-react';
import type { Plan, StudioLayerKey } from '../../shared/types';
import { DEFAULT_STUDIO_LAYERS, getLayers, getStudioData, type StudioHistoryState } from '../../shared/studio-editor';
import { activityPresentation } from '../../shared/presentation';
import { resolveAnchor } from '../../shared/time';
import { t } from '../i18n';
import type { StudioPreferences } from './studio-prefs';
import type { StudioSelectionItem, StudioViewportState } from './studio-types';

export interface StudioBottomDockProps {
  plan: Plan;
  editable: boolean;
  collapsed: boolean;
  dockHeight: number;
  dockPanels: StudioPreferences['dockPanels'];
  zoom: number;
  viewport: StudioViewportState;
  canvasSize: { width: number; height: number };
  history: StudioHistoryState;
  onToggleCollapse: () => void;
  onZoomChange: (zoom: number) => void;
  onNavigateViewport: (fractionX: number, fractionY: number) => void;
  onToggleLayerVisible: (key: StudioLayerKey) => void;
  onToggleLayerLock: (key: StudioLayerKey) => void;
  onReorderLayers: (fromIndex: number, toIndex: number) => void;
  onSelectElement: (item: StudioSelectionItem) => void;
  onUndo: () => void;
  onRedo: () => void;
  onJumpHistory: (entryId: string) => void;
}

const LAYER_ICONS: Record<StudioLayerKey, typeof Diamond> = {
  milestones: Diamond,
  activities: Layers,
  dependencies: Link2,
  shapes: Shapes,
  texts: Type,
  images: ImageIcon,
  tables: Table,
  background: Grid3x3,
};

function relativeTime(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 45) return 'agora';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min atrás`;
  const hours = Math.round(minutes / 60);
  return `${hours} h atrás`;
}

export function StudioBottomDock({
  plan,
  editable,
  collapsed,
  dockHeight,
  dockPanels,
  zoom,
  viewport,
  canvasSize,
  history,
  onToggleCollapse,
  onZoomChange,
  onNavigateViewport,
  onToggleLayerVisible,
  onToggleLayerLock,
  onReorderLayers,
  onSelectElement,
  onUndo,
  onRedo,
  onJumpHistory,
}: StudioBottomDockProps) {
  const [expandedLayer, setExpandedLayer] = useState<StudioLayerKey | null>(null);
  const minimapRef = useRef<SVGSVGElement>(null);
  const draggingMinimap = useRef(false);

  const doc = plan.document;
  const studio = getStudioData(doc);
  const layers = getLayers(doc);
  const chartStartMs = Date.parse(`${doc.meta.chartStart}T12:00:00Z`) || Date.now();
  const chartEndMs = Math.max(chartStartMs + 86400000, Date.parse(`${doc.meta.chartEnd}T12:00:00Z`) || chartStartMs + 365 * 86400000);

  const layerCount = (key: StudioLayerKey): number => {
    if (key === 'milestones') return doc.events.length;
    if (key === 'activities') return doc.activities.length;
    if (key === 'dependencies') return studio.dependencies.length;
    if (key === 'shapes') return studio.shapes.length;
    if (key === 'texts') return (doc.annotations ?? []).length;
    if (key === 'images') return studio.images.length;
    if (key === 'tables') return studio.tables.length;
    return 1;
  };

  const layerItems = (key: StudioLayerKey): { label: string; item: StudioSelectionItem }[] => {
    if (key === 'milestones') return doc.events.map(e => ({ label: e.label, item: { kind: 'event', id: e.id } }));
    if (key === 'activities') return doc.activities.map(a => ({ label: a.name, item: { kind: 'activity', id: a.id } }));
    if (key === 'dependencies') return studio.dependencies.map(d => ({ label: d.label || `${d.type} (${d.fromId.slice(0, 6)}→${d.toId.slice(0, 6)})`, item: { kind: 'dependency', id: d.id } }));
    if (key === 'shapes') return studio.shapes.map(s => ({ label: s.label || s.kind, item: { kind: 'shape', id: s.id } }));
    if (key === 'texts') return (doc.annotations ?? []).map(n => ({ label: n.text.slice(0, 28), item: { kind: 'text', id: n.id } }));
    if (key === 'images') return studio.images.map(i => ({ label: i.name, item: { kind: 'image', id: i.id } }));
    if (key === 'tables') return studio.tables.map(tbl => ({ label: tbl.title || `Tabela (${tbl.headers.length}x${tbl.rows.length})`, item: { kind: 'table', id: tbl.id } }));
    return [];
  };

  const navigateFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const svg = minimapRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const fx = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const fy = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    onNavigateViewport(fx, fy);
  };

  const miniW = 240;
  const miniH = 74;
  const scrollW = Math.max(1, viewport.scrollWidth || canvasSize.width * zoom);
  const scrollH = Math.max(1, viewport.scrollHeight || canvasSize.height * zoom);
  const vpW = Math.max(18, Math.min(miniW, ((viewport.clientWidth || scrollW) / scrollW) * miniW));
  const vpH = Math.max(12, Math.min(miniH, ((viewport.clientHeight || scrollH) / scrollH) * miniH));
  const vpX = Math.max(0, Math.min(miniW - vpW, (viewport.scrollLeft / scrollW) * miniW));
  const vpY = Math.max(0, Math.min(miniH - vpH, (viewport.scrollTop / scrollH) * miniH));

  const timelineEntries = [
    ...history.past.map(entry => ({ ...entry, isCurrent: false, isFuture: false })),
    { ...history.present, isCurrent: true, isFuture: false },
    ...history.future.map(entry => ({ ...entry, isCurrent: false, isFuture: true })),
  ].reverse();

  const cols: string[] = [];
  if (dockPanels.minimap) cols.push('minmax(200px, 260px)');
  if (dockPanels.layers) cols.push('minmax(0, 1fr)');
  if (dockPanels.history) cols.push('minmax(0, 1fr)');

  if (collapsed || !cols.length) {
    return (
      <div className="studio-dock studio-dock-collapsed">
        <button type="button" className="studio-dock-toggle" onClick={onToggleCollapse}>
          <PanelBottomOpen size={14} />
          <span>{t('Mini Mapa')} · {t('Camadas')} · {t('Histórico')}</span>
        </button>
      </div>
    );
  }

  return (
    <section
      className="studio-dock"
      style={{ height: `min(${dockHeight}px, 26dvh)`, gridTemplateColumns: cols.join(' ') }}
      aria-label={t('Camadas')}
    >
      {dockPanels.minimap && (
        <div className="studio-dock-panel studio-minimap-panel">
          <header className="studio-dock-header">
            <span>{t('Mini Mapa')}</span>
            <div className="studio-dock-actions">
              <button
                type="button"
                onClick={() => onZoomChange(Math.max(0.4, Math.round((zoom - 0.1) * 100) / 100))}
                aria-label={t('Diminuir zoom')}
                title={t('Diminuir zoom')}
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                onClick={() => onZoomChange(Math.min(2.5, Math.round((zoom + 0.1) * 100) / 100))}
                aria-label={t('Aumentar zoom')}
                title={t('Aumentar zoom')}
              >
                <Plus size={12} />
              </button>
            </div>
          </header>
          <div className="studio-minimap-body">
            <svg
              ref={minimapRef}
              viewBox={`0 0 ${miniW} ${miniH}`}
              className="studio-minimap-svg"
              onPointerDown={e => {
                draggingMinimap.current = true;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                navigateFromPointer(e);
              }}
              onPointerMove={e => {
                if (draggingMinimap.current) navigateFromPointer(e);
              }}
              onPointerUp={e => {
                draggingMinimap.current = false;
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              }}
            >
              <rect width={miniW} height={miniH} rx={4} fill="#F8FAFC" />
              <rect x={42} y={0} width={miniW - 42} height={9} fill="#1B3584" />
              <rect x={0} y={0} width={42} height={miniH} fill="#EEF2F8" />
              {doc.events.map(ev => {
                try {
                  const ms = Date.parse(`${resolveAnchor(ev.when, doc, plan.sopDate)}T12:00:00Z`);
                  const x = 44 + Math.max(0, Math.min(1, (ms - chartStartMs) / (chartEndMs - chartStartMs))) * (miniW - 48);
                  return (
                    <g key={ev.id}>
                      <line x1={x} y1={10} x2={x} y2={miniH - 2} stroke="#94A3B8" strokeWidth={0.6} strokeDasharray="2 2" />
                      <polygon points={`${x},12 ${x + 2.5},14.5 ${x},17 ${x - 2.5},14.5`} fill={ev.lineColor || '#152D83'} />
                    </g>
                  );
                } catch {
                  return null;
                }
              })}
              {doc.activities.slice(0, 28).map((act, idx) => {
                try {
                  const sMs = Date.parse(`${resolveAnchor(act.start, doc, plan.sopDate)}T12:00:00Z`);
                  const eMs = Date.parse(`${resolveAnchor(act.end, doc, plan.sopDate)}T12:00:00Z`);
                  const x1 = 44 + Math.max(0, Math.min(1, (sMs - chartStartMs) / (chartEndMs - chartStartMs))) * (miniW - 48);
                  const x2 = 44 + Math.max(0, Math.min(1, (eMs - chartStartMs) / (chartEndMs - chartStartMs))) * (miniW - 48);
                  const y = 21 + (idx % 10) * 4.8;
                  const fill = act.fillColor || activityPresentation(doc.meta, act.status).stroke;
                  return <rect key={act.id} x={x1} y={y} width={Math.max(4, x2 - x1)} height={3} rx={1} fill={fill} />;
                } catch {
                  return null;
                }
              })}
              <rect
                className="studio-minimap-viewport"
                x={vpX}
                y={vpY}
                width={vpW}
                height={vpH}
                rx={2}
                fill="rgba(37, 99, 235, 0.16)"
                stroke="#2563EB"
                strokeWidth={1.5}
              />
            </svg>
          </div>
        </div>
      )}

      {dockPanels.layers && (
        <div className="studio-dock-panel studio-layers-panel">
          <header className="studio-dock-header">
            <span>{t('Camadas')}</span>
            <span className="studio-dock-badge">{layers.filter(l => l.visible).length}/{layers.length}</span>
          </header>
          <div className="studio-dock-scroll">
            {layers.map((layer, index) => {
              const def = DEFAULT_STUDIO_LAYERS.find(d => d.key === layer.key);
              const LayerIcon = LAYER_ICONS[layer.key];
              const count = layerCount(layer.key);
              const isExpanded = expandedLayer === layer.key;
              const items = isExpanded ? layerItems(layer.key) : [];
              return (
                <div key={layer.key} className="studio-layer-group">
                  <div className={`studio-layer-row ${!layer.visible ? 'is-hidden' : ''} ${layer.locked ? 'is-locked' : ''}`}>
                    <button
                      type="button"
                      className="studio-layer-icon-btn"
                      onClick={() => onToggleLayerVisible(layer.key)}
                      title={layer.visible ? t('Ocultar camada') : t('Exibir camada')}
                      aria-label={layer.visible ? t('Ocultar camada') : t('Exibir camada')}
                    >
                      {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <button
                      type="button"
                      className="studio-layer-icon-btn"
                      onClick={() => onToggleLayerLock(layer.key)}
                      title={layer.locked ? t('Desbloquear camada') : t('Bloquear camada')}
                      aria-label={layer.locked ? t('Desbloquear camada') : t('Bloquear camada')}
                    >
                      {layer.locked ? <Lock size={12} /> : <LockOpen size={12} />}
                    </button>
                    <button
                      type="button"
                      className="studio-layer-name"
                      onClick={() => setExpandedLayer(isExpanded ? null : layer.key)}
                    >
                      <LayerIcon size={13} />
                      <span>{t(def?.label || layer.key)}</span>
                      <small>{count}</small>
                      {layer.key !== 'background' && count > 0 && (
                        isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />
                      )}
                    </button>
                    <div className="studio-layer-order">
                      <button
                        type="button"
                        disabled={!editable || index === 0}
                        onClick={() => onReorderLayers(index, index - 1)}
                        title={t('Subir camada')}
                        aria-label={t('Subir camada')}
                      >
                        <ChevronUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={!editable || index === layers.length - 1}
                        onClick={() => onReorderLayers(index, index + 1)}
                        title={t('Descer camada')}
                        aria-label={t('Descer camada')}
                      >
                        <ChevronDown size={12} />
                      </button>
                    </div>
                  </div>
                  {isExpanded && items.length > 0 && (
                    <div className="studio-layer-children">
                      {items.slice(0, 20).map(entry => (
                        <button
                          key={`${entry.item.kind}-${entry.item.id}`}
                          type="button"
                          className="studio-layer-child"
                          onClick={() => onSelectElement(entry.item)}
                        >
                          {entry.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {dockPanels.history && (
        <div className="studio-dock-panel studio-history-panel">
          <header className="studio-dock-header">
            <span>{t('Histórico')}</span>
            <div className="studio-dock-actions">
              <button
                type="button"
                disabled={!editable || !history.past.length}
                onClick={onUndo}
                title={t('Desfazer')}
                aria-label={t('Desfazer')}
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                disabled={!editable || !history.future.length}
                onClick={onRedo}
                title={t('Refazer')}
                aria-label={t('Refazer')}
              >
                <Redo2 size={13} />
              </button>
              <button
                type="button"
                onClick={onToggleCollapse}
                title={t('Recolher painel inferior')}
                aria-label={t('Recolher painel inferior')}
              >
                <PanelBottomClose size={13} />
              </button>
            </div>
          </header>
          <div className="studio-dock-scroll">
            {timelineEntries.length ? (
              timelineEntries.map(entry => (
                <button
                  key={entry.id}
                  type="button"
                  className={`studio-history-row ${entry.isCurrent ? 'is-current' : ''} ${entry.isFuture ? 'is-future' : ''}`}
                  disabled={!editable}
                  onClick={() => onJumpHistory(entry.id)}
                >
                  <span className="studio-history-dot" />
                  <span className="studio-history-label">{entry.label}</span>
                  <small>{relativeTime(entry.at)}</small>
                </button>
              ))
            ) : (
              <p className="studio-dock-empty">{t('Nenhuma ação registrada ainda.')}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
