import { useState, type ComponentType } from 'react';
import {
  Cpu,
  Diamond,
  FileUp,
  Flag,
  LayoutGrid,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Tag,
  Triangle,
  Wrench,
} from 'lucide-react';
import type {
  Activity,
  Anchor,
  Component,
  Plan,
  Program,
  StudioDependencyType,
  TimelineEvent,
  User,
} from '../../shared/types';
import { resolveAnchor } from '../../shared/time';
import { isoWeek } from '../../shared/calendar';
import { activityPresentation, defaultLegend, legendSettings } from '../../shared/presentation';
import { ActivityIconsEditor, ActivityLegendColor } from './StudioActivityAppearance';
import { StudioToolbarLayout } from './StudioToolbarLayout';
import { defaultDelay } from '../../shared/timeline-edit';
import {
  STUDIO_COLOR_PALETTE,
  STUDIO_FONT_FAMILIES,
  STUDIO_STYLE_PRESETS,
} from '../../shared/studio-editor';
import { activityMidpoint, durationBetween, orderedBuilderComponents } from '../pdp-builder-state';
import { ClassificationBadge } from '../confidentiality';
import { normalizeSearch, typeLabel } from '../presentation';
import { fmtDate, makeId } from '../api';
import { t } from '../i18n';
import { Modal, Status, VehicleThumb } from '../ui';
import {
  DEFAULT_STUDIO_PREFS,
  STUDIO_WORKSPACE_PRESETS,
  contrastTextColor,
  type StudioDensity,
  type StudioPreferences,
  type StudioTheme,
} from './studio-prefs';

type AnchorFieldProps = { value: Anchor; onChange: (value: Anchor) => void; plan: Plan; exclude?: string };

function safeResolve(anchor: Anchor, plan: Plan): string {
  try {
    return resolveAnchor(anchor, plan.document, plan.sopDate);
  } catch {
    return '';
  }
}

export function PlanCatalogModal({
  currentPlanId,
  plans,
  programs,
  users,
  onSelectPlan,
  onCreatePlan,
  onImportFile,
  onClose,
}: {
  currentPlanId: string;
  plans: Plan[];
  programs: Program[];
  users: User[];
  onSelectPlan: (planId: string) => void;
  onCreatePlan: () => void;
  onImportFile: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = plans
    .filter(p => {
      const owner = users.find(u => u.id === p.ownerId)?.name || '';
      const matchesQuery = !query.trim() || normalizeSearch(`${p.name} ${typeLabel(p.type)} ${owner}`).includes(normalizeSearch(query));
      const matchesProg = programFilter === 'all' || p.programIds.includes(programFilter);
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchesQuery && matchesProg && matchesStatus;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <Modal title={t('Catálogo de planos')} onClose={onClose} wide>
      <div className="studio-popup-body">
        <div className="studio-catalog-top">
          <div className="studio-catalog-search">
            <Search size={15} />
            <input
              aria-label={t('Buscar plano')}
              placeholder={t('Buscar nome, responsável ou tipo…')}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
          <select value={programFilter} onChange={e => setProgramFilter(e.target.value)} aria-label={t('Programa')}>
            <option value="all">{t('Todos os programas')}</option>
            {programs.map(prog => (
              <option key={prog.id} value={prog.id}>{prog.name}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label={t('Situação')}>
            <option value="all">{t('Todas as situações')}</option>
            <option value="on_track">{t('Em dia')}</option>
            <option value="attention">{t('Atenção')}</option>
            <option value="risk">{t('Risco')}</option>
          </select>
          <button type="button" className="secondary-button small" onClick={() => { onClose(); onImportFile(); }}>
            <FileUp size={14} />
            {t('Importar arquivo')}
          </button>
          <button type="button" className="primary-button small" onClick={() => { onClose(); onCreatePlan(); }}>
            <Plus size={14} />
            {t('Criar PDP')}
          </button>
        </div>

        <div className="studio-catalog-meta">
          <span>{t('Todos os planos ({0})', [filtered.length])}</span>
        </div>

        <div className="studio-catalog-grid">
          {filtered.map((p, idx) => {
            const active = p.id === currentPlanId;
            const ownerName = users.find(u => u.id === p.ownerId)?.name || t('Equipe responsável');
            const progNames = p.programIds.map(pid => programs.find(pr => pr.id === pid)?.name).filter(Boolean).join(' · ');
            return (
              <button
                key={p.id}
                type="button"
                className={`studio-catalog-card ${active ? 'is-active' : ''}`}
                onClick={() => {
                  onClose();
                  onSelectPlan(p.id);
                }}
              >
                <div className="studio-catalog-card-top">
                  <VehicleThumb index={idx} small image={p.document.meta.coverImage} />
                  <div className="studio-catalog-card-title">
                    <strong>{p.name}</strong>
                    <small>{progNames || typeLabel(p.type)} · {ownerName}</small>
                  </div>
                  <ClassificationBadge value={p.classification} />
                </div>
                <div className="studio-catalog-card-foot">
                  <Status value={p.status} />
                  <span>{t('Versão ')}{p.version} · {p.document.events.length} {t('Marcos')} · {p.document.activities.length} {t('Atividades')}</span>
                  <span className="studio-catalog-open">{active ? t('Aberto') : t('Abrir no editor')} →</span>
                </div>
              </button>
            );
          })}
          {!filtered.length && (
            <p className="studio-empty-list">{t('Nenhum plano encontrado')}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

const MILESTONE_SHAPES: { value: NonNullable<TimelineEvent['shape']>; label: string }[] = [
  { value: 'diamond', label: 'Diamante' },
  { value: 'circle', label: 'Círculo' },
  { value: 'flag', label: 'Bandeira' },
  { value: 'triangle', label: 'Triângulo' },
  { value: 'star', label: 'Estrela' },
];

export function MilestoneEditorModal({
  plan,
  event,
  editable,
  title = t('Editar marco'),
  AnchorField,
  onUpdate,
  onDuplicate,
  onDelete,
  onClose,
}: {
  plan: Plan;
  event: TimelineEvent;
  editable: boolean;
  title?: string;
  AnchorField: ComponentType<AnchorFieldProps>;
  onUpdate: (patch: Partial<TimelineEvent>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const color = event.lineColor || '#152D83';
  const iso = safeResolve(event.when, plan);
  const week = iso ? isoWeek(iso) : null;

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="studio-popup-body">
        <div className="studio-popup-preview">
          <span className="studio-preview-badge">{t('Prévia visual')}</span>
          <div className="studio-milestone-preview-box">
            <span className="studio-milestone-preview-label" style={{ color, fontFamily: event.fontFamily || 'Segoe UI', fontSize: event.fontSize || 12 }}>
              {event.label || t('Novo marco')}
            </span>
            <span
              className="studio-milestone-preview-glyph"
              style={{
                background: color,
                border: event.showBorder !== false ? `${event.borderWidth ?? 2}px solid ${event.borderColor || '#FFFFFF'}` : 'none',
                borderRadius: event.shape === 'circle' ? '50%' : '2px',
                transform: (event.shape || 'diamond') === 'diamond' ? 'rotate(45deg)' : undefined,
                opacity: event.opacity ?? 1,
              }}
            />
            {iso && <small>{fmtDate(iso)}{week ? ` · ${t('Semana')} ${week.week}` : ''}</small>}
          </div>
        </div>

        <div className="studio-popup-grid">
          <label className="studio-field studio-field-full">
            <span>{t('Nome do milestone')}</span>
            <input disabled={!editable} maxLength={300} value={event.label} onChange={e => onUpdate({ label: e.target.value })} />
          </label>

          <label className="studio-field">
            <span>{t('Tipo do evento')}</span>
            <select disabled={!editable} value={event.kind} onChange={e => onUpdate({ kind: e.target.value as TimelineEvent['kind'] })}>
              <option value="milestone">{t('Milestone')}</option>
              <option value="review">{t('Review')}</option>
              <option value="focus">{t('Focus')}</option>
              <option value="style_event">{t('Evento de estilo')}</option>
              <option value="custom">{t('Outro evento')}</option>
            </select>
          </label>

          <label className="studio-field">
            <span>{t('Posição do texto')}</span>
            <select disabled={!editable} value={event.labelPosition || 'above'} onChange={e => onUpdate({ labelPosition: e.target.value as TimelineEvent['labelPosition'] })}>
              <option value="above">{t('Acima')}</option>
              <option value="on_line">{t('Sobre a linha')}</option>
              <option value="below">{t('Abaixo')}</option>
            </select>
          </label>

          <div className="studio-field studio-field-full">
            <span>{t('Data do marco')}</span>
            <fieldset className="studio-anchor-box" disabled={!editable}>
              <AnchorField plan={plan} exclude={event.id} value={event.when} onChange={when => onUpdate({ when })} />
            </fieldset>
          </div>

          <div className="studio-field studio-field-full">
            <span>{t('Formato')}</span>
            <div className="studio-shape-picker">
              {MILESTONE_SHAPES.map(sh => (
                <button
                  key={sh.value}
                  type="button"
                  disabled={!editable}
                  className={(event.shape || 'diamond') === sh.value ? 'active' : ''}
                  onClick={() => onUpdate({ shape: sh.value })}
                >
                  {sh.value === 'star' ? <Star size={14} /> : sh.value === 'triangle' ? <Triangle size={14} /> : sh.value === 'flag' ? <Flag size={14} /> : <Diamond size={14} />}
                  <span>{t(sh.label)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="studio-field studio-field-full">
            <span>{t('Cor do milestone')}</span>
            <div className="studio-palette-row">
              {STUDIO_COLOR_PALETTE.map(c => (
                <button
                  key={c}
                  type="button"
                  disabled={!editable}
                  className={`studio-palette-swatch ${color.toUpperCase() === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => onUpdate({ lineColor: c })}
                  aria-label={c}
                />
              ))}
              <input type="color" disabled={!editable} value={color} onChange={e => onUpdate({ lineColor: e.target.value })} />
            </div>
          </div>

          <label className="studio-field">
            <span>{t('Tamanho')}</span>
            <select disabled={!editable} value={String(event.size || 16)} onChange={e => onUpdate({ size: Number(e.target.value) })}>
              {[12, 14, 16, 18, 22, 26].map(sz => <option key={sz} value={String(sz)}>{sz} px</option>)}
            </select>
          </label>

          <label className="studio-field">
            <span>{t('Tipografia')}</span>
            <select disabled={!editable} value={event.fontFamily || 'Segoe UI'} onChange={e => onUpdate({ fontFamily: e.target.value })}>
              {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>

          <label className="studio-checkbox">
            <input type="checkbox" disabled={!editable} checked={event.showLine !== false} onChange={e => onUpdate({ showLine: e.target.checked })} />
            <span>{t('Mostrar linha do milestone')}</span>
          </label>

          <label className="studio-checkbox">
            <input type="checkbox" disabled={!editable} checked={event.showBorder !== false} onChange={e => onUpdate({ showBorder: e.target.checked })} />
            <span>{t('Borda')}</span>
          </label>
        </div>
      </div>

      <footer className="dialog-actions">
        <button type="button" className="danger-button" disabled={!editable} onClick={() => { onDelete(); onClose(); }}>{t('Excluir marco')}</button>
        <button type="button" className="secondary-button" disabled={!editable} onClick={() => { onDuplicate(); onClose(); }}>{t('Duplicar')}</button>
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}

const STATUS_LABELS: Record<Activity['status'], string> = {
  planned: 'Planejada',
  ongoing: 'Em andamento',
  delayed: 'Atrasada',
  concluded: 'Concluída',
  concluded_delay: 'Concluída com atraso',
  attention: 'Atenção',
};

export function ActivityEditorModal({
  plan,
  activity,
  editable,
  title = t('Editar atividade'),
  AnchorField,
  onUpdate,
  onSetDuration,
  onAddDependency,
  onDeleteDependency,
  onAddSubordinate,
  onDuplicate,
  onDelete,
  onClose,
}: {
  plan: Plan;
  activity: Activity;
  editable: boolean;
  title?: string;
  AnchorField: ComponentType<AnchorFieldProps>;
  onUpdate: (patch: Partial<Activity>) => void;
  onSetDuration: (days: number) => void;
  onAddDependency: (toId: string, type: StudioDependencyType) => void;
  onDeleteDependency: (depId: string) => void;
  onAddSubordinate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'general' | 'style' | 'deps' | 'extras'>('general');
  const [newDepTarget, setNewDepTarget] = useState('');
  const [newDepType, setNewDepType] = useState<StudioDependencyType>('FS');

  const doc = plan.document;
  const components = orderedBuilderComponents(plan);
  const look = activityPresentation(doc.meta, activity.status);
  const fill = activity.fillColor || look.fill;
  const stroke = activity.borderColor || look.stroke;
  const textCol = contrastTextColor(fill);
  const startIso = safeResolve(activity.start, plan);
  const endIso = safeResolve(activity.end, plan);
  const duration = startIso && endIso ? durationBetween(startIso, endIso) : null;
  const midpoint = activityMidpoint(plan, activity);
  const deps = (doc.studio?.dependencies ?? []).filter(d => d.fromId === activity.id || d.toId === activity.id);
  const candidates = [
    ...doc.activities.filter(a => a.id !== activity.id).map(a => ({ id: a.id, label: a.name })),
    ...doc.events.map(e => ({ id: e.id, label: `◆ ${e.label}` })),
  ];

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="studio-popup-body">
        <div className="studio-popup-preview">
          <span className="studio-preview-badge">{t('Prévia visual')}</span>
          <div
            className="studio-activity-preview-bar"
            style={{
              background: fill,
              border: `${activity.borderWidth ?? 1.5}px solid ${stroke}`,
              borderRadius: activity.cornerRadius ?? 6,
              color: textCol,
              fontFamily: activity.fontFamily || 'Segoe UI',
              opacity: activity.opacity ?? 1,
            }}
          >
            <span>{activity.name}</span>
            {!!activity.progress && <i style={{ width: `${activity.progress}%`, background: stroke }} />}
          </div>
        </div>

        <div className="studio-popup-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'general'} className={tab === 'general' ? 'active' : ''} onClick={() => setTab('general')}>{t('Geral e datas')}</button>
          <button type="button" role="tab" aria-selected={tab === 'style'} className={tab === 'style' ? 'active' : ''} onClick={() => setTab('style')}>{t('Visual e estilo')}</button>
          <button type="button" role="tab" aria-selected={tab === 'deps'} className={tab === 'deps' ? 'active' : ''} onClick={() => setTab('deps')}>{t('Dependências e progresso')}</button>
          <button type="button" role="tab" aria-selected={tab === 'extras'} className={tab === 'extras' ? 'active' : ''} onClick={() => setTab('extras')}>{t('Marcadores, atrasos e ícones')}</button>
        </div>

        {tab === 'general' && (
          <div className="studio-popup-grid">
            <label className="studio-field studio-field-full">
              <span>{t('Nome da atividade')}</span>
              <input disabled={!editable} maxLength={300} value={activity.name} onChange={e => onUpdate({ name: e.target.value })} />
            </label>
            <label className="studio-field">
              <span>{t('Componente')}</span>
              <select disabled={!editable} value={activity.componentId} onChange={e => onUpdate({ componentId: e.target.value, parentId: undefined })}>
                {components.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="studio-field">
              <span>{t('Atividade principal')}</span>
              <select disabled={!editable} value={activity.parentId || ''} onChange={e => onUpdate({ parentId: e.target.value || undefined })}>
                <option value="">{t('Sem atividade principal')}</option>
                {doc.activities.filter(a => a.componentId === activity.componentId && a.id !== activity.id).map(a => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
            <label className="studio-field">
              <span>{t('Responsável')}</span>
              <input disabled={!editable} value={activity.owner || ''} onChange={e => onUpdate({ owner: e.target.value })} />
            </label>
            <label className="studio-field">
              <span>{t('Categoria')}</span>
              <input disabled={!editable} maxLength={120} value={activity.category || ''} onChange={e => onUpdate({ category: e.target.value || undefined })} />
            </label>
            <label className="studio-field">
              <span>{t('Situação')}</span>
              <select disabled={!editable} value={activity.status} onChange={e => onUpdate({ status: e.target.value as Activity['status'] })}>
                {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
              </select>
            </label>
            <label className="studio-field">
              <span>{t('Duração (dias)')}</span>
              <input type="number" min={0} max={3650} disabled={!editable || !startIso} value={duration ? duration.days : 0} onChange={e => onSetDuration(Math.max(0, Number(e.target.value) || 0))} />
            </label>
            <div className="studio-field studio-field-full">
              <span>{t('Início da atividade')}</span>
              <fieldset className="studio-anchor-box" disabled={!editable}>
                <AnchorField plan={plan} value={activity.start} onChange={start => onUpdate({ start })} />
              </fieldset>
            </div>
            <div className="studio-field studio-field-full">
              <span>{t('Fim da atividade')}</span>
              <fieldset className="studio-anchor-box" disabled={!editable}>
                <AnchorField plan={plan} value={activity.end} onChange={end => onUpdate({ end })} />
              </fieldset>
            </div>
            <div className="studio-field studio-field-full">
              <span>{t('Data de atraso')}</span>
              <div className="studio-inline-add">
                <input
                  type="date"
                  disabled={!editable}
                  min={endIso || startIso || undefined}
                  value={activity.delays[0]?.end || ''}
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) {
                      onUpdate({ delays: [] });
                      return;
                    }
                    const dStart = endIso && val >= endIso ? endIso : startIso && val >= startIso ? startIso : val;
                    onUpdate({ delays: [{ start: dStart, end: val }] });
                  }}
                />
                {activity.delays[0]?.end && (
                  <button
                    type="button"
                    disabled={!editable}
                    aria-label={t('Limpar data de atraso')}
                    title={t('Limpar data de atraso')}
                    onClick={() => onUpdate({ delays: [] })}
                  >
                    ×
                  </button>
                )}
              </div>
              <small className="studio-prop-hint">{t('Destaque em vermelho pontilhado após o término.')}</small>
            </div>
          </div>
        )}

        {tab === 'style' && (
          <div className="studio-popup-grid">
            <div className="studio-field studio-field-full">
              <span>{t('Estilos visuais')}</span>
              <div className="studio-style-presets-row">
                {STUDIO_STYLE_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!editable}
                    className="studio-style-card"
                    onClick={() => onUpdate({ borderWidth: preset.borderWidth, cornerRadius: preset.cornerRadius, stylePreset: preset.id })}
                  >
                    <span className="studio-style-swatch" style={{ background: fill, borderColor: stroke, color: textCol }}>Aa</span>
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="studio-field studio-field-full">
              <span>{t('Cores da legenda')}</span>
              <ActivityLegendColor activity={activity} meta={doc.meta} editable={editable} onUpdate={onUpdate} />
            </div>
            <label className="studio-field">
              <span>{t('Espessura da borda')}</span>
              <input type="number" min={0} max={8} step={0.5} disabled={!editable} value={activity.borderWidth ?? 1.2} onChange={e => onUpdate({ borderWidth: Number(e.target.value) || 0 })} />
            </label>
            <label className="studio-field">
              <span>{t('Raio dos cantos')}</span>
              <input type="number" min={0} max={24} disabled={!editable} value={activity.cornerRadius ?? 5} onChange={e => onUpdate({ cornerRadius: Number(e.target.value) || 0 })} />
            </label>
            <label className="studio-field">
              <span>{t('Tipografia')}</span>
              <select disabled={!editable} value={activity.fontFamily || 'Segoe UI'} onChange={e => onUpdate({ fontFamily: e.target.value })}>
                {STUDIO_FONT_FAMILIES.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
          </div>
        )}

        {tab === 'deps' && (
          <div className="studio-popup-grid">
            <label className="studio-field studio-field-full">
              <span>{t('Progresso (%)')} · {Math.round(activity.progress ?? 0)}%</span>
              <input type="range" min={0} max={100} disabled={!editable} value={activity.progress ?? 0} onChange={e => onUpdate({ progress: Number(e.target.value) })} />
            </label>
            <div className="studio-field studio-field-full">
              <span>{t('Dependências')} ({deps.length})</span>
              {deps.map(dep => {
                const peerId = dep.fromId === activity.id ? dep.toId : dep.fromId;
                const peerName = doc.activities.find(a => a.id === peerId)?.name || doc.events.find(e => e.id === peerId)?.label || peerId;
                return (
                  <div key={dep.id} className="studio-mini-chip-item">
                    <span>{dep.fromId === activity.id ? '→' : '←'} {peerName} ({dep.type})</span>
                    <button type="button" disabled={!editable} onClick={() => onDeleteDependency(dep.id)}>×</button>
                  </div>
                );
              })}
              <div className="studio-inline-add" style={{ marginTop: 8 }}>
                <select disabled={!editable} value={newDepTarget} onChange={e => setNewDepTarget(e.target.value)}>
                  <option value="">{t('Adicionar dependência')}…</option>
                  {candidates.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <select disabled={!editable} value={newDepType} onChange={e => setNewDepType(e.target.value as StudioDependencyType)}>
                  <option value="FS">FS</option>
                  <option value="SS">SS</option>
                  <option value="FF">FF</option>
                  <option value="SF">SF</option>
                </select>
                <button type="button" disabled={!editable || !newDepTarget} onClick={() => { if (newDepTarget) { onAddDependency(newDepTarget, newDepType); setNewDepTarget(''); } }}>+</button>
              </div>
            </div>
          </div>
        )}

        {tab === 'extras' && (
          <div className="studio-popup-grid">
            <div className="studio-field studio-field-full">
              <div className="studio-prop-subhead">
                <span>{t('Marcadores')} ({activity.markers.length})</span>
                <button type="button" className="studio-link-mini" disabled={!editable} onClick={() => onUpdate({ markers: [...activity.markers, { id: makeId(), label: 'Entrega', when: { kind: 'absolute', date: midpoint || startIso || '' }, color: '#243782' }] })}>+ {t('Novo')}</button>
              </div>
              {activity.markers.map((marker, idx) => (
                <div key={marker.id} className="studio-mini-card">
                  <input disabled={!editable} value={marker.label} onChange={e => onUpdate({ markers: activity.markers.map((m, i) => i === idx ? { ...m, label: e.target.value } : m) })} />
                  <input type="date" disabled={!editable} value={marker.when ? safeResolve(marker.when, plan) : ''} onChange={e => onUpdate({ markers: activity.markers.map((m, i) => i === idx ? { ...m, when: { kind: 'absolute', date: e.target.value } } : m) })} />
                  <button type="button" disabled={!editable} onClick={() => onUpdate({ markers: activity.markers.filter((_, i) => i !== idx) })}>×</button>
                </div>
              ))}
            </div>

            <div className="studio-field studio-field-full">
              <div className="studio-prop-subhead">
                <span>{t('Atrasos')} ({activity.delays.length})</span>
                <button type="button" className="studio-link-mini" disabled={!editable} onClick={() => onUpdate({ delays: [...activity.delays, defaultDelay(plan, activity)] })}>+ {t('Novo')}</button>
              </div>
              {activity.delays.map((delay, idx) => (
                <div key={idx} className="studio-mini-card">
                  <input type="date" disabled={!editable} value={delay.start} onChange={e => onUpdate({ delays: activity.delays.map((d, i) => i === idx ? { ...d, start: e.target.value } : d) })} />
                  <input type="date" disabled={!editable} value={delay.end} onChange={e => onUpdate({ delays: activity.delays.map((d, i) => i === idx ? { ...d, end: e.target.value } : d) })} />
                  <button type="button" disabled={!editable} onClick={() => onUpdate({ delays: activity.delays.filter((_, i) => i !== idx) })}>×</button>
                </div>
              ))}
            </div>

            <div className="studio-field studio-field-full">
              <span>{t('Ícones da atividade')} ({activity.icons?.length || 0})</span>
              <ActivityIconsEditor activity={activity} date={midpoint || startIso} editable={editable} onUpdate={onUpdate} />
            </div>
          </div>
        )}
      </div>

      <footer className="dialog-actions">
        <button type="button" className="danger-button" disabled={!editable} onClick={() => { onDelete(); onClose(); }}>{t('Excluir atividade')}</button>
        <button type="button" className="secondary-button" disabled={!editable} onClick={() => { onAddSubordinate(); onClose(); }}>{t('Nova subatividade')}</button>
        <button type="button" className="secondary-button" disabled={!editable} onClick={() => { onDuplicate(); onClose(); }}>{t('Duplicar')}</button>
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}

const COMP_ICONS = [
  { id: 'settings', label: 'Engrenagem', Icon: Settings },
  { id: 'cpu', label: 'Hardware', Icon: Cpu },
  { id: 'wrench', label: 'Engenharia', Icon: Wrench },
  { id: 'shield', label: 'Homologação', Icon: ShieldCheck },
  { id: 'rocket', label: 'Lançamento', Icon: Rocket },
  { id: 'flag', label: 'Marco', Icon: Flag },
] as const;

export function ComponentEditorModal({
  plan,
  component,
  editable,
  title = t('Editar componente'),
  onUpdate,
  onDelete,
  onClose,
}: {
  plan: Plan;
  component: Component;
  editable: boolean;
  title?: string;
  onUpdate: (patch: Partial<Component>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="studio-popup-body">
        <div className="studio-popup-grid">
          <label className="studio-field studio-field-full">
            <span>{t('Nome do componente')}</span>
            <input disabled={!editable} maxLength={300} value={component.name} onChange={e => onUpdate({ name: e.target.value })} />
          </label>
          <label className="studio-field">
            <span>{t('Fornecedor')}</span>
            <input disabled={!editable} value={component.supplier || ''} onChange={e => onUpdate({ supplier: e.target.value })} />
          </label>
          <label className="studio-field">
            <span>{t('Grupo')}</span>
            <select disabled={!editable} value={component.groupId || ''} onChange={e => onUpdate({ groupId: e.target.value || undefined })}>
              <option value="">{t('Sem grupo')}</option>
              {plan.document.groups.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
          <div className="studio-field studio-field-full">
            <span>{t('Cor do componente')}</span>
            <div className="studio-palette-row">
              {STUDIO_COLOR_PALETTE.map(c => (
                <button key={c} type="button" disabled={!editable} className={`studio-palette-swatch ${(component.color || '#1B3584').toUpperCase() === c ? 'active' : ''}`} style={{ background: c }} onClick={() => onUpdate({ color: c })} aria-label={c} />
              ))}
              <input type="color" disabled={!editable} value={component.color || '#1B3584'} onChange={e => onUpdate({ color: e.target.value })} />
            </div>
          </div>
          <div className="studio-field studio-field-full">
            <span>{t('Ícone do componente')}</span>
            <div className="studio-shape-picker">
              {COMP_ICONS.map(({ id, label, Icon }) => (
                <button key={id} type="button" disabled={!editable} className={(component.icon || 'settings') === id ? 'active' : ''} onClick={() => onUpdate({ icon: id })}>
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <footer className="dialog-actions">
        <button type="button" className="danger-button" disabled={!editable} onClick={() => { onDelete(); onClose(); }}>{t('Excluir componente')}</button>
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}

export function CustomizeWorkspaceModal({
  prefs,
  onChangePrefs,
  onClose,
}: {
  prefs: StudioPreferences;
  onChangePrefs: (next: StudioPreferences) => void;
  onClose: () => void;
}) {
  const setTheme = (theme: StudioTheme) => onChangePrefs({ ...prefs, theme });
  const setDensity = (density: StudioDensity) => onChangePrefs({ ...prefs, density });

  return (
    <Modal title={t('Personalizar espaço de trabalho')} onClose={onClose} wide>
      <div className="studio-popup-body">
        <div className="studio-customize-section">
          <h4><LayoutGrid size={14} /> {t('Predefinições de espaço')}</h4>
          <div className="studio-preset-cards">
            {STUDIO_WORKSPACE_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className="studio-preset-card"
                onClick={() => onChangePrefs({ ...prefs, ...preset.patch })}
              >
                <strong>{t(preset.label)}</strong>
                <small>{preset.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="studio-customize-grid">
          <div className="studio-customize-section">
            <h4>{t('Tema visual')}</h4>
            <div className="studio-seg-options">
              {([
                ['corporate', 'Corporativo Stellantis'],
                ['dark', 'Estúdio Escuro'],
                ['contrast', 'Alto Contraste'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={prefs.theme === key ? 'active' : ''} onClick={() => setTheme(key)}>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-customize-section">
            <h4>{t('Densidade da interface')}</h4>
            <div className="studio-seg-options">
              {([
                ['compact', 'Compacto'],
                ['comfortable', 'Confortável'],
                ['spacious', 'Amplo'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className={prefs.density === key ? 'active' : ''} onClick={() => setDensity(key)}>
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="studio-customize-grid">
          <div className="studio-customize-section">
            <h4>{t('Painéis visíveis')}</h4>
            <label className="studio-checkbox">
              <input type="checkbox" checked={prefs.showToolbar} onChange={e => onChangePrefs({ ...prefs, showToolbar: e.target.checked })} />
              <span>{t('Barra superior de ferramentas')}</span>
            </label>
            <label className="studio-checkbox">
              <input type="checkbox" checked={prefs.showRightPanel} onChange={e => onChangePrefs({ ...prefs, showRightPanel: e.target.checked })} />
              <span>{t('Painel lateral de inspeção')}</span>
            </label>
            <label className="studio-checkbox">
              <input type="checkbox" checked={prefs.showBottomDock} onChange={e => onChangePrefs({ ...prefs, showBottomDock: e.target.checked })} />
              <span>{t('Dock inferior')}</span>
            </label>
            <div className="studio-sub-checks">
              <label className="studio-checkbox">
                <input type="checkbox" checked={prefs.dockPanels.minimap} onChange={e => onChangePrefs({ ...prefs, dockPanels: { ...prefs.dockPanels, minimap: e.target.checked } })} />
                <span>{t('Mini Mapa')}</span>
              </label>
              <label className="studio-checkbox">
                <input type="checkbox" checked={prefs.dockPanels.layers} onChange={e => onChangePrefs({ ...prefs, dockPanels: { ...prefs.dockPanels, layers: e.target.checked } })} />
                <span>{t('Camadas')}</span>
              </label>
              <label className="studio-checkbox">
                <input type="checkbox" checked={prefs.dockPanels.history} onChange={e => onChangePrefs({ ...prefs, dockPanels: { ...prefs.dockPanels, history: e.target.checked } })} />
                <span>{t('Histórico')}</span>
              </label>
            </div>
            <label className="studio-checkbox">
              <input type="checkbox" checked={prefs.showStatusBar} onChange={e => onChangePrefs({ ...prefs, showStatusBar: e.target.checked })} />
              <span>{t('Barra de status')}</span>
            </label>
            <div className="studio-prop-row" style={{ marginTop: 8 }}>
              <span>{t('Posição do painel lateral')}</span>
              <div className="studio-seg-options compact">
                <button type="button" className={prefs.rightPanelSide === 'left' ? 'active' : ''} onClick={() => onChangePrefs({ ...prefs, rightPanelSide: 'left' })}>{t('Esquerda')}</button>
                <button type="button" className={prefs.rightPanelSide === 'right' ? 'active' : ''} onClick={() => onChangePrefs({ ...prefs, rightPanelSide: 'right' })}>{t('Direita')}</button>
              </div>
            </div>
            <label className="studio-prop-row" style={{ marginTop: 4 }}>
              <span>{t('Largura do painel lateral')} ({prefs.rightPanelWidth} px)</span>
              <input
                type="range"
                min={240}
                max={560}
                step={4}
                value={prefs.rightPanelWidth}
                onChange={e => onChangePrefs({ ...prefs, rightPanelWidth: Number(e.target.value) })}
              />
            </label>
            <label className="studio-prop-row">
              <span>{t('Divisão interna')} ({prefs.rightPanelSplit}%)</span>
              <input
                type="range"
                min={22}
                max={76}
                step={1}
                value={prefs.rightPanelSplit}
                onChange={e => onChangePrefs({ ...prefs, rightPanelSplit: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="studio-customize-section studio-customize-tools">
            <h4>{t('Organizar barra')}</h4>
            <StudioToolbarLayout items={prefs.toolbarItems} onChange={toolbarItems => onChangePrefs({ ...prefs, toolbarItems })} />
          </div>
        </div>
      </div>

      <footer className="dialog-actions">
        <button type="button" className="secondary-button" onClick={() => onChangePrefs(DEFAULT_STUDIO_PREFS)}>
          <RotateCcw size={14} />
          {t('Restaurar layout padrão')}
        </button>
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const shortcuts = [
    ['V', t('Ferramenta de seleção')],
    ['M', t('Seleção por área')],
    ['T', t('Inserir texto')],
    ['R / O / L', t('Formas geométricas')],
    ['C', t('Conectar dependências')],
    ['H', t('Ferramenta Mão (Pan)')],
    ['Ctrl + Z / Y', `${t('Desfazer')} / ${t('Refazer')}`],
    ['Ctrl + D', t('Duplicar seleção')],
    ['Ctrl + S', t('Salvar alterações')],
    ['Delete', t('Excluir seleção')],
  ] as const;

  return (
    <Modal title={t('Atalhos e ajuda')} onClose={onClose}>
      <div className="studio-popup-body">
        <h4 className="studio-help-heading">{t('Atalhos do teclado')}</h4>
        <div className="studio-shortcuts-grid">
          {shortcuts.map(([key, label]) => (
            <div key={key} className="studio-shortcut-row">
              <kbd>{key}</kbd>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <h4 className="studio-help-heading" style={{ marginTop: 16 }}>{t('Dicas de manipulação')}</h4>
        <ul className="studio-tips-list">
          <li>{t('Arraste barras horizontalmente para mover datas ou pelas bordas para redimensionar.')}</li>
          <li>{t('Arraste marcos do painel direito para o cronograma para posicioná-los.')}</li>
          <li>{t('Use Shift + clique ou a seleção por área para editar vários elementos.')}</li>
          <li>{t('Duplo clique no texto, componente, atividade ou tabela para editar diretamente.')}</li>
        </ul>
      </div>
      <footer className="dialog-actions">
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}

export function LegendModal({
  plan,
  editable,
  onUpdateMeta,
  onClose,
}: {
  plan: Plan;
  editable: boolean;
  onUpdateMeta: (patch: Partial<Plan['document']['meta']>) => void;
  onClose: () => void;
}) {
  const legend = legendSettings(plan.document.meta);
  const rawStatuses =
    plan.document.meta.legend?.statuses && typeof plan.document.meta.legend.statuses === 'object'
      ? (plan.document.meta.legend.statuses as Record<string, { label?: string; hidden?: boolean }>)
      : {};

  const updateLegendPatch = (patch: Partial<NonNullable<Plan['document']['meta']['legend']>>) => {
    onUpdateMeta({
      legend: {
        ...plan.document.meta.legend,
        ...patch,
      },
    });
  };

  const updateStatusEntry = (key: string, patch: { label?: string; hidden?: boolean }) => {
    updateLegendPatch({
      statuses: {
        ...rawStatuses,
        [key]: {
          ...rawStatuses[key],
          ...patch,
        },
      },
    });
  };

  const visibleStatuses = legend.statuses.filter(status => !status.hidden);

  return (
    <Modal title={t('Legenda')} onClose={onClose} wide>
      <div className="studio-popup-body">
        <div className="studio-legend-preview">
          <div className="studio-legend-preview-head">
            <span className="studio-preview-badge">{t('Prévia da legenda')}</span>
            <strong>{legend.title || t('Legenda')}</strong>
          </div>
          {legend.hidden ? (
            <p className="studio-legend-hidden-note">{t('Ocultar a legenda inteira')}</p>
          ) : (
            <div className="studio-legend-pills">
              {visibleStatuses.map(status => (
                <span key={status.key} className="studio-legend-pill">
                  <i style={{ background: status.fill, borderColor: status.stroke }} />
                  <span>{status.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="studio-customize-section">
          <div className="studio-legend-controls">
            <label className="studio-field" style={{ flex: 1 }}>
              <span>{t('Título da legenda')}</span>
              <input
                disabled={!editable}
                maxLength={30}
                value={typeof plan.document.meta.legend?.title === 'string' ? plan.document.meta.legend.title : legend.title}
                onChange={e => updateLegendPatch({ title: e.target.value })}
              />
            </label>
            <label className="studio-checkbox">
              <input
                type="checkbox"
                disabled={!editable}
                checked={legend.hidden}
                onChange={e => updateLegendPatch({ hidden: e.target.checked })}
              />
              <span>{t('Ocultar a legenda inteira')}</span>
            </label>
            <button
              type="button"
              className="secondary-button small"
              disabled={!editable}
              onClick={() => onUpdateMeta({ legend: defaultLegend() })}
            >
              <RotateCcw size={13} />
              {t('Restaurar padrão')}
            </button>
            {!!plan.document.meta.legend?.box && (
              <button
                type="button"
                className="secondary-button small"
                disabled={!editable}
                onClick={() => {
                  const next = { ...plan.document.meta.legend };
                  delete (next as Record<string, unknown>).box;
                  onUpdateMeta({ legend: next });
                }}
              >
                <RotateCcw size={13} />
                {t('Restaurar posição')}
              </button>
            )}
          </div>
        </div>

        <div className="studio-customize-section">
          <h4><Tag size={14} /> {t('Status das atividades')}</h4>
          <div className="studio-legend-rows">
            {legend.statuses.map(status => (
              <div key={status.key} className="studio-legend-row">
                <span className="studio-legend-swatch" style={{ background: status.fill, borderColor: status.stroke }} />
                <input
                  disabled={!editable}
                  maxLength={40}
                  aria-label={`${t('Nome exibido')}: ${status.label}`}
                  value={typeof rawStatuses[status.key]?.label === 'string' ? rawStatuses[status.key]?.label : status.label}
                  onChange={e => updateStatusEntry(status.key, { label: e.target.value })}
                />
                <label className="studio-checkbox">
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={!status.hidden}
                    onChange={e => updateStatusEntry(status.key, { hidden: !e.target.checked })}
                  />
                  <span>{t('Mostrar na legenda')}</span>
                </label>
              </div>
            ))}
          </div>
        </div>

        <div className="studio-customize-section">
          <h4>{t('Símbolos do cronograma')}</h4>
          <div className="studio-legend-symbols">
            <div className="studio-legend-symbol-item">
              <Diamond size={14} fill="#152D83" color="#152D83" />
              <span>{t('Milestone')}</span>
            </div>
            <div className="studio-legend-symbol-item">
              <Diamond size={14} fill="#0F766E" color="#0F766E" />
              <span>{t('Review')}</span>
            </div>
            <div className="studio-legend-symbol-item">
              <Star size={14} fill="#D97706" color="#D97706" />
              <span>{t('Focus')}</span>
            </div>
            <div className="studio-legend-symbol-item">
              <Flag size={14} color="#7C3AED" />
              <span>{t('Evento de estilo')}</span>
            </div>
            <div className="studio-legend-symbol-item">
              <span className="studio-legend-line today" />
              <span>{t('Linha Hoje')}</span>
            </div>
            <div className="studio-legend-symbol-item">
              <span className="studio-legend-line dep" />
              <span>{t('Dependência')}</span>
            </div>
          </div>
        </div>
      </div>

      <footer className="dialog-actions">
        <button type="button" className="primary-button" onClick={onClose}>{t('Concluir')}</button>
      </footer>
    </Modal>
  );
}
