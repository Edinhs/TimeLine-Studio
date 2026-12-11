import { t } from './i18n';
import { planCoverSource, type PlanCoverImage } from '../shared/vehicle-images';
import './plan-cover.css';
import { useEffect, useRef, useId, type ReactNode } from 'react';

export type IconName = 'home' | 'programs' | 'plans' | 'presentation' | 'folder' | 'import' | 'book' | 'search' | 'bell' | 'calendar' | 'arrow' | 'chevron' | 'more' | 'alert' | 'file' | 'spark' | 'chat' | 'plus' | 'settings' | 'milestone' | 'timeline' | 'lock' | 'unlock' | 'users' | 'history' | 'export' | 'close' | 'check' | 'minus' | 'shield' | 'link' | 'hourglass' | 'changes' | 'send' | 'menu' | 'sidebar-open' | 'sidebar-close' | 'trash' | 'help' | 'share';
const paths: Record<IconName, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v12h5v-7h4v7h5V9"/></>,
  programs: <><path d="M4 20v-6m5 6V8m5 12V4m5 16v-9"/><path d="m4 10 5-5 5 2 5-5"/></>,
  presentation: <><path d="M3 3h18M4 3v13h16V3M12 16v5m-4 0 4-3 4 3"/><path d="m7 12 3-3 3 2 4-4"/></>,
  folder: <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11H3V6Z"/>,
  plans: <><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 11h6m-6 5 2 2 4-4"/></>,
  import: <><path d="M12 16V3m-5 5 5-5 5 5"/><path d="M4 14v6h16v-6"/></>,
  book: <><path d="M12 5C8 2 3 3 3 5v15c3-2 6-2 9 0 3-2 6-2 9 0V5c0-2-5-3-9 0Z"/><path d="M12 5v15"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0v6l2 3H4l2-3V9Z"/><path d="M10 21h4"/></>,
  calendar: <><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 11h16"/></>,
  arrow: <><path d="M4 12h16m-6-6 6 6-6 6"/></>,
  chevron: <path d="m9 5 7 7-7 7"/>,
  more: <><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></>,
  alert: <><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3v1"/></>,
  file: <><path d="M5 3h9l5 5v13H5V3Z"/><path d="M14 3v6h5M9 13h6m-6 4h6"/></>,
  spark: <><path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z"/><path d="m20 2 .7 2.3L23 5l-2.3.7L20 8l-.7-2.3L17 5l2.3-.7L20 2Z"/></>,
  chat: <><path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 8.3 8.3 0 0 1-3.7-.85L4 20l.9-4a8.5 8.5 0 1 1 15.6-4.5Z"/><path d="M8.5 11.5h.01m3.49 0h.01m3.49 0h.01" strokeWidth="2.2"/></>,
  plus: <path d="M12 4v16M4 12h16"/>,
  settings: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></>,
  milestone: <path d="m12 3 9 9-9 9-9-9 9-9Z"/>,
  timeline: <><path d="M4 5h9v4H4zm5 6h11v4H9zm-5 6h12v4H4z"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></>,
  unlock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2m-3 10v2"/></>,
  users: <><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-17a3 3 0 0 1 0 6m2 5a5 5 0 0 1 3 6"/></>,
  history: <><path d="M3 10a9 9 0 1 1 1 8M3 3v7h7m2-4v6l4 2"/></>,
  export: <><path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
  close: <path d="m5 5 14 14M5 19 19 5"/>,
  check: <path d="m4 12 5 5L20 6"/>,
  minus: <path d="M4 12h16"/>,
  shield: <><path d="m12 3 9 4v6c0 5-9 9-9 9S3 18 3 13V7l9-4Z"/><path d="m8 12 3 3 5-6"/></>,
  link: <><path d="m9 15 6-6m-4 8-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m-2-2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/></>,
  hourglass: <><path d="M6 3h12M6 21h12M7 3v4l5 5-5 5v4m10-18v4l-5 5 5 5v4"/></>,
  changes: <><path d="M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4"/></>,
  send: <><path d="m3 3 19 9-19 9 4-9-4-9Zm4 9h15"/></>,
  'sidebar-close': <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16m9-11-3 3 3 3m-3-3h5"/></>,
  'sidebar-open': <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16m5-11 3 3-3 3m-2-3h5"/></>,
  menu: <path d="M3 5h18M3 12h18M3 19h18"/>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2.3m0 3h.01"/></>,
  share: <><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.7 7.6-4.4m-7.6 7 7.6 4.4"/></>,
  trash: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/></>,
};
export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{paths[name]}</svg>;
}
export function Modal({ title, children, onClose, wide = false, className = '' }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : document.activeElement as HTMLElement);
  const titleId = useId();
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    const previous = returnFocus.current;
    const el = root.current;
    const selector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex="0"]';
    const focusedField = el?.contains(document.activeElement) && document.activeElement?.matches('input,select,textarea');
    if (!focusedField) (el?.querySelector('[autofocus]') as HTMLElement || el?.querySelector('input:not(:disabled):not([type=hidden]),textarea:not(:disabled),select:not(:disabled)') as HTMLElement || el?.querySelector(selector) as HTMLElement)?.focus();
    const listener = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role=dialog]'); if (dialogs[dialogs.length - 1] !== el) return;
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab' || !el) return;
      const targets = [...el.querySelectorAll<HTMLElement>(selector)].filter(n => n.offsetParent !== null);
      const first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const previousOverflow = document.body.style.overflow;
    document.addEventListener('keydown', listener); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', listener); document.body.style.overflow = previousOverflow; previous?.focus(); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { event.preventDefault(); onClose(); } }}><div ref={root} className={`modal ${wide ? 'modal-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}><header><h2 id={titleId}>{title}</h2><button className="icon-button" onClick={onClose} aria-label={t("Fechar diálogo")}><Icon name="close" /></button></header><div className="modal-body">{children}</div></div></div>;
}
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) { return <div className="empty"><Icon name="folder" size={35}/><h3>{title}</h3>{text && <p>{text}</p>}{action}</div>; }
export function ErrorBox({ error }: { error?: string }) { return error ? <div className="error-box" role="alert"><Icon name="alert" size={18}/>{error}</div> : null; }
export function Status({ value }: { value?: string }) {
  const normalized = value === 'delayed' || value === 'red' || value === 'risk' ? 'red' : value === 'attention' || value === 'orange' || value === 'in_review' ? 'orange' : value === 'draft' || value === 'none' ? 'gray' : 'green';
  const labels: Record<string, string> = { red: 'Risco', orange: 'Atenção', green: 'Em dia', gray: value === 'draft' ? 'Rascunho' : 'Não avaliado' };
  return <span className={`status status-${normalized}`}><i/>{t(labels[normalized])}</span>;
}
export function VehicleThumb({ index = 0, small = false, image }: { index?: number; small?: boolean; image?: PlanCoverImage }) { const source=planCoverSource(image);return <div className={`vehicle-thumb vehicle-${index % 3} ${small ? 'vehicle-small' : ''} ${source?'vehicle-custom':''}`} aria-hidden="true"><img src={source||'/assets/hero.png'} alt=""/></div>; }
export function Field({ label, children, hint, full = false }: { label: string; children: ReactNode; hint?: string; full?: boolean }) { return <label className={`field ${full ? 'field-full' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
