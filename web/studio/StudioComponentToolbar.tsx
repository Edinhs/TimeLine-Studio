import { useState } from 'react';
import { Cpu, Ellipsis, Flag, Rocket, Settings, Settings2, ShieldCheck, Wrench } from 'lucide-react';
import type { Component, Plan } from '../../shared/types';
import { STUDIO_COLOR_PALETTE } from '../../shared/studio-editor';
import { t } from '../i18n';
import { useToolbarReorder } from '../toolbar-reorder';
import {
  COMPONENT_TOOLS,
  COMPONENT_TOOL_IDS,
  isComponentQuickEdit,
  type ComponentQuickEdit,
  type ComponentTool,
} from './studio-component-tools';

const COMP_ICON_OPTIONS = [
  { id: 'settings', label: 'Engrenagem', Icon: Settings },
  { id: 'cpu', label: 'Hardware', Icon: Cpu },
  { id: 'wrench', label: 'Testes / Engenharia', Icon: Wrench },
  { id: 'shield', label: 'Homologação', Icon: ShieldCheck },
  { id: 'rocket', label: 'Lançamento', Icon: Rocket },
  { id: 'flag', label: 'Marco', Icon: Flag },
] as const;

export function StudioComponentToolbar({
  items,
  locked,
  quickEdit,
  onAction,
  onConfigure,
  onCloseQuickEdit,
  onChangeItems,
}: {
  items: readonly ComponentTool[];
  locked: boolean;
  quickEdit: ComponentQuickEdit | null;
  onAction: (tool: ComponentTool) => void;
  onConfigure: () => void;
  onCloseQuickEdit?: () => void;
  onChangeItems?: (items: ComponentTool[]) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const available = COMPONENT_TOOL_IDS.filter(tool => !items.includes(tool));
  const reorder = useToolbarReorder(items, onChangeItems ?? (() => {}));

  const toolButton = (tool: ComponentTool, inMore = false) => {
    const { Icon, label } = COMPONENT_TOOLS[tool];
    const name = t(label);
    return (
      <button
        type="button"
        aria-label={name}
        title={name}
        disabled={locked && tool !== 'edit'}
        className={tool === 'delete' ? 'danger' : undefined}
        aria-expanded={!inMore && isComponentQuickEdit(tool) ? quickEdit === tool : undefined}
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
          title={t('Mais ações do componente')}
          aria-label={t('Mais ações do componente')}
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
        title={t('Personalizar barra do componente')}
        aria-label={t('Personalizar barra do componente')}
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
          aria-label={t('Mais ações do componente')}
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

export function StudioComponentQuickEdit({
  field,
  plan,
  component,
  editable = true,
  onUpdate,
  onClose,
}: {
  field: ComponentQuickEdit;
  plan: Plan;
  component: Component;
  editable?: boolean;
  onUpdate: (patch: Partial<Component>, label?: string) => void;
  onClose: () => void;
}) {
  const title = t(COMPONENT_TOOLS[field].label);

  const renderBody = () => {
    switch (field) {
      case 'name':
        return (
          <input
            autoFocus
            aria-label={title}
            maxLength={300}
            disabled={!editable}
            value={component.name}
            onChange={e => onUpdate({ name: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter') onClose();
            }}
          />
        );
      case 'supplier':
        return (
          <input
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={component.supplier || ''}
            onChange={e => onUpdate({ supplier: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter') onClose();
            }}
          />
        );
      case 'group':
        return (
          <select
            autoFocus
            aria-label={title}
            disabled={!editable}
            value={component.groupId || ''}
            onChange={e => {
              onUpdate({ groupId: e.target.value || undefined });
              onClose();
            }}
          >
            <option value="">{t('Sem grupo')}</option>
            {plan.document.groups.map(g => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
        );
      case 'color': {
        const currentColor = (component.color || '#1B3584').toUpperCase();
        return (
          <div className="studio-palette-row">
            {STUDIO_COLOR_PALETTE.map(c => (
              <button
                key={c}
                type="button"
                disabled={!editable}
                className={`studio-palette-swatch ${currentColor === c ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onUpdate({ color: c })}
                aria-label={c}
              />
            ))}
            <input
              type="color"
              aria-label={title}
              disabled={!editable}
              value={component.color || '#1B3584'}
              onChange={e => onUpdate({ color: e.target.value })}
            />
          </div>
        );
      }
      case 'icon':
        return (
          <div className="studio-quick-options">
            {COMP_ICON_OPTIONS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                disabled={!editable}
                aria-pressed={(component.icon || 'settings') === id}
                onClick={() => {
                  onUpdate({ icon: id });
                  onClose();
                }}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{t(label)}</span>
              </button>
            ))}
          </div>
        );
    }
  };

  return (
    <div
      className="studio-floating-quick-edit"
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
