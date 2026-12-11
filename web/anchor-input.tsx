import type { ReactNode } from 'react';
import type { Anchor, Plan } from '../shared/types';
import { sopDateFor } from '../shared/time';
import { DateInput } from './date-input';
import { t } from './i18n';

interface AnchorInputProps {
  value: Anchor;
  onChange: (value: Anchor) => void;
  plan: Plan;
  exclude?: string;
  dateAction?: ReactNode;
}

function hasSopReference(plan: Plan, events: Plan['document']['events']) {
  try {
    sopDateFor({ ...plan.document, events }, plan.sopDate);
    return true;
  } catch {
    return false;
  }
}

export function AnchorInput({ value, onChange, plan, exclude, dateAction }: AnchorInputProps) {
  const events = plan.document.events.filter(event => event.id !== exclude);
  const fields = value.kind === 'absolute'
    ? <DateInput label={t("Data fixa")} required value={value.date} onChange={date => onChange({ ...value, date })}/>
    : <>
      {value.kind === 'event' && <select aria-label={t("Evento de referência")} required value={value.eventId}
        onChange={event => onChange({ ...value, eventId: event.target.value })}>
        {events.map(event => <option key={event.id} value={event.id}>{event.label}</option>)}
      </select>}
      <input aria-label={t("Deslocamento em semanas")} type="number" required value={value.weeks}
        onChange={event => onChange({ ...value, weeks: Number(event.target.value) })}/>
      <small>{t("semanas")}</small>
    </>;

  return <div className="anchor-input">
    <select aria-label={t("Tipo de data")} value={value.kind} onChange={event => {
      switch (event.target.value) {
        case 'absolute': onChange({ kind: 'absolute', date: '' }); break;
        case 'sop': onChange({ kind: 'sop', weeks: 0 }); break;
        default: onChange({ kind: 'event', eventId: events[0]?.id || '', weeks: 0 });
      }
    }}>
      <option value="absolute">{t("Data fixa")}</option>
      <option value="sop" disabled={!hasSopReference(plan, events)}>{t("Semanas do SOP")}</option>
      <option value="event" disabled={!events.length}>{t("Outro evento")}</option>
    </select>
    {dateAction ? <div className="anchor-value-with-action">
      <div className="anchor-value-fields">{fields}</div>{dateAction}
    </div> : fields}
  </div>;
}
