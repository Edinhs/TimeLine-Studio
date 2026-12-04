import { localeTag, t } from './i18n';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { EditLock, PlanDetail, Risk, RiskAction, RiskLevel, RiskWorkspaceData } from '../shared/types';
import { riskLabels, riskLevel, riskScore, riskEvolution, topRisks } from '../shared/risks';
import { api, copy, fmtDate, makeId, message, patch, post, remove, today } from './api';
import { useApp } from './context';
import { Empty, ErrorBox, Field, Icon, Modal } from './ui';
import { normalizeSearch } from './presentation';
import './risks.css';

const levels: RiskLevel[] = ['critical', 'high', 'medium', 'low', 'unassessed'];
const states: Record<Risk['status'], string> = { open: 'Aberto', mitigated: 'Mitigado', closed: 'Fechado' };
const actionStates: Record<RiskAction['status'], string> = { pending: 'Pendente', in_progress: 'Em andamento', done: 'Concluída' };
const overdue = (action: RiskAction) => action.status !== 'done' && !!action.dueDate && action.dueDate < today();

const riskText = t;
const riskLevelLabel = (level: RiskLevel) => riskText(riskLabels[level]);
const monthLabel = (month: string) => new Intl.DateTimeFormat(localeTag(), { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));


export function RiskBadge({ risk, residual = false }: { risk: Risk; residual?: boolean }) {
  const score = residual ? riskScore(risk.residualProbability, risk.residualImpact) : riskScore(risk.probability, risk.impact);
  const level = riskLevel(score);
  return <span className={`risk-badge risk-${level}`}>{riskLevelLabel(level)}{score !== null && <b> · {score}</b>}</span>;
}

export function RiskManagementPage({ programId, planId, embedded = false }: { programId?: string; planId?: string; embedded?: boolean }) {
  const { data, refresh, navigate } = useApp();
  const [program, setProgram] = useState(programId || ''), [plan, setPlan] = useState(planId || '');
  const [area, setArea] = useState(''), [owner, setOwner] = useState(''), [level, setLevel] = useState(''), [status, setStatus] = useState(''), [deadline, setDeadline] = useState('');
  const [workspace, setWorkspace] = useState<RiskWorkspaceData | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Risk | 'new' | null>(null), [residual, setResidual] = useState(false), [cell, setCell] = useState<{ probability: number; impact: number } | null>(null);
  const [view, setView] = useState('overview'), [search, setSearch] = useState(''), [sort, setSort] = useState('priority');
  const [filtersOpen, setFiltersOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia('(max-width: 620px)').matches);
  const filtersId = useId();
  const query = new URLSearchParams({ ...(program ? { programId: program } : {}), ...(plan ? { planId: plan } : {}) }).toString();
  const load = async () => { const result = await api<RiskWorkspaceData>(`/risks${query ? `?${query}` : ''}`); setWorkspace(result); setError(''); };
  useEffect(() => { setProgram(programId || ''); setPlan(planId || ''); setArea(''); setOwner(''); setLevel(''); setStatus(''); setDeadline(''); setCell(null); setSearch(''); }, [programId, planId]);
  useEffect(() => {
    let active = true; setLoading(true); setWorkspace(null); setCell(null); setError('');
    api<RiskWorkspaceData>(`/risks${query ? `?${query}` : ''}`).then(value => { if (active) setWorkspace(value); }).catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, data.user.id]);
  const scopedPlans = data.plans.filter(p => (!program || p.programIds.includes(program)) && (!planId || p.id === planId));
  const risks = workspace?.risks || [];
  const areas = [...new Set(risks.map(r => r.area || 'Sem área'))].sort((a, b) => a.localeCompare(b));
  const searchKey = normalizeSearch(search);
  const filtered = risks.filter(r => (!searchKey || normalizeSearch([r.title, r.description, r.cause, r.effect, r.area, data.plans.find(p => p.id === r.planId)?.name].filter(Boolean).join(' ')).includes(searchKey)) && (!area || (r.area || 'Sem área') === area) && (!owner || r.ownerId === owner) && (!level || riskLevel(riskScore(r.probability, r.impact)) === level) && (!status || (status === 'active' ? r.status !== 'closed' : r.status === status)) && (!deadline || (deadline === 'actions' ? r.actions?.some(overdue) : deadline === 'overdue' ? r.status !== 'closed' && !!r.dueDate && r.dueDate < today() : r.status !== 'closed' && !!r.dueDate && r.dueDate >= today())));
  const activeRisks = filtered.filter(r => r.status !== 'closed');
  const tableRisks = [...(cell ? filtered.filter(r => r.status !== 'closed' && (residual ? r.residualProbability : r.probability) === cell.probability && (residual ? r.residualImpact : r.impact) === cell.impact) : filtered)].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title, localeTag()) || a.id.localeCompare(b.id);
    if (sort === 'actions') { const difference = (b.actions || []).filter(overdue).length - (a.actions || []).filter(overdue).length; if (difference) return difference; }
    if (sort === 'priority') { const difference = (riskScore(b.probability, b.impact) ?? -1) - (riskScore(a.probability, a.impact) ?? -1); if (difference) return difference; }
    return (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.id.localeCompare(b.id);
  });
  const filteredIds = new Set(filtered.map(r => r.id));
  const evolution = riskEvolution((workspace?.history || []).filter(event => filteredIds.has(event.riskId)));
  const maxEvolution = Math.max(1, ...evolution.map(row => row.total));
  const areaCounts = [...new Set(activeRisks.map(r => r.area || 'Sem área'))].map(name => ({ name, count: activeRisks.filter(r => (r.area || 'Sem área') === name).length })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const canCreate = scopedPlans.some(p => (!plan || p.id === plan) && workspace?.access[p.id]?.canEdit);
  const createPlanId = plan || scopedPlans.find(p => workspace?.access[p.id]?.canEdit)?.id;
  const userName = (id: string) => data.users.find(u => u.id === id)?.name || t('Responsável não disponível');
  const resetFilters = (resetScope = false) => { if (resetScope) { setProgram(programId || ''); setPlan(planId || ''); } setArea(''); setOwner(''); setLevel(''); setStatus(''); setDeadline(''); setCell(null); setSearch(''); };
  const hasFilters = !!(search || area || owner || level || status || deadline || cell || program !== (programId || '') || plan !== (planId || ''));
  const advancedFilterCount = [area, owner, level, status, deadline].filter(Boolean).length;
  const quickFilter = (kind: string) => { resetFilters(); if (kind === 'mine') setOwner(data.user.id); if (kind === 'late') setDeadline('actions'); if (kind === 'unassessed') setLevel('unassessed'); if (kind === 'open') setStatus('open'); setView('register'); };

  return <div className="risk-page">
    <div className={embedded ? 'section-heading' : 'page-heading'}><div><span className="eyebrow">{t("PREVENÇÃO E ACOMPANHAMENTO")}</span>{embedded ? <h2>{t("Gestão de riscos")}</h2> : <h1>{t("Gestão de riscos")}</h1>}<p>{t("Identifique prioridades, acompanhe contramedidas e registre decisões.")}</p></div><button className="primary-button" disabled={!canCreate || loading} title={!loading && !canCreate ? t("Registrar exige permissão de edição em um PDP.") : undefined} onClick={() => setEditor('new')}><Icon name="plus"/>{t("Registrar risco")}</button></div>
    <div className="risk-quick-filters" aria-label={t("Atalhos de acompanhamento")}><button className="secondary-button small" onClick={() => quickFilter('mine')}><Icon name="users" size={16}/>{t("Meus riscos")}</button><button className="secondary-button small" onClick={() => quickFilter('late')}><Icon name="hourglass" size={16}/>{t("Ações vencidas")}</button><button className="secondary-button small" onClick={() => quickFilter('unassessed')}><Icon name="alert" size={16}/>{t("Avaliações pendentes")}</button><button className="secondary-button small" onClick={() => quickFilter('open')}><Icon name="shield" size={16}/>{t("Riscos abertos")}</button></div>
    <div className="risk-filter-toolbar">
      <label className="field risk-search"><span>{t("Buscar risco")}</span><div className="filter-search"><Icon name="search" size={18}/><input value={search} onChange={e => { setSearch(e.target.value); setCell(null); }} placeholder={t("Título, descrição, causa ou PDP")} aria-label={t("Buscar riscos")}/>{search && <button className="icon-button" aria-label={t("Limpar busca de riscos")} onClick={() => setSearch('')}><Icon name="close" size={16}/></button>}</div></label>
      <div className="risk-filter-actions"><button className="secondary-button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen(open => !open)}><Icon name="settings" size={18}/>{t("Filtros")}{advancedFilterCount > 0 && <span className="pill">{advancedFilterCount}</span>}<Icon name={filtersOpen ? 'minus' : 'plus'} size={15}/></button>{hasFilters && <button className="secondary-button small" onClick={() => resetFilters(true)}>{t("Limpar filtros")}</button>}</div>
    </div>
    <section id={filtersId} className="panel risk-filters" aria-label={t("Filtrar riscos")} hidden={!filtersOpen}>
      <Field label={t("Programa")}><select value={program} disabled={!!programId} onChange={e => { setProgram(e.target.value); setPlan(planId || ''); resetFilters(); }}><option value="">{t("Todos os programas")}</option>{data.programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={t("PDP")}><select value={plan} disabled={!!planId} onChange={e => { setPlan(e.target.value); resetFilters(); }}><option value="">{t("Todos os PDPs autorizados")}</option>{scopedPlans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label={t("Área")}><select value={area} onChange={e => { setArea(e.target.value); setCell(null); }}><option value="">{t("Todas as áreas")}</option>{areas.map(name => <option key={name} value={name}>{name === 'Sem área' && !risks.some(r => r.area === name) ? t('Sem área') : name}</option>)}</select></Field>
      <Field label={t("Responsável")}><select value={owner} onChange={e => { setOwner(e.target.value); setCell(null); }}><option value="">{t("Todos os responsáveis")}</option>{data.users.filter(u => risks.some(r => r.ownerId === u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
      <Field label={t("Prioridade calculada")}><select value={level} onChange={e => { setLevel(e.target.value); setCell(null); }}><option value="">{t("Todas as prioridades")}</option>{levels.map(key => <option key={key} value={key}>{riskLevelLabel(key)}</option>)}</select></Field>
      <Field label={t("Estado do risco")}><select value={status} onChange={e => { setStatus(e.target.value); setCell(null); }}><option value="">{t("Todos os estados")}</option><option value="active">{t("Ativos (abertos e mitigados)")}</option>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{riskText(label)}</option>)}</select></Field>
      <Field label={t("Prazo")}><select value={deadline} onChange={e => { setDeadline(e.target.value); setCell(null); }}><option value="">{t("Todos os prazos")}</option><option value="actions">{t("Com ações vencidas")}</option><option value="overdue">{t("Riscos ativos vencidos")}</option><option value="upcoming">{t("Riscos ativos a vencer")}</option></select></Field>
    </section>
    <ErrorBox error={error}/>{error && <button className="secondary-button small" disabled={loading} onClick={() => { setLoading(true); void load().catch(e => setError(message(e))).finally(() => setLoading(false)); }}>{t("Tentar novamente")}</button>}{loading && <p role="status" className="loading-copy">{t("Carregando avaliações e histórico…")}</p>}
    {!loading && workspace && <>
      <div className="risk-results-summary" role="status"><span><strong>{filtered.length}</strong>{t(" de ")}{risks.length}{t(" riscos no escopo autorizado")}{hasFilters ? t(" · filtros aplicados") : ''}</span><span>{t("Os indicadores acompanham os filtros.")}</span></div>
      <nav className="workspace-tabs standalone-tabs risk-view-tabs" aria-label={t("Visões de riscos")}>{[['overview', 'Visão geral'], ['register', 'Registro de riscos'], ['history', 'Evolução e histórico']].map(([key, label]) => <button key={key} aria-current={view === key ? 'page' : undefined} className={view === key ? 'active' : ''} onClick={() => setView(key)}>{t(label)}{key === 'register' && ` (${tableRisks.length})`}</button>)}</nav>
      {view === 'overview' && <>
      <div className="risk-metrics" aria-label={t("Indicadores dos riscos filtrados")}>
        <article><span>{t("Riscos ativos")}</span><strong>{activeRisks.length}</strong><small>{t("Abertos e mitigados")}</small><button className="text-link" onClick={() => { setView('register'); setStatus('active'); setCell(null); }}>{t("Ver registros ")}<Icon name="arrow" size={14}/></button></article>
        {levels.map(key => <article key={key}><span>{riskLevelLabel(key)}</span><strong className={`risk-number-${key}`}>{activeRisks.filter(r => riskLevel(riskScore(r.probability, r.impact)) === key).length}</strong><small>{t("Avaliação inicial · ativos")}</small><button className="text-link" onClick={() => { setLevel(key); setStatus('active'); setCell(null); setView('register'); }}>{t("Ver ")}{riskLevelLabel(key).toLocaleLowerCase(localeTag())} <Icon name="arrow" size={14}/></button></article>)}
        <article><span>{t("Mitigados")}</span><strong>{filtered.filter(r => r.status === 'mitigated').length}</strong><small>{t("Continuam em acompanhamento")}</small><button className="text-link" onClick={() => { setStatus('mitigated'); setCell(null); setView('register'); }}>{t("Ver mitigados ")}<Icon name="arrow" size={14}/></button></article>
        <article><span>{t("Fechados")}</span><strong>{filtered.filter(r => r.status === 'closed').length}</strong><small>{t("Riscos encerrados")}</small><button className="text-link" onClick={() => { setStatus('closed'); setCell(null); setView('register'); }}>{t("Ver fechados ")}<Icon name="arrow" size={14}/></button></article>
        <article><span>{t("Ações vencidas")}</span><strong className="risk-number-critical">{filtered.flatMap(r => r.actions || []).filter(overdue).length}</strong><small>{t("Ações ainda não concluídas")}</small><button className="text-link" onClick={() => { setDeadline('actions'); setCell(null); setView('register'); }}>{t("Ver riscos com atraso ")}<Icon name="arrow" size={14}/></button></article>
      </div>
      <div className="risk-dashboard">
        <section className="panel"><div className="section-heading"><div><h2>{t("Matriz de riscos")}</h2><p>{t("Probabilidade × impacto · riscos ativos")}</p></div><label className="risk-matrix-mode"><span className="sr-only">{t("Avaliação da matriz")}</span><select value={residual ? 'residual' : 'initial'} onChange={e => { setResidual(e.target.value === 'residual'); setCell(null); }}><option value="initial">{t("Inicial")}</option><option value="residual">{t("Residual")}</option></select></label></div>
          <div className="risk-matrix"><span className="risk-matrix-axis">{t("Impacto")}</span><div><table aria-label={t("Matriz 5 por 5 de avaliação {0}", [t(residual ? 'residual' : 'inicial')])}><tbody>{[5, 4, 3, 2, 1].map(impact => <tr key={impact}><th scope="row">{impact}</th>{[1, 2, 3, 4, 5].map(probability => { const count = activeRisks.filter(r => (residual ? r.residualProbability : r.probability) === probability && (residual ? r.residualImpact : r.impact) === impact).length; const selected = cell?.probability === probability && cell.impact === impact; return <td key={probability}><button type="button" className={`risk-matrix-cell risk-${riskLevel(probability * impact)}${selected ? ' selected' : ''}`} aria-pressed={selected} aria-label={t("Probabilidade {0}, impacto {1}, RPN {2}, {3} risco(s), {4}", [probability, impact, probability * impact, count, riskLevelLabel(riskLevel(probability * impact))])} onClick={() => setCell(selected ? null : { probability, impact })}><strong>{count}</strong><small>{t("RPN ")}{probability * impact}</small></button></td>; })}</tr>)}</tbody><tfoot><tr><td/>{[1, 2, 3, 4, 5].map(probability => <th scope="col" key={probability}>{probability}</th>)}</tr></tfoot></table><p className="risk-axis-bottom">{t("Probabilidade")}</p></div></div>
          <div className="risk-legend">{levels.filter(key => key !== 'unassessed').map(key => <span key={key} className={`risk-badge risk-${key}`}>{riskLevelLabel(key)} · {key === 'low' ? '1–5' : key === 'medium' ? '6–10' : key === 'high' ? '11–17' : '18–25'}</span>)}</div><p className="risk-note">{activeRisks.filter(r => (residual ? riskScore(r.residualProbability, r.residualImpact) : riskScore(r.probability, r.impact)) === null).length}{t(" risco(s) sem avaliação ")}{residual ? t("residual") : t("inicial")}{t(" completa não aparecem na matriz.")}</p>
        </section>
        <section className="panel"><div className="section-heading"><div><h2>{t("Top 5 em acompanhamento")}</h2><p>{t("RPN inicial, prazo mais próximo e identificador.")}</p></div></div>{topRisks(filtered).length ? <ol className="risk-ranking">{topRisks(filtered).map(risk => <li key={risk.id}><button onClick={() => setEditor(risk)}><span><strong>{risk.title}</strong><small>{risk.area || (t("Sem área"))} · {userName(risk.ownerId)}</small><small>{fmtDate(risk.dueDate)} · {riskText(states[risk.status])}</small></span><RiskBadge risk={risk}/></button></li>)}</ol> : <Empty title={t("Nenhum risco ativo avaliado")} text={t("Registre probabilidade e impacto para compor a priorização.")}/>}<h3 className="risk-area-heading">{t("Distribuição por área")}</h3>{areaCounts.length ? <div className="risk-bars">{areaCounts.map(row => <div key={row.name}><span>{row.name === 'Sem área' && !activeRisks.some(r => r.area === row.name) ? t('Sem área') : row.name}</span><div className="risk-bar-track"><i style={{ width: `${100 * row.count / Math.max(...areaCounts.map(a => a.count))}%` }}/></div><b>{row.count}</b></div>)}</div> : <p>{t("Nenhum risco ativo nos filtros atuais.")}</p>}</section>
      </div>
      {cell && <div className="risk-selection-summary"><span>{t("Seleção da matriz: probabilidade ")}{cell.probability}{t(" × impacto ")}{cell.impact} · {tableRisks.length}{t(" risco(s)")}</span><button className="small-button" onClick={() => setView('register')}>{t("Consultar registros")}</button><button className="text-link" onClick={() => setCell(null)}>{t("Limpar seleção")}</button></div>}
      </>}
      {view === 'history' &&
      <section className="panel"><div className="section-heading"><div><h2>{t("Evolução mensal")}</h2><p>{t("Posição dos riscos ao fim de cada mês, a partir dos eventos registrados. O mês atual é parcial.")}</p></div></div>{evolution.length ? <><div className="risk-evolution" aria-label={t("Evolução de riscos ativos por mês")}>{evolution.map(row => <div className="risk-month" key={row.month}><strong>{row.total}</strong><div className="risk-month-column">{levels.map(key => row[key] ? <span key={key} className={`risk-${key}`} style={{ height: `${100 * row[key] / maxEvolution}%` }} title={`${riskLevelLabel(key)}: ${row[key]}`}>{row[key]}</span> : null)}</div><small>{monthLabel(row.month)}</small></div>)}</div><details className="risk-history-table"><summary>{t("Consultar os valores mensais")}</summary><div className="table-scroll"><table><thead><tr><th>{t("Mês")}</th>{levels.map(key => <th key={key}>{riskLevelLabel(key)}</th>)}<th>{t("Ativos")}</th><th>{t("Mitigados")}</th><th>{t("Fechados")}</th></tr></thead><tbody>{evolution.map(row => <tr key={row.month}><th scope="row">{monthLabel(row.month)}</th>{levels.map(key => <td key={key}>{row[key]}</td>)}<td>{row.total}</td><td>{row.mitigated}</td><td>{row.closed}</td></tr>)}</tbody></table></div></details></> : <Empty title={t("Histórico ainda não disponível")} text={t("Novas avaliações e alterações construirão a evolução. Registros antigos sem eventos não geram meses fictícios.")}/>}</section>
      }
      {view === 'register' && <>
      <div className="risk-register-toolbar"><p>{t("Abra um registro para consultar ações, avaliações e evidências.")}</p><Field label={t("Ordenar riscos")}><select value={sort} onChange={e => setSort(e.target.value)}><option value="priority">{t("Maior RPN inicial")}</option><option value="due">{t("Prazo mais próximo")}</option><option value="actions">{t("Mais ações vencidas")}</option><option value="title">{t("Título A–Z")}</option></select></Field></div>
      <section className="panel"><div className="section-heading"><div><h2>{t("Registro de riscos ")}<small>({tableRisks.length})</small></h2><p>{cell ? t("Matriz {0}: probabilidade {1}, impacto {2}.", [t(residual ? 'residual' : 'inicial'), cell.probability, cell.impact]) : t("Abra um registro para consultar avaliações, ações e evidências.")}</p></div>{cell && <button className="secondary-button small" onClick={() => setCell(null)}>{t("Limpar seleção da matriz")}</button>}</div><div className="table-scroll"><table className="risk-register"><thead><tr><th>{t("Risco / PDP")}</th><th>{t("Área / responsável")}</th><th>{t("Inicial")}</th><th>{t("Residual")}</th><th>{t("Estado / prazo")}</th><th>{t("Ações")}</th><th>{t("Referências")}</th><th>{t("Registro")}</th></tr></thead><tbody>{tableRisks.map(risk => { const source = data.plans.find(p => p.id === risk.planId), actions = risk.actions || [], late = actions.filter(overdue).length; return <tr key={risk.id}><td><strong>{risk.title}</strong><small>{source?.name || (t("PDP autorizado"))}</small>{riskScore(risk.probability, risk.impact) === null && <small>{t("Prioridade anterior: ")}{riskLevelLabel(risk.severity)}</small>}</td><td>{risk.area || (t("Sem área"))}<small>{userName(risk.ownerId)}</small></td><td><RiskBadge risk={risk}/></td><td><RiskBadge risk={risk} residual/></td><td>{riskText(states[risk.status])}<small>{fmtDate(risk.dueDate)}</small></td><td>{actions.filter(a => a.status === 'done').length}/{actions.length}{t(" concluídas")}{late > 0 && <small className="risk-number-critical">{late}{t(" vencida(s)")}</small>}</td><td>{risk.eventId && <small>{source?.document.events.find(event => event.id === risk.eventId)?.label || (t("Marco vinculado"))}</small>}{risk.oprCardId && <button className="text-link" onClick={() => navigate({ page: 'plan', id: risk.planId, tab: 'opr' })}>{t("OPR: ")}{source?.document.oprCards.find(card => card.id === risk.oprCardId)?.title || (t("Card vinculado"))}</button>}{!risk.eventId && !risk.oprCardId && '—'}</td><td><button className="small-button" onClick={() => setEditor(risk)}>{workspace.access[risk.planId]?.canEdit ? t("Consultar / editar") : t("Consultar")}</button></td></tr>; })}</tbody></table></div>{!tableRisks.length && <Empty title={t("Nenhum risco encontrado")} text={t("Ajuste os filtros ou registre o primeiro risco em um PDP com permissão de edição.")}/>}</section>
      </>}
    </>}
    {editor && <RiskEditor risk={editor === 'new' ? undefined : editor} planId={editor === 'new' ? createPlanId : editor.planId} onClose={() => setEditor(null)} onSaved={async () => { await Promise.all([refresh(), load()]); setEditor(null); }}/>}
  </div>;
}

function RatingFields({ title, probability, impact, onChange }: { title: string; probability?: number; impact?: number; onChange: (field: 'probability' | 'impact', value?: number) => void }) {
  const score = riskScore(probability, impact);
  return <fieldset className="risk-rating"><legend>{title}</legend><div className="form-grid">{(['probability', 'impact'] as const).map(key => <Field label={`${t(key === 'probability' ? 'Probabilidade' : 'Impacto')} · ${title.toLocaleLowerCase(localeTag())}`} key={key}><select value={(key === 'probability' ? probability : impact) ?? ''} onChange={e => onChange(key, e.target.value ? Number(e.target.value) : undefined)}><option value="">{t("Não avaliado")}</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>)}</div><p>{t("RPN: ")}<strong>{score ?? (t("Não avaliado"))}</strong> <span className={`risk-badge risk-${riskLevel(score)}`}>{riskLevelLabel(riskLevel(score))}</span></p></fieldset>;
}

export function RiskEditor({ risk, planId, onClose, onSaved }: { risk?: Risk; planId?: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const { data, notify } = useApp();
  const initial = useMemo<Risk>(() => copy(risk || { id: '', planId: planId || data.plans[0]?.id || '', title: '', description: '', ownerId: data.user.id, severity: 'medium', status: 'open', dueDate: '', action: '', area: '', cause: '', effect: '', actions: [] }), []);
  const [value, setValue] = useState(initial), [detail, setDetail] = useState<PlanDetail | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [leaseError, setLeaseError] = useState(''), [, setTick] = useState(0);
  const [transitionJustification, setTransitionJustification] = useState('');
  const acquired = useRef<string | null>(null), mounted = useRef(true);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial) || !!transitionJustification;
  const editable = !!detail?.access.canEdit && detail.lock?.userId === data.user.id && Date.parse(detail.lock.expiresAt) > Date.now();
  const set = <K extends keyof Risk>(key: K, next: Risk[K]) => setValue(old => ({ ...old, [key]: next }));
  const releaseOwned = async () => { const owned = acquired.current; acquired.current = null; if (owned) { try { await remove(`/plans/${owned}/lock`); } catch { notify(t("A reserva será liberada ao expirar; não foi possível encerrá-la agora."), 'error'); } } };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; void releaseOwned(); }; }, []);
  useEffect(() => {
    let active = true; setDetail(null); setLeaseError('');
    if (value.planId) api<PlanDetail>(`/plans/${value.planId}`).then(result => { if (active) setDetail(result); }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [value.planId]);
  useEffect(() => {
    if (!editable) return;
    const timer = setInterval(() => { post<EditLock | { lock: EditLock }>(`/plans/${value.planId}/lock`).then(result => { if (mounted.current) { setDetail(old => old ? { ...old, lock: 'lock' in result ? result.lock : result } : old); setLeaseError(''); } }).catch(e => { if (mounted.current) { setLeaseError(riskText('A reserva precisa ser renovada: {0}', [message(e)])); setDetail(old => old ? { ...old, lock: null } : old); } }); }, Math.max(10000, Math.min(30000, data.capabilities.leaseSeconds * 250)));
    return () => clearInterval(timer);
  }, [editable, value.planId, data.capabilities.leaseSeconds]);
  useEffect(() => { const timer = setInterval(() => setTick(t => t + 1), 5000); return () => clearInterval(timer); }, []);
  useEffect(() => { document.body.dataset.argusRiskUnsaved = dirty ? 'true' : ''; const before = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', before); return () => { delete document.body.dataset.argusRiskUnsaved; window.removeEventListener('beforeunload', before); }; }, [dirty]);
  const startEditing = async () => {
    if (!detail || busy) return; setBusy(true); setLeaseError('');
    try {
      const latest = await api<PlanDetail>(`/plans/${value.planId}`);
      const borrowed = latest.lock?.userId === data.user.id && Date.parse(latest.lock.expiresAt) > Date.now();
      const result = await post<EditLock | { lock: EditLock }>(`/plans/${value.planId}/lock`);
      if (!borrowed) acquired.current = value.planId;
      setDetail({ ...latest, lock: 'lock' in result ? result.lock : result });
    } catch (e) { setLeaseError(message(e)); } finally { setBusy(false); }
  };
  const close = () => { if (!busy && (!dirty || window.confirm(t("Descartar as alterações ainda não salvas deste risco?")))) onClose(); };
  const actions = value.actions || [];
  const actionChange = (id: string, changes: Partial<RiskAction>) => set('actions', actions.map(action => action.id === id ? { ...action, ...changes } : action));
  const statusChanged = !!risk && value.status !== risk.status;
  const actionsChanged = JSON.stringify(actions) !== JSON.stringify(risk?.actions || []);
  const requiresMitigation = value.status === 'mitigated' && (!risk || statusChanged || risk.residualProbability !== value.residualProbability || risk.residualImpact !== value.residualImpact);
  const requiresClosure = value.status === 'closed' && (!risk || statusChanged || actionsChanged);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!editable || busy) return; setError('');
    const justification = statusChanged ? transitionJustification.trim() : (value.justification || '').trim();
    if ((value.probability === undefined) !== (value.impact === undefined) || (value.residualProbability === undefined) !== (value.residualImpact === undefined)) { setError(t("Preencha probabilidade e impacto de cada avaliação, ou deixe os dois campos sem avaliação.")); return; }
    if (requiresMitigation && (riskScore(value.residualProbability, value.residualImpact) === null || !justification)) { setError(t("Para mitigar, preencha a avaliação residual completa e a justificativa.")); return; }
    if (requiresClosure && (!justification || !value.evidence?.trim() || actions.some(action => action.status !== 'done'))) { setError(t("Para fechar, registre justificativa e evidência e conclua todas as ações.")); return; }
    if (statusChanged && !justification) { setError(t("Registre a justificativa desta mudança de estado.")); return; }
    setBusy(true);
    try {
      const payload = { ...value, justification, probability: value.probability ?? null, impact: value.impact ?? null, residualProbability: value.residualProbability ?? null, residualImpact: value.residualImpact ?? null, actions, ...(risk ? { expectedRevision: risk.revision ?? 1 } : {}) };
      if (risk) await patch(`/risks/${risk.id}`, payload); else await post('/risks', payload);
      delete document.body.dataset.argusRiskUnsaved;
      notify(risk ? t("Risco atualizado com histórico e revisão.") : t("Risco registrado."));
      try { await onSaved(); } catch (e) { notify(t("O risco foi salvo, mas a atualização da lista falhou: {0}", [message(e)]), 'error'); onClose(); }
    } catch (e) { setError(message(e)); } finally { if (mounted.current) setBusy(false); }
  };

  return <Modal title={risk ? t("Risco · {0}", [risk.title]) : t("Registrar risco")} onClose={close} wide><form className="risk-editor" onSubmit={submit}>
    <Field label={t("PDP de origem")}><select required disabled={!!risk || !!planId || busy} value={value.planId} onChange={async e => { const next = e.target.value; await releaseOwned(); setValue(old => ({ ...old, planId: next, eventId: '', oprCardId: '' })); }}>{data.plans.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></Field>
    <div className="risk-lease"><span><Icon name={editable ? 'unlock' : 'lock'} size={16}/>{editable ? t("Reserva de edição ativa") : detail?.access.canEdit ? detail.lock ? t("O plano possui uma reserva de edição.") : t("Reserve o plano para editar este risco.") : detail ? t("Consulta · você possui acesso de leitura.") : t("Verificando acesso…")}</span>{detail?.access.canEdit && !editable && <button type="button" className="secondary-button small" disabled={busy} onClick={startEditing}>{busy ? t("Reservando…") : t("Reservar para editar")}</button>}</div><ErrorBox error={leaseError}/>
    <fieldset className="risk-editor-fields" disabled={!editable || busy}><legend className="sr-only">{t("Dados do risco")}</legend>
      <div className="form-grid"><Field label={t("Título do risco")} full><input required value={value.title} maxLength={250} onChange={e => set('title', e.target.value)}/></Field><Field label={t("Área")}><input value={value.area || ''} maxLength={200} onChange={e => set('area', e.target.value)} placeholder={t("Área responsável pelo acompanhamento")}/></Field><Field label={t("Responsável")}><select required value={value.ownerId} onChange={e => set('ownerId', e.target.value)}>{data.users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select></Field><Field label={t("Prazo do risco")}><input required type="date" value={value.dueDate} onChange={e => set('dueDate', e.target.value)}/></Field><Field label={t("Estado do risco")}><select value={value.status} onChange={e => set('status', e.target.value as Risk['status'])}>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{riskText(label)}</option>)}</select></Field><Field label={t("Descrição")} full><textarea rows={2} value={value.description} maxLength={5000} onChange={e => set('description', e.target.value)}/></Field><Field label={t("Causa")}><textarea rows={2} value={value.cause || ''} maxLength={5000} onChange={e => set('cause', e.target.value)}/></Field><Field label={t("Efeito")}><textarea rows={2} value={value.effect || ''} maxLength={5000} onChange={e => set('effect', e.target.value)}/></Field><Field label={t("Milestone / evento afetado")}><select value={value.eventId || ''} onChange={e => set('eventId', e.target.value)}><option value="">{t("Sem vínculo")}</option>{detail?.plan.document.events.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field><Field label={t("Card da OPR")} hint={t("O vínculo não altera texto nem semáforo do card.")}><select value={value.oprCardId || ''} onChange={e => set('oprCardId', e.target.value)}><option value="">{t("Sem vínculo")}</option>{detail?.plan.document.oprCards.map(card => <option key={card.id} value={card.id}>{card.title}</option>)}</select></Field></div>
      <div className="risk-ratings"><RatingFields title={t("Inicial")} probability={value.probability} impact={value.impact} onChange={(field, number) => set(field, number)}/><RatingFields title={t("Residual")} probability={value.residualProbability} impact={value.residualImpact} onChange={(field, number) => set(field === 'probability' ? 'residualProbability' : 'residualImpact', number)}/></div>
      {risk && riskScore(risk.probability, risk.impact) === null && <p className="risk-note">{t("Prioridade anterior preservada: ")}{riskLevelLabel(risk.severity)}{t(". A avaliação numérica permanece “Não avaliado” até o preenchimento.")}</p>}
      {risk && risk.status !== 'open' && (!risk.justification || (risk.status === 'closed' ? !risk.evidence || risk.actions?.some(a => a.status !== 'done') : riskScore(risk.residualProbability, risk.residualImpact) === null)) && <p className="risk-note">{t("Registro anterior com informações de avaliação ou encerramento incompletas. O estado foi preservado; novas transições exigem a justificativa e os dados de avaliação ou encerramento.")}</p>}
      <Field label={t("Contramedidas / ação de recuperação")} hint={t("Preserva o registro anterior e complementa as ações detalhadas abaixo.")}><textarea rows={2} value={value.action} maxLength={5000} onChange={e => set('action', e.target.value)}/></Field>
      <div className="section-heading risk-actions-heading"><div><h3>{t("Ações de resposta")}</h3><p>{t("Concluir uma ação não encerra automaticamente o risco.")}</p></div><button className="secondary-button small" type="button" disabled={actions.length >= 100} onClick={() => set('actions', [...actions, { id: makeId(), description: '', ownerId: data.user.id, dueDate: '', status: 'pending', evidence: '' }])}><Icon name="plus" size={15}/>{t("Adicionar ação")}</button></div>
      <div className="risk-actions">{actions.map((action, index) => <fieldset key={action.id}><legend>{t("Ação ")}{index + 1}{overdue(action) ? t(" · Vencida") : ''}</legend><div className="form-grid"><Field label={t("Descrição da ação {0}", [index + 1])} full><textarea required rows={2} value={action.description} maxLength={5000} onChange={e => actionChange(action.id, { description: e.target.value })}/></Field><Field label={t("Responsável da ação {0}", [index + 1])}><select required value={action.ownerId} onChange={e => actionChange(action.id, { ownerId: e.target.value })}>{data.users.map(user => <option value={user.id} key={user.id}>{user.name}</option>)}</select></Field><Field label={t("Prazo da ação {0}", [index + 1])}><input required type="date" value={action.dueDate} onChange={e => actionChange(action.id, { dueDate: e.target.value })}/></Field><Field label={t("Estado da ação {0}", [index + 1])}><select value={action.status} onChange={e => actionChange(action.id, { status: e.target.value as RiskAction['status'] })}>{Object.entries(actionStates).map(([key, label]) => <option value={key} key={key}>{riskText(label)}</option>)}</select></Field><Field label={t("Evidência da ação {0}", [index + 1])}><input value={action.evidence} maxLength={5000} placeholder={t("Referência ou link")} onChange={e => actionChange(action.id, { evidence: e.target.value })}/></Field></div><button type="button" className="text-link danger" onClick={() => { if (window.confirm(t("Remover a ação {0}? A remoção será registrada ao salvar o risco.", [index + 1]))) set('actions', actions.filter(a => a.id !== action.id)); }}><Icon name="trash" size={15}/>{t("Remover ação")}</button></fieldset>)}{!actions.length && <p className="risk-note">{t("Nenhuma ação detalhada registrada.")}</p>}</div>
      {statusChanged ? <Field label={t("Justificativa para {0} o risco", [riskText(value.status === 'open' ? 'reabrir' : value.status === 'mitigated' ? 'mitigar' : 'fechar')])}><textarea required rows={2} value={transitionJustification} maxLength={5000} onChange={e => setTransitionJustification(e.target.value)}/></Field> : <Field label={t("Justificativa da avaliação / estado")}><textarea rows={2} required={requiresMitigation || requiresClosure} value={value.justification || ''} maxLength={5000} onChange={e => set('justification', e.target.value)}/></Field>}
      <Field label={t("Evidência do risco")} hint={t("Obrigatória para fechar o risco, juntamente com a conclusão das ações.")}><input required={requiresClosure} value={value.evidence || ''} maxLength={5000} placeholder={t("Documento, referência ou link")} onChange={e => set('evidence', e.target.value)}/></Field>
    </fieldset>
    <ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" disabled={busy} onClick={close}>{dirty ? t("Cancelar") : t("Fechar")}</button>{detail?.access.canEdit && <button className="primary-button" disabled={!editable || busy}>{busy ? t("Salvando…") : t("Salvar risco e ações")}</button>}</footer>
  </form></Modal>;
}
