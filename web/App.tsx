import { getLocale, subscribeLocale, t } from './i18n';
import { LanguageSelector, useLanguagePreference } from './language-selector';
import { WorkspaceFooter } from './workspace-footer';
import { AboutPage } from './about';
import { activateUserLanguage } from './user-language';
import { Suspense, useEffect, useRef, useState, type FormEvent, type CSSProperties } from 'react';
import { ASSISTANT_NAME, PRODUCT_NAME } from '../shared/brand';
import type { Bootstrap, Classification, CreatePlanInput, CreateProgramInput, Plan, Program, TimelineWindowInput } from '../shared/types';
import { api, post, message, fmtDate, fmtTime, today } from './api';
import { ConfidentialitySelect, ClassificationBadge, classificationLabel } from './confidentiality';
import { canContainClassification } from '../shared/classification';
import { AppContext, useApp, activeNavigationPage, isPresentationRoute, routePlanId, samePlanWorkspace, type Route } from './context';
import { Icon, Modal, Empty, ErrorBox, Status, VehicleThumb, Field, type IconName } from './ui';
import { PlanShareButton } from './plan-access';
import { CommunityPage, ManagementPage } from './management';
import { DateInput } from './date-input';
import { PlanWorkspace } from './plan-workspace-route';
import { PresentationsHub } from './presentations-hub';
import { ImportsPage, KnowledgePage, TasksPage, AssistantPanel, AuditPage, ImportDialog } from './operations';
import { ProgramPage } from './programs';
import { RiskManagementPage } from './risks';
import './shell.css';
import './home.css';
import './new-plan.css';
import { SidebarResizeHandle, SIDEBAR_DEFAULT, sidebarWidth } from './sidebar';
import { NotificationPopover } from './notifications';
import { riskLevel, riskScore } from '../shared/risks';
import { normalizeSearch, typeLabel } from './presentation';
import { DurationInfo } from './duration-info';
import { CreationCoverPicker } from './plan-cover';
import type { PlanCoverImage } from '../shared/vehicle-images';

const navItems: { page: Route['page']; label: string; icon: IconName }[] = [
  { page: 'home', label: 'Início', icon: 'home' },
  { page: 'tasks', label: 'Pendências', icon: 'check' },
  { page: 'library', label: 'Planos', icon: 'plans' },
  { page: 'programs', label: 'Programas', icon: 'programs' },
  { page: 'risks', label: 'Gestão de riscos', icon: 'shield' },
  { page: 'presentation', label: 'Apresentação', icon: 'presentation' },
  { page: 'imports', label: 'Importações', icon: 'import' },
  { page: 'community', label: 'Comunidade', icon: 'users' },
];
function readRoute(): Route {
  const [page, id, tab] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: ['home','management','risks','community','programs','library','imports','knowledge','tasks','notifications','audit','plan','program','presentation','about'].includes(page) ? page as Route['page'] : 'home', id, tab };
}

export default function App() {
  const [data, setData] = useState<Bootstrap | null>(null), [route, setRoute] = useState<Route>(readRoute), [fatal, setFatal] = useState('');
  const [toast, setToast] = useState<{ text: string; kind: string } | null>(null), [newPlan, setNewPlan] = useState<string | boolean>(false), [importing, setImporting] = useState(false);
  const [assistant, setAssistant] = useState<{ planId?: string } | null>(null), [mobileMenu, setMobileMenu] = useState(false), [profileOpen, setProfileOpen] = useState(false), [search, setSearch] = useState('');
  const [noticesOpen, setNoticesOpen] = useState(location.hash.startsWith('#/notifications'));
  const [sidebarHidden, setSidebarHidden] = useState(() => { try { return localStorage.getItem('argus-sidebar') === 'hidden'; } catch { return false; } });
  const [sidebarSize, setSidebarSize] = useState(() => { try { const saved = Number(localStorage.getItem('argus-sidebar-width')); return saved > 0 && Number.isFinite(saved) ? sidebarWidth(saved) : SIDEBAR_DEFAULT; } catch { return SIDEBAR_DEFAULT; } });
  const [locale, updateLocale] = useState(getLocale);
  useEffect(() => subscribeLocale(updateLocale), []);
  const sidebarRef = useRef<HTMLElement>(null), menuRef = useRef<HTMLButtonElement>(null), bellRef = useRef<HTMLButtonElement>(null), searchRef = useRef<HTMLInputElement>(null), searchBox = useRef<HTMLDivElement>(null), profileRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const keys = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('[aria-modal="true"]')) { event.preventDefault(); searchRef.current?.focus(); } if (event.key === 'Escape') { setSearch(''); setProfileOpen(false); } }; const outside = (event: PointerEvent) => { if (!searchBox.current?.contains(event.target as Node)) setSearch(''); if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false); }; document.addEventListener('keydown', keys); document.addEventListener('pointerdown', outside); return () => { document.removeEventListener('keydown', keys); document.removeEventListener('pointerdown', outside); }; }, []);
  useEffect(() => { if (document.documentElement) document.documentElement.lang = locale; document.title = `${t(isPresentationRoute(route) ? 'Apresentação' : navItems.find(item => item.page === route.page)?.label || (route.page === 'about' ? 'Sobre' : route.page === 'knowledge' ? 'Base de conhecimento' : route.page === 'management' ? 'Gestão de projetos' : route.page === 'plan' ? 'Plano' : route.page === 'program' ? route.tab === 'management' ? 'Gestão do projeto' : 'Programa' : 'Auditoria'), [], 'navigation')} · ${PRODUCT_NAME}`; }, [route.page, route.tab, locale]);
  useEffect(() => { try { localStorage.setItem('argus-sidebar', sidebarHidden ? 'hidden' : 'expanded'); } catch { /* Browser storage may be unavailable. */ } }, [sidebarHidden]);
  useEffect(() => { try { localStorage.setItem('argus-sidebar-width', String(sidebarSize)); } catch { /* Browser storage may be unavailable. */ } }, [sidebarSize]);
  useEffect(() => { const media = matchMedia('(max-width:900px)'); const reset = () => setMobileMenu(false); media.addEventListener('change', reset); return () => media.removeEventListener('change', reset); }, []);
  useEffect(() => {
    if (!mobileMenu) return;
    sidebarRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileMenu(false); if (e.key !== 'Tab') return; const buttons = [...(sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button') || [])].filter(b => b.offsetParent !== null); const first = buttons[0], last = buttons.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } };
    const main = document.querySelector<HTMLElement>('.main-content'); if (main) main.inert = true;
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (main) main.inert = false; requestAnimationFrame(() => { if (menuRef.current?.getClientRects().length) menuRef.current.focus(); else sidebarRef.current?.querySelector<HTMLButtonElement>('button')?.focus(); }); };
  }, [mobileMenu]);
  const openMenu = () => { if (matchMedia('(max-width:900px)').matches) setMobileMenu(true); else { setSidebarHidden(false); requestAnimationFrame(() => sidebarRef.current?.querySelector<HTMLButtonElement>('button')?.focus()); } };
  const hideMenu = () => { if (matchMedia('(max-width:900px)').matches) setMobileMenu(false); else setSidebarHidden(true); requestAnimationFrame(() => menuRef.current?.focus()); };
  const routeRef = useRef(route); routeRef.current = route; const acceptedHash = useRef(location.hash);
  const refresh = async () => { const result = await api<Bootstrap>('/bootstrap'); activateUserLanguage(result.user); setData(result); setFatal(''); };
  useEffect(() => { if (noticesOpen) refresh().catch(error => notify(message(error), 'error')); }, [noticesOpen]);
  useEffect(() => { refresh().catch(error => setFatal(message(error))); const listener = () => { const next = readRoute(); if (next.page === 'notifications') { setNoticesOpen(true); history.replaceState(null, '', acceptedHash.current || '#/home'); return; } if (next.page === routeRef.current.page && next.id === routeRef.current.id && next.tab === routeRef.current.tab) { acceptedHash.current = location.hash; return; } if (document.body.dataset.argusPlanCreating === 'true') { location.replace(acceptedHash.current || '#/home'); return; } const samePlan = samePlanWorkspace(routeRef.current, next); if ((document.body.dataset.argusUnsaved === 'true' && !samePlan || document.body.dataset.argusPublicationUnsaved === 'true' || document.body.dataset.argusRiskUnsaved === 'true' || document.body.dataset.argusAccessUnsaved === 'true' || document.body.dataset.argusWorkUnsaved === 'true' || document.body.dataset.argusProgramUnsaved === 'true' || document.body.dataset.argusNewPlanUnsaved === 'true') && !window.confirm(t("Existem alterações não salvas. Sair descartará essas mudanças. Continuar?"))) { location.replace(acceptedHash.current || '#/home'); return; } acceptedHash.current = location.hash; setNewPlan(false); document.body.dataset.argusNewPlanUnsaved = ''; setRoute(next); setMobileMenu(false); setSearch(''); }; window.addEventListener('hashchange', listener); return () => window.removeEventListener('hashchange', listener); }, []);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 6000); return () => clearTimeout(timer); }, [toast]);
  const navigate = (target: Route) => { if (document.body.dataset.argusPlanCreating === 'true') return false; if (target.page === 'notifications') { setNoticesOpen(true); return true; } if (target.page === route.page && target.id === route.id && target.tab === route.tab) { setMobileMenu(false); return true; } const value = `#/${target.page}${target.id ? `/${target.id}` : ''}${target.tab ? `/${target.tab}` : ''}`; const samePlan = samePlanWorkspace(route, target); if ((document.body.dataset.argusUnsaved === 'true' && !samePlan || document.body.dataset.argusPublicationUnsaved === 'true' || document.body.dataset.argusRiskUnsaved === 'true' || document.body.dataset.argusAccessUnsaved === 'true' || document.body.dataset.argusWorkUnsaved === 'true' || document.body.dataset.argusProgramUnsaved === 'true' || document.body.dataset.argusNewPlanUnsaved === 'true')) { if (!window.confirm(t("Existem alterações não salvas. Deseja sair e descartá-las?"))) return false; if (!samePlan) document.body.dataset.argusUnsaved = ''; document.body.dataset.argusPublicationUnsaved = ''; document.body.dataset.argusRiskUnsaved = ''; document.body.dataset.argusAccessUnsaved = ''; document.body.dataset.argusWorkUnsaved = ''; document.body.dataset.argusProgramUnsaved = ''; document.body.dataset.argusNoticeUnsaved = ''; } setNewPlan(false); document.body.dataset.argusNewPlanUnsaved = ''; if (location.hash === value) setRoute(target); else location.hash = value; return true; };
  const closeNotices = () => { if (document.body.dataset.argusNoticeUnsaved === "true" && !window.confirm(t("Descartar o comentário de acesso ainda não enviado?"))) return false; setNoticesOpen(false); return true; };
  const notify = (text: string, kind: 'success' | 'error' = 'success') => setToast({ text, kind });
  const languagePreference = useLanguagePreference(data?.user.id, (userId, preferences) => {
    setData(current => current?.user.id === userId ? {
      ...current,
      user: { ...current.user, preferences },
      users: current.users.map(user => user.id === userId ? { ...user, preferences } : user),
    } : current);
  }, text => notify(text, 'error'));
  const languageSelector = <LanguageSelector locale={locale} {...languagePreference}/>;
  if (!data) return <div className="startup"><img src="/assets/logo-stellantis.png" alt={t("Stellantis")}/><h1>{PRODUCT_NAME}</h1>{fatal ? <><ErrorBox error={fatal}/><button className="primary-button" onClick={() => refresh().catch(e => setFatal(message(e)))}>{t("Tentar novamente")}</button></> : <p>{t("Preparando seu espaço de trabalho…")}</p>}</div>;
  const searchQuery = normalizeSearch(search);
  const searchPlans = search.trim() ? data.plans.filter(p => normalizeSearch(`${p.name} ${typeLabel(p.type)}`).includes(searchQuery)).slice(0, 5) : [];
  const searchPrograms = search.trim() ? data.programs.filter(p => normalizeSearch(p.name).includes(searchQuery)).slice(0, 3) : [];
  const searchEvents = search.trim() ? data.plans.flatMap(plan => plan.document.events.filter(event => normalizeSearch(`${event.label} ${event.code || ''}`).includes(searchQuery)).map(event => ({ event, plan }))).slice(0, 3) : [];
  const searchKnowledge = search.trim() ? data.knowledge.filter(item => normalizeSearch(`${item.title} ${item.text}`).includes(searchQuery)).slice(0, 3) : [];
  const initials = data.user.name.split(' ').slice(0, 2).map(n => n[0]).join('');
  const switchUser = async (userId: string) => { if (document.body.dataset.argusPlanCreating === 'true') return; if ((document.body.dataset.argusUnsaved === 'true' || document.body.dataset.argusPublicationUnsaved === 'true' || document.body.dataset.argusRiskUnsaved === 'true' || document.body.dataset.argusAccessUnsaved === 'true' || document.body.dataset.argusWorkUnsaved === 'true' || document.body.dataset.argusProgramUnsaved === 'true' || document.body.dataset.argusNewPlanUnsaved === 'true') && !window.confirm(t("Trocar de sessão descartará as alterações locais não salvas. Continuar?"))) return; try { await post('/demo/session', { userId }); document.body.dataset.argusUnsaved = ''; document.body.dataset.argusPublicationUnsaved = ''; document.body.dataset.argusRiskUnsaved = ''; document.body.dataset.argusAccessUnsaved = ''; document.body.dataset.argusWorkUnsaved = ''; document.body.dataset.argusProgramUnsaved = ''; setNewPlan(false); document.body.dataset.argusNewPlanUnsaved = ''; await refresh(); navigate({ page: 'home' }); setProfileOpen(false); setNoticesOpen(false); notify(t("Sessão demonstrativa alterada.")); } catch (e) { notify(message(e), 'error'); } };
  return <AppContext.Provider value={{ data, refresh, navigate, notify, createPlan: id => setNewPlan(id || true), importFile: () => setImporting(true), ask: planId => setAssistant({ planId }) }}>
    <div className={`app-shell sidebar-${sidebarHidden ? 'hidden' : 'expanded'} ${mobileMenu ? 'mobile-menu-open' : ''}`} style={{ '--sidebar-user': `${sidebarSize}px`, '--sidebar-width': `${sidebarSize}px` } as CSSProperties}>
      <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById("main-content")?.focus(); }}>{t("Ir para o conteúdo")}</a><header className="masthead"><button className="brand" aria-label={t("{0} · Início", [PRODUCT_NAME])} onClick={() => navigate({ page: 'home' })}><img src="/assets/logo-stellantis.png" alt={t("Stellantis")}/><span>{PRODUCT_NAME} <b>{t("PLANOS INTEGRADOS")}</b></span></button>
        <div ref={searchBox} className="global-search"><Icon name="search"/><input ref={searchRef} value={search} onChange={event => setSearch(event.target.value)} aria-label={t("Buscar programas, planos, marcos e documentos")} aria-keyshortcuts="Control+k Meta+k" placeholder={t("Buscar programas, planos, marcos, documentos…")}/>{search && <div className="search-results">{searchPrograms.map(p => <button key={p.id} onClick={() => navigate({ page: 'program', id: p.id })}><Icon name="programs"/><span>{p.name}<small>{t("Programa")}</small></span><Icon name="arrow" size={15}/></button>)}{searchPlans.map(p => <button key={p.id} onClick={() => navigate({ page: 'plan', id: p.id })}><Icon name="file"/><span>{p.name}<small>{t("Plano · ")}{p.classification}</small></span><Icon name="arrow" size={15}/></button>)}{searchEvents.map(({event,plan}) => <button key={`${plan.id}-${event.id}`} onClick={() => navigate({ page: 'plan', id: plan.id, tab: 'milestones' })}><Icon name="milestone"/><span>{event.label}<small>{t("Evento · ")}{plan.name}</small></span><Icon name="arrow" size={15}/></button>)}{searchKnowledge.map(item => <button key={item.id} onClick={() => navigate({ page: 'knowledge', id: item.id })}><Icon name="book"/><span>{item.title}<small>{item.source} · {item.classification}</small></span><Icon name="arrow" size={15}/></button>)}{!searchPlans.length && !searchPrograms.length && !searchEvents.length && !searchKnowledge.length && <p>{t("Nenhum resultado autorizado encontrado.")}</p>}<button onClick={() => navigate({ page: 'knowledge' })}><Icon name="book"/>{t("Consultar documentos e termos")}</button></div>}</div>
        <div className="header-actions"><div className="notification-anchor"><button ref={bellRef} className="bell-button icon-button" aria-label={t("Notificações: {0} não lidas", [data.notifications.filter(n => !n.read).length])} aria-haspopup="dialog" aria-controls={noticesOpen ? 'argus-notifications' : undefined} aria-expanded={noticesOpen} onClick={() => { if (noticesOpen) { if (!closeNotices()) return; } else setNoticesOpen(true); setProfileOpen(false); setMobileMenu(false); }}><Icon name="bell"/>{data.notifications.some(n => !n.read) && <span>{data.notifications.filter(n => !n.read).length}</span>}</button>{noticesOpen && <NotificationPopover anchor={bellRef} onClose={() => setNoticesOpen(false)}/>}</div><div ref={profileRef} className="profile-wrap"><button className="profile" aria-expanded={profileOpen} onClick={() => { if (noticesOpen && !closeNotices()) return; setProfileOpen(!profileOpen); }}><span className="avatar">{initials}</span><span className="profile-name">{data.user.department}<small>{data.capabilities.demo ? t("Demonstração") : data.user.name}</small></span><span className="caret">⌄</span></button>{profileOpen && <div className="profile-menu"><strong>{data.user.name}</strong><small>{data.user.email}</small>{data.capabilities.demo && <><p className="demo-label">{t("Ambiente demonstrativo · pessoas fictícias")}</p>{data.users.map(u => <button key={u.id} onClick={() => switchUser(u.id)}><span>{u.name}<small>{u.department} · {u.c3 ? t("Elegível para C3") : t("Sem elegibilidade C3")}</small></span>{u.id === data.user.id && <Icon name="check" size={16}/>}</button>)}</>}<button onClick={() => { setProfileOpen(false); navigate({ page: 'audit' }); }}><Icon name="shield" size={16}/>{t("Auditoria e diagnóstico")}</button></div>}</div></div>
        {languageSelector}
      </header>
      <button ref={menuRef} className="menu-toggle icon-button" aria-label={t("Abrir menu lateral")} title={t("Abrir menu lateral")} aria-controls="main-sidebar" aria-expanded={false} onClick={openMenu}><Icon name="sidebar-open"/></button>
      <aside ref={sidebarRef} id="main-sidebar" aria-label={t("Menu lateral")} className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <div className="sidebar-heading"><h2>{t("Explorar")}</h2><button className="icon-button sidebar-hide" aria-label={t("Ocultar menu lateral")} title={t("Ocultar menu lateral")} aria-controls="main-sidebar" aria-expanded={true} onClick={hideMenu}><Icon name="sidebar-close" size={18}/></button></div>
        <div className="sidebar-scroll"><nav aria-label={t("Navegação principal")}>{navItems.map(item => { const active = activeNavigationPage(route) === item.page; const label = t(item.label, [], 'navigation'); return <button key={item.page} title={label} aria-label={label} aria-current={active ? 'page' : undefined} className={active ? 'active' : ''} onClick={() => navigate({ page: item.page, ...(item.page === 'presentation' ? { id: routePlanId(route) } : {}) })}><Icon name={item.icon} size={17}/><span>{label}</span>{item.page === "tasks" && (data.deliverables.some(d => d.status !== "done" && d.dueDate < today()) || data.proposals.some(p => p.status === "pending")) && <span className="nav-count" aria-label={t("Itens que precisam de atenção")}>{data.deliverables.filter(d => d.status !== "done" && d.dueDate < today()).length + data.proposals.filter(p => p.status === "pending").length}</span>}</button>; })}</nav>
          {!!data.programs.length && <section className="sidebar-programs" aria-labelledby="sidebar-programs-title"><h3 id="sidebar-programs-title">{t("Meus programas")}</h3><nav aria-label={t("Atalhos de programas")}>{data.programs.slice(0, 3).map(program => <button key={program.id} title={program.name} aria-label={program.name} aria-current={route.page === 'program' && route.id === program.id ? 'page' : undefined} onClick={() => navigate({ page: 'program', id: program.id })}><span className="sidebar-program-icon" aria-hidden="true">{program.name.replace(/^Programa\s+/i, '').slice(0, 1).toUpperCase()}</span><span>{program.name.replace(/^Programa\s+/i, '')}</span></button>)}</nav></section>}
        </div>
        <nav className="sidebar-bottom" aria-label={t("Informações do aplicativo")}>
          <button type="button" title={t("Sobre")} aria-label={t("Sobre")} aria-current={route.page === "about" ? "page" : undefined}
            onClick={() => navigate({ page: "about" })}><Icon name="help" size={19}/><span>{t("Sobre")}</span></button>
        </nav>
        <SidebarResizeHandle width={sidebarSize} onResize={setSidebarSize}/>
      </aside>
      {mobileMenu && <div className="sidebar-backdrop" onClick={() => setMobileMenu(false)} aria-hidden="true"/>}
      <main id="main-content" tabIndex={-1} className="main-content">{(route.page === 'home' || route.page === 'notifications') && <Home/>}{route.page === 'management' && <ManagementPage programId={route.id}/>} {route.page === 'risks' && <RiskManagementPage programId={route.id === 'all' ? undefined : route.id} planId={route.tab}/>} {route.page === 'community' && <CommunityPage/>}{route.page === 'programs' && <Programs/>}{route.page === 'library' && <Library key={route.id || "all"} initialScope={route.id}/>}{route.page === 'program' && <ProgramPage id={route.id || ''} initialTab={route.tab}/>} {route.page === 'presentation' && !route.id && <PresentationsHub/>}{(route.page === 'plan' || route.page === 'presentation' && !!route.id) && <Suspense fallback={<p className="loading-copy" role="status">{t(isPresentationRoute(route) ? "Carregando apresentação…" : "Carregando plano…")}</p>}><PlanWorkspace key={route.id} id={route.id || ''} tab={route.page === 'presentation' ? 'presentation' : (route.tab || 'studio')}/></Suspense>} {route.page === 'imports' && <ImportsPage id={route.id}/>} {route.page === 'knowledge' && <KnowledgePage id={route.id}/>}{route.page === 'tasks' && <TasksPage tab={route.id}/>} {route.page === 'audit' && <AuditPage/>}{route.page === 'about' && <AboutPage/>}</main>
      <WorkspaceFooter/>
      <button type="button" className="assistant-launcher" aria-label={t("Assistente {0}", [ASSISTANT_NAME])}
        aria-haspopup="dialog" aria-expanded={!!assistant} aria-controls={assistant ? "assistant-chat-window" : undefined}
        title={t("Assistente {0}", [ASSISTANT_NAME])} onClick={() => {
          if (assistant) document.querySelector<HTMLTextAreaElement>('#assistant-chat-window textarea:not(:disabled)')?.focus();
          else setAssistant({ planId: routePlanId(route) });
        }}><Icon name="chat" size={22}/></button>
      {toast && <div className={`toast toast-${toast.kind}`} role="status"><Icon name={toast.kind === 'error' ? 'alert' : 'check'} size={18}/>{toast.text}<button aria-label={t("Fechar aviso")} onClick={() => setToast(null)}><Icon name="close" size={16}/></button></div>}
      {newPlan && <NewPlanDialog programId={typeof newPlan === 'string' ? newPlan : undefined} onClose={() => setNewPlan(false)}/>} {importing && <ImportDialog onClose={() => setImporting(false)}/>} {assistant && <AssistantPanel planId={assistant.planId} onClose={() => setAssistant(null)}/>}
    </div>
  </AppContext.Provider>;
}

export function ProgramCard({ program, index }: { program: Program; index: number }) {
  const { navigate } = useApp();
  return <article className="program-card"><div className="program-card-top"><VehicleThumb index={index} image={program.coverImage}/><div><button className="program-title" onClick={() => navigate({ page: 'program', id: program.id })}>{program.name}</button><span className={`phase-tag ${program.status === 'attention' ? 'phase-orange' : ''}`}>{t("Fase: ")}{program.phase}</span><p>{t("Próximo marco: ")}<b>{program.nextMilestone || (t("A definir"))}</b></p><span className="date"><Icon name="calendar" size={14}/>{fmtDate(program.nextMilestoneDate)}</span></div></div><footer><span>{t("Situação geral: ")}<Status value={program.status}/></span><button className="circle-button" aria-label={t("Abrir {0}", [program.name])} onClick={() => navigate({ page: 'program', id: program.id })}><Icon name="arrow" size={16}/></button></footer></article>;
}
function PlanTable({ plans }: { plans: Plan[] }) {
  const { data, navigate } = useApp();
  return <div className="table-scroll"><table className="plans-table"><thead><tr><th>{t("Plano / Programa")}</th><th>{t("Responsável")}</th><th>{t("Última atualização")}</th><th>{t("Status")}</th><th>{t("Ação")}</th><th><span className="sr-only">{t("Abrir")}</span></th></tr></thead><tbody>{plans.map((p, i) => <tr key={p.id}><td><VehicleThumb index={i} small image={p.document.meta.coverImage}/><button className="text-button" onClick={() => navigate({ page: 'plan', id: p.id })}>{p.name}<small>{p.programIds.map(id => data.programs.find(program => program.id === id)?.name).filter(Boolean).join(' · ') || (t("Planos compartilhados"))}</small></button></td><td>{data.users.find(u => u.id === p.ownerId)?.name || (t("Equipe responsável"))}</td><td>{fmtTime(p.updatedAt)}</td><td><Status value={p.status}/></td><td><div className="plan-table-actions"><button className="small-button" onClick={() => navigate({ page: 'plan', id: p.id, tab: 'studio' })}>{t("Abrir plano")}</button><PlanShareButton planId={p.id} planName={p.name} iconOnly/></div></td><td><button className="circle-button" aria-label={t("Detalhar {0}", [p.name])} onClick={() => navigate({ page: 'plan', id: p.id, tab: 'milestones' })}><Icon name="arrow" size={15}/></button></td></tr>)}</tbody></table>{!plans.length && <Empty title={t("Nenhum plano encontrado")} text={t("Crie um PDP ou ajuste a busca.")}/>}</div>;
}
function Home() {
  const { data, navigate, createPlan, importFile } = useApp();
  const next30 = new Date(`${today()}T12:00:00`); next30.setDate(next30.getDate() + 30);
  const upcoming = data.deliverables.filter(d => d.status !== 'done' && d.dueDate >= today() && d.dueDate <= next30.toISOString().slice(0, 10));
  const overdue = data.deliverables.filter(d => d.status !== 'done' && d.dueDate < today());
  const risks = data.risks.filter(r => r.status !== 'closed'), imports = data.imports.filter(i => i.status === 'needs_review' || i.status === 'requires_model');
  const proposals = data.proposals.filter(p => p.status === 'pending');
  const kpis: { icon: IconName; title: string; value: number; text: string; page: Route; tone?: string }[] = [
    { icon: 'file', title: t('Planos sob minha responsabilidade'), value: data.plans.filter(p => p.ownerId === data.user.id).length, text: t('{0} planos acessíveis no seu espaço', [data.plans.length]), page: { page: 'library', id: 'owned' } },
    { icon: 'calendar', title: t('Entregáveis próximos'), value: upcoming.length, text: t('Nos próximos 30 dias'), page: { page: 'tasks', id: 'deliverables' } },
    { icon: 'alert', title: t('Riscos ativos'), value: risks.length, text: t('{0} altos/críticos · {1} não avaliados', [risks.filter(r => ['high', 'critical'].includes(riskLevel(riskScore(r.probability, r.impact)))).length, risks.filter(r => riskScore(r.probability, r.impact) == null).length]), page: { page: 'risks' }, tone: 'red' },
    { icon: 'import', title: t('Importações para revisar'), value: imports.length, text: t('Aguardando conferência'), page: { page: 'imports' } },
  ];
  return <div className="home-page"><section className="home-hero" aria-labelledby="home-hero-title"><div className="hero-content"><h1 id="home-hero-title">{t("Do planejamento")}<br/><span>{t("à realização.")}</span></h1><p>{t("Projetos que movem um futuro mais limpo,")}<br className="hero-copy-break"/>{t(" seguro e acessível para todos.")}</p><div className="hero-signature">{t("Mobilidade que conecta pessoas")}</div></div><div className="hero-slogan"><span>{t("Pessoas")}</span><span>{t("Tecnologia")}</span><span>{t("Liberdade")}</span><span>{t("Um amanhã melhor")}</span></div></section>
    <div className="home-work-toolbar"><h2>{t("Meu trabalho")}</h2><div className="hero-actions"><button className="primary-button" onClick={() => createPlan()}><Icon name="plus"/>{t("Criar PDP")}</button><button className="secondary-button" onClick={importFile}><Icon name="import"/>{t("Importar plano")}</button></div></div>
    <section className="kpi-grid" aria-label={t("Indicadores do meu trabalho")}>{kpis.map(kpi => <button key={kpi.title} className="kpi-card" onClick={() => navigate(kpi.page)}><span className={`icon-tile ${kpi.tone || ''}`}><Icon name={kpi.icon} size={25}/></span><span className="kpi-copy"><strong>{kpi.title}</strong><b>{kpi.value}</b><small>{kpi.text}</small></span><Icon name="chevron" size={17}/></button>)}</section>
    <div className="home-lower"><section className="panel work-panel"><div className="section-heading"><h2>{t("Meus programas")}</h2><button className="text-link" onClick={() => navigate({ page: 'programs' })}>{t("Ver todos os programas ")}<Icon name="arrow" size={16}/></button></div><div className="program-grid">{data.programs.slice(0, 3).map((p, i) => <ProgramCard key={p.id} program={p} index={i}/>)}{!data.programs.length && <Empty title={t("Seu primeiro programa")} text={t("Organize os planos em um programa.")}/>}</div><div className="section-heading plans-heading"><h2>{t("Planos recentes")}</h2><button className="text-link" onClick={() => navigate({ page: 'library' })}>{t("Ver todos os planos ")}<Icon name="arrow" size={16}/></button></div><PlanTable plans={[...data.plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5)}/></section>
      <aside className="panel pending-panel"><div className="section-heading"><h2>{t("Pendências")}</h2><button className="text-link" onClick={() => navigate({ page: 'tasks' })}>{t("Ver todas ")}<Icon name="arrow" size={16}/></button></div><button className="pending-card pending-red" onClick={() => navigate({ page: 'tasks', id: 'deliverables' })}><span className="icon-tile red"><Icon name="hourglass"/></span><div><strong>{t("Entregáveis vencendo")}</strong><b>{upcoming.length + overdue.length}</b><small>› {overdue.length}{t(" entregáveis em atraso")}<br/>› {upcoming.filter(d => d.p1).length}{t(" expectativas P1 para acompanhar")}</small></div><Icon name="chevron" size={16}/></button><button className="pending-card pending-blue" onClick={() => navigate({ page: 'tasks', id: 'proposals' })}><span className="icon-tile"><Icon name="changes"/></span><div><strong>{t("Propostas de mudança")}</strong><b>{proposals.length}</b><small>{t("› Aguardando sua análise")}<br/>{t("› Aplicação após revisão dos impactos")}</small></div><Icon name="chevron" size={16}/></button><button className="pending-card pending-purple" onClick={() => navigate({ page: 'imports' })}><span className="icon-tile purple"><Icon name="file"/></span><div><strong>{t("Importações aguardando conferência")}</strong><b>{imports.length}</b><small>› {data.imports.filter(i => i.status === 'needs_review').length}{t(" prontas para revisão")}<br/>› {data.imports.filter(i => i.status === 'requires_model').length}{t(" aguardando configuração")}</small></div><Icon name="chevron" size={16}/></button></aside></div>
    {data.incompleteCoverage && <p className="coverage-note"><Icon name="shield" size={16}/>{t("A visão consolidada inclui apenas os planos que você está autorizado a consultar.")}</p>}
  </div>;
}
function Programs() {
  const { data } = useApp(); const [create, setCreate] = useState(false), [query, setQuery] = useState(''), [health, setHealth] = useState('all');
  const programs = data.programs.filter(p => normalizeSearch(`${p.name} ${p.description} ${p.phase}`).includes(normalizeSearch(query)) && (health === 'all' || p.status === health)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return <><div className="page-heading"><div><span className="eyebrow">{t("PORTFÓLIO DE DESENVOLVIMENTO")}</span><h1>{t("Programas")}</h1><p>{t("Organize os planos, acompanhe marcos e avalie os impactos entre equipes.")}</p></div><button className="primary-button" onClick={() => setCreate(true)}><Icon name="plus"/>{t("Novo programa")}</button></div>
    <section className="panel catalogue-toolbar"><div className="list-toolbar"><div className="filter-search"><Icon name="search" size={18}/><input aria-label={t("Buscar programas")} placeholder={t("Nome, fase ou descrição…")} value={query} onChange={e => setQuery(e.target.value)}/></div><Field label={t("Situação")}><select value={health} onChange={e => setHealth(e.target.value)}><option value="all">{t("Todas as situações")}</option><option value="on_track">{t("Em dia")}</option><option value="attention">{t("Atenção")}</option><option value="risk">{t("Risco")}</option></select></Field>{(query || health !== 'all') && <button className="small-button" onClick={() => { setQuery(''); setHealth('all'); }}>{t("Limpar filtros")}</button>}<span role="status">{programs.length}{t(" de ")}{data.programs.length}{t(" programas")}</span></div></section>
    <div className="program-grid programs-full">{programs.map((p, i) => <ProgramCard key={p.id} program={p} index={i}/>)}</div>{!programs.length && <Empty title={data.programs.length ? t("Nenhum programa corresponde aos filtros") : t("Seu portfólio começa aqui")} text={data.programs.length ? t("Ajuste a busca ou a situação para encontrar um programa.") : t("Um programa reúne planos vinculados, entregas e riscos.")} action={data.programs.length ? <button className="secondary-button" onClick={() => { setQuery(''); setHealth('all'); }}>{t("Mostrar todos")}</button> : <button className="primary-button" onClick={() => setCreate(true)}>{t("Criar programa")}</button>}/>}
    {create && <NewProgramDialog onClose={() => setCreate(false)}/>}</>;
}
function Library({ initialScope }: { initialScope?: string }) {
  const { data, createPlan, importFile, navigate } = useApp();
  const [query, setQuery] = useState(''), [type, setType] = useState('all'), [scope, setScope] = useState(initialScope === 'owned' ? 'owned' : 'all'), [program, setProgram] = useState('all'), [health, setHealth] = useState('all'), [order, setOrder] = useState('updated'), [view, setView] = useState('list'), [filtersOpen, setFiltersOpen] = useState(() => !matchMedia('(max-width:620px)').matches);
  const plans = data.plans.filter(p => normalizeSearch(`${p.name} ${typeLabel(p.type)} ${data.users.find(u => u.id === p.ownerId)?.name || ''}`).includes(normalizeSearch(query)) && (type === 'all' || p.type === type) && (scope === 'all' || (scope === 'owned' ? p.ownerId === data.user.id : p.ownerId !== data.user.id)) && (program === 'all' || (program === 'unlinked' ? !p.programIds.length : p.programIds.includes(program))) && (health === 'all' || p.status === health)).sort((a, b) => order === 'name' ? a.name.localeCompare(b.name, 'pt-BR') : order === 'sop' ? a.sopDate.localeCompare(b.sopDate) || a.name.localeCompare(b.name, 'pt-BR') : b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name, 'pt-BR'));
  const filtered = !!query || type !== 'all' || scope !== 'all' || program !== 'all' || health !== 'all';
  const clear = () => { setQuery(''); setType('all'); setScope('all'); setProgram('all'); setHealth('all'); };
  return <><div className="page-heading"><div><span className="eyebrow">{t("PLANEJAMENTO COMPARTILHADO")}</span><h1>{t("Planos")}</h1><p>{t("Encontre seus PDPs e os planos compartilhados com você. Cada plano mantém uma única origem.")}</p></div><div className="button-row"><button className="secondary-button" onClick={importFile}><Icon name="import"/>{t("Importar arquivo")}</button><button className="primary-button" onClick={() => createPlan()}><Icon name="plus"/>{t("Criar PDP")}</button></div></div>
    <section className="panel catalogue-panel"><div className="catalogue-top"><div className="filter-search"><Icon name="search" size={18}/><input placeholder={t("Buscar nome, responsável ou tipo…")} aria-label={t("Buscar plano")} value={query} onChange={e => setQuery(e.target.value)}/></div><button className="secondary-button" aria-expanded={filtersOpen} aria-controls="library-filters" onClick={() => setFiltersOpen(value => !value)}><Icon name="settings" size={16}/>{t("Filtros")}</button><div className="view-switch" role="group" aria-label={t("Visualização dos planos")}><button className={view === 'list' ? 'selected' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}><Icon name="timeline" size={16}/>{t("Lista")}</button><button className={view === 'cards' ? 'selected' : ''} aria-pressed={view === 'cards'} onClick={() => setView('cards')}><Icon name="file" size={16}/>{t("Cards")}</button></div></div>
    <div id="library-filters" className="catalogue-filters" hidden={!filtersOpen}><Field label={t("Responsabilidade")}><select value={scope} onChange={e => setScope(e.target.value)}><option value="all">{t("Todos os acessíveis")}</option><option value="owned">{t("Sob minha responsabilidade")}</option><option value="shared">{t("Compartilhados comigo")}</option></select></Field><Field label={t("Programa")}><select value={program} onChange={e => setProgram(e.target.value)}><option value="all">{t("Todos os programas")}</option><option value="unlinked">{t("Sem programa vinculado")}</option>{data.programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label={t("Tipo de plano")}><select value={type} onChange={e => setType(e.target.value)}><option value="all">{t("Todos os tipos")}</option>{[...new Set(data.plans.map(p => p.type))].map(t => <option key={t} value={t}>{typeLabel(t)}</option>)}</select></Field><Field label={t("Situação")}><select value={health} onChange={e => setHealth(e.target.value)}><option value="all">{t("Todas as situações")}</option><option value="on_track">{t("Em dia")}</option><option value="attention">{t("Atenção")}</option><option value="risk">{t("Risco")}</option></select></Field><Field label={t("Ordenar por")}><select value={order} onChange={e => setOrder(e.target.value)}><option value="updated">{t("Atualização mais recente")}</option><option value="name">{t("Nome do plano")}</option><option value="sop">{t("SOP mais próximo")}</option></select></Field></div>
    <div className="catalogue-results"><span role="status">{plans.length}{t(" de ")}{data.plans.length}{t(" planos acessíveis")}</span>{filtered && <button className="text-link" onClick={clear}>{t("Limpar filtros")}</button>}<button className="text-link" onClick={() => navigate({ page: 'community' })}>{t("Explorar a Comunidade")}<Icon name="arrow" size={15}/></button></div>
    {!plans.length ? <Empty title={data.plans.length ? t("Nenhum plano corresponde aos filtros") : t("Crie seu primeiro PDP")} text={data.plans.length ? t("Ajuste os filtros ou explore planos publicados na Comunidade.") : t("Comece um plano ou importe um arquivo para revisar.")} action={filtered ? <button className="secondary-button" onClick={clear}>{t("Mostrar todos os planos")}</button> : <button className="primary-button" onClick={() => createPlan()}>{t("Criar PDP")}</button>}/> : view === 'list' ? <PlanTable plans={plans}/> : <div className="library-cards">{plans.map(p => <article className="library-card" key={p.id}><div className="section-heading"><span><ClassificationBadge value={p.classification}/> <span className="muted">{typeLabel(p.type)}</span></span><Status value={p.status}/></div><h2><button className="text-button" onClick={() => navigate({ page: 'plan', id: p.id })}>{p.name}</button></h2><p>{data.users.find(u => u.id === p.ownerId)?.name || (t("Equipe responsável"))}</p><dl><div><dt>{t("SOP")}</dt><dd>{fmtDate(p.sopDate)}</dd></div><div><dt>{t("Versão")}</dt><dd>{p.version}</dd></div><div><dt>{t("Atividades")}</dt><dd>{p.document.activities.length}</dd></div></dl><footer><button className="small-button" onClick={() => navigate({ page: 'plan', id: p.id })}>{t("Abrir plano")}<Icon name="arrow" size={15}/></button><PlanShareButton planId={p.id} planName={p.name}/></footer></article>)}</div>}</section></>;
}
export function NewPlanDialog({ programId, onClose }: { programId?: string; onClose: () => void }) {
  const { data, refresh, navigate, notify } = useApp();
  const [name, setName] = useState(''), [type, setType] = useState('vehicle'), [region, setRegion] = useState('SA'), [classification, setClassification] = useState<Classification>('C2');
  const [timeline, setTimeline] = useState<TimelineWindowInput>({ chartStart: '', chartEnd: '', axisMode: 'month', todayDate: '' });
  const [programs, setPrograms] = useState<string[]>(programId ? [programId] : []), [query, setQuery] = useState(''), [programsOpen, setProgramsOpen] = useState(!!programId);
  const [includeNew, setIncludeNew] = useState(false), [newProgram, setNewProgram] = useState<CreateProgramInput>({ name: '', description: '', classification: 'C2' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [coverImage,setCoverImage] = useState<PlanCoverImage>(), [imageBusy,setImageBusy] = useState(false);
  const imageBusyRef = useRef({plan:false,program:false});
  const busyRef = useRef(false), initialPrograms = useRef(programId ? [programId] : []), newProgramStarted = useRef(false);
  const dirty = !!coverImage || !!newProgram.coverImage || !!name || type !== 'vehicle' || region !== 'SA' || classification !== 'C2' || !!timeline.chartStart || !!timeline.chartEnd || timeline.axisMode !== 'month' || !!timeline.todayDate || programs.join() !== initialPrograms.current.join() || includeNew || !!newProgram.name || !!newProgram.description || newProgram.classification !== 'C2';
  const preparingImage = () => imageBusyRef.current.plan || imageBusyRef.current.program;
  const imagePreparing = (scope:'plan'|'program',value:boolean) => { imageBusyRef.current[scope]=value;setImageBusy(preparingImage());document.body.dataset.argusPlanCreating=busyRef.current||preparingImage()?'true':''; };
  useEffect(() => {
    document.body.dataset.argusNewPlanUnsaved = dirty || busy || imageBusy ? 'true' : '';
    const before = (event: BeforeUnloadEvent) => { if (dirty || busyRef.current || preparingImage()) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', before);
    return () => { document.body.dataset.argusNewPlanUnsaved = ''; window.removeEventListener('beforeunload', before); };
  }, [dirty, busy, imageBusy]);
  useEffect(()=>()=>{document.body.dataset.argusPlanCreating='';},[]);
  const close = () => { if (busyRef.current || preparingImage()) return; if (dirty && !window.confirm(t("Descartar os dados do PDP e do novo programa ainda não salvos?"))) return; document.body.dataset.argusNewPlanUnsaved = ''; onClose(); };
  const incompatible = programs.filter(id => { const p = data.programs.find(item => item.id === id); return !p || !canContainClassification(p.classification, classification); });
  const newIncompatible = includeNew && !canContainClassification(newProgram.classification, classification);
  const invalidDates = !!timeline.chartStart && !!timeline.chartEnd && timeline.chartStart > timeline.chartEnd;
  const visiblePrograms = data.programs.filter(p => normalizeSearch(p.name).includes(normalizeSearch(query))).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busyRef.current || preparingImage() || incompatible.length || newIncompatible || invalidDates) return;
    busyRef.current = true; document.body.dataset.argusPlanCreating = 'true'; setBusy(true); setError('');
    const input: CreatePlanInput = { name: name.trim(), type, region, classification, programIds: programs, coverImage, timeline: { ...timeline, todayDate: timeline.todayDate || undefined }, ...(includeNew ? { newProgram: { ...newProgram, name: newProgram.name.trim(), description: newProgram.description?.trim() } } : {}) };
    try {
      const result = await post<Plan>('/plans', input);
      document.body.dataset.argusNewPlanUnsaved = '';
      try { await refresh(); } catch (refreshError) { notify(t('PDP criado. Não foi possível atualizar as listas: ') + message(refreshError), 'error'); }
      document.body.dataset.argusPlanCreating = ''; busyRef.current = false;
      onClose(); navigate({ page: 'plan', id: result.id });
    } catch (submitError) { setError(message(submitError)); }
    finally { busyRef.current = false; document.body.dataset.argusPlanCreating = ''; setBusy(false); }
  };
  const changeTimeline = (patch: Partial<TimelineWindowInput>) => setTimeline(value => ({ ...value, ...patch }));
  return <Modal title={t("Criar PDP")} onClose={close}><form className="new-plan-form" onSubmit={submit} aria-busy={busy||imageBusy}>
    <p className="form-intro">{t("Defina a janela do cronograma e escolha onde organizar o plano.")}</p>
    <fieldset className="new-plan-fields" disabled={busy||imageBusy}><div className="form-grid">
      <Field label={t("Nome do plano")} full><input autoFocus aria-label={t("Nome do plano")} required maxLength={250} value={name} onChange={e => setName(e.target.value)} placeholder={t("Ex.: Módulo de infotainment")}/></Field>
      <Field label={t("Tipo de desenvolvimento")}><select aria-label={t("Tipo de desenvolvimento")} value={type} onChange={e => setType(e.target.value)}>{['vehicle','platform','module','propulsion','functional','supplier','reskin','launcher','custom'].map(t => <option key={t} value={t}>{typeLabel(t)}</option>)}</select></Field>
      <Field label={t("Região")}><select aria-label={t("Região")} value={region} onChange={e => setRegion(e.target.value)}>{['SA','GLOBAL','EMEA','NA','CHN','IAP'].map(r => <option key={r}>{r}</option>)}</select></Field>
      <Field label={t("Classificação")} full><ConfidentialitySelect value={classification} onChange={setClassification} c3Eligible={data.user.c3}/></Field>
    </div>
    <CreationCoverPicker context="plan" value={coverImage} disabled={busy} onChange={setCoverImage} onBusyChange={value=>imagePreparing('plan',value)}/>
    <fieldset className="new-plan-section new-plan-timeline"><legend><Icon name="calendar" size={18}/>{t("Janela do cronograma")}</legend>
      <div className="form-grid">
        <Field label={t("Início")}><DateInput label={t("Início do cronograma")} required value={timeline.chartStart} onChange={date => changeTimeline({ chartStart: date })}/></Field>
        <Field label={t("Fim")}><DateInput label={t("Fim do cronograma")} required min={timeline.chartStart || undefined} ariaInvalid={invalidDates || undefined} value={timeline.chartEnd} onChange={date => changeTimeline({ chartEnd: date })}/></Field>
        <Field label={t("Modelo do eixo")}><select aria-label={t("Modelo do eixo")} value={timeline.axisMode} onChange={e => changeTimeline({ axisMode: e.target.value as TimelineWindowInput['axisMode'] })}><option value="month">{t("Ano → Mês")}</option><option value="week">{t("Ano → Semana")}</option></select></Field>
        <Field label={t("Hoje")} hint={t("Opcional. Em branco, acompanha a data atual.")}><DateInput label={t("Hoje no cronograma")} value={timeline.todayDate || ''} onChange={date => changeTimeline({ todayDate: date })}/></Field>
      </div><DurationInfo label={t("Duração do cronograma")} start={timeline.chartStart} end={timeline.chartEnd}/>{invalidDates && <p className="new-plan-validation" role="alert">{t("O fim deve ser igual ou posterior ao início.")}</p>}
    </fieldset>
    <section className="new-plan-programs" aria-labelledby="new-plan-programs-title"><div className="new-plan-section-heading"><h3 id="new-plan-programs-title"><Icon name="programs" size={18}/>{t("Programas ")}<span>{t("Opcional")}</span></h3></div>
      <p>{t("Escolha programas seus ou compartilhados com você. O vínculo organiza o PDP e preserva suas permissões.")}</p>
      <button type="button" className="new-plan-disclosure" aria-expanded={programsOpen} aria-controls="new-plan-existing-programs" onClick={() => setProgramsOpen(value => !value)}><Icon name="link" size={17}/><span>{t("Vincular a programas existentes")}{programs.length > 0 && <small>{t(programs.length === 1 ? '{0} selecionado' : '{0} selecionados', [programs.length])}</small>}</span><Icon name="chevron" size={16}/></button>
      <div id="new-plan-existing-programs" hidden={!programsOpen} className="new-plan-existing">
        <div className="filter-search"><Icon name="search" size={17}/><input aria-label={t("Pesquisar programas para vincular")} placeholder={t("Pesquisar programa…")} value={query} onChange={e => setQuery(e.target.value)}/></div>
        <fieldset className="new-plan-program-list"><legend className="sr-only">{t("Programas disponíveis para vínculo")}</legend>{visiblePrograms.map(p => {
          const compatible = canContainClassification(p.classification, classification), selected = programs.includes(p.id);
          return <label key={p.id} className={['new-plan-program-option', selected ? 'selected' : '', compatible ? '' : 'incompatible'].join(' ')}><input type="checkbox" aria-label={'Vincular ' + p.name} checked={selected} disabled={!selected && !compatible} onChange={e => setPrograms(value => e.target.checked ? [...value, p.id] : value.filter(id => id !== p.id))}/><span><strong>{p.name}</strong><small>{p.adminIds.includes(data.user.id) ? t("Você administra") : t("Compartilhado com você")} · {classificationLabel(p.classification)}</small>{!compatible && <small className="new-plan-validation">{t("Classificação insuficiente para este PDP.")}</small>}</span></label>;
        })}{!visiblePrograms.length && <p className="new-plan-empty">{data.programs.length ? t("Nenhum programa corresponde à busca.") : t("Nenhum programa disponível. Você pode criar um abaixo.")}</p>}</fieldset>
      </div>
      <button type="button" className="new-plan-disclosure" aria-expanded={includeNew} aria-controls={includeNew ? 'new-plan-program-draft' : undefined} onClick={() => { if (!newProgramStarted.current) { setNewProgram(value => ({ ...value, classification })); newProgramStarted.current = true; } setIncludeNew(value => !value); }}><Icon name="plus" size={17}/><span>{t("Criar um novo programa")}{includeNew && <small>{t("Será criado junto com o PDP")}</small>}</span><Icon name="chevron" size={16}/></button>
      {includeNew && <div id="new-plan-program-draft" className="new-plan-program-draft"><p>{t("Você será o administrador. O programa só será criado ao confirmar o PDP.")}</p><div className="form-grid">
        <Field label={t("Nome do novo programa")} full><input aria-label={t("Nome do novo programa")} required maxLength={250} value={newProgram.name} onChange={e => setNewProgram(value => ({ ...value, name: e.target.value }))} placeholder={t("Ex.: Programa de desenvolvimento")}/></Field>
        <Field label={t("Descrição do novo programa")} full><textarea aria-label={t("Descrição do novo programa")} rows={2} maxLength={3000} value={newProgram.description || ''} onChange={e => setNewProgram(value => ({ ...value, description: e.target.value }))}/></Field>
        <Field label={t("Classificação do novo programa")} full><ConfidentialitySelect value={newProgram.classification} onChange={value => setNewProgram(current => ({ ...current, classification: value }))} c3Eligible={data.user.c3} scope="program"/></Field>
      </div><CreationCoverPicker context="program" value={newProgram.coverImage} disabled={busy} onChange={image=>setNewProgram(current=>({...current,coverImage:image}))} onBusyChange={value=>imagePreparing('program',value)}/><button type="button" className="text-link" onClick={() => setIncludeNew(false)}>{t("Retirar novo programa desta criação")}</button></div>}
      {(incompatible.length > 0 || newIncompatible) && <p className="new-plan-validation" role="alert">{t("O programa deve ter classificação igual ou superior à do PDP. Ajuste a classificação ou retire o vínculo incompatível.")}</p>}
      {!programs.length && !includeNew && <p className="new-plan-library-note"><Icon name="plans" size={16}/>{t("O PDP ficará em Planos.")}</p>}
    </section></fieldset>
    <ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" disabled={busy||imageBusy} onClick={close}>{t("Cancelar")}</button><button className="primary-button" disabled={busy || imageBusy || incompatible.length > 0 || newIncompatible || invalidDates || !name.trim() || !timeline.chartStart || !timeline.chartEnd || includeNew && !newProgram.name.trim()}>{busy ? t("Criando…") : imageBusy ? t("Preparando imagem…") : includeNew ? t("Criar PDP e programa") : t("Criar PDP")}</button></footer>
  </form></Modal>;
}
export function NewProgramDialog({ onClose }: { onClose: () => void }) {
  const { data, refresh, navigate } = useApp(); const [name, setName] = useState(''), [description, setDescription] = useState(''), [classification, setClassification] = useState<Classification>('C2'), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [coverImage,setCoverImage] = useState<PlanCoverImage>(), [imageBusy,setImageBusy] = useState(false);
  const busyRef=useRef(false), imageBusyRef=useRef(false);
  const dirty=!!name||!!description||classification!=='C2'||!!coverImage;
  const imagePreparing=(value:boolean)=>{imageBusyRef.current=value;setImageBusy(value);document.body.dataset.argusPlanCreating=busyRef.current||value?'true':'';};
  useEffect(()=>{document.body.dataset.argusNewPlanUnsaved=dirty||busy||imageBusy?'true':'';const before=(event:BeforeUnloadEvent)=>{if(dirty||busyRef.current||imageBusyRef.current){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',before);return()=>{document.body.dataset.argusNewPlanUnsaved='';window.removeEventListener('beforeunload',before);};},[dirty,busy,imageBusy]);
  useEffect(()=>()=>{document.body.dataset.argusPlanCreating='';},[]);
  const close = () => { if (busyRef.current||imageBusyRef.current) return; if (dirty && !window.confirm(t("Descartar o novo programa ainda não salvo?"))) return; document.body.dataset.argusNewPlanUnsaved='';onClose(); };
  const submit = async (e: FormEvent) => { e.preventDefault(); if (busyRef.current||imageBusyRef.current) return; busyRef.current=true;document.body.dataset.argusPlanCreating='true';setBusy(true); setError(''); try { const result = await post<Program>('/programs', { name: name.trim(), description, classification,coverImage } satisfies CreateProgramInput); await refresh(); document.body.dataset.argusNewPlanUnsaved='';document.body.dataset.argusPlanCreating='';busyRef.current=false;onClose(); navigate({ page: 'program', id: result.id }); } catch (e) { setError(message(e)); } finally { busyRef.current=false;document.body.dataset.argusPlanCreating='';setBusy(false); } };
  return <Modal title={t("Novo programa")} onClose={close}><form onSubmit={submit} aria-busy={busy||imageBusy}><p className="form-intro">{t("Você será o administrador do programa e poderá organizar sua equipe.")}</p><fieldset className="new-plan-fields" disabled={busy||imageBusy}><div className="form-grid"><Field label={t("Nome")} full><input required autoFocus maxLength={250} value={name} onChange={e => setName(e.target.value)}/></Field><Field label={t("Descrição")} full><textarea maxLength={3000} value={description} onChange={e => setDescription(e.target.value)} rows={3}/></Field><Field label={t("Classificação")}><ConfidentialitySelect value={classification} onChange={setClassification} c3Eligible={data.user.c3} scope="program"/></Field></div><CreationCoverPicker context="program" value={coverImage} disabled={busy} onChange={setCoverImage} onBusyChange={imagePreparing}/></fieldset><ErrorBox error={error}/><footer className="dialog-actions"><button type="button" className="secondary-button" disabled={busy||imageBusy} onClick={close}>{t("Cancelar")}</button><button className="primary-button" disabled={busy || imageBusy || !name.trim()}>{busy ? t("Criando…") : imageBusy ? t("Preparando imagem…") : t("Criar programa")}</button></footer></form></Modal>;
}
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
