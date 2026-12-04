import { getLocale, t } from './i18n';
import { useId } from 'react';
import { PRODUCT_NAME } from '../shared/brand';
import type { Classification } from '../shared/types';
import { CLASSIFICATIONS } from '../shared/classification';
import { presentationText } from '../shared/presentation-language';
import { Icon } from './ui';
import './confidentiality.css';
export const classificationLabel = (value: Classification) => `${value} - ${presentationText(value, getLocale())}`;

export const classificationDescriptions: Record<Classification, string> = {
  // UI descriptions are resolved on access so existing consumers follow language changes.
  get C1() { return t('Leitura e exportação para todos os usuários autenticados do {0}. Edição exige autorização.', [PRODUCT_NAME]); },
  get C2() { return t('Acesso por autorização. Ao publicar na Comunidade, permite leitura e exportação aos usuários autenticados.'); },
  get C3() { return t('Acesso por autorização e elegibilidade corporativa C3 atual.'); },
  get C4() { return t('Acesso somente ao responsável e às pessoas autorizadas individualmente. Sem publicação na Comunidade.'); },
};

export function ClassificationBadge({ value }: { value: Classification }) {
  return <span className={`classification-badge classification-${value.toLowerCase()}`}><Icon name="shield" size={15}/>{classificationLabel(value)}</span>;
}

export function ConfidentialitySelect({ value, onChange, c3Eligible, scope = 'plan' }: {
  value: Classification; onChange: (value: Classification) => void; c3Eligible: boolean; scope?: 'plan' | 'program' | 'import';
}) {
  const hintId = useId();
  const description = scope === 'program'
    ? t('O programa organiza conteúdos até {0}. Participação no programa não concede acesso aos planos.', [classificationLabel(value)])
    : scope === 'import'
      ? t('O arquivo original é acessível apenas a quem o enviou. O plano criado seguirá as regras desta classificação; o maior nível declarado no JSON será preservado.')
      : classificationDescriptions[value];
  return <div className="confidentiality-control"><div className={`confidentiality-select classification-${value.toLowerCase()}`}><Icon name="shield" size={18}/><select aria-label={t("Classificação de confidencialidade")} aria-describedby={hintId} value={value} onChange={event => onChange(event.target.value as Classification)}>{CLASSIFICATIONS.map(level => <option key={level} value={level} disabled={level === 'C3' && !c3Eligible}>{classificationLabel(level)}{level === 'C3' && !c3Eligible ? t(" · requer elegibilidade") : ''}</option>)}</select></div><small id={hintId}>{description}</small></div>;
}
