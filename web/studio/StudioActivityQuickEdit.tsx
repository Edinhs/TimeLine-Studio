import { useState, type ComponentType } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Link2 } from 'lucide-react';
import type { Activity, Anchor, Plan, StudioDependencyType } from '../../shared/types';
import { resolveAnchor } from '../../shared/time';
import { activityPresentation } from '../../shared/presentation';
import { defaultDelay } from '../../shared/timeline-edit';
import { STUDIO_COLOR_PALETTE, STUDIO_FONT_FAMILIES } from '../../shared/studio-editor';
import { activityMidpoint, durationBetween, orderedBuilderComponents } from '../pdp-builder-state';
import { makeId } from '../api';
import { t } from '../i18n';
import { ACTIVITY_TOOLS, type ActivityField } from './studio-activity-tools';
import { ActivityIconsEditor } from './StudioActivityAppearance';
import { contrastTextColor } from './studio-prefs';

export interface StudioActivityQuickEditProps {
  field: ActivityField;
  plan: Plan;
  activity: Activity;
  editable?: boolean;
  AnchorField?: ComponentType<{ value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string }>;
  onUpdate: (patch: Partial<Activity>, label?: string) => void;
  onSetDuration?: (days: number) => void;
  onStartConnect?: () => void;
  onAddDependency?: (toId: string, type: StudioDependencyType) => void;
  onDeleteDependency?: (depId: string) => void;
  onClose: () => void;
}

const STATUS_LABELS: Record<Activity['status'], string> = {
  planned: 'Planejada',
  ongoing: 'Em andamento',
  delayed: 'Atrasada',
  concluded: 'Concluída',
  concluded_delay: 'Concluída com atraso',
  attention: 'Atenção',
};

const WIDE_FIELDS = new Set<ActivityField>(['dates', 'dependencies', 'markers', 'delays', 'icons']);

function safeResolve(anchor: Anchor, plan: Plan): string {
  try {
    return resolveAnchor(anchor, plan.document, plan.sopDate);
  } catch {
    return '';
  }
}

export function StudioActivityQuickEdit({
  field,
  plan,
  activity,
  editable = true,
  AnchorField,
  onUpdate,
  onSetDuration,
  onStartConnect,
  onAddDependency,
  onDeleteDependency,
  onClose,
}: StudioActivityQuickEditProps) {
  const [newDepTarget, setNewDepTarget] = useState('');
  const [newDepType, setNewDepType] = useState<StudioDependencyType>('FS');

  const doc = plan.document;
  const title = t(ACTIVITY_TOOLS[field].label);
  const wide = WIDE_FIELDS.has(field);
  const startIso = safeResolve(activity.start, plan);
  const endIso = safeResolve(activity.end, plan);
  const duration = startIso && endIso ? durationBetween(startIso, endIso) : null;
  const midpoint = activityMidpoint(plan, activity);
  const look = activityPresentation(doc.meta, activity.status);
  const fill = activity.fillColor || look.fill;
  const primaryDelay = activity.delays[0];
  const delayEnd = primaryDelay?.end || '';
  const delayDays = endIso && delayEnd && delayEnd >= endIso ? durationBetween(endIso, delayEnd)?.days ?? 0 : 0;
  const components = orderedBuilderComponents(plan);
  const deps = (doc.studio?.dependencies ?? []).filter(d => d.fromId === activity.id || d.toId === activity.id);
  const candidates = [
    ...doc.activities.filter(a => a.id !== activity.id).map(a => ({ id: a.id, label: a.name })),
    ...doc.events.map(e => ({ id: e.id, label: `◆ ${e.label}` })),
  ];

  const renderBody = () => {
    switch (field) {
      case 'name':
        return (
          <input
            autoFocus
            aria-label={title}
            maxLength={300}
            disabled={!editable}
            value={activity.name}
            onChange={e => onUpdate({ name: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') onClose(); }}
          />
        );
      case 'component':
        return (
          <select
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={activity.componentId}
            onChange={e => {
              onUpdate({ componentId: e.target.value, parentId: undefined });
              onClose();
            }}
          >
            {components.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        );
      case 'parent':
        return (
          <select
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={activity.parentId || ''}
            onChange={e => {
              onUpdate({ parentId: e.target.value || undefined });
              onClose();
            }}
          >
            <option value="">{t('Sem atividade principal')}</option>
            {doc.activities.filter(a => a.componentId === activity.componentId && a.id !== activity.id).map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        );
      case 'owner':
        return (
          <input
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={activity.owner || ''}
            onChange={e => onUpdate({ owner: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter') onClose(); }}
          />
        );
      case 'category':
        return (
          <input
            autoFocus
            aria-label={title}
            maxLength={120}
            disabled={!editable}
            value={activity.category || ''}
            onChange={e => onUpdate({ category: e.target.value || undefined })}
            onKeyDown={e => { if (e.key === 'Enter') onClose(); }}
          />
        );
      case 'status':
        return (
          <div className="studio-quick-options">
            {(Object.entries(STATUS_LABELS) as [Activity['status'], string][]).map(([status, label]) => {
              const itemLook = activityPresentation(doc.meta, status);
              return (
                <button
                  key={status}
                  type="button"
                  disabled={!editable}
                  aria-pressed={activity.status === status}
                  onClick={() => {
                    onUpdate({ status });
                    onClose();
                  }}
                >
                  <span
                    className="studio-activity-color-preview"
                    aria-hidden="true"
                    style={{ background: itemLook.fill, borderColor: itemLook.stroke }}
                  />
                  <span>{t(label)}</span>
                </button>
              );
            })}
          </div>
        );
      case 'dates':
        return (
          <>
            <div className="studio-prop-col">
              <span className="studio-prop-label">{t('Início da atividade')}</span>
              {AnchorField ? (
                <fieldset className="studio-anchor-box" disabled={!editable}>
                  <AnchorField plan={plan} value={activity.start} onChange={start => onUpdate({ start })} />
                </fieldset>
              ) : (
                <input
                  autoFocus
                  type="date"
                  aria-label={t('Início da atividade')}
                  disabled={!editable}
                  value={startIso}
                  onChange={e => {
                    if (e.target.value) onUpdate({ start: { kind: 'absolute', date: e.target.value } });
                  }}
                />
              )}
            </div>
            <div className="studio-prop-col">
              <span className="studio-prop-label">{t('Fim da atividade')}</span>
              {AnchorField ? (
                <fieldset className="studio-anchor-box" disabled={!editable}>
                  <AnchorField plan={plan} value={activity.end} onChange={end => onUpdate({ end })} />
                </fieldset>
              ) : (
                <input
                  type="date"
                  aria-label={t('Fim da atividade')}
                  disabled={!editable}
                  value={endIso}
                  onChange={e => {
                    if (e.target.value) onUpdate({ end: { kind: 'absolute', date: e.target.value } });
                  }}
                />
              )}
            </div>
            <div className="studio-prop-col">
              <span className="studio-prop-label">{t('Data de atraso')}</span>
              <div className="studio-inline-add">
                <input
                  type="date"
                  aria-label={t('Data de atraso')}
                  disabled={!editable}
                  min={endIso || startIso || undefined}
                  value={delayEnd}
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) {
                      onUpdate({ delays: [] }, 'Atraso removido');
                      return;
                    }
                    const dStart = endIso && val >= endIso ? endIso : startIso && val >= startIso ? startIso : val;
                    onUpdate({ delays: [{ start: dStart, end: val }] }, 'Data de atraso definida');
                  }}
                />
                {delayEnd && (
                  <button
                    type="button"
                    disabled={!editable}
                    aria-label={t('Limpar data de atraso')}
                    title={t('Limpar data de atraso')}
                    onClick={() => onUpdate({ delays: [] }, 'Atraso removido')}
                  >
                    ×
                  </button>
                )}
              </div>
              <small className="studio-prop-hint">
                {delayEnd
                  ? `${delayDays > 0 ? `+${delayDays}d · ` : ''}${t('Destaque em vermelho pontilhado após o término.')}`
                  : t('Destaque em vermelho pontilhado após o término.')}
              </small>
            </div>
          </>
        );
      case 'duration':
        return (
          <input
            autoFocus
            type="number"
            min={0}
            max={3650}
            disabled={!editable || !startIso}
            aria-label={title}
            value={duration ? duration.days : 0}
            onChange={e => onSetDuration?.(Math.max(0, Number(e.target.value) || 0))}
          />
        );
      case 'border': {
        const borderVal = activity.borderWidth ?? 1.2;
        return (
          <label className="studio-quick-slider">
            <input
              autoFocus
              type="range"
              min={0}
              max={8}
              step={0.5}
              disabled={!editable}
              aria-label={title}
              value={borderVal}
              onChange={e => onUpdate({ borderWidth: Number(e.target.value) })}
            />
            <output>{borderVal}px</output>
          </label>
        );
      }
      case 'corners': {
        const radiusVal = activity.cornerRadius ?? 5;
        return (
          <label className="studio-quick-slider">
            <input
              autoFocus
              type="range"
              min={0}
              max={24}
              disabled={!editable}
              aria-label={title}
              value={radiusVal}
              onChange={e => onUpdate({ cornerRadius: Number(e.target.value) })}
            />
            <output>{radiusVal}px</output>
          </label>
        );
      }
      case 'typography':
        return (
          <select
            autoFocus
            disabled={!editable}
            aria-label={title}
            value={activity.fontFamily || 'Segoe UI'}
            onChange={e => onUpdate({ fontFamily: e.target.value })}
          >
            {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        );
      case 'textColor': {
        const currentColor = activity.textColor ?? contrastTextColor(fill);
        return (
          <div className="studio-palette-row">
            {STUDIO_COLOR_PALETTE.map(c => (
              <button
                key={c}
                type="button"
                disabled={!editable}
                className={`studio-palette-swatch ${currentColor.toUpperCase() === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onUpdate({ textColor: c })}
                aria-label={c}
              />
            ))}
            <input
              type="color"
              aria-label={title}
              disabled={!editable}
              value={currentColor}
              onChange={e => onUpdate({ textColor: e.target.value })}
            />
            {activity.textColor && (
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => onUpdate({ textColor: undefined })}
              >
                {t('Cor automática')}
              </button>
            )}
          </div>
        );
      }
      case 'alignment':
        return (
          <div className="studio-seg-btns">
            {(['left', 'center', 'right'] as const).map(al => (
              <button
                key={al}
                type="button"
                disabled={!editable}
                aria-label={al}
                aria-pressed={(activity.textAlign || 'center') === al}
                className={(activity.textAlign || 'center') === al ? 'active' : ''}
                onClick={() => onUpdate({ textAlign: al })}
              >
                {al === 'left' ? <AlignLeft size={13} /> : al === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
              </button>
            ))}
          </div>
        );
      case 'opacity': {
        const pct = Math.round((activity.opacity ?? 1) * 100);
        return (
          <label className="studio-quick-slider">
            <input
              autoFocus
              type="range"
              min={15}
              max={100}
              disabled={!editable}
              aria-label={title}
              value={pct}
              onChange={e => onUpdate({ opacity: Number(e.target.value) / 100 })}
            />
            <output>{pct}%</output>
          </label>
        );
      }
      case 'dependencies':
        return (
          <>
            {deps.map(dep => {
              const peerId = dep.fromId === activity.id ? dep.toId : dep.fromId;
              const peerName = doc.activities.find(a => a.id === peerId)?.name || doc.events.find(e => e.id === peerId)?.label || peerId;
              return (
                <div key={dep.id} className="studio-mini-chip-item">
                  <span>{dep.fromId === activity.id ? '→' : '←'} {peerName} ({dep.type})</span>
                  <button type="button" disabled={!editable} onClick={() => onDeleteDependency?.(dep.id)}>×</button>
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
                    onAddDependency?.(newDepTarget, newDepType);
                    setNewDepTarget('');
                  }
                }}
              >
                +
              </button>
            </div>
            {onStartConnect && (
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => {
                  onStartConnect();
                  onClose();
                }}
              >
                <Link2 size={11} /> {t('Conectar')}
              </button>
            )}
          </>
        );
      case 'markers':
        return (
          <>
            <div className="studio-prop-subhead">
              <span>{t('Marcadores')} ({activity.markers.length})</span>
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => onUpdate({
                  markers: [...activity.markers, { id: makeId(), label: 'Entrega', when: { kind: 'absolute', date: midpoint || startIso || '' }, color: '#243782' }],
                })}
              >
                + {t('Novo')}
              </button>
            </div>
            {activity.markers.map((marker, idx) => (
              <div key={marker.id} className="studio-mini-card">
                <input
                  disabled={!editable}
                  value={marker.label}
                  onChange={e => onUpdate({ markers: activity.markers.map((m, i) => i === idx ? { ...m, label: e.target.value } : m) })}
                />
                <input
                  type="date"
                  disabled={!editable}
                  value={marker.when ? safeResolve(marker.when, plan) : ''}
                  onChange={e => onUpdate({ markers: activity.markers.map((m, i) => i === idx ? { ...m, when: { kind: 'absolute', date: e.target.value } } : m) })}
                />
                <button type="button" disabled={!editable} onClick={() => onUpdate({ markers: activity.markers.filter((_, i) => i !== idx) })}>×</button>
              </div>
            ))}
          </>
        );
      case 'delays':
        return (
          <>
            <div className="studio-prop-subhead">
              <span>{t('Atrasos')} ({activity.delays.length})</span>
              <button
                type="button"
                className="studio-link-mini"
                disabled={!editable}
                onClick={() => onUpdate({ delays: [...activity.delays, defaultDelay(plan, activity)] })}
              >
                + {t('Novo')}
              </button>
            </div>
            {activity.delays.map((delay, idx) => (
              <div key={idx} className="studio-mini-card">
                <input
                  type="date"
                  disabled={!editable}
                  value={delay.start}
                  onChange={e => onUpdate({ delays: activity.delays.map((d, i) => i === idx ? { ...d, start: e.target.value } : d) })}
                />
                <input
                  type="date"
                  disabled={!editable}
                  value={delay.end}
                  onChange={e => onUpdate({ delays: activity.delays.map((d, i) => i === idx ? { ...d, end: e.target.value } : d) })}
                />
                <button type="button" disabled={!editable} onClick={() => onUpdate({ delays: activity.delays.filter((_, i) => i !== idx) })}>×</button>
              </div>
            ))}
          </>
        );
      case 'icons':
        return (
          <ActivityIconsEditor
            activity={activity}
            date={midpoint || startIso}
            editable={editable}
            onUpdate={patch => onUpdate(patch)}
          />
        );
    }
  };

  return (
    <div
      className={`studio-floating-quick-edit${wide ? ' is-wide' : ''}`}
      role="group"
      aria-label={title}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="studio-floating-quick-head">
        <strong>{title}</strong>
        <button type="button" className="studio-quick-close" aria-label={t('Fechar')} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="studio-floating-quick-body">{renderBody()}</div>
    </div>
  );
}
