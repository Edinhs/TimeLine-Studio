import { useRef } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Minus, Plus, type LucideIcon } from 'lucide-react';
import { t } from '../i18n';
import { TOOLBAR_TOOL_IDS, toolbarDefinition, type ToolbarToolId } from './studio-toolbar-config';
import { moveToolbarItem } from '../toolbar-reorder';

export function StudioToolbarLayout({ items, onChange }: {
  items: ToolbarToolId[];
  onChange: (items: ToolbarToolId[]) => void;
}) {
  return <ToolbarLayout items={items} toolIds={TOOLBAR_TOOL_IDS} definition={toolbarDefinition} onChange={onChange}/>;
}

export function ToolbarLayout<T extends string>({ items, toolIds, definition, onChange }: {
  items: readonly T[];
  toolIds: readonly T[];
  definition: (id: T) => { Icon: LucideIcon; label: string };
  onChange: (items: T[]) => void;
}) {
  const dragging = useRef<T | null>(null);
  const available = toolIds.filter(id => !items.includes(id));
  const move = (id: T, index: number) => {
    if (index < 0 || index >= items.length) return;
    onChange(moveToolbarItem(items, id, index));
  };

  return (
    <div className="studio-toolbar-layout">
      <section aria-label={t('Na barra')}>
        <h5>{t('Na barra')} <span>{items.length}</span></h5>
        {items.length === 0 && <p>{t('Adicione ferramentas da lista abaixo.')}</p>}
        <ul>
          {items.map((id, index) => {
            const { Icon, label } = definition(id);
            const name = t(label);
            return (
              <li key={id} onDragOver={event => { if (dragging.current) event.preventDefault(); }}
                onDrop={event => {
                  event.preventDefault();
                  if (dragging.current) move(dragging.current, index);
                  dragging.current = null;
                }}>
                <span className="studio-tool-grip" aria-hidden="true" draggable
                  title={t('Arraste para reordenar')}
                  onDragStart={event => {
                    dragging.current = id;
                    event.dataTransfer.setData('text/plain', name);
                    event.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => { dragging.current = null; }}>
                  <GripVertical size={15} />
                </span>
                <Icon size={15} aria-hidden="true" /> <span className="studio-layout-tool-name">{name}</span>
                <button type="button" disabled={index === 0} aria-label={t('Mover {0} para cima', [name])} onClick={() => move(id, index - 1)}><ArrowUp size={14} /></button>
                <button type="button" disabled={index === items.length - 1} aria-label={t('Mover {0} para baixo', [name])} onClick={() => move(id, index + 1)}><ArrowDown size={14} /></button>
                <button type="button" aria-label={t('Remover {0} da barra', [name])} onClick={() => onChange(items.filter(item => item !== id))}><Minus size={14} /></button>
              </li>
            );
          })}
        </ul>
      </section>
      {available.length > 0 && (
        <section aria-label={t('Em Mais')}>
          <h5>{t('Em Mais')} <span>{available.length}</span></h5>
          <ul>
            {available.map(id => {
              const { Icon, label } = definition(id);
              const name = t(label);
              return (
                <li key={id}>
                  <Icon size={15} aria-hidden="true" /> <span className="studio-layout-tool-name">{name}</span>
                  <button type="button" aria-label={t('Adicionar {0} à barra', [name])} onClick={() => onChange([...items, id])}><Plus size={15} /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
