import { useState } from 'react';
import { Ellipsis, Settings2 } from 'lucide-react';
import { t } from '../i18n';
import { useToolbarReorder } from '../toolbar-reorder';
import { ACTIVITY_TOOLS, ACTIVITY_TOOL_IDS, isActivityQuickEdit, type ActivityQuickEdit, type ActivityTool } from './studio-activity-tools';

export function StudioActivityToolbar({ items, locked, quickEdit, onAction, onConfigure, onCloseQuickEdit, onChangeItems }: {
  items: readonly ActivityTool[];
  locked: boolean;
  quickEdit: ActivityQuickEdit | null;
  onAction: (tool: ActivityTool) => void;
  onConfigure: () => void;
  onCloseQuickEdit?: () => void;
  onChangeItems?: (items: ActivityTool[]) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const available = ACTIVITY_TOOL_IDS.filter(tool => !items.includes(tool));
  const reorder = useToolbarReorder(items, onChangeItems ?? (() => {}));
  const toolButton = (tool: ActivityTool, inMore = false) => {
    const { Icon, label } = ACTIVITY_TOOLS[tool];
    const name = t(label);
    return <button type="button" aria-label={name} title={name} disabled={locked && tool !== 'edit'}
      className={tool === 'delete' ? 'danger' : undefined}
      aria-expanded={!inMore && isActivityQuickEdit(tool) ? quickEdit === tool : undefined}
      onClick={() => { setMoreOpen(false); onAction(tool); }}><Icon size={14} aria-hidden="true"/></button>;
  };
  return <>
    <div className="studio-activity-tool-strip" {...reorder.zone('bar')}>
      {items.map(tool => <div key={tool} {...reorder.item(tool)}>{toolButton(tool)}</div>)}
      {reorder.fromMore && !items.length && <span className="toolbar-drop-slot">{t('Solte na barra')}</span>}
    </div>
    {(available.length > 0 || (!!onChangeItems && items.length > 0)) && <button type="button" {...reorder.zone('more')} title={t('Mais ações da atividade')} aria-label={t('Mais ações da atividade')}
      aria-expanded={moreOpen} onClick={() => { if (!moreOpen) onCloseQuickEdit?.(); setMoreOpen(open => !open); }}><Ellipsis size={15} aria-hidden="true"/></button>}
    <button type="button" title={t('Personalizar barra da atividade')} aria-label={t('Personalizar barra da atividade')}
      onClick={() => { setMoreOpen(false); onConfigure(); }}><Settings2 size={15} aria-hidden="true"/></button>
    {moreOpen && available.length > 0 && <div className="studio-activity-more" {...reorder.zone('more')} role="group" aria-label={t('Mais ações da atividade')}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setMoreOpen(false); } }}>
      {available.map(tool => <div key={tool} {...reorder.item(tool, false)}>{toolButton(tool, true)}</div>)}
    </div>}
  </>;
}
