import { localeTag, t } from './i18n';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { PRODUCT_NAME } from '../shared/brand';
import type { CommunityPeoplePage, CommunityPerson, CommunityPersonIdentity, CommunityPersonProject, CommunityPersonProjectsPage, Plan } from '../shared/types';
import { api, fmtDate, message } from './api';
import { useApp } from './context';
import { ClassificationBadge } from './confidentiality';
import { typeLabel } from './presentation';
import { activityStyles, resolveAnchor } from './timeline';
import { Empty, ErrorBox, Field, Icon, Modal, Status } from './ui';
import './community-people.css';

function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(value.trim()), 250); return () => window.clearTimeout(timer); }, [value]);
  return debounced;
}

function usePeopleRequest<T>(path: string, viewerId: string, revision: number) {
  const key = `${viewerId}:${revision}:${path}`;
  const [response, setResponse] = useState<{ key: string; result?: T; error?: string }>({ key: '' });
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setResponse({ key });
    api<T>(path, { signal: controller.signal }).then(result => { if (active) setResponse({ key, result }); }).catch(error => { if (active) setResponse({ key, error: message(error) }); });
    return () => { active = false; controller.abort(); };
  }, [key, path]);
  const current = response.key === key ? response : undefined;
  return { result: current?.result, error: current?.error, loading: !current?.result && !current?.error };
}

function initials(name: string) { const words = name.trim().split(/\s+/).filter(Boolean); return words.slice(0, 1).concat(words.length > 1 ? words.slice(-1) : []).map(word => word[0]).join('').toLocaleUpperCase(localeTag()); }

function PersonAvatar({ person }: { person: CommunityPersonIdentity }) {
  return <span className="people-avatar" aria-hidden="true">{initials(person.name) || <Icon name="users"/>}</span>;
}

function ProjectPreview({ plan }: { plan?: Plan }) {
  const preview = useMemo(() => {
    if (!plan) return null;
    const componentIds = new Set([...plan.document.components].sort((a, b) => a.order - b.order).slice(0, 4).map(component => component.id));
    const stamp = (value: string) => Date.parse(`${value.slice(0, 10)}T12:00:00Z`);
    const safeDate = (anchor: Parameters<typeof resolveAnchor>[0]) => { try { return stamp(resolveAnchor(anchor, plan)); } catch { return NaN; } };
    const activities = plan.document.activities.filter(activity => componentIds.has(activity.componentId)).slice(0, 6).map(activity => ({ activity, start: safeDate(activity.start), end: safeDate(activity.end) })).filter(row => Number.isFinite(row.start) && Number.isFinite(row.end) && row.end >= row.start);
    const events = plan.document.events.slice(0, 4).map(event => ({ event, date: safeDate(event.when) })).filter(row => Number.isFinite(row.date));
    const dates = [stamp(plan.document.meta.chartStart), stamp(plan.document.meta.chartEnd), ...activities.flatMap(row => [row.start, row.end]), ...events.map(row => row.date)].filter(Number.isFinite);
    if (!dates.length || (!activities.length && !events.length)) return null;
    const start = Math.min(...dates), end = Math.max(...dates);
    const position = (date: number) => end === start ? 153 : 81 + (date - start) / (end - start) * 145;
    return { activities, events, position };
  }, [plan]);
  if (!preview || !plan) return <span className="people-project-fallback"><Icon name="file" size={34}/><span>{t("Plano de desenvolvimento")}</span><small>{t("PDP")}</small></span>;
  return <svg className="people-project-timeline" viewBox="0 0 240 126" aria-hidden="true">
    <rect width="240" height="126" fill="#fff"/><rect x="0" y="0" width="240" height="19" fill="#233f80"/><text x="10" y="13" fill="white" fontSize="8" fontFamily="Segoe UI, sans-serif">{t("PDP · ")}{typeLabel(plan.type)}</text>
    {[81, 117, 153, 190, 226].map(x => <line key={x} x1={x} x2={x} y1="20" y2="117" stroke="#e4eaf2"/>)}
    {preview.events.map(({ event, date }) => <path key={event.id} d={`M${preview.position(date)} 22l3 3-3 3-3-3Z`} fill="#253e7b"/>)}
    {preview.activities.map(({ activity, start, end }, index) => { const y = 35 + index * 13, component = plan.document.components.find(item => item.id === activity.componentId); return <g key={activity.id}><line x1="8" x2="231" y1={y + 10} y2={y + 10} stroke="#edf1f7"/><text x="8" y={y + 6} fontSize="6.2" fontFamily="Segoe UI, sans-serif" fill="#536581">{(component?.name || activity.name).slice(0, 17)}</text><rect x={preview.position(start)} y={y} width={Math.max(2, preview.position(end) - preview.position(start))} height="7" rx="1.5" fill={activityStyles[activity.status].fill} stroke={activityStyles[activity.status].stroke} strokeWidth=".6"/></g>; })}
  </svg>;
}

function PersonProjectCard({ project }: { project: CommunityPersonProject }) {
  const { data, navigate } = useApp();
  const plan = data.plans.find(item => item.id === project.id && item.version === project.version && item.updatedAt === project.updatedAt);
  return <article className="people-project-card"><button className="people-project-open" onClick={() => navigate({ page: 'plan', id: project.id })} aria-label={t("Abrir {0}", [project.name])}>
    <span className="people-project-cover"><ProjectPreview plan={plan}/><span className="people-project-date"><Icon name="history" size={12}/><span>{fmtDate(project.updatedAt)}</span></span></span>
    <span className="people-project-title">{project.name}</span><span className="people-project-type">{typeLabel(project.type)}{t(" · V")}{project.version}</span>
    <span className="people-project-meta"><ClassificationBadge value={project.classification}/><Status value={project.status}/></span>
    <span className="people-project-permission"><Icon name="unlock" size={12}/>{t("Leitura autorizada")}<Icon name="arrow" size={14}/></span>
  </button></article>;
}

function PeoplePagination({ page, pageSize, total, loading, onChange }: { page: number; pageSize: number; total: number; loading: boolean; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1 && !loading) return null;
  return <nav className="people-pagination" aria-label={t("Paginação de resultados")}><button className="secondary-button small" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>{t("Anterior")}</button><span>{t("Página ")}{page}{t(" de ")}{pages}</span><button className="secondary-button small" disabled={loading || page >= pages} onClick={() => onChange(page + 1)}>{t("Próxima")}</button></nav>;
}

function PersonRow({ person, onViewAll }: { person: CommunityPerson; onViewAll: () => void }) {
  const ribbon = useRef<HTMLDivElement>(null), headingId = useId();
  const projects = person.projects.filter(project => project.classification !== 'C4');
  const [scroll, setScroll] = useState({ back: false, forward: false });
  const updateScroll = () => { const node = ribbon.current; setScroll({ back: !!node && node.scrollLeft > 2, forward: !!node && node.scrollLeft + node.clientWidth < node.scrollWidth - 2 }); };
  useEffect(() => { const node = ribbon.current; if (!node) return; const observer = new ResizeObserver(updateScroll); observer.observe(node); updateScroll(); return () => observer.disconnect(); }, [projects.length]);
  const move = (direction: number) => { const node = ribbon.current; node?.scrollBy({ left: direction * Math.max(214, node.clientWidth * .75), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => { if (event.target !== event.currentTarget) return; if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); } else if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); ribbon.current?.scrollTo({ left: event.key === 'Home' ? 0 : ribbon.current.scrollWidth }); } };
  return <article className="people-row" aria-labelledby={headingId}><div className="people-identity"><PersonAvatar person={person}/><div className="people-identity-copy"><h3 id={headingId}>{person.name}</h3><p>{person.department || (t("Área não informada"))}</p><span className="people-project-count">{person.projectCount} {person.projectCount === 1 ? t("projeto disponível") : t("projetos disponíveis")}</span><button className="text-link" onClick={onViewAll}>{t("Conferir todos ")}<Icon name="arrow" size={15}/></button></div></div>
    <div className="people-row-content">{projects.length ? <><div className="people-ribbon-heading"><span>{person.projectCount > projects.length ? t("{0} projetos mais recentes", [projects.length]) : t("Projetos disponíveis")}</span><div className="people-scroll-buttons"><button className="icon-button" disabled={!scroll.back} aria-label={t("Voltar projetos de {0}", [person.name])} onClick={() => move(-1)}><Icon name="chevron" className="people-scroll-back" size={15}/></button><button className="icon-button" disabled={!scroll.forward} aria-label={t("Avançar projetos de {0}", [person.name])} onClick={() => move(1)}><Icon name="chevron" size={15}/></button></div></div><div className="people-project-ribbon" ref={ribbon} role="region" aria-label={t("Projetos de {0}", [person.name])} tabIndex={0} onKeyDown={keys} onScroll={updateScroll}>{projects.map(project => <PersonProjectCard key={project.id} project={project}/>)}</div></> : <div className="people-no-projects"><Icon name="file" size={28}/><div><strong>{t("Nenhum projeto visível")}</strong><p>{t("Os projetos disponíveis para você aparecerão aqui.")}</p></div></div>}</div>
  </article>;
}

function PersonProjectsModal({ person, onClose }: { person: CommunityPersonIdentity; onClose: () => void }) {
  const { data } = useApp();
  const [query, setQuery] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const debounced = useDebounced(query), parameters = new URLSearchParams({ q: debounced, page: String(page), pageSize: '12' });
  const { result, loading, error } = usePeopleRequest<CommunityPersonProjectsPage>(`/community/people/${encodeURIComponent(person.id)}/projects?${parameters}`, data.user.id, revision);
  const projects = result?.projects.filter(project => project.classification !== 'C4') || [];
  return <Modal title={t("Projetos de {0}", [person.name])} wide onClose={onClose}><div className="people-projects-dialog"><div className="people-dialog-identity"><PersonAvatar person={person}/><div><strong>{person.name}</strong><p>{person.department || (t("Área não informada"))}</p></div></div><Field label={t("Buscar projetos desta pessoa")}><input type="search" value={query} placeholder={t("Pesquisar pelo nome do projeto")} onChange={event => { setQuery(event.target.value); setPage(1); }}/></Field><p className="people-visibility-note"><Icon name="shield" size={15}/>{t("Esta lista contém apenas projetos que você pode consultar.")}</p><ErrorBox error={error}/>{error && <button className="secondary-button small" onClick={() => setRevision(value => value + 1)}>{t("Tentar novamente")}</button>}{loading ? <p className="loading-copy" role="status">{t("Carregando projetos…")}</p> : !error && <><div className="people-result-summary" role="status">{result?.total || 0} {(result?.total || 0) === 1 ? t("projeto disponível") : t("projetos disponíveis")}{debounced && (t(" · busca aplicada"))}</div>{projects.length ? <div className="people-dialog-grid">{projects.map(project => <PersonProjectCard key={project.id} project={project}/>)}</div> : <Empty title={t("Nenhum projeto visível")} text={debounced ? t("A busca não encontrou projetos disponíveis. Tente outro nome.") : t("Os projetos disponíveis para você aparecerão aqui.")} action={query ? <button className="secondary-button small" onClick={() => { setQuery(''); setPage(1); }}>{t("Limpar busca")}</button> : undefined}/>}<PeoplePagination page={result?.page || page} pageSize={result?.pageSize || 12} total={result?.total || 0} loading={loading} onChange={setPage}/></>}</div></Modal>;
}

export function CommunityPeople() {
  const { data } = useApp();
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(''), [department, setDepartment] = useState(''), [withProjects, setWithProjects] = useState(false), [sort, setSort] = useState('projects'), [page, setPage] = useState(1), [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<{ person: CommunityPersonIdentity; viewerId: string } | null>(null);
  const [departments, setDepartments] = useState<{ viewerId: string; values: string[] }>({ viewerId: '', values: [] });
  const debounced = useDebounced(query), parameters = new URLSearchParams({ q: debounced, department, withProjects: String(withProjects), sort, page: String(page), pageSize: '10' });
  const { result, loading, error } = usePeopleRequest<CommunityPeoplePage>(`/community/people?${parameters}`, data.user.id, revision);
  useEffect(() => { setSelected(null); setPage(1); }, [data.user.id]);
  useEffect(() => { if (result) setDepartments({ viewerId: data.user.id, values: result.departments }); }, [result, data.user.id]);
  const hasFilters = !!(query.trim() || department || withProjects);
  const clear = () => { setQuery(''); setDepartment(''); setWithProjects(false); setPage(1); };
  const total = result?.total || 0;
  const departmentOptions = result?.departments || (departments.viewerId === data.user.id ? departments.values : []);
  return <section className="community-people" aria-label={t("Pessoas da comunidade")}><div className="people-heading"><div><h2>{t("Pessoas")}</h2><p>{t("Encontre colegas e explore os projetos disponíveis para você, organizados por responsável.")}</p></div><span className="people-directory-icon" aria-hidden="true"><Icon name="users" size={27}/></span></div>
    <div className={`people-directory-filters${filtersOpen ? ' people-filters-open' : ''}`}><div className="people-searchbar"><Field label={t("Pesquisar por nome")}><div className="people-search"><Icon name="search" size={18}/><input type="search" value={query} placeholder={t("Nome da pessoa")} onChange={event => { setQuery(event.target.value); setPage(1); }}/></div></Field><button className="secondary-button people-filter-toggle" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen(open => !open)}><Icon name="settings" size={16}/>{t("Filtros")}{(department || withProjects || sort !== 'projects') && <span className="pill">{Number(!!department) + Number(withProjects) + Number(sort !== 'projects')}</span>}</button></div><div id={filtersId} className="people-filter-details"><Field label={t("Área")}><select value={department} onChange={event => { setDepartment(event.target.value); setPage(1); }}><option value="">{t("Todas as áreas")}</option>{departmentOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></Field><Field label={t("Ordenar pessoas")}><select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="projects">{t("Mais projetos disponíveis")}</option><option value="name">{t("Nome, de A a Z")}</option></select></Field><label className="people-with-projects"><input type="checkbox" checked={withProjects} onChange={event => { setWithProjects(event.target.checked); setPage(1); }}/><span>{t("Com projetos disponíveis")}</span></label></div></div>
    <div className="people-results-toolbar"><p role="status">{loading ? t("Buscando pessoas…") : error ? t("Não foi possível carregar as pessoas.") : `${total} ${t(total === 1 ? 'pessoa encontrada' : 'pessoas encontradas')}${hasFilters ? t(' · filtros aplicados') : ''}`}</p>{hasFilters && <button className="secondary-button small" onClick={clear}>{t("Limpar filtros")}</button>}</div><p className="people-visibility-note"><Icon name="shield" size={15}/>{t("Cada pessoa reúne seus projetos com leitura autorizada para você.")}</p>
    <ErrorBox error={error}/>{error && <button className="secondary-button small" onClick={() => setRevision(value => value + 1)}>{t("Tentar novamente")}</button>}{loading ? <div className="people-loading" aria-label={t("Carregando pessoas")} aria-busy="true"><span/><span/><span/></div> : !error && <>{result?.people.length ? <div className="people-list">{result.people.map(person => <PersonRow key={person.id} person={person} onViewAll={() => setSelected({ person: { id: person.id, name: person.name, department: person.department }, viewerId: data.user.id })}/>)}</div> : <Empty title={t("Nenhuma pessoa encontrada")} text={hasFilters ? t("Ajuste a busca ou os filtros para encontrar colegas.") : t("As pessoas cadastradas no {0} aparecerão aqui.", [PRODUCT_NAME])} action={hasFilters ? <button className="secondary-button small" onClick={clear}>{t("Limpar filtros")}</button> : undefined}/>}<PeoplePagination page={result?.page || page} pageSize={result?.pageSize || 10} total={total} loading={loading} onChange={setPage}/></>}
    {selected?.viewerId === data.user.id && <PersonProjectsModal key={`${data.user.id}:${selected.person.id}`} person={selected.person} onClose={() => setSelected(null)}/>}
  </section>;
}
