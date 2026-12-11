import { useState, type ComponentType } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Circle,
  Diamond,
  Ellipsis,
  Flag,
  Settings2,
  Star,
  Triangle,
} from 'lucide-react';
import type { Anchor, Plan, TimelineEvent } from '../../shared/types';
import { resolveAnchor } from '../../shared/time';
import { isoWeek } from '../../shared/calendar';
import { STUDIO_COLOR_PALETTE, STUDIO_FONT_FAMILIES } from '../../shared/studio-editor';
import { isSopMilestone } from '../../shared/milestone-presets';
import { fmtDate } from '../api';
import { t } from '../i18n';
import { useToolbarReorder } from '../toolbar-reorder';
import {
  MILESTONE_TOOLS,
  MILESTONE_TOOL_IDS,
  isMilestoneQuickEdit,
  type MilestoneQuickEdit,
  type MilestoneTool,
} from './studio-milestone-tools';

const MILESTONE_SHAPES: { value: NonNullable<TimelineEvent['shape']>; label: string }[] = [
  { value: 'diamond', label: 'Diamante' },
  { value: 'circle', label: 'Círculo' },
  { value: 'flag', label: 'Bandeira' },
  { value: 'triangle', label: 'Triângulo' },
  { value: 'star', label: 'Estrela' },
];

const LABEL_POSITIONS: { value: NonNullable<TimelineEvent['labelPosition']>; label: string }[] = [
  { value: 'above', label: 'Acima' },
  { value: 'on_line', label: 'Sobre a linha' },
  { value: 'below', label: 'Abaixo' },
];

function safeResolve(anchor: Anchor, plan: Plan): string {
  try {
    return resolveAnchor(anchor, plan.document, plan.sopDate);
  } catch {
    return '';
  }
}

export function StudioMilestoneToolbar({
  items,
  locked,
  quickEdit,
  onAction,
  onConfigure,
  onCloseQuickEdit,
  onChangeItems,
}: {
  items: readonly MilestoneTool[];
  locked: boolean;
  quickEdit: MilestoneQuickEdit | null;
  onAction: (tool: MilestoneTool) => void;
  onConfigure: () => void;
  onCloseQuickEdit?: () => void;
  onChangeItems?: (items: MilestoneTool[]) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const available = MILESTONE_TOOL_IDS.filter(tool => !items.includes(tool));
  const reorder = useToolbarReorder(items, onChangeItems ?? (() => {}));

  const toolButton = (tool: MilestoneTool, inMore = false) => {
    const { Icon, label } = MILESTONE_TOOLS[tool];
    const name = t(label);
    return (
      <button
        type="button"
        aria-label={name}
        title={name}
        disabled={locked}
        className={tool === 'delete' ? 'danger' : undefined}
        aria-expanded={!inMore && isMilestoneQuickEdit(tool) ? quickEdit === tool : undefined}
        onClick={() => {
          setMoreOpen(false);
          onAction(tool);
        }}
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    );
  };

  return (
    <>
      <div className="studio-activity-tool-strip" {...reorder.zone('bar')}>
        {items.map(tool => (
          <div key={tool} {...reorder.item(tool)}>
            {toolButton(tool)}
          </div>
        ))}
        {reorder.fromMore && !items.length && (
          <span className="toolbar-drop-slot">{t('Solte na barra')}</span>
        )}
      </div>
      {(available.length > 0 || (!!onChangeItems && items.length > 0)) && (
        <button
          type="button"
          {...reorder.zone('more')}
          title={t('Mais ações do marco')}
          aria-label={t('Mais ações do marco')}
          aria-expanded={moreOpen}
          onClick={() => {
            if (!moreOpen) onCloseQuickEdit?.();
            setMoreOpen(open => !open);
          }}
        >
          <Ellipsis size={15} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        title={t('Personalizar barra do marco')}
        aria-label={t('Personalizar barra do marco')}
        onClick={() => {
          setMoreOpen(false);
          onConfigure();
        }}
      >
        <Settings2 size={15} aria-hidden="true" />
      </button>
      {moreOpen && available.length > 0 && (
        <div
          className="studio-activity-more"
          {...reorder.zone('more')}
          role="group"
          aria-label={t('Mais ações do marco')}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setMoreOpen(false);
            }
          }}
        >
          {available.map(tool => (
            <div key={tool} {...reorder.item(tool, false)}>
              {toolButton(tool, true)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function StudioMilestoneQuickEdit({
  field,
  plan,
  event,
  editable = true,
  AnchorField,
  onUpdate,
  onClose,
}: {
  field: MilestoneQuickEdit;
  plan: Plan;
  event: TimelineEvent;
  editable?: boolean;
  AnchorField?: ComponentType<{ value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string }>;
  onUpdate: (patch: Partial<TimelineEvent>, label?: string) => void;
  onClose: () => void;
}) {
  const title = t(MILESTONE_TOOLS[field].label);
  const wide = field === 'date';
  const iso = safeResolve(event.when, plan);
  const week = iso ? isoWeek(iso) : null;

  const renderBody = () => {
    switch (field) {
      case 'name':
        return (
          <input
            autoFocus
            aria-label={title}
            maxLength={300}
            disabled={!editable}
            value={event.label}
            onChange={e => onUpdate({ label: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter') onClose();
            }}
          />
        );
      case 'date':
        return (
          <>
            {AnchorField && !isSopMilestone(event) ? (
              <fieldset className="studio-anchor-box" disabled={!editable}>
                <AnchorField plan={plan} exclude={event.id} value={event.when} onChange={when => onUpdate({ when })} />
              </fieldset>
            ) : (
              <input
                autoFocus
                type="date"
                aria-label={title}
                disabled={!editable}
                value={iso}
                onChange={e => {
                  if (e.target.value) onUpdate({ when: { kind: 'absolute', date: e.target.value } });
                }}
              />
            )}
            {iso && (
              <small className="studio-prop-hint">
                {fmtDate(iso)}{week ? ` · ${t('Semana')} ${week.week}` : ''}
              </small>
            )}
          </>
        );
      case 'kind':
        return (
          <select
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={event.kind}
            onChange={e => {
              onUpdate({ kind: e.target.value as TimelineEvent['kind'] });
              onClose();
            }}
          >
            <option value="milestone">{t('Milestone')}</option>
            <option value="review">{t('Review')}</option>
            <option value="focus">{t('Focus')}</option>
            <option value="style_event">{t('Evento de estilo')}</option>
            <option value="custom">{t('Outro evento')}</option>
          </select>
        );
      case 'labelPosition':
        return (
          <div className="studio-quick-options">
            {LABEL_POSITIONS.map(pos => (
              <button
                key={pos.value}
                type="button"
                disabled={!editable}
                aria-pressed={(event.labelPosition || 'above') === pos.value}
                onClick={() => {
                  onUpdate({ labelPosition: pos.value });
                  onClose();
                }}
              >
                <span>{t(pos.label)}</span>
              </button>
            ))}
          </div>
        );
      case 'shape':
        return (
          <div className="studio-quick-options">
            {MILESTONE_SHAPES.map(sh => (
              <button
                key={sh.value}
                type="button"
                disabled={!editable}
                aria-pressed={(event.shape || 'diamond') === sh.value}
                onClick={() => {
                  onUpdate({ shape: sh.value });
                  onClose();
                }}
              >
                {sh.value === 'star' ? <Star size={14} /> : sh.value === 'triangle' ? <Triangle size={14} /> : sh.value === 'flag' ? <Flag size={14} /> : sh.value === 'circle' ? <Circle size={14} /> : <Diamond size={14} />}
                <span>{t(sh.label)}</span>
              </button>
            ))}
          </div>
        );
      case 'color': {
        const currentColor = (event.lineColor || '#152D83').toUpperCase();
        return (
          <div className="studio-palette-row">
            {STUDIO_COLOR_PALETTE.map(c => (
              <button
                key={c}
                type="button"
                disabled={!editable}
                className={`studio-palette-swatch ${currentColor === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onUpdate({ lineColor: c })}
                aria-label={c}
              />
            ))}
            <input
              type="color"
              aria-label={title}
              disabled={!editable}
              value={event.lineColor || '#152D83'}
              onChange={e => onUpdate({ lineColor: e.target.value })}
            />
          </div>
        );
      }
      case 'size': {
        const sizeVal = event.size || 16;
        return (
          <label className="studio-quick-slider">
            <input
              autoFocus
              type="range"
              min={10}
              max={28}
              step={2}
              disabled={!editable}
              aria-label={title}
              value={sizeVal}
              onChange={e => onUpdate({ size: Number(e.target.value) })}
            />
            <output>{sizeVal}px</output>
          </label>
        );
      }
      case 'typography': {
        const fontSize = event.fontSize || 11;
        return (
          <>
            <select
              autoFocus
              aria-label={title}
              disabled={!editable}
              value={event.fontFamily || 'Segoe UI'}
              onChange={e => onUpdate({ fontFamily: e.target.value })}
            >
              {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <label className="studio-quick-slider">
              <input
                type="range"
                min={8}
                max={24}
                disabled={!editable}
                aria-label={t('Tamanho da fonte')}
                value={fontSize}
                onChange={e => onUpdate({ fontSize: Number(e.target.value) })}
              />
              <output>{fontSize}px</output>
            </label>
          </>
        );
      }
      case 'line':
        return (
          <label className="studio-checkbox">
            <input
              type="checkbox"
              disabled={!editable}
              checked={event.showLine !== false}
              onChange={e => onUpdate({ showLine: e.target.checked })}
            />
            <span>{t('Mostrar linha do milestone')}</span>
          </label>
        );
      case 'lineStyle':
        return (
          <div className="studio-quick-options">
            <button
              type="button"
              disabled={!editable}
              aria-pressed={(event.lineStyle || 'dashed') === 'dashed'}
              onClick={() => {
                onUpdate({ lineStyle: 'dashed', showLine: true });
                onClose();
              }}
            >
              <svg width="24" height="6" aria-hidden="true">
                <line x1="0" y1="3" x2="24" y2="3" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" />
              </svg>
              <span>{t('Linha pontilhada')}</span>
            </button>
            <button
              type="button"
              disabled={!editable}
              aria-pressed={event.lineStyle === 'solid'}
              onClick={() => {
                onUpdate({ lineStyle: 'solid', showLine: true });
                onClose();
              }}
            >
              <svg width="24" height="6" aria-hidden="true">
                <line x1="0" y1="3" x2="24" y2="3" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span>{t('Linha contínua')}</span>
            </button>
          </div>
        );
      case 'border':
        return (
          <>
            <label className="studio-checkbox">
              <input
                type="checkbox"
                disabled={!editable}
                checked={event.showBorder !== false}
                onChange={e => onUpdate({ showBorder: e.target.checked })}
              />
              <span>{t('Borda')}</span>
            </label>
            {event.showBorder !== false && (
              <div className="studio-prop-row">
                <span>{t('Cor da borda')}</span>
                <input
                  type="color"
                  aria-label={t('Cor da borda')}
                  disabled={!editable}
                  value={event.borderColor || '#FFFFFF'}
                  onChange={e => onUpdate({ borderColor: e.target.value })}
                />
              </div>
            )}
          </>
        );
      case 'align':
        return (
          <div className="studio-seg-btns">
            {(['left', 'center', 'right'] as const).map(al => (
              <button
                key={al}
                type="button"
                disabled={!editable}
                aria-label={al}
                aria-pressed={(event.align || 'center') === al}
                className={(event.align || 'center') === al ? 'active' : ''}
                onClick={() => onUpdate({ align: al })}
              >
                {al === 'left' ? <AlignLeft size={13} /> : al === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
              </button>
            ))}
          </div>
        );
      case 'opacity': {
        const pct = Math.round((event.opacity ?? 1) * 100);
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
