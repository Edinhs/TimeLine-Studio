import { t, localeTag } from './i18n';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Notification } from '../shared/types';
import { api, fmtTime, message } from './api';
import { useApp } from './context';
import { AccessRequestsPanel } from './management';
import { Empty, ErrorBox, Icon } from './ui';
import './notifications.css';

function elapsedTime(at: string) {
  const minutes = Math.floor((Date.now() - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes)) return fmtTime(at);
  if (minutes < 1) return t('Agora');
  const formatter = new Intl.RelativeTimeFormat(localeTag(), { numeric: 'auto' });
  if (minutes < 60) return formatter.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatter.format(-hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 7) return formatter.format(-days, 'day');
  if (days < 30) return formatter.format(-Math.floor(days / 7), 'week');
  return fmtTime(at);
}

export function NotificationPopover({ anchor, onClose }: { anchor: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const { data, refresh, navigate } = useApp();
  const panel = useRef<HTMLDivElement>(null), requests = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const returnFocus = useRef(true);
  const [position, setPosition] = useState({ left: 12, top: 60, width: 380, maxHeight: 600 });
  const [filter, setFilter] = useState<'all' | 'unread'>('all'), [showRequests, setShowRequests] = useState(false);
  const [requestDirty, setRequestDirty] = useState(false);
  useEffect(() => { document.body.dataset.argusNoticeUnsaved = requestDirty ? 'true' : ''; return () => { document.body.dataset.argusNoticeUnsaved = ''; }; }, [requestDirty]);
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const unread = data.notifications.filter(item => !item.read);
  const read = data.notifications.filter(item => item.read);
  const close = (restoreFocus = true) => { if (document.body.dataset.argusNoticeUnsaved === "true" && !window.confirm(t("Descartar o comentário de acesso ainda não enviado?"))) return; returnFocus.current = restoreFocus; closeRef.current(); };

  useLayoutEffect(() => {
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(380, window.innerWidth - 24), top = rect.bottom + 12;
      setPosition({ left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)), top, width, maxHeight: Math.min(600, Math.max(80, window.innerHeight - top - 12)) });
    };
    place(); window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  useEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !anchor.current?.contains(event.target)) close(false);
    };
    const keyboard = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role=dialog]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    };
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !anchor.current?.contains(event.target)) close(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('focusin', focus);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('focusin', focus);
      if (returnFocus.current) requestAnimationFrame(() => { if (!panel.current?.isConnected) anchor.current?.focus(); });
    };
  }, [anchor]);

  useEffect(() => { if (showRequests) requests.current?.scrollIntoView({ block: 'nearest' }); }, [showRequests]);

  const recoverFocus = (previous: Element | null) => requestAnimationFrame(() => {
    if (panel.current?.isConnected && previous && !previous.isConnected && document.activeElement === document.body) panel.current.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')?.focus();
  });

  const markRead = async (notice: Notification) => {
    if (notice.read) return true;
    if (busy) return false;
    const previousFocus = panel.current?.contains(document.activeElement) ? document.activeElement : null;
    setBusy(notice.id); setError('');
    try { await api(`/notifications/${encodeURIComponent(notice.id)}`, { method: 'PATCH', body: JSON.stringify({ read: true }) }); await refresh(); recoverFocus(previousFocus); return true; }
    catch (error) { setError(message(error)); return false; }
    finally { setBusy(''); }
  };
  const markAll = async () => {
    if (busy) return;
    const previousFocus = panel.current?.contains(document.activeElement) ? document.activeElement : null;
    setBusy('all'); setError('');
    try {
      const results = await Promise.allSettled(unread.map(notice => api(`/notifications/${encodeURIComponent(notice.id)}`, { method: 'PATCH', body: JSON.stringify({ read: true }) })));
      await refresh(); recoverFocus(previousFocus);
      const failed = results.find(result => result.status === 'rejected');
      if (failed?.status === 'rejected') setError(message(failed.reason));
    } catch (error) { setError(message(error)); }
    finally { setBusy(''); }
  };
  const activate = async (notice: Notification) => {
    if (!await markRead(notice)) return;
    if (notice.accessRequestId) setShowRequests(true);
    else if (notice.planId) { if (navigate({ page: 'plan', id: notice.planId })) close(false); }
  };
  const rows = (notices: Notification[]) => [...notices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(notice => <article key={notice.id} className={`notice-row ${notice.read ? '' : 'notice-unread'}`}>
    <button className="notice-content" disabled={!!busy} onClick={() => activate(notice)} title={notice.accessRequestId ? t("Consultar solicitação de acesso") : notice.planId ? t("Abrir plano") : t("Marcar como lida")}>
      <span className={`notice-avatar ${notice.accessRequestId ? 'notice-access' : ''}`}><Icon name={notice.accessRequestId ? 'users' : notice.planId ? 'file' : 'bell'} size={24}/></span>
      <span className="notice-copy"><strong>{notice.title}</strong><span>{notice.message}</span><time dateTime={notice.createdAt} title={fmtTime(notice.createdAt)}>{elapsedTime(notice.createdAt)}</time></span>
    </button>
    {!notice.read && <button className="notice-unread-control" disabled={!!busy} aria-label={t("Marcar como lida: {0}", [notice.title])} title={t("Marcar como lida")} onClick={() => markRead(notice)}><span/></button>}
  </article>);

  return <div ref={panel} id="argus-notifications" className="notification-popover" role="dialog" aria-modal={false} aria-labelledby="notification-popover-title" style={position}>
    <header className="notification-popover-heading"><h2 id="notification-popover-title">{t("Notificações")}</h2><button className="icon-button" aria-label={t("Fechar notificações")} onClick={() => close()}><Icon name="close" size={18}/></button></header>
    <div className="notification-tabs" role="tablist" aria-label={t("Filtrar notificações")} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const next = event.key === 'Home' ? 'all' : event.key === 'End' ? 'unread' : filter === 'all' ? 'unread' : 'all';
      setFilter(next); panel.current?.querySelector<HTMLButtonElement>(`#notice-tab-${next}`)?.focus();
    }}>
      <button id="notice-tab-all" role="tab" aria-selected={filter === 'all'} aria-controls="notice-results" tabIndex={filter === 'all' ? 0 : -1} onClick={() => setFilter('all')}>{t("Tudo")}</button>
      <button id="notice-tab-unread" role="tab" aria-selected={filter === 'unread'} aria-controls="notice-results" tabIndex={filter === 'unread' ? 0 : -1} onClick={() => setFilter('unread')}>{t("Não lidas")}{unread.length > 0 && <span>{unread.length}</span>}</button>
    </div>
    <div className="notification-popover-scroll">
      <ErrorBox error={error}/>
      <div id="notice-results" role="tabpanel" aria-labelledby={`notice-tab-${filter}`} tabIndex={0}>
        {!!unread.length && <><div className="notice-section-heading"><h3>{t("Novas")}</h3><button className="text-link" disabled={!!busy} onClick={markAll}>{busy === 'all' ? t("Marcando…") : t("Marcar todas como lidas")}</button></div>{rows(unread)}</>}
        {filter === 'all' && !!read.length && <><div className="notice-section-heading"><h3>{t("Já lidas")}</h3></div>{rows(read)}</>}
        {!(filter === 'unread' ? unread.length : data.notifications.length) && <Empty title={filter === 'unread' ? t("Você está em dia") : t("Nenhuma notificação")} text={filter === 'unread' ? t("Não há notificações não lidas.") : t("Novas mudanças aparecerão aqui.")}/>}
      </div>
      <div ref={requests} className="notice-requests"><button className="notice-requests-toggle" aria-expanded={showRequests} aria-controls="notice-requests-panel" onClick={() => setShowRequests(value => !value)}><Icon name="users" size={18}/><span>{t("Solicitações de acesso")}</span><Icon name="chevron" size={16}/></button><div id="notice-requests-panel" hidden={!showRequests}><AccessRequestsPanel onDirtyChange={setRequestDirty} onNavigate={() => close(false)}/></div></div>
    </div>
  </div>;
}
