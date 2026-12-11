import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Plan, TimelineEvent } from '../shared/types';
import {
  applyEditableMilestonePreset,
  editableMilestoneRows,
  milestoneDateChanges,
  presetCandidates,
  type MilestonePresetRow,
} from '../shared/milestone-presets';
import { resolveAnchor, sopDateFor } from '../shared/time';
import { makeId, fmtDate } from './api';
import { DateInput } from './date-input';
import { ErrorBox, Field, Modal } from './ui';
import { t } from './i18n';
import { builderError } from './pdp-builder-state';

function initialSop(plan: Plan) {
  try {
    return sopDateFor(plan.document, plan.sopDate);
  } catch {
    return '';
  }
}

const dateOf = (plan: Plan, id: string) => {
  const event = plan.document.events.find(item => item.id === id);
  try {
    return event ? resolveAnchor(event.when, plan.document, plan.sopDate) : '';
  } catch {
    return '';
  }
};

const showDate = (date: string) => (date ? fmtDate(date) : t('Data pendente'));
const changeKinds = {
  event: 'Marco',
  'activity-start': 'Início da atividade',
  'activity-end': 'Fim da atividade',
  marker: 'Marcador',
  icon: 'Ícone',
};

export function MilestonePresetDialog({
  plan,
  editable,
  onApply,
  onClose,
}: {
  plan: Plan;
  editable: boolean;
  onApply: (next: Plan) => void;
  onClose: () => void;
}) {
  const [sop, setSop] = useState(() => initialSop(plan));
  const [rows, setRows] = useState<MilestonePresetRow[]>(() => editableMilestoneRows(plan, makeId));
  const [submittedError, setSubmittedError] = useState('');

  const patch = (code: string, changes: Partial<MilestonePresetRow>) => {
    setRows(previous => previous.map(row => (row.code === code ? { ...row, ...changes } : row)));
    setSubmittedError('');
  };

  const addCustomRow = () => {
    const newId = makeId();
    setRows(previous => [
      ...previous,
      {
        code: `CUSTOM-${newId}`,
        label: 'Novo marco',
        weeks: 0,
        apply: true,
        targetId: '',
        newId,
        dateMode: 'manual',
        manualDate: sop || plan.document.meta.chartStart,
        kind: 'milestone',
        lineColor: '#152D83',
        isCustom: true,
      },
    ]);
    setSubmittedError('');
  };

  const removeOrToggleDelete = (row: MilestonePresetRow) => {
    if (row.code === 'SOPM') return;
    if (row.isCustom && !row.targetId) {
      setRows(previous => previous.filter(item => item.code !== row.code));
      return;
    }
    patch(row.code, { deleted: !row.deleted, apply: row.deleted ? true : row.apply });
  };

  const review = useMemo(() => {
    try {
      const next = applyEditableMilestonePreset(plan, sop, rows);
      const error = builderError(next);
      return { next, error, impacts: milestoneDateChanges(plan, next) };
    } catch (error) {
      return {
        next: undefined,
        error: error instanceof Error ? error.message : t('Revise a seleção de milestones padrão.'),
        impacts: [],
      };
    }
  }, [plan, sop, rows]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!editable || !review.next || review.error) {
      setSubmittedError(review.error);
      return;
    }
    onApply(review.next);
  };

  const modal = (
    <Modal title={t('Milestones padrão')} wide onClose={onClose}>
      <form className="milestone-preset" onSubmit={submit}>
        <div className="milestone-preset-intro">
          <div>
            <span className="milestone-preset-eyebrow">LIGHT RESKIN PDP · 104w</span>
            <h3>{t('Um SOP, todos os marcos conectados')}</h3>
            <p>{t('Confirme o SOP e revise os marcos antes de aplicar ao cronograma.')}</p>
          </div>
          <Field label={t('Data do SOP')}>
            <DateInput
              label={t('Data do SOP')}
              required
              disabled={!editable}
              value={sop}
              onChange={date => {
                setSop(date);
                setSubmittedError('');
              }}
            />
          </Field>
        </div>

        <p className="milestone-preset-note">
          {t('Cálculo por semanas exatas de 7 dias. Meses são apenas uma aproximação. O CAD Advanced (PM) está a 116 semanas, conforme a referência.')}
        </p>

        <div className="milestone-preset-toolbar">
          <strong>{t('Revisão dos milestones padrão')}</strong>
          <button
            type="button"
            className="secondary-button small"
            disabled={!editable}
            onClick={addCustomRow}
          >
            + {t('Adicionar marco')}
          </button>
        </div>

        <div className="milestone-preset-table-wrap">
          <table className="milestone-preset-table">
            <thead>
              <tr>
                <th>{t('Ação')}</th>
                <th>{t('Marco')}</th>
                <th>{t('Tipo')}</th>
                <th>{t('Semanas antes do SOP')}</th>
                <th>{t('Data manual')}</th>
                <th>{t('Data após aplicar')}</th>
                <th>{t('Situação')}</th>
                <th>{t('Ações')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const candidates = row.isCustom ? [] : presetCandidates(plan.document, row.code);
                const current = dateOf(plan, row.targetId);
                const future = row.deleted ? '' : review.next ? dateOf(review.next, row.targetId || row.newId) : '';
                const state = row.deleted
                  ? 'Excluído'
                  : !row.targetId && !candidates.length
                    ? row.apply
                      ? 'Novo'
                      : 'Não inserir'
                    : !row.apply
                      ? 'Manter atual'
                      : current === future
                        ? 'Existente'
                        : 'Alterado';
                const rowColor = row.lineColor || '#152D83';
                const dateValue = row.code === 'SOPM' ? sop : row.dateMode === 'manual' ? row.manualDate || '' : future;

                return (
                  <tr key={row.code} className={row.deleted ? 'is-deleted' : ''}>
                    <td>
                      {row.code === 'SOPM' ? (
                        <span className="milestone-preset-required">{t('Referência SOP')}</span>
                      ) : (
                        <label className="milestone-preset-choice">
                          <input
                            type="checkbox"
                            aria-label={t('Aplicar padrão: {0}', [row.code])}
                            checked={row.apply && !row.deleted}
                            disabled={!editable || !!row.deleted}
                            onChange={event => patch(row.code, { apply: event.target.checked })}
                          />
                          <span>{t(candidates.length || row.targetId ? 'Aplicar padrão' : 'Inserir')}</span>
                        </label>
                      )}
                    </td>
                    <td>
                      <div className="milestone-preset-name-cell">
                        <input
                          type="color"
                          className="milestone-preset-color"
                          aria-label={t('Cor do milestone')}
                          disabled={!editable || !row.apply || !!row.deleted}
                          value={rowColor}
                          onChange={event => patch(row.code, { lineColor: event.target.value })}
                        />
                        <input
                          aria-label={t('Nome do marco: {0}', [row.code])}
                          value={row.label}
                          disabled={!editable || !row.apply || !!row.deleted}
                          required={row.apply && !row.deleted}
                          maxLength={300}
                          onChange={event => patch(row.code, { label: event.target.value })}
                        />
                      </div>
                      {candidates.length > 1 && (
                        <select
                          aria-label={t('Marco correspondente: {0}', [row.code])}
                          value={row.targetId}
                          disabled={!editable || !!row.deleted}
                          onChange={event =>
                            patch(row.code, {
                              targetId: event.target.value,
                              label: candidates.find(item => item.id === event.target.value)?.label || row.label,
                            })
                          }
                        >
                          <option value="">{t('Selecione o marco existente')}</option>
                          {candidates.map(item => (
                            <option key={item.id} value={item.id}>
                              {item.label} · {showDate(dateOf(plan, item.id))}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <select
                        aria-label={t('Tipo do evento')}
                        disabled={!editable || !row.apply || !!row.deleted}
                        value={row.kind || 'milestone'}
                        onChange={event => patch(row.code, { kind: event.target.value as TimelineEvent['kind'] })}
                      >
                        <option value="milestone">{t('Milestone')}</option>
                        <option value="review">{t('Review')}</option>
                        <option value="focus">{t('Focus')}</option>
                        <option value="style_event">{t('Evento de estilo')}</option>
                        <option value="custom">{t('Outro evento')}</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        aria-label={t('Semanas antes do SOP: {0}', [row.code])}
                        min={0}
                        max={1000}
                        step={1}
                        required={row.apply && !row.deleted && row.dateMode !== 'manual'}
                        value={Number.isNaN(row.weeks) ? '' : row.weeks}
                        disabled={!editable || !row.apply || row.code === 'SOPM' || !!row.deleted}
                        onChange={event =>
                          patch(row.code, {
                            dateMode: 'sop',
                            weeks: event.target.value === '' ? NaN : Number(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        aria-label={t('Data manual')}
                        disabled={!editable || !row.apply || !!row.deleted}
                        value={dateValue}
                        onChange={event => {
                          if (row.code === 'SOPM') {
                            setSop(event.target.value);
                            setSubmittedError('');
                          } else {
                            patch(row.code, { dateMode: 'manual', manualDate: event.target.value });
                          }
                        }}
                      />
                    </td>
                    <td>{row.deleted ? '—' : showDate(future)}</td>
                    <td>
                      <span
                        className={`milestone-preset-state ${
                          row.deleted
                            ? 'is-deleted'
                            : state === 'Novo'
                              ? 'is-new'
                              : state === 'Alterado'
                                ? 'is-changed'
                                : ''
                        }`}
                      >
                        {t(state)}
                      </span>
                    </td>
                    <td>
                      {row.code !== 'SOPM' && (
                        <button
                          type="button"
                          className="small-button"
                          disabled={!editable}
                          onClick={() => removeOrToggleDelete(row)}
                        >
                          {row.deleted ? t('Restaurar') : t('Excluir')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {review.next && (
          <div className="milestone-preset-window">
            <strong>{t('Janela do cronograma')}</strong>
            <span>
              {showDate(plan.document.meta.chartStart)} → {showDate(plan.document.meta.chartEnd)}
            </span>
            <span>
              → {showDate(review.next.document.meta.chartStart)} → {showDate(review.next.document.meta.chartEnd)}
            </span>
          </div>
        )}

        {review.impacts.length > 0 && (
          <details className="milestone-preset-impacts" open>
            <summary>{t('Impactos nas datas existentes: {0}', [review.impacts.length])}</summary>
            <ul>
              {review.impacts.map(change => (
                <li key={`${change.kind}:${change.id}`}>
                  <span>
                    {t(changeKinds[change.kind])} · {change.label}
                  </span>
                  <span>
                    {showDate(change.before)} → {showDate(change.after)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <p className="milestone-preset-note">
          {t('Marcos existentes começam preservados. Marque Aplicar padrão para atualizá-los. Manter atual conserva o vínculo existente; datas relativas ainda acompanham mudanças do SOP.')}
        </p>
        <p className="milestone-preset-note">
          {t('Aplicar atualiza o rascunho. Salvar alterações registra uma nova versão do plano.')}
        </p>
        <ErrorBox error={t(submittedError || review.error)} />
        <footer className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            {t('Cancelar')}
          </button>
          <button type="submit" className="primary-button" disabled={!editable || !review.next || !!review.error}>
            {t('Aplicar ao cronograma')}
          </button>
        </footer>
      </form>
    </Modal>
  );

  return typeof document === 'undefined' ? modal : createPortal(modal, document.body);
}
