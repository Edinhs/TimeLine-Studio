import type { CSSProperties } from 'react';
import type { Plan, Rag } from '../shared/types';
import type { ComponentReport } from '../shared/opr-types';
import type { ResolvedReportPage } from '../shared/opr';
import type { Locale } from '../shared/locale';
import { presentationText as copy, presentationClassification as classification, presentationFooter as footer } from '../shared/presentation-language';
import { PRESENTATION_STYLE, reportPanelLayout, presentationSettings, presentationResponsible, presentationNextSteps, presentationStepRows, coverTitleFontSize } from '../shared/presentation-layout';
import { timelineSVG, reportTimelineSVG } from '../lib/export';
import { t } from './i18n';

const labels: Record<Rag, string> = { green: 'Em dia', orange: 'Atenção', red: 'Risco', none: 'Não avaliado' };
const placement = (box: { x: number; y: number; w: number; h: number }): CSSProperties => ({
  position: 'absolute', left: `${box.x / 9.6}%`, top: `${box.y / 5.4}%`, width: `${box.w / 9.6}%`, height: `${box.h / 5.4}%`,
});
const slideStyle = (plan: Plan): CSSProperties => {
  const settings = presentationSettings(plan);
  return { '--report-accent': settings.accentColor, '--report-font-scale': settings.fontScale } as CSSProperties;
};
export function PresentationCover({ plan, locale, responsibleName }: { plan: Plan; locale?: Locale; responsibleName?: string }) {
  const settings = presentationSettings(plan, locale), cover = PRESENTATION_STYLE.cover;
  return <article className="report-page report-template-slide report-template-cover" style={slideStyle(plan)} aria-label={t('Capa da apresentação')}>
    <img className="report-cover-background" src="/assets/presentation/cover-background.jpeg" alt=""/>
    <img src="/assets/presentation/stellantis-white.png" alt="Stellantis" style={placement(cover.brand)}/>
    <h3 style={{ ...placement(cover.title), fontSize: `${coverTitleFontSize(plan, locale) / 9.6}cqw` }}>{settings.title}</h3>
    <p className="report-cover-subtitle" style={placement(cover.subtitle)}>{presentationResponsible(plan, locale, responsibleName)}</p>
    <p className="report-cover-footer" style={placement(cover.footer)}>{classification(plan, locale)} · {footer(plan, locale)}</p>
    <img src="/assets/presentation/stellantis-white.png" alt="" style={placement(cover.signature)}/>
  </article>;
}

export function PresentationOverview({ plan, locale }: { plan: Plan; locale?: Locale }) {
  const layout = PRESENTATION_STYLE.overview, steps = presentationNextSteps(plan, locale), rows = presentationStepRows(plan, locale);
  return <article className="report-page report-template-slide report-template-overview" style={slideStyle(plan)} aria-label={t('Cronograma geral da apresentação')}>
    <h3 style={placement(layout.title)}>{copy('overview', locale)}</h3>
    <div className="report-overview-timeline" style={placement(layout.timeline)} dangerouslySetInnerHTML={{ __html: timelineSVG(plan, false, undefined, locale) }}/>
    <table className="report-next-steps" style={placement(layout.table)} aria-label={copy('nextSteps', locale)}><thead><tr>{rows[0].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{rows.slice(1).map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{value}</td>)}</tr>)}</tbody></table>
    <footer className="report-template-footer"><span>{footer(plan, locale)}</span><span>{classification(plan, locale)}{steps.length > 4 ? ` · + ${steps.length - 4} ${locale ? copy('excess', locale) : 'atividades no plano'}` : ''}</span></footer>
  </article>;
}

export function PresentationComponent({ plan, page, report, dirty = false, locale }: { plan: Plan; page: ResolvedReportPage; report: ComponentReport; dirty?: boolean; locale?: Locale }) {
  const visible = page.sections.filter(section => section.visible);
  const boxes = reportPanelLayout(visible.length, report.showTimeline);
  const component = plan.document.components.find(item => item.id === page.componentId);
  return <article className="report-page report-template-slide report-template-component" style={slideStyle(plan)} aria-label={t('One Page Report de {0}', [component?.name || page.componentId])}>
    <span className="report-page-classification" style={placement(PRESENTATION_STYLE.report.classification)}>{classification(plan, locale)}</span>
    <header className="report-template-heading" style={placement(PRESENTATION_STYLE.report.title)}><h3>{page.title}</h3></header>
    <img className="report-template-brand" src="/assets/logo-stellantis.png" alt="Stellantis" style={placement(PRESENTATION_STYLE.report.brand)}/>
    <p className="report-template-subtitle" style={placement(PRESENTATION_STYLE.report.subtitle)}>{page.subtitle}</p>
    {report.showTimeline && <div className="report-component-timeline report-top-timeline" style={placement(PRESENTATION_STYLE.report.timeline)} dangerouslySetInnerHTML={{ __html: reportTimelineSVG(plan, page.componentId, locale) }}/>}
    {visible.map((section, index) => {
      const main = index === 0, oversized = section.content.length > (main ? 900 : 650);
      const box = boxes[index];
      return <section key={section.id} className={`report-page-card${main ? ' report-page-schedule' : ''}${oversized ? ' report-page-dense' : ''}`} style={placement(box)} aria-label={section.title}>
        <div className="report-card-heading"><h4>{section.title}</h4><span className="report-traffic" aria-label={t('Situação: {0}', [t(labels[section.resolvedStatus])])} title={t(labels[section.resolvedStatus])}><b>{copy('risk', locale)}</b><span>{(['green', 'orange', 'red'] as const).map(color => <i key={color} className={section.resolvedStatus === color ? `active ${color}` : ''}/>)}</span></span></div>
        <div className={`report-card-body${section.image ? ' report-has-image' : ''}`}>
          <div className="report-card-copy"><p title={section.content}>{section.content || copy('noInfo', locale)}</p></div>
          {section.image && <img className="report-section-image" src={section.image} alt={t('Imagem de {0}', [section.title])}/>}
        </div>
      </section>;
    })}
    <footer className="report-template-footer"><span>{footer(plan, locale)}</span><span>{classification(plan, locale)} · {copy(dirty ? 'unsaved' : 'saved', locale)}</span></footer>
  </article>;
}
