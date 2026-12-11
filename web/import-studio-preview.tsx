import { useCallback, useEffect, useRef, useState } from 'react';
import { Diamond, Layers, Maximize2, Plus, Redo2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  Activity,
  Component,
  Plan,
  TimelineEvent,
} from '../shared/types';
import { addDays } from '../shared/time';
import { editPlanMilestone } from '../shared/milestone-presets';
import { removeReportActivityReferences } from '../shared/opr';
import {
  addStudioDependency,
  addSubordinateActivity,
  createStudioHistory,
  duplicateActivity,
  duplicateEvent,
  duplicateStudioShape,
  pushStudioHistory,
  redoStudioHistory,
  removeStudioAnnotation,
  removeStudioDependency,
  removeStudioImage,
  removeStudioShape,
  removeStudioTable,
  setActivityDurationDays,
  undoStudioHistory,
  updateStudioTableCell,
  type StudioHistoryState,
} from '../shared/studio-editor';
import { makeId, today } from './api';
import { AnchorInput } from './anchor-input';
import { t } from './i18n';
import { eventDependents, moveBuilderActivity, moveBuilderComponent, removeBuilderComponent } from './pdp-builder-state';
import { StudioCanvas } from './studio/StudioCanvas';
import { ActivityEditorModal, ComponentEditorModal, MilestoneEditorModal } from './studio/StudioPopups';
import type { StudioSelectionItem, StudioViewportState } from './studio/studio-types';
import './studio/pdp-studio.css';

export interface ImportStudioPreviewProps {
  plan: Plan;
  editable: boolean;
  onChange: (nextPlan: Plan) => void;
  onNotify?: (message: string, kind?: 'success' | 'error') => void;
}

export function ImportStudioPreview({
  plan,
  editable,
  onChange,
  onNotify,
}: ImportStudioPreviewProps) {
  const [zoom, setZoom] = useState(0.95);
  const manualZoomRef = useRef(false);
  const [selection, setSelection] = useState<StudioSelectionItem[]>(() =>
    plan.document.events[0] ? [{ kind: 'event', id: plan.document.events[0].id }] : [],
  );
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [popupEditor, setPopupEditor] = useState<StudioSelectionItem | null>(null);
  const [history, setHistory] = useState<StudioHistoryState>(() =>
    createStudioHistory(plan, t('Estado inicial')),
  );
  const [viewport, setViewport] = useState<StudioViewportState>({
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: 960,
    clientHeight: 500,
    scrollWidth: 1200,
    scrollHeight: 640,
  });
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 640 });

  useEffect(() => {
    manualZoomRef.current = false;
  }, [plan.id]);

  useEffect(() => {
    if (manualZoomRef.current || !viewport.clientWidth || !canvasSize.width) return;
    const fit = Math.max(0.45, Math.min(1.1, Math.floor(((viewport.clientWidth - 28) / canvasSize.width) * 100) / 100));
    setZoom(current => (Math.abs(fit - current) >= 0.02 ? fit : current));
  }, [viewport.clientWidth, canvasSize.width]);

  const handleFitToScreen = () => {
    manualZoomRef.current = false;
    if (!viewport.clientWidth || !canvasSize.width) {
      setZoom(1);
      return;
    }
    const fit = Math.max(0.45, Math.min(1.1, Math.floor(((viewport.clientWidth - 28) / canvasSize.width) * 100) / 100));
    setZoom(fit);
  };

  useEffect(() => {
    setSelection(current => {
      if (current.length > 0) return current;
      return plan.document.events[0] ? [{ kind: 'event', id: plan.document.events[0].id }] : [];
    });
  }, [plan.id, plan.document.events.length]);

  const commitChange = useCallback(
    (next: Plan, label: string) => {
      if (!editable) return;
      setHistory(prev => pushStudioHistory(prev, next, label, makeId()));
      onChange(next);
    },
    [editable, onChange],
  );

  const handleUndo = () => {
    if (!editable || !history.past.length) return;
    const nextHist = undoStudioHistory(history);
    setHistory(nextHist);
    onChange(structuredClone(nextHist.present.snapshot));
  };

  const handleRedo = () => {
    if (!editable || !history.future.length) return;
    const nextHist = redoStudioHistory(history);
    setHistory(nextHist);
    onChange(structuredClone(nextHist.present.snapshot));
  };

  const addMilestone = () => {
    if (!editable) return;
    const id = makeId();
    const next = structuredClone(plan);
    next.document.events.push({
      id,
      label: 'Novo marco',
      kind: 'milestone',
      when: { kind: 'absolute', date: plan.document.meta.chartStart || today() },
      showLine: true,
      lineStyle: 'dashed',
      lineColor: '#152D83',
      shape: 'diamond',
      size: 16,
    });
    setSelection([{ kind: 'event', id }]);
    commitChange(next, 'Marco adicionado');
  };

  const addComponent = () => {
    if (!editable) return;
    const id = makeId();
    const next = structuredClone(plan);
    next.document.components.push({
      id,
      name: 'Novo componente',
      order: Math.max(-1, ...next.document.components.map(c => c.order)) + 1,
      color: '#1B3584',
    });
    setSelection([{ kind: 'component', id }]);
    commitChange(next, 'Componente adicionado');
  };

  const addActivity = (componentId?: string, atDate?: string) => {
    if (!editable) return;
    const next = structuredClone(plan);
    let targetComp = componentId
      ? next.document.components.find(c => c.id === componentId)
      : next.document.components[0];
    if (!targetComp) {
      targetComp = {
        id: makeId(),
        name: 'Cronograma',
        order: 0,
        color: '#1B3584',
      };
      next.document.components.push(targetComp);
    }
    const id = makeId();
    const start = atDate || next.document.meta.chartStart || today();
    const end = next.document.meta.chartEnd
      ? [addDays(start, 14), next.document.meta.chartEnd].sort()[0]
      : addDays(start, 14);
    const lane = Math.min(
      100,
      Math.max(-1, ...next.document.activities.filter(a => a.componentId === targetComp!.id).map(a => a.lane)) + 1,
    );
    next.document.activities.push({
      id,
      componentId: targetComp.id,
      name: 'Nova atividade',
      start: { kind: 'absolute', date: start },
      end: { kind: 'absolute', date: end },
      status: 'planned',
      lane,
      markers: [],
      delays: [],
    });
    setSelection([{ kind: 'activity', id }]);
    commitChange(next, 'Atividade adicionada');
  };

  const updateMilestone = (id: string, patch: Partial<TimelineEvent>, label?: string) => {
    if (!editable) return;
    try {
      const next = editPlanMilestone(plan, id, patch);
      commitChange(next, label || 'Marco atualizado');
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : t('Não foi possível atualizar o marco.'), 'error');
    }
  };

  const updateActivity = (id: string, patch: Partial<Activity>, label?: string) => {
    if (!editable) return;
    const next = structuredClone(plan);
    const act = next.document.activities.find(a => a.id === id);
    if (!act) return;
    Object.assign(act, patch);
    commitChange(next, label || 'Atividade atualizada');
  };

  const updateComponent = (id: string, patch: Partial<Component>, label?: string) => {
    if (!editable) return;
    const next = structuredClone(plan);
    const comp = next.document.components.find(c => c.id === id);
    if (!comp) return;
    Object.assign(comp, patch);
    commitChange(next, label || 'Componente atualizado');
  };

  const deleteSelection = () => {
    if (!editable || !selection.length) return;
    let next = structuredClone(plan);
    for (const item of selection) {
      if (item.kind === 'event') {
        const deps = eventDependents(next, item.id);
        if (deps.length) {
          onNotify?.(t('Este marco é referência de: ') + deps.join(', '), 'error');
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
    commitChange(next, 'Elemento excluído');
  };

  const duplicateSelection = () => {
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
  };

  const popupEvent =
    popupEditor?.kind === 'event' ? plan.document.events.find(e => e.id === popupEditor.id) : undefined;
  const popupActivity =
    popupEditor?.kind === 'activity' ? plan.document.activities.find(a => a.id === popupEditor.id) : undefined;
  const popupComponent =
    popupEditor?.kind === 'component' ? plan.document.components.find(c => c.id === popupEditor.id) : undefined;

  return (
    <div className="import-studio-frame">
      <div className="import-studio-toolbar">
        <div className="import-studio-actions">
          {editable && (
            <>
              <button type="button" className="small-button" onClick={addMilestone}>
                <Diamond size={14} aria-hidden="true" />
                {t('Adicionar marco')}
              </button>
              <button type="button" className="small-button" onClick={addComponent}>
                <Layers size={14} aria-hidden="true" />
                {t('Adicionar componente')}
              </button>
              <button type="button" className="small-button" onClick={() => addActivity()}>
                <Plus size={14} aria-hidden="true" />
                {t('Adicionar atividade')}
              </button>
            </>
          )}
        </div>

        <div className="import-studio-meta">
          <span className="import-studio-counts" role="status">
            {t('{0} marcos · {1} atividades · {2} componentes', [
              plan.document.events.length,
              plan.document.activities.length,
              plan.document.components.length,
            ])}
          </span>

          {editable && (
            <div className="import-studio-history" role="group" aria-label={t('Histórico da prévia')}>
              <button
                type="button"
                className="studio-icon-btn"
                disabled={!history.past.length}
                onClick={handleUndo}
                title={t('Desfazer')}
                aria-label={t('Desfazer')}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                className="studio-icon-btn"
                disabled={!history.future.length}
                onClick={handleRedo}
                title={t('Refazer')}
                aria-label={t('Refazer')}
              >
                <Redo2 size={14} />
              </button>
            </div>
          )}

          <div className="import-studio-zoom" role="group" aria-label={t('Zoom da prévia')}>
            <button
              type="button"
              className="studio-icon-btn"
              onClick={() => { manualZoomRef.current = true; setZoom(z => Math.max(0.45, Number((z - 0.1).toFixed(2)))); }}
              title={t('Reduzir zoom')}
              aria-label={t('Reduzir zoom')}
            >
              <ZoomOut size={14} />
            </button>
            <span className="studio-zoom-readout">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="studio-icon-btn"
              onClick={() => { manualZoomRef.current = true; setZoom(z => Math.min(2, Number((z + 0.1).toFixed(2)))); }}
              title={t('Aumentar zoom')}
              aria-label={t('Aumentar zoom')}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="studio-icon-btn"
              onClick={handleFitToScreen}
              title={t('Ajustar à tela')}
              aria-label={t('Ajustar à tela')}
            >
              <Maximize2 size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="import-studio-canvas-host">
        <StudioCanvas
          plan={plan}
          editable={editable}
          activeTool="select"
          zoom={zoom}
          selection={selection}
          connectFromId={connectFromId}
          scrollTarget={null}
          onViewportChange={setViewport}
          onCanvasSizeChange={setCanvasSize}
          onSelect={setSelection}
          onPreviewPlan={onChange}
          onCommitPlan={commitChange}
          onInsertAt={() => {}}
          onConnectComplete={(fromId, toId) => {
            setConnectFromId(null);
            commitChange(addStudioDependency(plan, fromId, toId, 'FS', makeId()), 'Dependência adicionada');
          }}
          onStartConnectFrom={id => setConnectFromId(id)}
          onDuplicateSelected={duplicateSelection}
          onDeleteSelected={deleteSelection}
          onEditSelected={() => {
            if (selection[0]) setPopupEditor(selection[0]);
          }}
          onAddSubordinate={actId => {
            const id = makeId();
            const next = addSubordinateActivity(plan, actId, id);
            setSelection([{ kind: 'activity', id }]);
            commitChange(next, 'Subatividade criada');
          }}
          AnchorField={AnchorInput}
          onUpdateActivity={updateActivity}
          onUpdateComponent={updateComponent}
          onMoveComponent={(id, dir) => commitChange(moveBuilderComponent(plan, id, dir), 'Componente reordenado')}
          onAddComponent={addComponent}
          onUpdateMilestone={updateMilestone}
          onSetActivityDuration={(id, days) => commitChange(setActivityDurationDays(plan, id, days), 'Duração alterada')}
          onAddDependency={(fromId, toId, type) =>
            commitChange(addStudioDependency(plan, fromId, toId, type, makeId()), 'Dependência adicionada')
          }
          onDeleteDependency={depId => commitChange(removeStudioDependency(plan, depId), 'Dependência removida')}
          onMoveActivity={(id, dir) => commitChange(moveBuilderActivity(plan, id, dir), 'Atividade reordenada')}
          onAddActivity={id => addActivity(id)}
          onAddActivityAt={(compId, date) => addActivity(compId, date)}
          onUpdateTableCell={(tableId, row, col, value) =>
            commitChange(updateStudioTableCell(plan, tableId, row, col, value), 'Célula editada')
          }
          onLockedLayerNotice={() => {}}
          onSetTool={() => {}}
        />
      </div>

      {popupEvent && (
        <MilestoneEditorModal
          plan={plan}
          event={popupEvent}
          editable={editable}
          AnchorField={AnchorInput}
          onUpdate={patch => updateMilestone(popupEvent.id, patch, 'Marco atualizado')}
          onDuplicate={() => {
            const newId = makeId();
            const next = duplicateEvent(plan, popupEvent.id, newId);
            setSelection([{ kind: 'event', id: newId }]);
            commitChange(next, 'Marco duplicado');
          }}
          onDelete={() => {
            const deps = eventDependents(plan, popupEvent.id);
            if (deps.length) {
              onNotify?.(t('Este marco é referência de: ') + deps.join(', '), 'error');
              return;
            }
            const next = structuredClone(plan);
            next.document.events = next.document.events.filter(e => e.id !== popupEvent.id);
            setSelection([]);
            commitChange(next, 'Marco excluído');
          }}
          onClose={() => setPopupEditor(null)}
        />
      )}

      {popupActivity && (
        <ActivityEditorModal
          plan={plan}
          activity={popupActivity}
          editable={editable}
          AnchorField={AnchorInput}
          onUpdate={patch => updateActivity(popupActivity.id, patch, 'Atividade atualizada')}
          onSetDuration={days => commitChange(setActivityDurationDays(plan, popupActivity.id, days), 'Duração alterada')}
          onAddDependency={(toId, type) =>
            commitChange(addStudioDependency(plan, popupActivity.id, toId, type, makeId()), 'Dependência adicionada')
          }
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
          onDelete={() => {
            const next = structuredClone(plan);
            next.document.activities = next.document.activities.filter(a => a.id !== popupActivity.id);
            removeReportActivityReferences(next.document, popupActivity.id);
            setSelection([]);
            commitChange(next, 'Atividade excluída');
          }}
          onClose={() => setPopupEditor(null)}
        />
      )}

      {popupComponent && (
        <ComponentEditorModal
          plan={plan}
          component={popupComponent}
          editable={editable}
          onUpdate={patch => updateComponent(popupComponent.id, patch, 'Componente atualizado')}
          onDelete={() => {
            const next = removeBuilderComponent(plan, popupComponent.id);
            setSelection([]);
            commitChange(next, 'Componente excluído');
          }}
          onClose={() => setPopupEditor(null)}
        />
      )}
    </div>
  );
}
