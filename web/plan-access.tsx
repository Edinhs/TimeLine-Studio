import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Grant, PlanDetail } from '../shared/types';
import { api, ApiError, fmtTime, message, post, remove } from './api';
import { ClassificationBadge, classificationDescriptions } from './confidentiality';
import { useApp } from './context';
import { t } from './i18n';
import { ErrorBox, Field, Icon, Modal } from './ui';
import './plan-access.css';

type PlanAccess = Pick<PlanDetail, 'plan' | 'access' | 'grants'>;
type Permission = Pick<Grant, 'subjectType' | 'subjectId' | 'role'>;

export function PlanShareButton({ planId, planName, iconOnly = false }: { planId: string; planName: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button
      type="button"
      className={iconOnly ? 'small-button plan-share-action' : 'text-link'}
      title={iconOnly ? t('Compartilhamento') : undefined}
      aria-label={t('Compartilhamento de {0}', [planName])}
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
    >
      {iconOnly ? <Icon name="share" size={16}/> : t('Compartilhamento')}
    </button>
    {open && createPortal(<PlanShareDialog planId={planId} planName={planName} onClose={() => setOpen(false)}/>, document.body)}
  </>;
}

function PlanShareDialog({ planId, planName, onClose }: { planId: string; planName: string; onClose: () => void }) {
  const [detail, setDetail] = useState<PlanAccess | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const path = `/plans/${planId}`;

  useEffect(() => {
    const request = new AbortController();
    api<PlanAccess>(path, { signal: request.signal }).then(setDetail).catch(error => {
      if (!request.signal.aborted) setError(message(error));
    });
    return () => request.abort();
  }, [path, attempt]);

  const reload = async () => {
    try {
      setDetail(await api<PlanAccess>(path));
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        setDetail(null);
        setError(message(error));
      }
      throw error;
    }
  };

  return (
    <Modal title={t('Compartilhamento')} className="plan-share-dialog" onClose={onClose}>
      <p className="plan-share-name">{detail?.plan.name ?? planName}</p>
      {detail ? <AccessView detail={detail} onReload={reload} compact/> : error ? (
        <>
          <ErrorBox error={error}/>
          <button className="secondary-button small" onClick={() => { setError(''); setAttempt(value => value + 1); }}>
            {t('Tentar novamente')}
          </button>
        </>
      ) : <p className="muted" role="status">{t('Carregando acessos…')}</p>}
    </Modal>
  );
}

export function AccessView({ detail, onReload, compact = false }: { detail: PlanAccess; onReload: () => Promise<void>; compact?: boolean }) {
  const { data, notify, refresh } = useApp();
  const { plan, access, grants } = detail;
  const [subject, setSubject] = useState(() => compact ? '' : data.users.find(user => user.id !== plan.ownerId)?.id || '');
  const [subjectType, setSubjectType] = useState<Grant['subjectType']>('user');
  const [role, setRole] = useState<Grant['role']>('reader');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const grantsPath = `/plans/${plan.id}/grants`;
  const ownerName = data.users.find(user => user.id === plan.ownerId)?.name || plan.ownerId;

  const mutate = async (operation: () => Promise<unknown>, success: string) => {
    setError('');
    setBusy(true);
    try {
      await operation();
      await onReload();
      notify(success);
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  };
  const grant = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !subject.trim()) return;
    await mutate(async () => {
      await post(grantsPath, { subjectType, subjectId: subject, role } satisfies Permission);
      if (compact) setSubject('');
    }, t('Permissão concedida.'));
  };
  const changeRole = ({ subjectType, subjectId }: Grant, role: Grant['role']) => {
    void mutate(() => post(grantsPath, { subjectType, subjectId, role } satisfies Permission), t('Permissão atualizada.'));
  };
  const revoke = (grantId: string) => {
    void mutate(() => remove(`${grantsPath}/${grantId}`), t('Permissão revogada.'));
  };
  const transfer = () => {
    if (subjectType !== 'user' || !window.confirm(t('Transferir a responsabilidade deste plano para a pessoa selecionada?'))) return;
    void mutate(async () => {
      await post(`/plans/${plan.id}/owner`, { ownerId: subject });
      await refresh();
    }, t('Responsabilidade transferida.'));
  };

  return <>
    {!compact && <>
      <div className="section-heading">
        <div>
          <h2>{t('Acesso e responsabilidade')}</h2>
          <p>{t('O compartilhamento do programa não concede acesso automático ao plano.')}</p>
        </div>
        <ClassificationBadge value={plan.classification}/>
      </div>
      <div className="classification-access-note"><Icon name="shield" size={18}/><span>{classificationDescriptions[plan.classification]}</span></div>
    </>}
    <ErrorBox error={error}/>
    <section className="panel plan-access-list">
      <div className="owner-card">
        <span className="icon-tile"><Icon name="users" size={18}/></span>
        <div>
          <h3>{ownerName}</h3>
          <p>{compact ? t('Responsável pelo plano') : t('Responsável pelo plano · administra leitores e editores')}</p>
        </div>
        {compact && <ClassificationBadge value={plan.classification}/>}
      </div>
      {grants.length > 0 ? <div className="table-scroll">
        <table>
          <thead><tr>
            <th scope="col">{t('Pessoa / grupo')}</th>
            <th scope="col">{t('Papel')}</th>
            {!compact && <th scope="col">{t('Concedida em')}</th>}
            {(!compact || access.isOwner) && <th scope="col">{t('Ação')}</th>}
          </tr></thead>
          <tbody>{grants.map(item => {
            const name = item.subjectType === 'user'
              ? data.users.find(user => user.id === item.subjectId)?.name || item.subjectId
              : t('Grupo: {0}', [item.subjectId]);
            return <tr key={`${item.subjectType}:${item.subjectId}`}>
              <td>{name}</td>
              <td>{compact && access.isOwner ? (
                <select aria-label={t('Permissão de {0}', [name])} value={item.role} disabled={busy} onChange={event => changeRole(item, event.target.value as Grant['role'])}>
                  <option value="reader">{t('Leitor')}</option>
                  <option value="editor">{t('Editor')}</option>
                </select>
              ) : item.role === 'editor' ? t('Editor') : t('Leitor')}</td>
              {!compact && <td>{fmtTime(item.createdAt)}</td>}
              {(!compact || access.isOwner) && <td>
                <button className="text-link danger" disabled={busy || !access.isOwner} onClick={() => revoke(item.id)}>{t('Revogar')}</button>
              </td>}
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="muted plan-access-empty">{t('Nenhuma concessão adicional registrada.')}</p>}
    </section>
    {access.isOwner ? <section className="panel access-form">
      <h3>{t('Conceder acesso')}</h3>
      <form onSubmit={grant}>
        <div className="form-grid plan-access-fields">
          <Field label={t('Compartilhar com')}>
            <select value={subjectType} disabled={busy} onChange={event => { setSubjectType(event.target.value as Grant['subjectType']); setSubject(''); }}>
              <option value="user">{t('Pessoa')}</option>
              {plan.classification !== 'C4' && <option value="group">{t('Grupo corporativo')}</option>}
            </select>
          </Field>
          <Field label={subjectType === 'user' ? t('Pessoa') : t('Nome do grupo')}>
            {subjectType === 'user' ? <select required value={subject} disabled={busy} onChange={event => setSubject(event.target.value)}>
              <option value="">{t('Selecione')}</option>
              {data.users.filter(user => user.id !== plan.ownerId).map(user => (
                <option key={user.id} value={user.id} disabled={plan.classification === 'C3' && !user.c3}>
                  {user.name}{plan.classification === 'C3' && !user.c3 ? t(' · sem elegibilidade C3') : ''}
                </option>
              ))}
            </select> : <input required value={subject} disabled={busy} onChange={event => setSubject(event.target.value)} placeholder={t('Identificador do grupo')}/>}
          </Field>
          <Field label={t('Permissão')}>
            <select value={role} disabled={busy} onChange={event => setRole(event.target.value as Grant['role'])}>
              <option value="reader">{t('Leitura')}</option>
              <option value="editor">{t('Edição')}</option>
            </select>
          </Field>
        </div>
        <footer className="dialog-actions">
          <button className="secondary-button" type="button" disabled={busy || subjectType !== 'user' || !subject} onClick={transfer}>{t('Transferir responsabilidade')}</button>
          <button className="primary-button" disabled={busy || !subject.trim()}>{t('Conceder acesso')}</button>
        </footer>
      </form>
    </section> : <div className="subtle-banner"><Icon name="lock" size={16}/>{t('Apenas o responsável pode administrar concessões deste plano.')}</div>}
  </>;
}
