import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Languages } from 'lucide-react';
import type { Locale, UserPreferences } from '../shared/locale';
import { getLocale, isLocale, t } from './i18n';
import { saveUserLanguage } from './user-language';

const languageCodes = { 'pt-BR': 'PT', en: 'EN', it: 'IT' } as const;

export function useLanguagePreference(userId?: string, onSaved?: (userId: string, preferences: UserPreferences) => void, onError?: (text: string) => void) {
  const [saving, setSaving] = useState(false);
  const request = useRef<symbol | undefined>(undefined);
  useEffect(() => {
    setSaving(false);
    return () => { request.current = undefined; };
  }, [userId]);
  const onChange = async (value: Locale) => {
    if (!userId || request.current || value === getLocale()) return;
    const token = Symbol('selector-request');
    request.current = token;
    setSaving(true);
    try {
      const preferences = await saveUserLanguage(userId, value);
      if (preferences && request.current === token) onSaved?.(userId, preferences);
    } catch {
      if (request.current === token) onError?.(t('Não foi possível salvar o idioma. A preferência anterior foi restaurada. Tente novamente.'));
    } finally {
      if (request.current === token) {
        request.current = undefined;
        setSaving(false);
      }
    }
  };
  return { saving, onChange: userId ? onChange : undefined };
}

export function LanguageSelector({ locale = getLocale(), saving = false, label = t('Idioma da interface'), onChange }: {
  locale?: Locale; saving?: boolean; label?: string; onChange?: (value: Locale) => void;
}) {
  return <label className="language-selector" title={label}>
    <span className="language-selector-icon" aria-hidden="true">
      <Languages size={17}/><span>{languageCodes[locale]}</span><ChevronDown size={12}/>
    </span>
    <select aria-label={label} aria-busy={saving} disabled={!onChange || saving} value={locale} onChange={event => {
      const value = event.target.value;
      if (isLocale(value)) onChange?.(value);
    }}>
    <option value="pt-BR" lang="pt-BR">Português</option><option value="en" lang="en">English</option><option value="it" lang="it">Italiano</option>
  </select><span className="sr-only" role="status">{saving ? t('Salvando idioma no perfil…') : ''}</span></label>;
}
