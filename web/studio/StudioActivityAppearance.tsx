import { useState } from 'react';
import { ICON_OPTIONS, ICON_PATHS } from '../../shared/activity-icons';
import { activityLegendColorPatch, activityPresentation, legendSettings } from '../../shared/presentation';
import type { Activity, ActivityIcon, ActivityIconKind, PlanDocument } from '../../shared/types';
import { Trash2 } from 'lucide-react';
import { fmtDate, makeId } from '../api';
import { t } from '../i18n';
import { Modal } from '../ui';

export function ActivityLegendColor({ activity, meta, editable, onUpdate }: {
  activity: Activity;
  meta: PlanDocument['meta'];
  editable: boolean;
  onUpdate: (patch: Partial<Activity>) => void;
}) {
  const palette = legendSettings(meta).statuses;
  const status = activityPresentation(meta, activity.status);
  const fill = activity.fillColor?.toUpperCase() ?? status.fill;
  const stroke = activity.borderColor?.toUpperCase() ?? status.stroke;
  const explicit = Boolean(activity.fillColor || activity.borderColor);
  const matched = palette.find(item => item.fill === fill && item.stroke === stroke);
  const current = explicit ? matched?.fill ?? 'legacy' : '';

  return (
    <div className="studio-activity-color">
      <span className="studio-activity-color-preview" aria-hidden="true" style={{ background: fill, borderColor: stroke }} />
      <select aria-label={t('Cor da atividade na legenda')} value={current} disabled={!editable} onChange={event => {
        const patch = activityLegendColorPatch(event.target.value);
        if (patch) onUpdate(patch);
      }}>
        <option value="">{t('Automática pelo status')}</option>
        {current === 'legacy' && <option value="legacy" disabled>{t('Cor personalizada existente')}</option>}
        {palette.map(item => <option key={item.key} value={item.fill}>{t(item.label)}</option>)}
      </select>
    </div>
  );
}

function ActivityIconPreview({ kind, color }: { kind: ActivityIconKind; color: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICON_PATHS[kind]} fill={color} fillRule="evenodd" />
    </svg>
  );
}

export function ActivityIconFields({ icon, date, editable = true, onChange }: {
  icon: ActivityIcon;
  date?: string;
  editable?: boolean;
  onChange: (patch: Partial<ActivityIcon>) => void;
}) {
  const fallback = ICON_OPTIONS.find(option => option.kind === icon.kind)?.color ?? '#243782';
  return (
    <div className="studio-icon-fields">
      <label>{t('Tipo do ícone')}
        <select disabled={!editable} value={icon.kind} onChange={event => onChange({ kind: event.target.value as ActivityIconKind })}>
          {ICON_OPTIONS.map(option => <option key={option.kind} value={option.kind}>{t(option.label)}</option>)}
        </select>
      </label>
      <label>{t('Rótulo do ícone')}
        <input disabled={!editable} value={icon.label ?? ''} maxLength={500} onChange={event => onChange({ label: event.target.value })} />
      </label>
      <label>{t('Data')}
        <input disabled={!editable} type="date" value={date ?? ''} onChange={event => {
          if (event.target.value) onChange({ when: { kind: 'absolute', date: event.target.value } });
        }} />
      </label>
      <label>{t('Cor do ícone')}
        <input disabled={!editable} type="color" value={icon.color ?? fallback} onChange={event => onChange({ color: event.target.value })} />
      </label>
    </div>
  );
}

export function ActivityIconEditorModal({ icon, date, editable = true, onUpdate, onDelete, onClose }: {
  icon: ActivityIcon;
  date?: string;
  editable?: boolean;
  onUpdate: (patch: Partial<ActivityIcon>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const option = ICON_OPTIONS.find(item => item.kind === icon.kind);
  const label = icon.label || t(option?.label ?? icon.kind);
  const color = icon.color ?? option?.color ?? '#243782';
  return (
    <Modal title={t('Editar ícone')} onClose={onClose}>
      <div className="studio-popup-body">
        <div className="studio-popup-preview">
          <div className="studio-icon-modal-preview">
            <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
              <path d={ICON_PATHS[icon.kind]} fill={color} fillRule="evenodd" />
            </svg>
            <strong>{label}</strong>
            {date && <small>{fmtDate(date)}</small>}
          </div>
        </div>
        <ActivityIconFields icon={icon} date={date} editable={editable} onChange={onUpdate} />
      </div>
      <footer className="dialog-actions">
        <button type="button" className="danger-button" disabled={!editable} onClick={() => { onDelete(); onClose(); }}>
          {t('Excluir ícone')}
        </button>
        <button type="button" className="primary-button" onClick={onClose}>
          {t('Concluir')}
        </button>
      </footer>
    </Modal>
  );
}

export function ActivityIconsEditor({ activity, date, editable, onUpdate }: {
  activity: Activity;
  date?: string | null;
  editable: boolean;
  onUpdate: (patch: Partial<Activity>) => void;
}) {
  const [editingIconId, setEditingIconId] = useState<string | null>(null);
  const icons = activity.icons ?? [];
  const editingIcon = editingIconId ? icons.find(item => item.id === editingIconId) : undefined;
  return (
    <div className="studio-activity-icons">
      <div className="studio-chip-row">
        {ICON_OPTIONS.map(option => (
          <button key={option.kind} type="button" disabled={!editable || !date || icons.length >= 100} title={t(option.label)}
            onClick={() => {
              if (!date) return;
              onUpdate({ icons: [...icons, { id: makeId(), kind: option.kind, when: { kind: 'absolute', date }, color: option.color, offsetY: -18 }] });
            }}>
            <ActivityIconPreview kind={option.kind} color={option.color} /> {t(option.label)}
          </button>
        ))}
      </div>
      {icons.map((icon, index) => {
        const option = ICON_OPTIONS.find(item => item.kind === icon.kind);
        const label = icon.label || t(option?.label ?? icon.kind);
        const color = icon.color ?? option?.color ?? '#243782';
        return (
          <div key={icon.id} className="studio-activity-icon-color">
            <button
              type="button"
              className="studio-activity-icon-trigger"
              disabled={!editable}
              aria-label={t('Editar ícone {0}', [label])}
              onClick={() => setEditingIconId(icon.id)}
            >
              <ActivityIconPreview kind={icon.kind} color={color} />
              <span>{label}</span>
            </button>
            <input type="color" value={color} disabled={!editable} aria-label={t('Cor do ícone {0} ({1})', [label, index + 1])}
              onChange={event => onUpdate({ icons: icons.map(item => item.id === icon.id ? { ...item, color: event.target.value } : item) })} />
            <button type="button" className="studio-icon-mini danger" disabled={!editable} title={t('Excluir ícone')}
              aria-label={t('Excluir ícone {0} ({1})', [label, index + 1])}
              onClick={() => onUpdate({ icons: icons.filter(item => item.id !== icon.id) })}><Trash2 size={14}/></button>
          </div>
        );
      })}
      {editingIcon && (
        <ActivityIconEditorModal
          icon={editingIcon}
          date={editingIcon.when.kind === 'absolute' ? editingIcon.when.date : (date ?? '')}
          editable={editable}
          onUpdate={patch => onUpdate({ icons: icons.map(item => item.id === editingIcon.id ? { ...item, ...patch } : item) })}
          onDelete={() => onUpdate({ icons: icons.filter(item => item.id !== editingIcon.id) })}
          onClose={() => setEditingIconId(null)}
        />
      )}
    </div>
  );
}
