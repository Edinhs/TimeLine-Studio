import { t } from './i18n';
import { durationBetween } from './pdp-builder-state';
import { isIsoDate } from '../shared/time';
import './duration-info.css';

/** Elapsed calendar days: the end date is not counted a second time. */
export function DurationInfo({start,end,label='Duração'}:{start:string;end:string;label?:string}){
 const duration=durationBetween(start,end);
 const weeks=duration?t(duration.weeks===1?'{0} semana':'{0} semanas',[duration.weeks]):'';
 const days=duration?t(duration.remainderDays===1?'{0} dia':'{0} dias',[duration.remainderDays]):'';
 const text=duration?(duration.remainderDays?t('{0} e {1}',[weeks,days]):weeks):isIsoDate(start)&&isIsoDate(end)?t('O fim deve ser igual ou posterior ao início.'):t('Defina início e fim para calcular.');
 const displayLabel=label==='Duração'?t('Duração'):label;
 return <div className="duration-info field-full" role="status" aria-label={displayLabel}><span>{displayLabel}</span><strong>{text}</strong>{duration&&<small>{duration.days} {duration.days===1 ? t("dia corrido") : t("dias corridos")}{t(" · (fim − início) ÷ 7")}</small>}</div>;
}
