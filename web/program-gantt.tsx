import { t, localeTag } from './i18n';
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Plan } from '../shared/types';
import { buildProgramGantt, ganttDuration, ganttPosition, ganttAxisTicks, type GanttActivity, type GanttEvent } from '../shared/program-gantt';
import { LEGEND_STATUSES, legendSettings } from '../shared/presentation';
import { fmtDate, today } from './api';
import { Icon, Modal, Empty } from './ui';
import './program-gantt.css';

type Detail = { kind: 'activity'; row: GanttActivity } | { kind: 'event'; row: GanttEvent };
const shortDate = (date: string | null) => date ? new Intl.DateTimeFormat(localeTag(), { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : '—';
// Explicit legend labels are plan content. Translate only the UI fallback.
function displayStatus(plan: Plan | undefined, key: string, fallback: string) {
  if (!plan) return fallback;
  const statuses = plan?.document.meta.legend?.statuses as Record<string, { label?: unknown }> | undefined;
  const custom = statuses?.[key]?.label;
  return typeof custom === 'string' && custom.trim() ? fallback : t(fallback);
}
function displayDuration(start: string | null, end: string | null) {
  const duration = ganttDuration(start, end);
  if (duration === 'Datas pendentes') return t('Datas pendentes');
  if (localeTag() === 'pt-BR') return duration;
  const parts = /^(\d+) sem(?: · (\d+) dias?)?$/.exec(duration);
  if (!parts) return duration;
  const weeks = new Intl.NumberFormat(localeTag(), { style: 'unit', unit: 'week', unitDisplay: 'short' }).format(Number(parts[1]));
  return parts[2] ? `${weeks} · ${new Intl.NumberFormat(localeTag(), { style: 'unit', unit: 'day', unitDisplay: 'short' }).format(Number(parts[2]))}` : weeks;
}
export function ProgramGantt({ plans, programName, incompleteCoverage = false, onOpenPlan, onIntegration }: { plans: Plan[]; programName: string; incompleteCoverage?: boolean; onOpenPlan: (id: string) => void; onIntegration?: () => void }) {
  const [view, setView] = useState('gantt'), [query, setQuery] = useState(''), [status, setStatus] = useState(''), [planId, setPlanId] = useState(''), [filters, setFilters] = useState(false), [collapsed, setCollapsed] = useState<Set<string>>(new Set()), [detail, setDetail] = useState<Detail | null>(null);
  const [hover, setHover] = useState<{ detail: Detail; left: number; top: number } | null>(null);
  const id = useId(), model = useMemo(() => buildProgramGantt(plans, { query, status: status as '' | GanttActivity['activity']['status'], planId }), [plans, query, status, planId]);
  const quarters = useMemo(() => ganttAxisTicks(model.start, model.end), [model.start, model.end]), years = [...new Set(quarters.map(q => q.yearLabel))];
  const current = today(), inWindow = !!model.start && !!model.end && current >= model.start && current <= model.end;
  const position = (date: string) => model.start && model.end ? ganttPosition(date, model.start, model.end) : 0;
  const activities = model.plans.flatMap(group => group.components.flatMap(component => component.activities));
  const tooltip = (value: Detail, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setHover({ detail: value, left: Math.max(12, Math.min(window.innerWidth - 292, rect.left)), top: Math.max(12, Math.min(window.innerHeight - 244, rect.bottom + 8)) });
  };
  const toggle = (key: string) => setCollapsed(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const clear = () => { setQuery(''); setStatus(''); setPlanId(''); };
  const filtered = !!query || !!status || !!planId;
  const showDetail = (value: Detail) => { setHover(null); setDetail(value); };
  const guides = () => <div className="pg-guides" aria-hidden="true">{quarters.map((q, index) => <i key={q.start} style={{ left: `${position(q.start)}%`, width: `${position(q.end) - position(q.start)}%`, background: index % 2 ? '#eff3fa80' : 'transparent' }}/>) }{inWindow && <span className="pg-today-line" style={{ left: `${position(current)}%` }}/>}</div>;
  const detailContent = (value: Detail, compact = false) => value.kind === 'activity' ? <>
    <strong>{value.row.activity.name}</strong><span className="pg-detail-period">{compact ? shortDate(value.row.start) : fmtDate(value.row.start || undefined)} → {compact ? shortDate(value.row.end) : fmtDate(value.row.end || undefined)} · {displayDuration(value.row.start, value.row.end)}</span>
    <span>{value.row.componentName} · <b style={{ color: value.row.look.stroke }}>{displayStatus(plans.find(plan => plan.id === value.row.planId), value.row.look.key, value.row.look.label)}</b></span><span>{value.row.planName}</span>
    {value.row.activity.owner && <span>{t("Responsável: ")}{value.row.activity.owner}</span>}
    {(compact ? value.row.markers.slice(0, 2) : value.row.markers).map(marker => <span key={marker.id}>◆ {marker.label} · {compact ? shortDate(marker.date) : fmtDate(marker.date || undefined)}</span>)}
    {(compact ? value.row.delays.slice(0, 1) : value.row.delays).map((delay, index) => <span className="pg-delay-text" key={index}>{t("Atraso: ")}{compact ? shortDate(delay.start) : fmtDate(delay.start)} → {compact ? shortDate(delay.end) : fmtDate(delay.end)}</span>)}
    {compact && (value.row.markers.length > 2 || value.row.delays.length > 1) && <span>{t("Clique para consultar todos os detalhes.")}</span>}
    {!value.row.valid && <span className="pg-delay-text">{t("Revise as datas no plano de origem.")}</span>}
  </> : <><strong>{value.row.event.label}</strong><span>{fmtDate(value.row.date || undefined)}</span><span>{value.row.planName}</span>{!value.row.date && <span className="pg-delay-text">{t("Data pendente no plano de origem.")}</span>}</>;
  const activityButton = (row: GanttActivity, className = 'pg-activity-name') => <button className={className} onClick={() => showDetail({ kind: 'activity', row })} onMouseEnter={e => tooltip({ kind: 'activity', row }, e.currentTarget)} onMouseLeave={() => setHover(null)} onFocus={e => tooltip({ kind: 'activity', row }, e.currentTarget)} onBlur={() => setHover(null)} aria-describedby={hover?.detail.kind === 'activity' && hover.detail.row.key === row.key ? `${id}-tooltip` : undefined}>{row.activity.name}</button>;
  const eventRow = (row: GanttEvent) => <tr className="pg-event-row" key={row.key}><th scope="row"><button aria-describedby={hover?.detail.kind === 'event' && hover.detail.row.key === row.key ? `${id}-tooltip` : undefined} onClick={() => showDetail({ kind: 'event', row })} onMouseEnter={e => tooltip({ kind: 'event', row }, e.currentTarget)} onMouseLeave={() => setHover(null)} onFocus={e => tooltip({ kind: 'event', row }, e.currentTarget)} onBlur={() => setHover(null)}><Icon name="milestone" size={14}/>{row.event.label}</button><small>{row.planName}</small></th><td>{shortDate(row.date)}</td><td>—</td><td className="pg-axis-cell">{guides()}{row.date ? <button className="pg-event-point" style={{ left: `${position(row.date)}%`, color: row.color }} aria-label={`${row.event.label} · ${fmtDate(row.date)}`} onClick={() => showDetail({ kind: 'event', row })}>◆</button> : <span className="pg-pending">{t("Data pendente")}</span>}</td></tr>;
  const legend = (() => {
    const entries = plans.filter(plan => !planId || plan.id === planId).flatMap(plan => LEGEND_STATUSES.map(s => ({ ...s, ...buildLegend(plan, s.key) })));
    return entries.filter((entry, index) => entries.findIndex(candidate => candidate.key === entry.key && candidate.label === entry.label) === index);
  })();
  const resourceNames = [...new Set(activities.map(row => row.activity.owner?.trim() || 'Sem responsável'))];
  return <section className="program-gantt" aria-label={t("Gantt do programa {0}", [programName])}>
    <div className="section-heading"><div><h2>{t("Cronograma do programa")}</h2><p>{t("Atividades e marcos dos planos vinculados, em um único eixo.")}</p></div><span className="pg-origin-count">{plans.length}{t(" plano(s) autorizado(s)")}</span></div>
    {incompleteCoverage && <div className="subtle-banner"><Icon name="shield" size={16}/>{t("Cobertura incompleta: somente origens autorizadas estão disponíveis.")}</div>}
    <div className="pg-toolbar"><div className="pg-view-tabs" role="group" aria-label={t("Visualização do cronograma")}>{[['gantt', 'Gantt'], ['list', 'Lista'], ['events', 'Marcos'], ['resources', 'Carga de recursos']].map(([key, label]) => <button key={key} aria-pressed={view === key} className={view === key ? 'active' : ''} onClick={() => { setView(key); setHover(null); }}>{t(label)}</button>)}</div>
      <label className="pg-search"><Icon name="search" size={16}/><input aria-label={t("Buscar atividade ou marco no programa")} value={query} onChange={e => { setQuery(e.target.value); setHover(null); }} placeholder={t("Buscar atividade…")}/>{query && <button aria-label={t("Limpar busca do cronograma")} onClick={() => setQuery('')}><Icon name="close" size={14}/></button>}</label>
      <button className="small-button pg-filter-button" aria-expanded={filters} aria-controls={`${id}-filters`} onClick={() => setFilters(!filters)}><Icon name="settings" size={16}/>{t("Filtros")}{(status || planId) && <i/>}</button>
    </div>
    {filters && <div className="pg-filters" id={`${id}-filters`}><label>{t("Plano")}<select aria-label={t("Filtrar cronograma por plano")} value={planId} onChange={e => { setPlanId(e.target.value); setHover(null); }}><option value="">{t("Todos os planos")}</option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label><label>{t("Situação da atividade")}<select aria-label={t("Filtrar cronograma por situação")} value={status} onChange={e => { setStatus(e.target.value); setHover(null); }}><option value="">{t("Todas as situações")}</option><option value="ongoing">{t("Em andamento")}</option><option value="concluded">{t("Concluída")}</option><option value="concluded_delay">{t("Concluída com atraso")}</option><option value="delayed">{t("Atrasada")}</option><option value="planned">{t("Planejada")}</option></select></label>{filtered && <button className="small-button" onClick={clear}>{t("Limpar filtros")}</button>}</div>}
    {!plans.length ? <Empty title={t("Nenhum plano disponível")} text={t("Vincule um plano autorizado para acompanhar seu cronograma.")}/> : view === 'gantt' || view === 'events' ? <>
      <div className="pg-chart-scroll" tabIndex={0} role="region" aria-label={t("Tabela e gráfico de Gantt; role para consultar todo o período")} onScroll={() => setHover(null)}>
        <table className="pg-chart-table" style={{ minWidth: Math.min(3200, Math.max(1050, 432 + quarters.length * 90)) }}><colgroup><col style={{ width: 260 }}/><col style={{ width: 86 }}/><col style={{ width: 86 }}/><col/></colgroup><thead><tr><th scope="col">{t("Atividade / Marco")}</th><th scope="col">{t("Início")}</th><th scope="col">{t("Fim")}</th><th scope="col" className="pg-axis-heading" aria-label={t("Eixo de anos e trimestres")}>{years.map(year => { const ticks = quarters.filter(q => q.yearLabel === year); return <span className="pg-year" key={year} style={{ left: `${position(ticks[0].start)}%`, width: `${position(ticks.at(-1)!.end) - position(ticks[0].start)}%` }}>{year}</span>; })}{quarters.map(q => <span className="pg-quarter" key={q.start} style={{ left: `${position(q.start)}%`, width: `${position(q.end) - position(q.start)}%` }}>{q.label}</span>)}{inWindow && <span className="pg-today-tag" style={{ left: `${position(current)}%` }}>{t("Hoje")}</span>}{!model.start && <span className="pg-pending">{t("Período ainda não definido")}</span>}</th></tr></thead><tbody>
          {view === 'gantt' && model.plans.map(group => <ProgramRows key={group.plan.id} group={group} collapsed={collapsed} toggle={toggle} activityButton={activityButton} guides={guides} position={position} onOpenPlan={onOpenPlan} onDetail={showDetail} onTooltip={tooltip} clearTooltip={() => setHover(null)}/>)}
          {model.events.map(eventRow)}
        </tbody></table>
      </div>
      {!(view === 'events' ? model.events.length : model.plans.length || model.events.length) && <Empty title={t("Nenhum item encontrado")} text={t("Altere a busca ou os filtros para consultar o cronograma.")} action={filtered && <button className="small-button" onClick={clear}>{t("Limpar filtros")}</button>}/>}
    </> : view === 'list' ? <div className="table-scroll pg-list"><table><thead><tr><th>{t("Atividade")}</th><th>{t("Plano / Componente")}</th><th>{t("Responsável")}</th><th>{t("Início")}</th><th>{t("Fim")}</th><th>{t("Duração")}</th><th>{t("Situação")}</th></tr></thead><tbody>{activities.map(row => <tr key={row.key}><td>{activityButton(row)}</td><td>{row.planName}<small>{row.componentName}</small></td><td>{row.activity.owner || '—'}</td><td>{shortDate(row.start)}</td><td>{shortDate(row.end)}</td><td>{displayDuration(row.start, row.end)}</td><td><span className="pg-status-pill" style={{ background: row.look.fill }}>{displayStatus(plans.find(plan => plan.id === row.planId), row.look.key, row.look.label)}</span></td></tr>)}</tbody></table>{!activities.length && <Empty title={t("Nenhuma atividade encontrada")} text={t("Altere a busca ou os filtros.")}/>}</div> : <div className="table-scroll pg-resources"><p>{t("Atividades por responsável. Esforço e disponibilidade não foram informados.")}</p><table><thead><tr><th>{t("Responsável")}</th><th>{t("Atividades")}</th><th>{t("Em andamento")}</th><th>{t("Planos")}</th></tr></thead><tbody>{resourceNames.map(name => { const rows = activities.filter(row => (row.activity.owner?.trim() || 'Sem responsável') === name); return <tr key={name}><th scope="row">{rows.every(row => !row.activity.owner?.trim()) ? t('Sem responsável') : name}</th><td>{rows.length}</td><td>{rows.filter(row => ['ongoing', 'attention'].includes(row.activity.status)).length}</td><td>{[...new Set(rows.map(row => row.planName))].join(' · ')}</td></tr>; })}</tbody></table>{!resourceNames.length && <Empty title={t("Nenhuma atividade encontrada")}/>}</div>}
    {!!model.unresolvedCount && <p className="pg-date-warning" role="status">{model.unresolvedCount}{t(" item(ns) com datas ou vínculos pendentes. Revise no plano de origem.")}</p>}
    <footer className="pg-footer"><div className="pg-legend" aria-label={t("Legenda de situações")}>{legend.map(item => <span key={`${item.key}-${item.label}`}><i style={{ background: item.fill }}/>{item.label}</span>)}<span><i className="pg-delay-sample"/>{t("Atraso")}</span></div><span className="pg-total" role="status">{model.visibleActivities}{t(" de ")}{model.totalActivities}{t(" atividade(s) · ")}{model.events.length}{t(" marco(s)")}</span>{onIntegration && <button className="small-button" onClick={onIntegration}>{t("Ver cronograma integrado ")}<Icon name="arrow" size={14}/></button>}</footer>
    {hover && <div id={`${id}-tooltip`} role="tooltip" className="pg-tooltip" style={{ left: hover.left, top: hover.top }}>{detailContent(hover.detail, true)}</div>}
    {detail && <Modal title={detail.kind === 'activity' ? t("Detalhes da atividade") : t("Detalhes do marco")} onClose={() => setDetail(null)}><div className="pg-detail">{detailContent(detail)}{detail.kind === 'activity' && detail.row.activity.description && <p>{detail.row.activity.description}</p>}</div><footer className="dialog-actions"><button className="secondary-button" onClick={() => setDetail(null)}>{t("Fechar")}</button><button className="primary-button" onClick={() => onOpenPlan(detail.row.planId)}>{t("Abrir plano de origem ")}<Icon name="arrow" size={16}/></button></footer></Modal>}
  </section>;
}

const buildLegend = (plan: Plan, key: string) => {
  const item = legendSettings(plan.document.meta).statuses.find(item => item.key === key)!;
  return { ...item, label: displayStatus(plan, key, item.label) };
};
type RowProps = { group: ReturnType<typeof buildProgramGantt>['plans'][number]; collapsed: Set<string>; toggle: (key: string) => void; activityButton: (row: GanttActivity) => ReactNode; guides: () => ReactNode; position: (date: string) => number; onOpenPlan: (id: string) => void; onDetail: (detail: Detail) => void; onTooltip: (detail: Detail, element: HTMLElement) => void; clearTooltip: () => void };
function ProgramRows({ group, collapsed, toggle, activityButton, guides, position, onOpenPlan, onDetail, onTooltip, clearTooltip }: RowProps) {
  return <>
    <tr className="pg-plan-row"><th colSpan={4} scope="rowgroup"><button onClick={() => onOpenPlan(group.plan.id)}><Icon name="file" size={14}/>{group.plan.name}<span>{t("V")}{group.plan.version}</span><Icon name="arrow" size={13}/></button></th></tr>
    {group.components.map(component => <ProgramComponent key={component.key} component={component} plan={group.plan} collapsed={collapsed.has(component.key)} toggle={() => { clearTooltip(); toggle(component.key); }} activityButton={activityButton} guides={guides} position={position} onDetail={onDetail} onTooltip={onTooltip} clearTooltip={clearTooltip}/>)}
  </>;
}
function ProgramComponent({ component, plan, collapsed, toggle, activityButton, guides, position, onDetail, onTooltip, clearTooltip }: Omit<RowProps, 'group' | 'collapsed' | 'toggle' | 'onOpenPlan'> & { plan: Plan; component: ReturnType<typeof buildProgramGantt>['plans'][number]['components'][number]; collapsed: boolean; toggle: () => void }) {
  const barStyle = (start: string, end: string): CSSProperties => ({ left: `min(${position(start)}%, calc(100% - 4px))`, width: `${position(end) - position(start)}%`, minWidth: 4 });
  return <>
    <tr className="pg-component-row"><th scope="row"><button aria-expanded={!collapsed} onClick={toggle}><span className={collapsed ? 'pg-chevron' : 'pg-chevron open'}><Icon name="chevron" size={13}/></span>{component.component.id ? component.component.name : t('Sem componente')}<small>{component.activities.length}</small></button></th><td>{shortDate(component.start)}</td><td>{shortDate(component.end)}</td><td className="pg-axis-cell">{guides()}{component.start && component.end && <span className="pg-summary-bar" style={barStyle(component.start, component.end)}/>}</td></tr>
    {!collapsed && component.activities.map(row => <tr className="pg-activity-row" key={row.key}><th scope="row">{activityButton(row)}</th><td>{shortDate(row.start)}</td><td>{shortDate(row.end)}</td><td className="pg-axis-cell">{guides()}{row.valid && row.start && row.end ? <>
      <button className="pg-bar" style={{ ...barStyle(row.start, row.end), background: row.look.fill, borderColor: row.look.stroke }} aria-label={t("{0} · {1} · {2} a {3}", [row.activity.name, displayStatus(plan, row.look.key, row.look.label), fmtDate(row.start), fmtDate(row.end)])} onClick={() => onDetail({ kind: 'activity', row })} onMouseEnter={e => onTooltip({ kind: 'activity', row }, e.currentTarget)} onMouseLeave={clearTooltip} onFocus={e => onTooltip({ kind: 'activity', row }, e.currentTarget)} onBlur={clearTooltip}/>
      {row.delays.map((delay, index) => <span className="pg-delay" key={index} style={barStyle(delay.start, delay.end)} title={t("Atraso: {0} a {1}", [fmtDate(delay.start), fmtDate(delay.end)])}/>)}
    </> : <span className="pg-pending">{t("Datas pendentes")}</span>}
      {row.markers.filter(marker => !!marker.date).map(marker => <button key={marker.id} className="pg-marker" style={{ left: `${position(marker.date!)}%`, color: marker.color }} aria-label={`${marker.label} · ${fmtDate(marker.date!)}`} title={`${marker.label} · ${fmtDate(marker.date!)}`} onClick={() => onDetail({ kind: 'activity', row })}>▼</button>)}
    </td></tr>)}
  </>;
}
