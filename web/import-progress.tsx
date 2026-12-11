import { AlertTriangle, Check, FileText, Loader2 } from 'lucide-react';
import { t } from './i18n';

export interface ImportProgressBarProps {
  filename: string;
  percent: number;
  stage: string;
  tone?: 'active' | 'success' | 'warning' | 'error';
}

const KNOWN_STAGES = new Set([
  'Enviando arquivo para leitura',
  'Validando e armazenando arquivo',
  'Lendo conteúdo do arquivo',
  'Identificando marcos, datas e atividades',
  'Montando estrutura do plano',
  'Processamento no Lakeflow Job',
  'Plano identificado e pronto para salvar',
  'Não foi possível identificar o plano',
  'Não foi possível ler o arquivo',
  'Extração do conteúdo',
  'Pronto para revisão e salvamento',
  'Reconstrução manual ou modelo necessário',
  'Falha no processamento',
]);

export function ImportProgressBar({
  filename,
  percent,
  stage,
  tone = 'active',
}: ImportProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const stageLabel = KNOWN_STAGES.has(stage) ? t(stage) : stage;

  const steps = [
    { key: 'upload', label: t('Envio do arquivo'), threshold: 30 },
    { key: 'read', label: t('Leitura do conteúdo'), threshold: 55 },
    { key: 'detect', label: t('Identificação de marcos e atividades'), threshold: 85 },
    { key: 'build', label: t('Montagem do plano'), threshold: 100 },
  ];

  return (
    <div className={`import-progress import-progress-${tone}`} aria-live="polite">
      <div className="import-progress-header">
        <div className="import-progress-title">
          {tone === 'active' ? (
            <Loader2 size={18} className="import-progress-spin" aria-hidden="true" />
          ) : tone === 'error' || tone === 'warning' ? (
            <AlertTriangle size={18} aria-hidden="true" />
          ) : (
            <FileText size={18} aria-hidden="true" />
          )}
          <div>
            <strong>{filename}</strong>
            <span>{stageLabel}</span>
          </div>
        </div>
        <span className="import-progress-percent">{clamped}%</span>
      </div>

      <div
        className="import-progress-track"
        role="progressbar"
        aria-label={t('Progresso da leitura do arquivo')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
      >
        <div className="import-progress-fill" style={{ width: `${clamped}%` }} />
      </div>

      <ol className="import-progress-steps">
        {steps.map((step, index) => {
          const done = clamped >= step.threshold && tone !== 'error';
          const current =
            tone === 'active' &&
            !done &&
            (index === 0 || clamped >= steps[index - 1].threshold);
          return (
            <li
              key={step.key}
              className={done ? 'is-done' : current ? 'is-current' : ''}
            >
              <span className="import-step-dot" aria-hidden="true">
                {done ? <Check size={11} /> : index + 1}
              </span>
              <span>{step.label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
