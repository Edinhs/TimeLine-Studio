import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  CircleHelp,
  Diamond,
  Download,
  EllipsisVertical,
  Eye,
  FolderKanban,
  Lock,
  LockOpen,
  Plus,
  Save,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import type { Plan } from '../../shared/types';
import { localeTag, t } from '../i18n';
import type { ExportFormat } from '../../lib/export';

export interface StudioHeaderProps {
  plan: Plan;
  plans: Plan[];
  canEdit: boolean;
  editing: boolean;
  viewOnly: boolean;
  lockedByName?: string;
  dirty: boolean;
  busy: boolean;
  exporting: boolean;
  onBack: () => void;
  onOpenCatalog: () => void;
  onCreatePlan: () => void;
  onOpenCustomize: () => void;
  onOpenShortcuts: () => void;
  onUpdateMeta: (patch: Partial<Plan['document']['meta']>, name?: string) => void;
  onToggleEditMode: (edit: boolean) => void;
  onEndEdit: () => void;
  onSave: () => void;
  onOpenLegendModal: () => void;
  onOpenCover: () => void;
  onExport: (format: ExportFormat | 'opr') => void;
  onNavigateTab: (tab: 'presentation' | 'versions' | 'access') => void;
  onOpenRisks: () => void;
}

function formatMonthRange(start: string, end: string): string {
  const fmt = (iso: string) => {
    const ms = Date.parse(`${iso.slice(0, 10)}T12:00:00Z`);
    if (!Number.isFinite(ms)) return iso || '—';
    const text = new Date(ms).toLocaleDateString(localeTag(), { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

export function StudioHeader({
  plan,
  plans,
  canEdit,
  editing,
  viewOnly,
  lockedByName,
  dirty,
  busy,
  exporting,
  onBack,
  onOpenCatalog,
  onCreatePlan,
  onOpenCustomize,
  onOpenShortcuts,
  onUpdateMeta,
  onToggleEditMode,
  onEndEdit,
  onSave,
  onOpenLegendModal,
  onOpenCover,
  onExport,
  onNavigateTab,
  onOpenRisks,
}: StudioHeaderProps) {
  const [periodOpen, setPeriodOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const periodRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const isEditingActive = editing && !viewOnly;

  useEffect(() => {
    const handleOutside = (event: PointerEvent) => {
      if (!periodRef.current?.contains(event.target as Node)) setPeriodOpen(false);
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  useEffect(() => {
    if (!exportOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setExportOpen(false);
      exportRef.current?.querySelector('button')?.focus();
    };
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [exportOpen]);

  const meta = plan.document.meta;

  return (
    <header className="studio-header">
      <div className="studio-header-left">
        <button
          type="button"
          className="studio-icon-btn"
          onClick={onBack}
          title={t('Voltar aos planos')}
          aria-label={t('Voltar aos planos')}
        >
          <ArrowLeft size={17} />
        </button>
        <div className="studio-title-block">
          <div className="studio-title-row">
            <h1>{t('Configurações do PDP')}</h1>
            <span className="studio-version-chip">v{plan.version}</span>
          </div>
          <p>{t('Edite seu plano de desenvolvimento de produto.')}</p>
        </div>
      </div>

      <div className="studio-header-center">
        <div className="studio-plan-combo">
          <button
            type="button"
            className="studio-plan-pill"
            onClick={onOpenCatalog}
            title={t('Trocar ou criar PDP')}
          >
            <Diamond size={14} className="studio-plan-diamond" />
            <span className="studio-plan-pill-name">{plan.name}</span>
            <span className="studio-plan-count">{plans.length}</span>
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className="studio-plan-add-btn"
            onClick={onCreatePlan}
            title={t('Criar PDP')}
            aria-label={t('Criar PDP')}
          >
            <Plus size={15} />
          </button>
        </div>

        <div className="studio-popover-anchor" ref={periodRef}>
          <button
            type="button"
            className="studio-period-pill"
            aria-expanded={periodOpen}
            onClick={() => { setPeriodOpen(v => !v); setMenuOpen(false); }}
          >
            <Calendar size={14} />
            <span>{formatMonthRange(meta.chartStart, meta.chartEnd)}</span>
            <span className="studio-axis-tag">{meta.axisMode === 'week' ? 'Sem' : meta.axisMode === 'quarter' ? 'Q' : 'Mês'}</span>
            <ChevronDown size={14} />
          </button>

          {periodOpen && (
            <div className="studio-popover studio-period-popover" role="dialog" aria-label={t('Período do cronograma')}>
              <div className="studio-popover-title">{t('Período do cronograma')}</div>
              <div className="studio-form-grid">
                <label className="studio-field studio-field-full">
                  <span>{t('Nome do plano')}</span>
                  <input
                    disabled={!isEditingActive}
                    maxLength={250}
                    value={plan.name}
                    onChange={e => onUpdateMeta({}, e.target.value)}
                  />
                </label>
                <label className="studio-field">
                  <span>{t('Início do cronograma')}</span>
                  <input
                    type="date"
                    disabled={!isEditingActive}
                    value={meta.chartStart}
                    onChange={e => e.target.value && onUpdateMeta({ chartStart: e.target.value })}
                  />
                </label>
                <label className="studio-field">
                  <span>{t('Fim do cronograma')}</span>
                  <input
                    type="date"
                    disabled={!isEditingActive}
                    value={meta.chartEnd}
                    onChange={e => e.target.value && onUpdateMeta({ chartEnd: e.target.value })}
                  />
                </label>
                <label className="studio-field">
                  <span>{t('Modelo do eixo')}</span>
                  <select
                    disabled={!isEditingActive}
                    value={meta.axisMode}
                    onChange={e => onUpdateMeta({ axisMode: e.target.value as typeof meta.axisMode })}
                  >
                    <option value="month">{t('Ano → Mês')}</option>
                    <option value="quarter">{t('Ano → Q')}</option>
                    <option value="week">{t('Ano → Semana')}</option>
                  </select>
                </label>
                <label className="studio-field">
                  <span>{t('Hoje')}</span>
                  <input
                    type="date"
                    disabled={!isEditingActive}
                    value={meta.todayDate || ''}
                    onChange={e => onUpdateMeta({ todayDate: e.target.value || undefined })}
                  />
                </label>
                <label className="studio-field">
                  <span>{t('Responsável')}</span>
                  <input
                    disabled={!isEditingActive}
                    maxLength={500}
                    value={meta.responsible || ''}
                    onChange={e => onUpdateMeta({ responsible: e.target.value })}
                  />
                </label>
                <label className="studio-field">
                  <span>{t('Update')}</span>
                  <input
                    disabled={!isEditingActive}
                    maxLength={200}
                    value={meta.lastUpdate || ''}
                    onChange={e => onUpdateMeta({ lastUpdate: e.target.value })}
                  />
                </label>
                <label className="studio-checkbox studio-field-full">
                  <input
                    type="checkbox"
                    disabled={!isEditingActive}
                    checked={meta.showTodayLine}
                    onChange={e => onUpdateMeta({ showTodayLine: e.target.checked })}
                  />
                  <span>{t('Linha Today')}</span>
                </label>
              </div>
              <div className="studio-popover-footer">
                <button type="button" className="studio-btn-ghost" onClick={() => { setPeriodOpen(false); onOpenLegendModal(); }}>
                  <Tag size={13} />
                  {t('Legenda')}
                </button>
                <button type="button" className="studio-btn-ghost" onClick={() => { setPeriodOpen(false); onOpenCover(); }}>
                  {t('Imagem do plano')}
                </button>
                <button type="button" className="studio-btn-primary small" onClick={() => setPeriodOpen(false)}>
                  {t('Concluir')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="studio-header-right">
        {lockedByName && !editing && (
          <span className="studio-lock-notice" title={t('Em edição por {0}', [lockedByName])}>
            <Lock size={12} />
            {lockedByName}
          </span>
        )}

        <button
          type="button"
          className="studio-icon-btn"
          onClick={onOpenShortcuts}
          title={t('Atalhos e ajuda')}
          aria-label={t('Atalhos e ajuda')}
        >
          <CircleHelp size={16} />
        </button>

        <div className="studio-mode-switch" role="group" aria-label={t('Modo de edição')}>
          <button
            type="button"
            className={isEditingActive ? 'active' : ''}
            disabled={!canEdit || busy}
            onClick={() => onToggleEditMode(true)}
            title={canEdit ? t('Modo de edição') : t('Modo de visualização (somente leitura)')}
          >
            {isEditingActive ? <LockOpen size={13} /> : <Lock size={13} />}
            <span>{t('Edição')}</span>
          </button>
          <button
            type="button"
            className={!isEditingActive ? 'active' : ''}
            onClick={() => onToggleEditMode(false)}
            title={t('Modo de visualização')}
          >
            <Eye size={13} />
            <span>{t('Visualização')}</span>
          </button>
        </div>

        <button
          type="button"
          className="studio-save-btn"
          disabled={!editing || busy}
          onClick={onSave}
        >
          <Save size={15} />
          <span>{t('Salvar alterações')}{dirty ? ' •' : ''}</span>
        </button>

        <div className="studio-popover-anchor" ref={exportRef}>
          <button type="button" className="studio-icon-btn studio-export-btn" aria-label={t('Exportar plano')}
            title={t('Exportar plano')} aria-haspopup="dialog" aria-expanded={exportOpen}
            disabled={exporting} onClick={() => setExportOpen(value => !value)}>
            <Download size={17} />
          </button>
          {exportOpen && (
            <div className="studio-popover studio-export-popover" role="dialog" aria-label={t('Exportar plano')}>
              <div className="studio-export-heading"><Download size={19} /><strong>{t('Exportar plano')}</strong></div>
              <div className="studio-export-formats">
                {([
                  ['pdf', 'Documento'], ['pptx', 'Apresentação'], ['png', 'Imagem'],
                  ['svg', 'Imagem vetorial'], ['xlsx', 'Planilha'], ['csv', 'Tabela de dados'],
                  ['json', 'Dados do plano'], ['opr', 'Relatório OPR'],
                ] as const).map(([format, label]) => (
                  <button key={format} type="button" disabled={exporting}
                    onClick={() => { setExportOpen(false); exportRef.current?.querySelector('button')?.focus(); onExport(format); }}>
                    <strong>{format.toUpperCase()}</strong><span>{t(label)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="studio-popover-anchor" ref={menuRef}>
          <button
            type="button"
            className="studio-icon-btn"
            aria-label={t('Mais ferramentas')}
            aria-expanded={menuOpen}
            onClick={() => { setMenuOpen(v => !v); setPeriodOpen(false); }}
          >
            <EllipsisVertical size={18} />
          </button>

          {menuOpen && (
            <div className="studio-popover studio-menu-popover" role="menu">
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenCatalog(); }}>
                <FolderKanban size={14} />
                <span>{t('Catálogo de planos')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenCustomize(); }}>
                <SlidersHorizontal size={14} />
                <span>{t('Personalizar espaço de trabalho')}</span>
              </button>
              <div className="studio-menu-divider" />
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onNavigateTab('presentation'); }}>
                <span>{t('Apresentação')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onNavigateTab('versions'); }}>
                <span>{t('Versões e cenários')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onNavigateTab('access'); }}>
                <span>{t('Compartilhamento')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenRisks(); }}>
                <span>{t('Riscos do plano')}</span>
              </button>
              {editing && (
                <>
                  <div className="studio-menu-divider" />
                  <button type="button" role="menuitem" className="danger" onClick={() => { setMenuOpen(false); onEndEdit(); }}>
                    <span>{t('Encerrar edição')}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
